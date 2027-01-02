//! Telemetry backend for the HUD overlays (Windows only).
//!
//! One connection to the game's local telemetry service is owned here and shared by all windows.
//! The backend turns frames into small JSON snapshots (only the fields the HUDs asked for) and
//! emits them as events:
//!
//! * `telemetry://status`: [`StatusPayload`] whenever the connection state changes
//! * `telemetry://frame`: [`FramePayload`], throttled (default 10 Hz)
//!
//! The backend only reads telemetry. It never calls `TriggerGameAction`: game actions must stay
//! an explicit player decision and are out of scope (see the developer licence).

use std::{
    collections::BTreeMap,
    sync::{
        atomic::{AtomicBool, AtomicU32, Ordering},
        Arc, Mutex,
    },
    time::Duration,
};

use sc_field_catalog::{field, Value};
use sc_telemetry_client::{stream, ConnectionStatus, Dial, Passphrase, PASSPHRASE_HINT};
use sc_telemetry_proto::v1::TelemetryStreamResponse;
use serde::Serialize;
use serde_json::{json, Value as Json};
use tauri::{AppHandle, Emitter, State};
use tokio::task::JoinHandle;

pub const STATUS_EVENT: &str = "telemetry://status";
pub const FRAME_EVENT: &str = "telemetry://frame";

const DEFAULT_ADDR: &str = "127.0.0.1:2942";
const DEFAULT_FRAME_HZ: u32 = 10;
const MAX_FRAME_HZ: u32 = 30;
/// Fields the profile detection needs (locomotion and operator mode), always requested first.
const DEFAULT_FIELDS: [&str; 2] = ["locomotion", "operator_mode"];

/// Connection state as the frontend sees it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StatusPayload {
    /// `disconnected`, `connecting`, `connected`, `stale` or `rejected` (passphrase refused).
    pub state: &'static str,
    pub last_error: Option<String>,
}

impl StatusPayload {
    fn disconnected() -> Self {
        Self { state: "disconnected", last_error: None }
    }
}

impl From<&ConnectionStatus> for StatusPayload {
    fn from(status: &ConnectionStatus) -> Self {
        match status {
            ConnectionStatus::Disconnected { last_error } => {
                Self { state: "disconnected", last_error: last_error.clone() }
            }
            ConnectionStatus::Connecting => Self { state: "connecting", last_error: None },
            ConnectionStatus::Connected => Self { state: "connected", last_error: None },
            ConnectionStatus::Stale => Self { state: "stale", last_error: None },
            ConnectionStatus::Unauthenticated => {
                Self { state: "rejected", last_error: Some(PASSPHRASE_HINT.to_owned()) }
            }
        }
    }
}

/// One throttled snapshot: the requested fields of the newest frame. A field the frame has no
/// data for is `null` (never zero).
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FramePayload {
    pub sequence: Option<u64>,
    pub fields: BTreeMap<String, Json>,
}

/// Where status changes and frames go. The Tauri implementation emits events; tests collect them.
pub trait EventSink: Send + Sync + 'static {
    fn status(&self, payload: StatusPayload);
    fn frame(&self, payload: FramePayload);
}

struct TauriSink(AppHandle);

impl EventSink for TauriSink {
    fn status(&self, payload: StatusPayload) {
        let _ = self.0.emit(STATUS_EVENT, payload);
    }

    fn frame(&self, payload: FramePayload) {
        let _ = self.0.emit(FRAME_EVENT, payload);
    }
}

/// Converts a catalog value into JSON. Non-finite floats become `null`.
pub fn value_to_json(value: Value<'_>) -> Json {
    match value {
        Value::F32(v) => json!(v),
        Value::Bool(v) => json!(v),
        Value::I32(v) => json!(v),
        Value::I64(v) => json!(v),
        Value::U32(v) => json!(v),
        Value::Str(v) => json!(v),
        Value::Enum { ordinal, name } => json!({ "ordinal": ordinal, "name": name }),
        Value::Gauge { current, max } => json!({ "current": current, "max": max }),
        Value::Availability { enabled, active } => json!({ "enabled": enabled, "active": active }),
    }
}

/// Reads the requested catalog fields out of a frame.
pub fn snapshot(frame: &TelemetryStreamResponse, field_ids: &[String]) -> FramePayload {
    let fields = field_ids
        .iter()
        .filter_map(|id| {
            let def = field(id)?;
            let value = def.read(frame).map_or(Json::Null, value_to_json);
            Some((id.clone(), value))
        })
        .collect();
    FramePayload {
        sequence: frame.header.as_ref().map(|header| header.sequence),
        fields,
    }
}

/// Only local connections: the telemetry is player data and the service is not encrypted.
pub fn validate_addr(addr: &str) -> Result<String, String> {
    let addr = addr.trim();
    let (host, port) = addr
        .rsplit_once(':')
        .ok_or_else(|| format!("`{addr}` is not a host:port address"))?;
    if !matches!(host, "127.0.0.1" | "localhost" | "[::1]") {
        return Err("only local addresses (127.0.0.1, localhost, ::1) are allowed".to_owned());
    }
    match port.parse::<u16>() {
        Ok(port) if port >= 1024 => Ok(addr.to_owned()),
        _ => Err("the port must be between 1024 and 65535".to_owned()),
    }
}

struct Shared {
    fields: Mutex<Vec<String>>,
    frame_hz: AtomicU32,
    /// The game refused the last passphrase: wait before the next first call.
    rejected: AtomicBool,
    status: Mutex<StatusPayload>,
}

struct Connection {
    task: stream::GameTask,
    forwarders: Vec<JoinHandle<()>>,
}

impl Connection {
    fn stop(self) {
        self.task.abort();
        for forwarder in self.forwarders {
            forwarder.abort();
        }
    }
}

/// The single telemetry connection of the app, shared by all HUD windows.
pub struct Telemetry {
    shared: Arc<Shared>,
    connection: Mutex<Option<Connection>>,
}

impl Default for Telemetry {
    fn default() -> Self {
        Self {
            shared: Arc::new(Shared {
                fields: Mutex::new(DEFAULT_FIELDS.iter().map(|id| (*id).to_owned()).collect()),
                frame_hz: AtomicU32::new(DEFAULT_FRAME_HZ),
                rejected: AtomicBool::new(false),
                status: Mutex::new(StatusPayload::disconnected()),
            }),
            connection: Mutex::new(None),
        }
    }
}

impl Telemetry {
    pub fn status(&self) -> StatusPayload {
        self.shared.status.lock().unwrap().clone()
    }

    /// Sets the fields that each frame snapshot contains. Unknown ids are refused.
    pub fn set_fields(&self, ids: Vec<String>) -> Result<(), String> {
        let unknown: Vec<&str> = ids.iter().filter(|id| field(id).is_none()).map(String::as_str).collect();
        if !unknown.is_empty() {
            return Err(format!("unknown telemetry fields: {}", unknown.join(", ")));
        }
        let mut merged: Vec<String> = DEFAULT_FIELDS.iter().map(|id| (*id).to_owned()).collect();
        for id in ids {
            if !merged.contains(&id) {
                merged.push(id);
            }
        }
        *self.shared.fields.lock().unwrap() = merged;
        Ok(())
    }

    /// Frames per second sent to the frontend, clamped to 1..=30.
    pub fn set_frame_rate(&self, hz: u32) {
        self.shared.frame_hz.store(hz.clamp(1, MAX_FRAME_HZ), Ordering::Relaxed);
    }

    /// Connects to the game, replacing an existing connection. Must run inside a tokio runtime.
    pub fn connect(
        &self,
        sink: Arc<dyn EventSink>,
        addr: Option<String>,
        passphrase: Option<String>,
    ) -> Result<(), String> {
        let addr = validate_addr(addr.as_deref().unwrap_or(DEFAULT_ADDR))?;
        let passphrase = match passphrase {
            Some(pasted) => Passphrase::parse(&pasted).map_err(|error| error.to_string())?,
            None => None,
        };

        self.stop_connection();

        let after_rejection = self.shared.rejected.swap(false, Ordering::Relaxed);
        let (senders, receivers) = stream::channels();
        let task = stream::spawn(
            Dial { addr, passphrase, after_rejection, fast_until: None },
            senders,
        );

        let status_forwarder = {
            let shared = Arc::clone(&self.shared);
            let sink = Arc::clone(&sink);
            let mut status = receivers.status.clone();
            tokio::spawn(async move {
                loop {
                    let payload = StatusPayload::from(&*status.borrow_and_update());
                    if payload.state == "rejected" {
                        shared.rejected.store(true, Ordering::Relaxed);
                    }
                    *shared.status.lock().unwrap() = payload.clone();
                    sink.status(payload);
                    if status.changed().await.is_err() {
                        break;
                    }
                }
            })
        };

        let frame_forwarder = {
            let shared = Arc::clone(&self.shared);
            let mut frames = receivers.frames.clone();
            tokio::spawn(async move {
                loop {
                    let hz = shared.frame_hz.load(Ordering::Relaxed).clamp(1, MAX_FRAME_HZ);
                    tokio::time::sleep(Duration::from_millis(u64::from(1000 / hz))).await;
                    match frames.has_changed() {
                        Ok(true) => {}
                        Ok(false) => continue,
                        Err(_) => break,
                    }
                    let ids = shared.fields.lock().unwrap().clone();
                    let payload = frames
                        .borrow_and_update()
                        .as_ref()
                        .map(|frame| snapshot(frame, &ids));
                    if let Some(payload) = payload {
                        sink.frame(payload);
                    }
                }
            })
        };

        *self.connection.lock().unwrap() =
            Some(Connection { task, forwarders: vec![status_forwarder, frame_forwarder] });
        Ok(())
    }

    /// Stops the connection and reports `disconnected`.
    pub fn disconnect(&self, sink: &dyn EventSink) {
        self.stop_connection();
        let payload = StatusPayload::disconnected();
        *self.shared.status.lock().unwrap() = payload.clone();
        sink.status(payload);
    }

    fn stop_connection(&self) {
        if let Some(connection) = self.connection.lock().unwrap().take() {
            connection.stop();
        }
    }
}

#[tauri::command]
pub async fn telemetry_connect(
    app: AppHandle,
    state: State<'_, Telemetry>,
    passphrase: Option<String>,
    addr: Option<String>,
) -> Result<(), String> {
    state.connect(Arc::new(TauriSink(app)), addr, passphrase)
}

#[tauri::command]
pub fn telemetry_disconnect(app: AppHandle, state: State<'_, Telemetry>) {
    state.disconnect(&TauriSink(app));
}

#[tauri::command]
pub fn telemetry_status(state: State<'_, Telemetry>) -> StatusPayload {
    state.status()
}

#[tauri::command]
pub fn telemetry_set_fields(state: State<'_, Telemetry>, fields: Vec<String>) -> Result<(), String> {
    state.set_fields(fields)
}

#[tauri::command]
pub fn telemetry_set_frame_rate(state: State<'_, Telemetry>, hz: u32) {
    state.set_frame_rate(hz);
}

/// Registers the state and the commands on the app builder.
pub fn register(builder: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {
    builder.manage(Telemetry::default()).invoke_handler(tauri::generate_handler![
        telemetry_connect,
        telemetry_disconnect,
        telemetry_status,
        telemetry_set_fields,
        telemetry_set_frame_rate,
        crate::hud::open_hud,
        crate::hud::close_hud,
        crate::hud::list_huds,
        crate::hud::set_hud_edit_mode,
        crate::hud::set_hud_style,
        crate::hud::hud_state,
        crate::hud::set_edit_shortcut,
    ])
}

#[cfg(test)]
mod tests;
