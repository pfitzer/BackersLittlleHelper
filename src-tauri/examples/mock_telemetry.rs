//! A fake Star Citizen telemetry service for developing the HUDs without the game.
//!
//! ```text
//! cargo run --manifest-path src-tauri/Cargo.toml --example mock_telemetry
//! cargo run --manifest-path src-tauri/Cargo.toml --example mock_telemetry -- --scenario flight
//! cargo run --manifest-path src-tauri/Cargo.toml --example mock_telemetry -- --capture my.capture
//! ```
//!
//! It prints the address and the passphrase (`mock`): enter them in the Telemetry tab of the app (or
//! start the app with `npm run tauri dev` and use "Connect"). Scenarios: `tour` (default, cycles through
//! on-foot, flight, mining and salvage every 20 seconds, which also exercises the automatic profiles),
//! `onfoot`, `flight`, `mining`, `salvage`. `--capture FILE` replays a capture recorded from a live game
//! instead (a varint-length-delimited `TelemetryStreamResponse` file, see the SDK's `sc-telemetry-mock`).
//!
//! The synthetic frames only carry what the HUDs show; they are not a model of the game.

#[cfg(not(windows))]
fn main() {
    eprintln!("The telemetry backend is Windows only.");
}

#[cfg(windows)]
fn main() {
    windows::run();
}

#[cfg(windows)]
mod windows {
    use std::time::Duration;

    use sc_telemetry_mock::MockServer;
    use sc_telemetry_proto::v1::{
        ActorFrame, ActorLocomotionState, ActorOperatorMode, ActorState, ActorVitals, FrameHeader, GameFrame,
        GameState, Gauge, TelemetryStreamResponse, VehicleFlight, VehicleFlightInstruments, VehicleFrame,
        VehicleShields, VehicleState,
    };

    const PASSPHRASE: &str = "mock";
    const SCENARIO_SECONDS: u64 = 20;
    const FRAME_INTERVAL_MS: u64 = 100;
    const MINUTES: u64 = 10;

    #[derive(Clone, Copy, Debug, PartialEq, Eq)]
    enum Scenario {
        OnFoot,
        Flight,
        Mining,
        Salvage,
    }

    const TOUR: [Scenario; 4] = [Scenario::OnFoot, Scenario::Flight, Scenario::Mining, Scenario::Salvage];

    fn parse_scenario(name: &str) -> Option<Vec<Scenario>> {
        match name {
            "tour" => Some(TOUR.to_vec()),
            "onfoot" => Some(vec![Scenario::OnFoot]),
            "flight" => Some(vec![Scenario::Flight]),
            "mining" => Some(vec![Scenario::Mining]),
            "salvage" => Some(vec![Scenario::Salvage]),
            _ => None,
        }
    }

    fn wave(seconds: f64, period: f64, low: f64, high: f64) -> f32 {
        (low + (high - low) * (1.0 + (seconds * std::f64::consts::TAU / period).sin()) / 2.0) as f32
    }

    fn gauge(current: f32, max: f32) -> Option<Gauge> {
        Some(Gauge { current, max })
    }

    /// The frame a game in `scenario` might send `seconds` after the start.
    fn frame(sequence: u64, seconds: f64, scenario: Scenario) -> TelemetryStreamResponse {
        let on_foot = scenario == Scenario::OnFoot;
        let mode = match scenario {
            Scenario::Mining => ActorOperatorMode::Mining,
            Scenario::Salvage => ActorOperatorMode::Salvage,
            _ => ActorOperatorMode::Flight,
        };
        let locomotion = if on_foot { ActorLocomotionState::OnFoot } else { ActorLocomotionState::Seated };

        let vitals = ActorVitals {
            health: gauge(wave(seconds, 40.0, 40.0, 100.0), 100.0),
            oxygen: gauge(wave(seconds, 30.0, 0.15, 1.0), 1.0),
            hunger: gauge(wave(seconds, 90.0, 40.0, 100.0), 100.0),
            thirst: gauge(wave(seconds, 70.0, 30.0, 100.0), 100.0),
            body_temperature: gauge(wave(seconds, 50.0, 35.0, 38.5), 42.0),
            heart_rate: wave(seconds, 20.0, 62.0, 140.0),
            gravity: if on_foot { 0.38 } else { 0.0 },
            pressure: 1013.0,
            ..ActorVitals::default()
        };
        let actor = ActorFrame {
            vitals: Some(vitals),
            state: Some(ActorState {
                locomotion: locomotion as i32,
                operator_mode: if on_foot { None } else { Some(mode as i32) },
                uec_balance: 123_456,
                crime_stat: ((seconds / 15.0) as u32) % 3,
                player_name: "MockPilot".into(),
                ..ActorState::default()
            }),
            ..ActorFrame::default()
        };

        let vehicle = (!on_foot).then(|| VehicleFrame {
            state: Some(VehicleState {
                name: "Aurora MR".into(),
                health: Some(wave(seconds, 120.0, 0.5, 1.0)),
                shields: Some(VehicleShields {
                    level: wave(seconds, 30.0, 0.3, 1.0),
                    faces: vec![
                        wave(seconds, 30.0, 0.2, 1.0),
                        wave(seconds, 37.0, 0.4, 1.0),
                        wave(seconds, 23.0, 0.1, 1.0),
                        wave(seconds, 41.0, 0.6, 1.0),
                    ],
                }),
                flight: Some(VehicleFlight {
                    instruments: Some(VehicleFlightInstruments {
                        speed: wave(seconds, 20.0, 40.0, 220.0),
                        hydrogen_fuel: wave(seconds, 120.0, 0.15, 1.0),
                        quantum_fuel: Some(wave(seconds, 200.0, 0.4, 1.0)),
                        g_meter: gauge(wave(seconds, 8.0, 0.6, 1.6), 9.0),
                        altitude: Some(wave(seconds, 40.0, 500.0, 4000.0)),
                        radar_altitude: wave(seconds, 40.0, 400.0, 3900.0),
                        heading: ((seconds * 20.0) % 360.0) as f32,
                        ..VehicleFlightInstruments::default()
                    }),
                    ..VehicleFlight::default()
                }),
                ..VehicleState::default()
            }),
        });

        TelemetryStreamResponse {
            header: Some(FrameHeader { sequence, game_time_unix_ms: (seconds * 1000.0) as i64 }),
            actor: Some(actor),
            vehicle,
            game: Some(GameFrame { state: GameState::InGame as i32, menu_open: false, ..GameFrame::default() }),
            ..TelemetryStreamResponse::default()
        }
    }

    /// `MINUTES` of frames; the scenarios follow each other every `SCENARIO_SECONDS`.
    fn frames(scenarios: &[Scenario]) -> Vec<TelemetryStreamResponse> {
        let count = MINUTES * 60 * 1000 / FRAME_INTERVAL_MS;
        (0..count)
            .map(|index| {
                let seconds = (index * FRAME_INTERVAL_MS) as f64 / 1000.0;
                let slot = (index * FRAME_INTERVAL_MS / 1000 / SCENARIO_SECONDS) as usize % scenarios.len();
                frame(index, seconds, scenarios[slot])
            })
            .collect()
    }

    pub fn run() {
        let mut scenarios = TOUR.to_vec();
        let mut capture = None;
        let mut args = std::env::args().skip(1);
        while let Some(arg) = args.next() {
            match (arg.as_str(), args.next()) {
                ("--scenario", Some(name)) => match parse_scenario(&name) {
                    Some(list) => scenarios = list,
                    None => return eprintln!("unknown scenario `{name}` (tour, onfoot, flight, mining, salvage)"),
                },
                ("--capture", Some(path)) => capture = Some(path),
                _ => return eprintln!("usage: mock_telemetry [--scenario NAME] [--capture FILE]"),
            }
        }

        let runtime = tokio::runtime::Runtime::new().expect("create the async runtime");
        runtime.block_on(async {
            let builder = MockServer::builder()
                .passphrase(PASSPHRASE)
                .interval(Duration::from_millis(FRAME_INTERVAL_MS))
                .freeze();
            let builder = match &capture {
                Some(path) => builder.replay_file(path),
                None => builder.frames(frames(&scenarios)),
            };
            let server = builder.start().await;
            println!("Mock telemetry service on {} (passphrase: {PASSPHRASE})", server.addr());
            println!("Enter this address and passphrase in the Telemetry tab. Press Ctrl+C to stop.");
            let _ = tokio::signal::ctrl_c().await;
            server.shutdown().await;
        });
    }
}
