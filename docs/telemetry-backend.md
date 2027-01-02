# Telemetry backend

The HUD overlays (epic #250) are fed by the official Star Citizen telemetry service. The Rust
backend owns **one** connection and shares it with all windows. Windows only: the SDK crates are
`cfg(windows)` dependencies, other platforms build without the feature.

Code: `src-tauri/src/telemetry.rs` (tests in `src-tauri/src/telemetry/tests.rs`).

## Requirements

- Rust 1.88 or later
- The Protocol Buffers compiler `protoc` on the `PATH` (the SDK's build script compiles the
  `.proto` files). Windows: `winget install Google.Protobuf` or `choco install protoc`
- CI installs it with Chocolatey (`test.yml` job `rust`, `release.yml`)

## SDK version

The crates are git dependencies pinned to one tag, `sc-5.0.5` (game version 5.0.0, see the
SDK's `SDK_VERSION.md`). **All SDK crates must use the same tag.** For a new game version bump
the tag in `src-tauri/Cargo.toml` for `sc-telemetry-client`, `sc-telemetry-proto`,
`sc-field-catalog` and `sc-telemetry-mock`, then run `cargo test`.

Bump checklist (new game version):

1. Bump the tag for all four SDK crates in `src-tauri/Cargo.toml` (same tag everywhere).
2. Read the SDK's release notes, `SDK_VERSION.md` and the changes of `fields.toml` and the `.proto` files:
   new fields, renamed or removed ids, changed enum names (HUD layouts and `hudProfiles.js` use them).
3. Run `cargo test`, `cargo clippy --all-targets` and `npx vitest run`. The backend tests use the mock of
   the same tag. Fix layouts that name removed fields (`src/utils/hudLayouts.js`, fake data in
   `src/utils/telemetryMock.js`).
4. If the licence or notice text changed, update `licenses/starcitizen-sdk/` and `THIRD_PARTY_NOTICES.md`.
5. Try it with the game (`docs/telemetry-backend.md`, "Testing without the game", for the fake service).

A weekly workflow (`.github/workflows/sdk-update.yml`) compares the pinned tag with the newest `sc-*` tag
of the SDK and opens an issue when there is a newer one. It can also be started by hand.

## Events (backend -> frontend)

| Event | Payload | When |
|---|---|---|
| `telemetry://status` | `{ state, lastError }` | The connection state changes. `state` is `disconnected`, `connecting`, `connected`, `stale` or `rejected` (passphrase refused) |
| `telemetry://frame` | `{ sequence, fields }` | About 10 Hz (configurable, 1 to 30 Hz). `fields` holds only the requested field ids; `null` means the frame has no data for it (never zero) |

Field ids and their meaning come from the SDK's `sc-field-catalog` (for example `speed`, `alt`,
`master_mode`, `operator_mode`, `locomotion`, `health`). Values are numbers, booleans, strings,
`{ ordinal, name }` (enums), `{ current, max }` (gauges) or `{ enabled, active }`.

## Commands (frontend -> backend)

| Command | Purpose |
|---|---|
| `telemetry_connect(passphrase?, addr?)` | Connect (default `127.0.0.1:2942`). Replaces an existing connection. Only local addresses are accepted |
| `telemetry_disconnect()` | Stop the connection |
| `telemetry_status()` | Current status payload |
| `telemetry_set_fields(fields)` | Fields to include in each frame; unknown ids are refused. `locomotion` and `operator_mode` (profile detection) are always included |
| `telemetry_set_frame_rate(hz)` | Frames per second sent to the frontend (1 to 30) |

A refused passphrase sets `rejected` and the game task stops dialling. The next `telemetry_connect`
waits one second before its first call, so a regenerated passphrase does not cause a retry storm.

## Rules

- The backend only reads. It never calls `TriggerGameAction`; game actions must stay an explicit
  player decision (developer licence, #248).
- Telemetry is player data: the connection is local only and nothing is sent anywhere else.

## Testing without the game

`cargo test` runs the backend against the SDK's `sc-telemetry-mock` (frames, passphrase, throttling,
rejection, reconnect). The Telemetry Viewer from the SDK releases can be used to check the game side.

**Fake game service for development.** All HUDs can be developed and tried in the real app without the
game:

```text
npm run mock:telemetry                      # tour: on foot, flight, mining, salvage, 20 s each
npm run mock:telemetry -- --scenario flight # one scenario: onfoot, flight, mining, salvage
npm run mock:telemetry -- --capture my.capture   # replay a capture recorded from a live game
```

It prints an address (`127.0.0.1:<port>`) and the passphrase `mock`. Start the app (`npm run tauri dev`),
enter both in the Telemetry tab and connect. The tour also exercises the automatic profiles (#242). The
synthetic frames only carry what the HUDs show (vitals, operator mode, basic flight data, shield faces);
fields that are not in them show `—`. Windows only, like the backend. For HUDs in a browser without the
app use `http://localhost:<vite port>/#/hud/<id>` (fake data from `src/utils/telemetryMock.js`).

## Spike #238: status

| Question | Status |
|---|---|
| `protoc` + git dependency on `sc-*` tags build on Windows | Yes, locally (Rust 1.100, protoc 36.2). CI: verified by the `rust` job of `test.yml` |
| SDK tag for the current live game version | `sc-5.0.5` (game 5.0.0) |
| `127.0.0.1:2942` reachable from the app while the game runs, firewall prompt | Yes: connected to the running game (live frames in the Telemetry tab). Firewall behaviour was not recorded |
| Transparent, always-on-top, click-through overlay above the game (windowed/borderless), focus | Windowed mode tested by the maintainer: overlay window shows, click-through works, edit mode works in the game. Borderless not tested. Exclusive fullscreen cannot work |
| Global shortcut while the game has the focus | `RegisterHotKey` does **not** work (the game swallows it, any key combination). Polling with `GetAsyncKeyState` works, so that is what the app uses |
| Multi-monitor, mixed DPI, hot-plug | To test |
| Easy Anti-Cheat (separate window only, no injection) | To test with the game |
| Performance of several WebView2 overlays | To test |

## HUD window manager (#241)

`src-tauri/src/hud.rs` creates the overlay windows. A HUD is a window with the label `hud-<id>`
(transparent, no frame, always on top, not in the taskbar, not focusable). The frontend loads
the same `index.html`; `main.js` recognises the label (`src/utils/hudRoute.js`) and mounts
`HudShell.vue` on a transparent page instead of the app. In the browser dev server `#/hud/<id>`
shows a HUD.

- **Click-through** while playing (`set_ignore_cursor_events`); **edit mode** makes the windows
  interactive (drag the top bar, resize at the edges). Toggle it in the Telemetry tab or with the
  global shortcut (default `Ctrl+Shift+H`, changeable in the Telemetry tab; saved in `huds.json`). The key state is polled with `GetAsyncKeyState` every 25 ms, because Star Citizen swallows hotkeys registered with the system (`RegisterHotKey`) while it has the focus. The key still reaches the game, so pick a combination the game does not use.
- **Layout** (position and size in physical pixels, scale, opacity, open on start) is saved by the
  frontend in `huds.json` (`src/composables/useHuds.js`). Windows whose centre is on no monitor any
  more (unplugged monitor) reopen at the default place on the first monitor.
- **Commands:** `open_hud`, `close_hud`, `list_huds`, `set_hud_edit_mode`, `set_hud_style`,
  `hud_state`. **Events:** `hud://edit-mode`, `hud://style`, `hud://layout` (moved/resized),
  `hud://closed`.
- Only ids in `HUD_IDS` (`hud.rs`) can be opened. A new HUD needs an entry there and in
  `AVAILABLE_HUDS` (`useHuds.js`).

## HUD framework (#243)

A HUD is a list of widgets; the widgets are in `src/components/hud/` and work on what the backend
sends, so the text, unit, warning level and fill ratio are those of the SDK field catalog
(`sc-field-catalog`) and match the Telemetry Viewer.

- **Frames** (`telemetry://frame`) carry `fields` (raw values, `null` = no data) and `display`
  per field: `{ text, level, ratio }`. `text` is the catalog text with unit (`—` without data),
  `level` is `warning`, `danger`, `critical` or `null` (catalog limits `low` and `high`), `ratio`
  is 0..1 for gauges and ratios.
- **`telemetry_field_catalog`** returns label, long label, unit, kind, limits and enum states of
  every field.
- **Subscriptions:** each window calls `telemetry_subscribe(owner, fields)`; a frame contains the
  union over all windows (plus `locomotion` and `operator_mode`). `telemetry_unsubscribe(owner)`
  and closing a HUD window remove the subscription. `telemetry_set_fields` is the subscription
  of the app's own Telemetry tab.
- **Widgets:** `value`, `bar`, `warning`, `compass`, `chips`, `log`. Missing data shows `—`, an
  empty bar or no warning, never zero. No CIG artwork or logos; own styling in `hud/hud.css`.
- **Layout** (`src/utils/hudLayouts.js`): optional `hud-layouts.json` in the app data folder,
  per HUD id `{ "widgets": [{ "type": "bar", "field": "health" }, ...] }`. Unknown widget types
  and fields are dropped; without a usable entry the default layout is used. Scale and opacity
  are window settings and live in `huds.json`.
- **Development without the game:** in the browser dev server `#/hud/preview` shows the preview
  HUD with fake telemetry (`src/utils/telemetryMock.js`). In the Tauri app the backend mock
  (`sc-telemetry-mock`) is used by the Rust tests.
- **Adding a HUD** (#244 to #247): add its id to `HUD_IDS` (`hud.rs`) and `AVAILABLE_HUDS`
  (`useHuds.js`), a default layout to `DEFAULT_LAYOUTS` and the name to `hud.names` in `i18n.js`.

## Automatic HUD profiles (#242)

The frontend decides which HUDs are visible (`src/utils/hudProfiles.js`, `useHudProfiles.js`); the
backend only delivers the signals: `locomotion` and `operator_mode` from the field catalog and
`game` (`{ state, menuOpen }`, not in the catalog) in every frame.

| Signals | Profile |
|---|---|
| not connected, `game.state` not `IN_GAME`, pause menu open, no/unknown locomotion | none (all automatic HUDs hidden) |
| `ON_FOOT`, `EVA` | `foot` |
| `SEATED` + `MINING` | `mining` |
| `SEATED` + `SALVAGE` | `salvage` |
| `SEATED` + any other mode or none (flight, combat, turret, missile, scanning, quantum, refuel, inactive) | `flight` |

- **Hysteresis:** a new profile takes over after it was detected for the delay (default 1.5 s,
  0 to 5 s); going to "none" needs at most 1 s. A forced profile applies at once.
- **Mapping** profile -> HUD windows is editable (default: `foot` -> `onfoot`, `flight` -> `flight`,
  `mining` -> `mining`, `salvage` -> `salvage`); a HUD can be pinned to show in every profile.
  Settings are saved in `hud-auto.json`.
- Only HUDs that appear in a mapping or are pinned are managed; automatic mode only closes windows
  it opened itself, and does not save them as "open on start". HUDs opened by hand stay.
- **Harvesting** has no telemetry signal, so there is no profile for it (open question of the ticket).
- Real values of the game (names of the enum states, behaviour when changing seats or zoning)
  are not yet checked against a running game.

## Graphic widgets and the on-foot HUD (#247)

Own SVG graphics (no CIG artwork), all driven by the catalog text, level and ratio:

| Widget | Shows |
|---|---|
| `ring` | round gauge with the text in the middle |
| `body` | figure filled from the feet up by the ratio (health), coloured by warning level |
| `pulse` | heart line, one sweep per heartbeat (0.3 to 2 s), still without a heart rate |
| `thermo` | thermometer with the catalog `low`/`high` limits as coloured bands and a marker (optional `min`/`max`) |
| `contract` | tracked contract: title, giver, current objective, progress, time left |
| `row` | up to 4 widgets side by side |

`warning` has an `invert` option (warns when the value is `false`, used for "not breathable"; missing
data never warns).

**Contract:** frames carry `contract` (`revision`, `pending`, `title`, `giver`, `objective`,
`completed`, `total`, `endsAtMs`). The SDK latch keeps the details between frames (they are sent
once per revision) and independent of the frame throttle; `pending` means a newer revision was
announced and the text is still the previous one.

**HUDs are wide and low.** A layout has a `direction`: `horizontal` (widgets left to right, used by
all built-in HUDs) or `vertical`; a `column` widget stacks widgets inside a horizontal layout (up to 10,
may hold rows). The on-foot HUD opens as 1040 x 240, the other HUDs default to 640 x 230.

The on-foot HUD (`onfoot`) has five columns: status (figure, oxygen, heart), needs (air warning,
hunger, thirst), temperatures and radiation, position data, contract. EVA uses the same HUD: the catalog
has no suit oxygen or fuel field, so there is nothing extra to emphasise; the oxygen ring is
already prominent.

### Flight HUD (#244)

Layout `flight` (five columns, opens as 1360 x 170): identity and master mode, speed, altitude, radar
altitude, vertical speed, G; compass and gear/VTOL/landed chips; shield widget (four faces) and hull;
H2, quantum and boost reserves and the IFCS switches; quantum state, destination, ETA and distance, the
missile warning and the annunciator lamps.

New widgets: `lamps` (a lamp per field: annunciator enums NOMINAL/OFF/MINOR_*/MAJOR_*, availability
fields `{enabled, active}` and bools; `*_FLASHING` blinks) and `shield` (exactly four fields: front, back,
left, right). `warning` now also fires for an annunciator with a major issue.

Limits of the data: the telemetry only has one overall `hull` health ratio, the four shield faces and the
annunciators. There is no damage per component or per ship section, so the HUD cannot draw a damaged ship
part by part.

### Ship silhouette (#279)

Widget `silhouette` (flight, mining and salvage HUDs): a generic ship drawing filled from the stern by the
hull ratio, with the four shield faces as arcs around it. `fields` are exactly hull, front, back, left,
right, ship name and vehicle type. The drawings (`src/utils/shipSilhouettes.js`) are **our own generic shapes
per class** (fighter, heavy, cargo, industrial, explorer, ground, hover, boat, neutral); they do not trace a
particular ship and nothing comes from game files, models or other projects. The class comes from the
vehicle type of the telemetry (ground, hover, boat) and a small table of ship name keywords; unknown ships
get the neutral shape. The Wiki API is not used because it has no data for the current game version.
The telemetry has no damage per component, so only the overall hull and the shield faces are shown.
Outlines of single ships (traced from official images) are not built; see the discussion in #279.

### Mining and salvage HUDs (#245, #246)

Layouts `mining` and `salvage` (wide, open as 1300 x 170; shown by the automatic profiles for
`operator_mode` MINING and SALVAGE). **They only show what the telemetry schema has**: there are no rock
mass, composition, instability, laser, cargo or tractor-beam fields, and reading game memory or files is
not allowed by the SDK licence. Both HUDs therefore show the ship and the way home:

- Mining: ship and mode, location and system, speed, altitude; shields and hull; quantum and H2 fuel with
  quantum ETA and distance, balance; power lamps (plants, engines, weapons, coolers, shields, sensors,
  life support), annunciator lamps and a HIT warning; the tracked contract.
- Salvage: hull first, then shields; H2, boost and quantum fuel with the IFCS switches; the same lamps, a
  PROXIMITY warning (annunciator `ann_prox`) and the tracked contract.

Harvesting has no telemetry signal of its own (the operator modes are only FLIGHT, COMBAT, TURRET,
MISSILE, SCANNING, MINING, QUANTUM_NAVIGATION, REFUEL, SALVAGE, INACTIVE). REFUEL uses the flight
HUD. On-foot gathering uses the on-foot HUD. A separate harvesting HUD would be manual only and is not
planned. If CIG adds mining or salvage fields to a later SDK version the layouts can be extended.
