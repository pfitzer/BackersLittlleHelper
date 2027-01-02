use std::time::Duration;

use sc_telemetry_mock::{sample_frames, MockServer};
use tokio::sync::mpsc;

use super::*;

/// Collects everything the backend emits.
struct ChannelSink {
    statuses: mpsc::UnboundedSender<StatusPayload>,
    frames: mpsc::UnboundedSender<FramePayload>,
}

struct Receiving {
    statuses: mpsc::UnboundedReceiver<StatusPayload>,
    frames: mpsc::UnboundedReceiver<FramePayload>,
}

impl EventSink for ChannelSink {
    fn status(&self, payload: StatusPayload) {
        let _ = self.statuses.send(payload);
    }

    fn frame(&self, payload: FramePayload) {
        let _ = self.frames.send(payload);
    }
}

fn sink() -> (Arc<ChannelSink>, Receiving) {
    let (statuses_tx, statuses) = mpsc::unbounded_channel();
    let (frames_tx, frames) = mpsc::unbounded_channel();
    (
        Arc::new(ChannelSink { statuses: statuses_tx, frames: frames_tx }),
        Receiving { statuses, frames },
    )
}

const WAIT: Duration = Duration::from_secs(5);

async fn wait_for_state(receiving: &mut Receiving, state: &str) -> StatusPayload {
    loop {
        let payload = tokio::time::timeout(WAIT, receiving.statuses.recv())
            .await
            .unwrap_or_else(|_| panic!("timed out waiting for status `{state}`"))
            .expect("status channel open");
        if payload.state == state {
            return payload;
        }
    }
}

async fn mock(passphrase: &str) -> MockServer {
    MockServer::builder()
        .frames(sample_frames(500))
        .interval(Duration::from_millis(10))
        .passphrase(passphrase)
        .start()
        .await
}

#[test]
fn validate_addr_accepts_only_local_addresses() {
    assert_eq!(validate_addr("127.0.0.1:2942").as_deref(), Ok("127.0.0.1:2942"));
    assert_eq!(validate_addr(" localhost:3000 ").as_deref(), Ok("localhost:3000"));
    assert_eq!(validate_addr("[::1]:2942").as_deref(), Ok("[::1]:2942"));
    assert!(validate_addr("192.168.1.20:2942").is_err());
    assert!(validate_addr("example.com:2942").is_err());
    assert!(validate_addr("127.0.0.1").is_err());
    assert!(validate_addr("127.0.0.1:80").is_err());
    assert!(validate_addr("127.0.0.1:notaport").is_err());
}

#[test]
fn values_convert_to_json() {
    assert_eq!(value_to_json(Value::F32(1.5)), json!(1.5));
    assert_eq!(value_to_json(Value::F32(f32::NAN)), Json::Null);
    assert_eq!(value_to_json(Value::Bool(true)), json!(true));
    assert_eq!(value_to_json(Value::U32(7)), json!(7));
    assert_eq!(value_to_json(Value::Str("x")), json!("x"));
    assert_eq!(
        value_to_json(Value::Enum { ordinal: 2, name: Some("SCM") }),
        json!({ "ordinal": 2, "name": "SCM" })
    );
    assert_eq!(
        value_to_json(Value::Gauge { current: 1.0, max: 4.0 }),
        json!({ "current": 1.0, "max": 4.0 })
    );
    assert_eq!(
        value_to_json(Value::Availability { enabled: true, active: false }),
        json!({ "enabled": true, "active": false })
    );
}

#[test]
fn snapshot_returns_requested_fields_and_null_for_missing_data() {
    let frame = sample_frames(1).remove(0);
    let ids = vec!["heart_rate".to_owned(), "locomotion".to_owned(), "not_a_field".to_owned()];

    let payload = snapshot(&frame, &ids);

    assert_eq!(payload.fields.get("heart_rate"), Some(&json!(60.0)));
    assert_eq!(payload.fields.get("locomotion"), Some(&Json::Null));
    assert!(!payload.fields.contains_key("not_a_field"));
}

#[test]
fn status_maps_the_connection_states() {
    assert_eq!(StatusPayload::from(&ConnectionStatus::Connecting).state, "connecting");
    assert_eq!(StatusPayload::from(&ConnectionStatus::Connected).state, "connected");
    let rejected = StatusPayload::from(&ConnectionStatus::Unauthenticated);
    assert_eq!(rejected.state, "rejected");
    assert_eq!(rejected.last_error.as_deref(), Some(PASSPHRASE_HINT));
    let dropped = StatusPayload::from(&ConnectionStatus::Disconnected { last_error: Some("x".into()) });
    assert_eq!((dropped.state, dropped.last_error.as_deref()), ("disconnected", Some("x")));
}

#[test]
fn set_fields_validates_ids_and_keeps_the_detector_fields() {
    let telemetry = Telemetry::default();

    assert!(telemetry.set_fields(vec!["speed".into(), "nope".into()]).unwrap_err().contains("nope"));

    telemetry.set_fields(vec!["speed".into(), "locomotion".into()]).unwrap();
    let fields = telemetry.active_fields();
    assert_eq!(fields, vec!["locomotion", "operator_mode", "speed"]);
}

#[test]
fn frame_rate_is_clamped() {
    let telemetry = Telemetry::default();
    telemetry.set_frame_rate(0);
    assert_eq!(telemetry.shared.frame_hz.load(Ordering::Relaxed), 1);
    telemetry.set_frame_rate(1000);
    assert_eq!(telemetry.shared.frame_hz.load(Ordering::Relaxed), MAX_FRAME_HZ);
}

#[tokio::test]
async fn connects_to_the_mock_and_streams_requested_fields() {
    let mock = mock("mock-pass").await;
    let (sink, mut receiving) = sink();
    let telemetry = Telemetry::default();
    telemetry.set_fields(vec!["heart_rate".into()]).unwrap();

    telemetry.connect(sink, Some(mock.addr().to_string()), Some("mock-pass".into())).unwrap();

    wait_for_state(&mut receiving, "connected").await;
    assert_eq!(telemetry.status().state, "connected");
    let frame = tokio::time::timeout(WAIT, receiving.frames.recv()).await.unwrap().unwrap();
    assert!(frame.fields["heart_rate"].as_f64().unwrap() >= 60.0);
    assert_eq!(frame.fields["locomotion"], Json::Null);
    assert!(!frame.fields.contains_key("speed"));
}

#[tokio::test]
async fn throttles_frames_to_the_configured_rate() {
    let mock = mock("p").await;
    let (sink, mut receiving) = sink();
    let telemetry = Telemetry::default();
    telemetry.set_frame_rate(5);

    telemetry.connect(sink, Some(mock.addr().to_string()), Some("p".into())).unwrap();
    wait_for_state(&mut receiving, "connected").await;
    tokio::time::sleep(Duration::from_millis(1000)).await;
    telemetry.disconnect(&ChannelSink {
        statuses: mpsc::unbounded_channel().0,
        frames: mpsc::unbounded_channel().0,
    });

    let mut count = 0;
    while receiving.frames.try_recv().is_ok() {
        count += 1;
    }
    // The mock sends about 100 frames per second; at 5 Hz only a handful may arrive.
    assert!((1..=8).contains(&count), "got {count} frames in one second at 5 Hz");
}

#[tokio::test]
async fn a_wrong_passphrase_is_rejected_without_endless_retries() {
    let mock = mock("right").await;
    let (sink, mut receiving) = sink();
    let telemetry = Telemetry::default();

    telemetry.connect(sink, Some(mock.addr().to_string()), Some("wrong".into())).unwrap();

    let rejected = wait_for_state(&mut receiving, "rejected").await;
    assert_eq!(rejected.last_error.as_deref(), Some(PASSPHRASE_HINT));
    assert!(telemetry.shared.rejected.load(Ordering::Relaxed));

    let opens = mock.counters().stream_opens;
    tokio::time::sleep(Duration::from_millis(1500)).await;
    assert_eq!(mock.counters().stream_opens, opens, "the task kept dialling with a refused passphrase");
}

#[tokio::test]
async fn reconnecting_with_the_right_passphrase_works_after_a_rejection() {
    let mock = mock("right").await;
    let (sink, mut receiving) = sink();
    let telemetry = Telemetry::default();

    telemetry.connect(sink.clone(), Some(mock.addr().to_string()), Some("wrong".into())).unwrap();
    wait_for_state(&mut receiving, "rejected").await;

    telemetry.connect(sink, Some(mock.addr().to_string()), Some("right".into())).unwrap();
    wait_for_state(&mut receiving, "connected").await;
    assert!(!telemetry.shared.rejected.load(Ordering::Relaxed), "the flag must be consumed by the next connect");
}

#[tokio::test]
async fn disconnect_stops_the_stream_and_reports_it() {
    let mock = mock("p").await;
    let (sink, mut receiving) = sink();
    let telemetry = Telemetry::default();
    telemetry.connect(sink.clone(), Some(mock.addr().to_string()), Some("p".into())).unwrap();
    wait_for_state(&mut receiving, "connected").await;

    telemetry.disconnect(sink.as_ref());

    wait_for_state(&mut receiving, "disconnected").await;
    assert_eq!(telemetry.status().state, "disconnected");
    assert!(telemetry.connection.lock().unwrap().is_none());
}

#[tokio::test]
async fn only_one_connection_exists_at_a_time() {
    let mock = mock("p").await;
    let (sink, mut receiving) = sink();
    let telemetry = Telemetry::default();

    telemetry.connect(sink.clone(), Some(mock.addr().to_string()), Some("p".into())).unwrap();
    wait_for_state(&mut receiving, "connected").await;
    telemetry.connect(sink, Some(mock.addr().to_string()), Some("p".into())).unwrap();
    wait_for_state(&mut receiving, "connected").await;
    tokio::time::sleep(Duration::from_millis(300)).await;

    // The first stream was closed when the second connection replaced it.
    assert!(telemetry.connection.lock().unwrap().is_some());
    assert_eq!(mock.counters().stream_opens, 2);
}

#[tokio::test]
async fn connect_refuses_bad_input_before_touching_the_network() {
    let (sink, _receiving) = sink();
    let telemetry = Telemetry::default();

    assert!(telemetry.connect(sink.clone(), Some("10.0.0.5:2942".into()), None).is_err());
    assert!(telemetry.connect(sink, Some("127.0.0.1:2942".into()), Some("bäd".into())).is_err());
    assert!(telemetry.connection.lock().unwrap().is_none());
}

/// The SDK licence allows only actions the player starts deliberately. The app has no such
/// feature, so no code may call the SDK's action trigger (a doc or line comment may name it).
#[test]
fn the_backend_never_triggers_game_actions() {
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
    let mut files = vec![dir.join("telemetry.rs"), dir.join("hud.rs"), dir.join("main.rs")];
    for folder in ["telemetry", "hud"] {
        // A folder may not exist (the HUD module is optional)
        if let Ok(entries) = std::fs::read_dir(dir.join(folder)) {
            files.extend(entries.map(|entry| entry.unwrap().path()));
        }
    }
    for file in files.into_iter().filter(|f| f.extension().is_some_and(|e| e == "rs") && f.exists()) {
        if file.file_name().is_some_and(|name| name == "tests.rs") {
            continue;
        }
        let source = std::fs::read_to_string(&file).unwrap();
        for (number, line) in source.lines().enumerate() {
            let code = line.trim_start();
            let lower = code.to_ascii_lowercase();
            let is_comment = code.starts_with("//");
            assert!(
                is_comment || !(lower.contains("triggergameaction") || lower.contains("trigger_game_action")),
                "{}:{} calls the SDK action trigger, which the licence does not allow without a player-started action",
                file.display(),
                number + 1
            );
        }
    }
}

#[test]
fn windows_subscribe_independently_and_the_frame_has_the_union() {
    let telemetry = Telemetry::default();

    telemetry.subscribe("hud-flight", vec!["speed".into()]).unwrap();
    telemetry.subscribe("hud-onfoot", vec!["health".into(), "speed".into()]).unwrap();
    assert_eq!(telemetry.active_fields(), vec!["locomotion", "operator_mode", "health", "speed"]);

    telemetry.unsubscribe("hud-onfoot");
    assert_eq!(telemetry.active_fields(), vec!["locomotion", "operator_mode", "speed"]);

    telemetry.unsubscribe("hud-flight");
    assert_eq!(telemetry.active_fields(), vec!["locomotion", "operator_mode"]);
    assert!(telemetry.subscribe("hud-flight", vec!["nope".into()]).is_err());
}

#[test]
fn the_catalog_describes_labels_units_kinds_and_limits() {
    let catalog = field_catalog();
    let health = catalog.iter().find(|info| info.id == "health").unwrap();

    assert!(!health.label.is_empty());
    assert!(catalog.len() > 100);
    assert!(catalog.iter().any(|info| info.kind == "enum" && !info.states.is_empty()));
    assert!(catalog.iter().any(|info| info.low.iter().any(Option::is_some)));
}

#[test]
fn levels_follow_the_low_and_high_limits_of_the_catalog() {
    // body_temp: low 35.5 / 35 / 34 and high 38 / 39 / 40
    let def = field("body_temp").unwrap();

    assert_eq!(level(def, 36.6), None);
    assert_eq!(level(def, 35.5), Some("warning"));
    assert_eq!(level(def, 34.0), Some("critical"));
    assert_eq!(level(def, 38.5), Some("warning"));
    assert_eq!(level(def, 39.0), Some("danger"));
    assert_eq!(level(def, 41.0), Some("critical"));
}

#[test]
fn a_missing_field_shows_a_dash_and_no_level() {
    let payload = snapshot(&TelemetryStreamResponse::default(), &["health".to_owned(), "nope".to_owned()]);

    assert_eq!(payload.fields["health"], Json::Null);
    assert_eq!(payload.display["health"], Display { text: "—".into(), level: None, ratio: None });
    assert!(!payload.display.contains_key("nope"));
}

#[test]
fn the_payload_tells_the_game_session_state() {
    use sc_telemetry_proto::v1::GameFrame;

    assert_eq!(snapshot(&TelemetryStreamResponse::default(), &[]).game, None);

    let with_game = |state: i32, menu_open: bool| TelemetryStreamResponse {
        game: Some(GameFrame { state, menu_open, ..Default::default() }),
        ..Default::default()
    };
    let frame = with_game(GameState::InGame as i32, true);
    assert_eq!(snapshot(&frame, &[]).game, Some(GameInfo { state: "IN_GAME", menu_open: true }));

    let frame = with_game(GameState::FrontEnd as i32, false);
    assert_eq!(snapshot(&frame, &[]).game, Some(GameInfo { state: "FRONT_END", menu_open: false }));

    assert_eq!(snapshot(&with_game(99, false), &[]).game.unwrap().state, "UNSPECIFIED");
}

fn contract_frame(revision: u32, details: Option<sc_telemetry_proto::v1::ContractDetails>) -> TelemetryStreamResponse {
    use sc_telemetry_proto::v1::{ActorContract, ActorFrame, ActorState};
    TelemetryStreamResponse {
        actor: Some(ActorFrame {
            state: Some(ActorState { tracked_contract: Some(ActorContract { revision, details }), ..Default::default() }),
            ..Default::default()
        }),
        ..Default::default()
    }
}

fn details(title: &str) -> sc_telemetry_proto::v1::ContractDetails {
    use sc_telemetry_proto::v1::{ContractDetails, ContractObjective};
    ContractDetails {
        title: title.into(),
        giver_name: "Giver".into(),
        current_objective: Some(ContractObjective { text: "Deliver 3/5 boxes".into() }),
        objectives_completed: 1,
        objectives_total: 2,
        ends_at_unix_ms: Some(1_700_000_000_000),
        ..Default::default()
    }
}

#[test]
fn no_tracked_contract_gives_none() {
    let mut latch = ContractLatch::default();
    latch.absorb(&TelemetryStreamResponse::default());

    assert_eq!(contract_info(&latch), None);
}

#[test]
fn contract_details_are_kept_until_the_next_revision_brings_new_ones() {
    let mut latch = ContractLatch::default();

    latch.absorb(&contract_frame(1, Some(details("Courier"))));
    let info = contract_info(&latch).unwrap();
    assert_eq!((info.revision, info.pending, info.title.as_str()), (1, false, "Courier"));
    assert_eq!(info.objective.as_deref(), Some("Deliver 3/5 boxes"));
    assert_eq!((info.completed, info.total, info.ends_at_ms), (1, 2, Some(1_700_000_000_000)));

    // Later frames of the same revision carry no details: the text stays
    latch.absorb(&contract_frame(1, None));
    assert_eq!(contract_info(&latch).unwrap().title, "Courier");

    // A new revision was announced, the details follow later: keep the old text, mark it pending
    latch.absorb(&contract_frame(2, None));
    let pending = contract_info(&latch).unwrap();
    assert_eq!((pending.revision, pending.pending, pending.title.as_str()), (2, true, "Courier"));

    latch.absorb(&contract_frame(2, Some(details("Bounty"))));
    let fresh = contract_info(&latch).unwrap();
    assert_eq!((fresh.pending, fresh.title.as_str()), (false, "Bounty"));

    // Untracking clears it
    latch.absorb(&TelemetryStreamResponse::default());
    assert_eq!(contract_info(&latch), None);
}
