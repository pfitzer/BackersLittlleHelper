//! HUD overlay window manager (Windows only).
//!
//! Each HUD is a transparent, frameless, always-on-top window (label `hud-<id>`) that loads the
//! normal frontend; the frontend recognises the label and renders the HUD instead of the app.
//! The windows are click-through while the player is in the game and can be moved and resized in
//! edit mode, which is toggled from the app or with a keyboard shortcut. The shortcut is polled
//! (`GetAsyncKeyState`) instead of registered with the system, because games can swallow
//! registered hotkeys while they have the focus.
//!
//! The frontend owns the persistence of the layout (`huds.json`); this module creates the
//! windows from the layout it is given, puts windows that would be off-screen (for example after
//! a monitor was unplugged) back on a monitor, and reports moves and resizes.

use std::{
    collections::HashMap,
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
};

use serde::{Deserialize, Serialize};
use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, State, WebviewUrl,
    WebviewWindowBuilder, WindowEvent,
};
use windows_sys::Win32::UI::Input::KeyboardAndMouse::GetAsyncKeyState;

pub const EDIT_MODE_EVENT: &str = "hud://edit-mode";
pub const STYLE_EVENT: &str = "hud://style";
pub const LAYOUT_EVENT: &str = "hud://layout";
pub const CLOSED_EVENT: &str = "hud://closed";

/// The default shortcut that toggles the edit mode, also while the game has the focus.
pub const EDIT_SHORTCUT: &str = "Ctrl+Shift+H";

/// The HUDs that exist. The windows are only created for these ids.
pub const HUD_IDS: [&str; 5] = ["preview", "flight", "mining", "salvage", "onfoot"];

const LABEL_PREFIX: &str = "hud-";
const DEFAULT_SIZE: (u32, u32) = (640, 230);

/// The size a HUD opens with when it has no saved one. HUDs are wide and low.
pub fn default_size(id: &str) -> (u32, u32) {
    match id {
        "onfoot" => (1040, 240),
        "flight" => (1360, 170),
        "mining" | "salvage" => (1300, 170),
        _ => DEFAULT_SIZE,
    }
}
const MIN_SIZE: (u32, u32) = (120, 60);
const DEFAULT_OFFSET: i32 = 40;

/// A window rectangle in physical pixels of the virtual desktop.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

/// Visual settings of a HUD, applied by the HUD page with CSS.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Style {
    pub scale: f64,
    pub opacity: f64,
    /// Draw the border, the background box and the title. Off by default: the overlay is just the widgets.
    pub frame: bool,
    /// Darkness of a borderless box behind the widgets when there is no frame: 0 (none) to 0.9.
    pub backdrop: f64,
}

impl Default for Style {
    fn default() -> Self {
        Self { scale: 1.0, opacity: 1.0, frame: false, backdrop: 0.0 }
    }
}

#[derive(Debug, Deserialize)]
pub struct OpenRequest {
    pub id: String,
    pub rect: Option<Rect>,
    pub scale: Option<f64>,
    pub opacity: Option<f64>,
    pub frame: Option<bool>,
    pub backdrop: Option<f64>,
}

#[derive(Debug, Serialize)]
pub struct HudInfo {
    pub id: &'static str,
    pub open: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HudState {
    pub scale: f64,
    pub opacity: f64,
    pub frame: bool,
    pub backdrop: f64,
    pub edit_mode: bool,
}

pub fn label(id: &str) -> String {
    format!("{LABEL_PREFIX}{id}")
}

pub fn id_from_label(label: &str) -> Option<&str> {
    label.strip_prefix(LABEL_PREFIX).filter(|id| HUD_IDS.contains(id))
}

pub fn is_valid_id(id: &str) -> bool {
    HUD_IDS.contains(&id)
}

/// Keeps scale and opacity in a range where a HUD stays usable (frame and backdrop stay off, callers set them).
/// `backdrop` is clamped to 0..0.9.
pub fn clamp_backdrop(value: f64) -> f64 {
    if value.is_finite() { value.clamp(0.0, 0.9) } else { 0.0 }
}

pub fn clamp_style(scale: f64, opacity: f64) -> Style {
    let fix = |value: f64, min: f64, max: f64, default: f64| {
        if value.is_finite() { value.clamp(min, max) } else { default }
    };
    Style { scale: fix(scale, 0.5, 3.0, 1.0), opacity: fix(opacity, 0.2, 1.0, 1.0), frame: false, backdrop: 0.0 }
}

fn contains_point(monitor: &Rect, x: i64, y: i64) -> bool {
    x >= i64::from(monitor.x)
        && x < i64::from(monitor.x) + i64::from(monitor.width)
        && y >= i64::from(monitor.y)
        && y < i64::from(monitor.y) + i64::from(monitor.height)
}

/// A window is visible enough if its centre lies on a monitor.
pub fn is_on_screen(rect: &Rect, monitors: &[Rect]) -> bool {
    let cx = i64::from(rect.x) + i64::from(rect.width) / 2;
    let cy = i64::from(rect.y) + i64::from(rect.height) / 2;
    monitors.iter().any(|monitor| contains_point(monitor, cx, cy))
}

/// Where a HUD opens when it has no (valid) saved position: the top left of the first monitor.
pub fn default_rect(monitors: &[Rect], id: &str) -> Rect {
    let size = default_size(id);
    let origin = monitors.first().map_or((0, 0), |m| (m.x, m.y));
    Rect {
        x: origin.0 + DEFAULT_OFFSET,
        y: origin.1 + DEFAULT_OFFSET,
        width: size.0,
        height: size.1,
    }
}

/// The saved rectangle if it is on a monitor, otherwise the default. Sizes are kept usable.
pub fn resolve_rect(saved: Option<Rect>, monitors: &[Rect], id: &str) -> Rect {
    match saved {
        Some(rect) if is_on_screen(&rect, monitors) => Rect {
            width: rect.width.max(MIN_SIZE.0),
            height: rect.height.max(MIN_SIZE.1),
            ..rect
        },
        _ => default_rect(monitors, id),
    }
}

/// Shared state: the style of each open HUD and the edit mode.
#[derive(Default)]
pub struct Huds {
    styles: Mutex<HashMap<String, Style>>,
    edit_mode: AtomicBool,
    shortcut: Mutex<Combo>,
}

fn monitor_rects(app: &AppHandle) -> Vec<Rect> {
    app.available_monitors()
        .unwrap_or_default()
        .iter()
        .map(|monitor| {
            let position = monitor.position();
            let size = monitor.size();
            Rect { x: position.x, y: position.y, width: size.width, height: size.height }
        })
        .collect()
}

fn hud_windows(app: &AppHandle) -> Vec<tauri::WebviewWindow> {
    app.webview_windows()
        .into_values()
        .filter(|window| id_from_label(window.label()).is_some())
        .collect()
}

fn apply_edit_mode(window: &tauri::WebviewWindow, enabled: bool) {
    // Click-through and not focusable while playing; interactive while editing.
    let _ = window.set_ignore_cursor_events(!enabled);
    let _ = window.set_focusable(enabled);
    let _ = window.set_resizable(enabled);
}

fn set_edit_mode(app: &AppHandle, huds: &Huds, enabled: bool) {
    huds.edit_mode.store(enabled, Ordering::Relaxed);
    for window in hud_windows(app) {
        apply_edit_mode(&window, enabled);
    }
    let _ = app.emit(EDIT_MODE_EVENT, serde_json::json!({ "enabled": enabled }));
}

#[tauri::command]
// async: creating a window from a synchronous command blocks the main thread on Windows
pub async fn open_hud(app: AppHandle, huds: State<'_, Huds>, request: OpenRequest) -> Result<Rect, String> {
    if !is_valid_id(&request.id) {
        return Err(format!("unknown HUD `{}`", request.id));
    }
    let label = label(&request.id);
    let style = Style { frame: request.frame.unwrap_or(false), backdrop: clamp_backdrop(request.backdrop.unwrap_or(0.0)), ..clamp_style(request.scale.unwrap_or(1.0), request.opacity.unwrap_or(1.0)) };
    huds.styles.lock().unwrap().insert(request.id.clone(), style);

    let rect = resolve_rect(request.rect, &monitor_rects(&app), &request.id);

    if let Some(window) = app.get_webview_window(&label) {
        // Already open: just move it to the requested place and refresh the style.
        let _ = window.set_position(PhysicalPosition::new(rect.x, rect.y));
        let _ = window.set_size(PhysicalSize::new(rect.width, rect.height));
    } else {
        let edit = huds.edit_mode.load(Ordering::Relaxed);
        let window = WebviewWindowBuilder::new(&app, &label, WebviewUrl::App("index.html".into()))
            .title(format!("HUD {}", request.id))
            .transparent(true)
            .decorations(false)
            .shadow(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .focused(false)
            .focusable(edit)
            .resizable(edit)
            .visible(false)
            .build()
            .map_err(|error| error.to_string())?;
        let _ = window.set_position(PhysicalPosition::new(rect.x, rect.y));
        let _ = window.set_size(PhysicalSize::new(rect.width, rect.height));
        apply_edit_mode(&window, edit);
        window.show().map_err(|error| error.to_string())?;
    }

    let _ = app.emit(STYLE_EVENT, serde_json::json!({ "id": request.id, "scale": style.scale, "opacity": style.opacity, "frame": style.frame, "backdrop": style.backdrop }));
    Ok(rect)
}

#[tauri::command]
pub fn close_hud(app: AppHandle, id: String) -> Result<(), String> {
    if !is_valid_id(&id) {
        return Err(format!("unknown HUD `{id}`"));
    }
    if let Some(window) = app.get_webview_window(&label(&id)) {
        window.close().map_err(|error| error.to_string())?;
    }
    Ok(())
}

/// A HUD page asks for a bigger window when its content does not fit (it never shrinks the window).
#[tauri::command]
pub fn resize_hud(app: AppHandle, id: String, width: u32, height: u32) -> Result<(), String> {
    if !is_valid_id(&id) {
        return Err(format!("unknown HUD `{id}`"));
    }
    if let Some(window) = app.get_webview_window(&label(&id)) {
        let (width, height) = clamp_window_size(width, height);
        window.set_size(PhysicalSize::new(width, height)).map_err(|error| error.to_string())?;
    }
    Ok(())
}

/// Keeps a requested window size in a range that makes sense for a HUD.
pub fn clamp_window_size(width: u32, height: u32) -> (u32, u32) {
    (width.clamp(100, 4000), height.clamp(60, 2000))
}

#[tauri::command]
pub fn list_huds(app: AppHandle) -> Vec<HudInfo> {
    HUD_IDS
        .iter()
        .map(|id| HudInfo { id, open: app.get_webview_window(&label(id)).is_some() })
        .collect()
}

#[tauri::command]
pub fn set_hud_edit_mode(app: AppHandle, huds: State<'_, Huds>, enabled: bool) {
    set_edit_mode(&app, &huds, enabled);
}

#[tauri::command]
pub fn set_hud_style(app: AppHandle, huds: State<'_, Huds>, id: String, scale: f64, opacity: f64, frame: Option<bool>, backdrop: Option<f64>) -> Result<(), String> {
    if !is_valid_id(&id) {
        return Err(format!("unknown HUD `{id}`"));
    }
    let style = Style { frame: frame.unwrap_or(false), backdrop: clamp_backdrop(backdrop.unwrap_or(0.0)), ..clamp_style(scale, opacity) };
    huds.styles.lock().unwrap().insert(id.clone(), style);
    let _ = app.emit(STYLE_EVENT, serde_json::json!({ "id": id, "scale": style.scale, "opacity": style.opacity, "frame": style.frame, "backdrop": style.backdrop }));
    Ok(())
}

/// What a HUD page needs when it starts.
#[tauri::command]
pub fn hud_state(huds: State<'_, Huds>, id: String) -> HudState {
    let style = huds.styles.lock().unwrap().get(&id).copied().unwrap_or_default();
    HudState { scale: style.scale, opacity: style.opacity, frame: style.frame, backdrop: style.backdrop, edit_mode: huds.edit_mode.load(Ordering::Relaxed) }
}

/// Reports moves and resizes of HUD windows (the frontend saves them) and closed windows.
pub fn handle_window_event(window: &tauri::Window, event: &WindowEvent) {
    let Some(id) = id_from_label(window.label()) else { return };
    match event {
        WindowEvent::Moved(_) | WindowEvent::Resized(_) => {
            let (Ok(position), Ok(size)) = (window.outer_position(), window.inner_size()) else { return };
            let rect = Rect { x: position.x, y: position.y, width: size.width, height: size.height };
            let _ = window.app_handle().emit(LAYOUT_EVENT, serde_json::json!({ "id": id, "rect": rect }));
        }
        WindowEvent::Destroyed => {
            if let Some(telemetry) = window.app_handle().try_state::<crate::telemetry::Telemetry>() {
                telemetry.unsubscribe(window.label());
            }
            let _ = window.app_handle().emit(CLOSED_EVENT, serde_json::json!({ "id": id }));
        }
        _ => {}
    }
}

/// A keyboard shortcut: modifiers plus one key (virtual-key code).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub struct Combo {
    pub ctrl: bool,
    pub alt: bool,
    pub shift: bool,
    pub vk: u16,
}

/// Parses `Ctrl+Alt+F9`, `Shift+K`, `F10` (case-insensitive). Letters and digits need a modifier.
pub fn parse_combo(text: &str) -> Result<Combo, String> {
    let mut combo = Combo::default();
    let mut key = None;
    for part in text.split('+').map(str::trim) {
        match part.to_ascii_lowercase().as_str() {
            "ctrl" | "control" => combo.ctrl = true,
            "alt" => combo.alt = true,
            "shift" => combo.shift = true,
            other => {
                if key.replace(key_code(other).ok_or_else(|| format!("unsupported key `{part}`"))?).is_some() {
                    return Err("only one key is allowed".into());
                }
            }
        }
    }
    combo.vk = key.ok_or("no key given")?;
    let is_function_key = (0x70..=0x87).contains(&combo.vk);
    if !is_function_key && !(combo.ctrl || combo.alt || combo.shift) {
        return Err("letters and digits need Ctrl, Alt or Shift".into());
    }
    Ok(combo)
}

fn key_code(name: &str) -> Option<u16> {
    let bytes = name.as_bytes();
    match bytes {
        [c @ b'a'..=b'z'] => Some(u16::from(c.to_ascii_uppercase())),
        [c @ b'0'..=b'9'] => Some(u16::from(*c)),
        [b'f', rest @ ..] => {
            let number: u16 = std::str::from_utf8(rest).ok()?.parse().ok()?;
            (1..=24).contains(&number).then(|| 0x70 + number - 1)
        }
        _ => None,
    }
}

fn is_down(vk: u16) -> bool {
    // The most significant bit is set while the key is held down
    unsafe { GetAsyncKeyState(i32::from(vk)) < 0 }
}

fn combo_down(combo: &Combo) -> bool {
    const CTRL: u16 = 0x11;
    const ALT: u16 = 0x12;
    const SHIFT: u16 = 0x10;
    combo.vk != 0
        && is_down(combo.vk)
        && is_down(CTRL) == combo.ctrl
        && is_down(ALT) == combo.alt
        && is_down(SHIFT) == combo.shift
}

/// Replaces the edit mode shortcut; the old one stays if the new one is invalid.
#[tauri::command]
pub fn set_edit_shortcut(huds: State<'_, Huds>, shortcut: String) -> Result<(), String> {
    *huds.shortcut.lock().unwrap() = parse_combo(&shortcut)?;
    Ok(())
}

/// Registers the state, commands and window event handler.
pub fn register(builder: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {
    builder.manage(Huds::default()).on_window_event(handle_window_event)
}

/// Starts watching the edit mode shortcut.
pub fn setup(app: &tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    *app.state::<Huds>().shortcut.lock().unwrap() = parse_combo(EDIT_SHORTCUT)?;
    let handle = app.handle().clone();
    std::thread::Builder::new().name("hud-shortcut".into()).spawn(move || {
        let mut was_down = false;
        loop {
            std::thread::sleep(std::time::Duration::from_millis(25));
            let huds = handle.state::<Huds>();
            let combo = *huds.shortcut.lock().unwrap();
            let down = combo_down(&combo);
            if down && !was_down {
                let enabled = !huds.edit_mode.load(Ordering::Relaxed);
                set_edit_mode(&handle, &huds, enabled);
            }
            was_down = down;
        }
    })?;
    Ok(())
}

#[cfg(test)]
mod tests;
