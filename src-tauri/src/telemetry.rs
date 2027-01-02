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
    collections::{BTreeMap, BTreeSet},
    sync::{
        atomic::{AtomicBool, AtomicU32, Ordering},
        Arc, Mutex,
    },
    time::Duration,
};

use sc_field_catalog::{field, format, FieldDef, Kind, Limits, Surface, Value, FIELDS, NO_DATA};
use sc_telemetry_client::{stream, ConnectionStatus, ContractLatch, Dial, Passphrase, PASSPHRASE_HINT};
use sc_telemetry_proto::v1::{GameState, TelemetryStreamResponse};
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
    /// The same fields formatted by the SDK catalog, so the HUDs show what the Telemetry Viewer
    /// shows: text with unit, warning level and fill ratio.
    pub display: BTreeMap<String, Display>,
    /// The game session: not part of the field catalog, but what decides whether HUDs are shown.
    pub game: Option<GameInfo>,
    /// The tracked contract, kept between frames by the SDK (details arrive once per revision).
    pub contract: Option<ContractInfo>,
}

/// The contract the player tracks, as the HUD shows it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ContractInfo {
    pub revision: u32,
    /// The game announced a newer revision whose details have not arrived yet; the text is the
    /// last one received (or empty).
    pub pending: bool,
    pub title: String,
    pub giver: Option<String>,
    pub objective: Option<String>,
    pub completed: u32,
    pub total: u32,
    /// When the contract times out, UTC milliseconds; `None` without a time limit.
    pub ends_at_ms: Option<i64>,
}

/// The tracked contract from the SDK latch, or `None` when the player tracks none or the details
/// have not arrived yet.
pub fn contract_info(latch: &ContractLatch) -> Option<ContractInfo> {
    let contract = latch.current()?;
    let details = contract.details.as_deref();
    Some(ContractInfo {
        revision: contract.revision,
        pending: contract.pending(),
        title: details.map(|d| d.title.clone()).unwrap_or_default(),
        giver: details.map(|d| d.giver_name.clone()).filter(|name| !name.is_empty()),
        objective: details.and_then(|d| d.current_objective.as_ref()).map(|o| o.text.clone()).filter(|text| !text.is_empty()),
        completed: details.map_or(0, |d| d.objectives_completed),
        total: details.map_or(0, |d| d.objectives_total),
        ends_at_ms: details.and_then(|d| d.ends_at_unix_ms),
    })
}

/// Coarse game session state of a frame.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameInfo {
    /// `FRONT_END` (menu), `LOADING`, `IN_GAME` or `UNSPECIFIED`.
    pub state: &'static str,
    /// The pause menu is open.
    pub menu_open: bool,
}

fn game_info(frame: &TelemetryStreamResponse) -> Option<GameInfo> {
    let game = frame.game.as_ref()?;
    let state = match game.state() {
        GameState::Unspecified => "UNSPECIFIED",
        GameState::FrontEnd => "FRONT_END",
        GameState::Loading => "LOADING",
        GameState::InGame => "IN_GAME",
    };
    Some(GameInfo { state, menu_open: game.menu_open })
}

/// How one field is shown: catalog text, the limit level and (gauges) how full it is.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Display {
    /// `—` when the frame has no data for the field.
    pub text: String,
    /// `warning`, `danger` or `critical` when a limit of the catalog is passed; otherwise `null`.
    pub level: Option<&'static str>,
    /// 0..=1 for gauges and ratios, otherwise `null`.
    pub ratio: Option<f64>,
}

impl Display {
    fn no_data() -> Self {
        Self { text: NO_DATA.to_owned(), level: None, ratio: None }
    }
}

/// The reading in the units shown (after the catalog transform), for limit checks.
fn shown_number(def: &FieldDef, value: Value<'_>) -> Option<f64> {
    let raw = match value {
        Value::F32(v) => f64::from(v),
        Value::I32(v) => f64::from(v),
        Value::U32(v) => f64::from(v),
        Value::I64(v) => v as f64,
        Value::Gauge { current, .. } => f64::from(current),
        _ => return None,
    };
    raw.is_finite().then(|| raw * def.transform.map_or(1.0, |transform| transform.multiply))
}

const LEVELS: [&str; 3] = ["warning", "danger", "critical"];

/// Which of the limits a reading passes: `low` trips at or below, `high` at or above.
fn side_level(limits: &Limits, number: f64, passed: impl Fn(f64, f64) -> bool) -> Option<usize> {
    [limits.warning, limits.danger, limits.critical]
        .iter()
        .enumerate()
        .filter_map(|(index, limit)| limit.filter(|limit| passed(number, *limit)).map(|_| index))
        .max()
}

pub fn level(def: &FieldDef, number: f64) -> Option<&'static str> {
    let low = side_level(&def.low, number, |n, limit| n <= limit);
    let high = side_level(&def.high, number, |n, limit| n >= limit);
    low.max(high).map(|index| LEVELS[index])
}

fn ratio(def: &FieldDef, value: Value<'_>) -> Option<f64> {
    let ratio = match (def.kind, value) {
        (_, Value::Gauge { current, max }) if max > 0.0 => f64::from(current) / f64::from(max),
        (Kind::Ratio01, Value::F32(v)) => f64::from(v),
        _ => return None,
    };
    ratio.is_finite().then(|| ratio.clamp(0.0, 1.0))
}

fn display_of(def: &FieldDef, value: Value<'_>) -> Display {
    Display {
        text: format(def, value, Surface::Title),
        level: shown_number(def, value).and_then(|number| level(def, number)),
        ratio: ratio(def, value),
    }
}

/// What a HUD needs to know about a catalog field.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FieldInfo {
    pub id: &'static str,
    pub label: &'static str,
    pub long_label: Option<&'static str>,
    pub unit: Option<&'static str>,
    pub kind: &'static str,
    pub low: [Option<f64>; 3],
    pub high: [Option<f64>; 3],
    pub states: Vec<&'static str>,
}

fn field_info(def: &FieldDef) -> FieldInfo {
    let kind = match def.kind {
        Kind::Scalar => "scalar",
        Kind::Ratio01 => "ratio",
        Kind::Gauge => "gauge",
        Kind::Enum => "enum",
        Kind::Bool => "bool",
        Kind::Count => "count",
    };
    let limits = |l: &Limits| [l.warning, l.danger, l.critical];
    FieldInfo {
        id: def.id,
        label: def.label,
        long_label: def.long_label,
        unit: def.unit,
        kind,
        low: limits(&def.low),
        high: limits(&def.high),
        states: def.states().map_or_else(Vec::new, |states| states.iter().map(|state| state.name).collect()),
    }
}

/// All catalog fields with label, unit, kind and limits.
pub fn field_catalog() -> Vec<FieldInfo> {
    FIELDS.iter().map(field_info).collect()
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
    let mut fields = BTreeMap::new();
    let mut display = BTreeMap::new();
    for id in field_ids {
        let Some(def) = field(id) else { continue };
        let value = def.read(frame);
        fields.insert(id.clone(), value.map_or(Json::Null, value_to_json));
        display.insert(id.clone(), value.map_or_else(Display::no_data, |value| display_of(def, value)));
    }
    FramePayload {
        sequence: frame.header.as_ref().map(|header| header.sequence),
        fields,
        display,
        game: game_info(frame),
        contract: None,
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
    /// The fields each window asked for (owner -> ids). The frame snapshot has the union.
    fields: Mutex<BTreeMap<String, Vec<String>>>,
    frame_hz: AtomicU32,
    /// The game refused the last passphrase: wait before the next first call.
    rejected: AtomicBool,
    status: Mutex<StatusPayload>,
}

impl Shared {
    fn active_fields(&self) -> Vec<String> {
        let owners = self.fields.lock().unwrap();
        let mut all: BTreeSet<&str> = DEFAULT_FIELDS.iter().copied().collect();
        all.extend(owners.values().flatten().map(String::as_str));
        // The detector fields first, then the rest in a stable order
        let mut ids: Vec<String> = DEFAULT_FIELDS.iter().map(|id| (*id).to_owned()).collect();
        ids.extend(all.into_iter().filter(|id| !DEFAULT_FIELDS.contains(id)).map(str::to_owned));
        ids
    }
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
                fields: Mutex::new(BTreeMap::new()),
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

    /// Sets the fields the app's own views need (the Telemetry tab). Unknown ids are refused.
    pub fn set_fields(&self, ids: Vec<String>) -> Result<(), String> {
        self.subscribe("app", ids)
    }

    /// Registers the fields one window needs. Each frame contains the union over all owners plus
    /// the profile detector fields, so several HUD windows do not override each other.
    pub fn subscribe(&self, owner: &str, ids: Vec<String>) -> Result<(), String> {
        let unknown: Vec<&str> = ids.iter().filter(|id| field(id).is_none()).map(String::as_str).collect();
        if !unknown.is_empty() {
            return Err(format!("unknown telemetry fields: {}", unknown.join(", ")));
        }
        self.shared.fields.lock().unwrap().insert(owner.to_owned(), ids);
        Ok(())
    }

    /// Forgets the fields of a window that is gone.
    pub fn unsubscribe(&self, owner: &str) {
        self.shared.fields.lock().unwrap().remove(owner);
    }

    /// The fields each frame snapshot contains.
    #[cfg(test)]
    pub fn active_fields(&self) -> Vec<String> {
        self.shared.active_fields()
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
            let contract = receivers.contract.clone();
            tokio::spawn(async move {
                loop {
                    let hz = shared.frame_hz.load(Ordering::Relaxed).clamp(1, MAX_FRAME_HZ);
                    tokio::time::sleep(Duration::from_millis(u64::from(1000 / hz))).await;
                    match frames.has_changed() {
                        Ok(true) => {}
                        Ok(false) => continue,
                        Err(_) => break,
                    }
                    let ids = shared.active_fields();
                    let payload = frames
                        .borrow_and_update()
                        .as_ref()
                        .map(|frame| snapshot(frame, &ids));
                    if let Some(mut payload) = payload {
                        payload.contract = contract_info(&contract.borrow());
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
pub fn telemetry_subscribe(state: State<'_, Telemetry>, owner: String, fields: Vec<String>) -> Result<(), String> {
    state.subscribe(&owner, fields)
}

#[tauri::command]
pub fn telemetry_unsubscribe(state: State<'_, Telemetry>, owner: String) {
    state.unsubscribe(&owner);
}

#[tauri::command]
pub fn telemetry_field_catalog() -> Vec<FieldInfo> {
    field_catalog()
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
        telemetry_subscribe,
        telemetry_unsubscribe,
        telemetry_field_catalog,
        telemetry_set_frame_rate,
        crate::hud::open_hud,
        crate::hud::close_hud,
        crate::hud::resize_hud,
        crate::hud::list_huds,
        crate::hud::set_hud_edit_mode,
        crate::hud::set_hud_style,
        crate::hud::hud_state,
        crate::hud::set_edit_shortcut,
    ])
}

#[cfg(test)]
mod tests;
