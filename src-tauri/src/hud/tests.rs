use super::*;

fn monitor(x: i32, y: i32, width: u32, height: u32) -> Rect {
    Rect { x, y, width, height }
}

fn two_monitors() -> Vec<Rect> {
    // A 1080p monitor on the left of a 4K monitor; the left one is negative in x.
    vec![monitor(0, 0, 3840, 2160), monitor(-1920, 0, 1920, 1080)]
}

#[test]
fn only_known_huds_are_valid() {
    assert!(is_valid_id("preview"));
    assert!(is_valid_id("flight"));
    assert!(!is_valid_id("main"));
    assert!(!is_valid_id("../evil"));
    assert!(!is_valid_id(""));
}

#[test]
fn labels_round_trip_and_reject_other_windows() {
    assert_eq!(label("flight"), "hud-flight");
    assert_eq!(id_from_label("hud-flight"), Some("flight"));
    assert_eq!(id_from_label("hud-unknown"), None);
    assert_eq!(id_from_label("main"), None);
}

#[test]
fn style_is_clamped_and_non_finite_values_fall_back() {
    assert_eq!(clamp_style(10.0, 0.0), Style { scale: 3.0, opacity: 0.2, frame: false, backdrop: 0.0 });
    assert_eq!(clamp_style(0.0, 5.0), Style { scale: 0.5, opacity: 1.0, frame: false, backdrop: 0.0 });
    assert_eq!(clamp_style(f64::NAN, f64::INFINITY), Style { scale: 1.0, opacity: 1.0, frame: false, backdrop: 0.0 });
    assert_eq!(clamp_style(1.5, 0.7), Style { scale: 1.5, opacity: 0.7, frame: false, backdrop: 0.0 });
    assert_eq!(clamp_backdrop(5.0), 0.9);
    assert_eq!(clamp_backdrop(-1.0), 0.0);
    assert_eq!(clamp_backdrop(f64::NAN), 0.0);
    assert_eq!(clamp_backdrop(0.5), 0.5);
}

#[test]
fn a_window_centre_on_any_monitor_counts_as_visible() {
    let monitors = two_monitors();

    assert!(is_on_screen(&monitor(100, 100, 400, 200), &monitors));
    assert!(is_on_screen(&monitor(-1500, 200, 400, 200), &monitors), "on the left monitor");
    // Partly off the right edge, but the centre (x = 3800) is still on the monitor
    assert!(is_on_screen(&monitor(3600, 100, 400, 200), &monitors));
    // Centre (x = 3900) is beyond the right edge
    assert!(!is_on_screen(&monitor(3700, 100, 400, 200), &monitors));
}

#[test]
fn a_window_on_an_unplugged_monitor_is_off_screen() {
    let only_primary = vec![monitor(0, 0, 3840, 2160)];

    assert!(!is_on_screen(&monitor(-1500, 200, 400, 200), &only_primary));
    assert!(!is_on_screen(&monitor(5000, 100, 400, 200), &only_primary));
    assert!(!is_on_screen(&monitor(0, 0, 400, 200), &[]));
}

#[test]
fn resolve_keeps_a_visible_rect_and_fixes_tiny_sizes() {
    let monitors = two_monitors();

    assert_eq!(resolve_rect(Some(monitor(100, 100, 500, 300)), &monitors, "preview"), monitor(100, 100, 500, 300));
    assert_eq!(resolve_rect(Some(monitor(100, 100, 10, 10)), &monitors, "preview"), monitor(100, 100, MIN_SIZE.0, MIN_SIZE.1));
}

#[test]
fn resolve_falls_back_to_the_default_for_missing_or_off_screen_rects() {
    let monitors = vec![monitor(0, 0, 1920, 1080)];
    let expected = Rect { x: DEFAULT_OFFSET, y: DEFAULT_OFFSET, width: DEFAULT_SIZE.0, height: DEFAULT_SIZE.1 };

    assert_eq!(resolve_rect(None, &monitors, "preview"), expected);
    assert_eq!(resolve_rect(Some(monitor(-5000, 0, 400, 200)), &monitors, "preview"), expected);
}

#[test]
fn default_position_follows_the_first_monitor_and_survives_no_monitor() {
    assert_eq!(default_rect(&[monitor(-1920, 0, 1920, 1080)], "preview").x, -1920 + DEFAULT_OFFSET);
    assert_eq!(default_rect(&[], "preview").x, DEFAULT_OFFSET);
}

#[test]
fn shortcuts_built_by_the_frontend_parse() {
    let combo = parse_combo("Ctrl+Alt+F9").unwrap();
    assert_eq!(combo, Combo { ctrl: true, alt: true, shift: false, vk: 0x78 });
    assert_eq!(parse_combo(EDIT_SHORTCUT).unwrap(), Combo { ctrl: true, alt: false, shift: true, vk: 0x48 });
    assert_eq!(parse_combo("alt+shift+7").unwrap().vk, 0x37);
    assert_eq!(parse_combo("F10").unwrap().vk, 0x79);
}

#[test]
fn invalid_shortcuts_are_refused() {
    assert!(parse_combo("H").is_err(), "a letter alone would trigger while typing");
    assert!(parse_combo("Ctrl+").is_err());
    assert!(parse_combo("Ctrl+Shift").is_err());
    assert!(parse_combo("Ctrl+H+K").is_err());
    assert!(parse_combo("Ctrl+F25").is_err());
    assert!(parse_combo("Ctrl+Enter").is_err());
}

#[test]
fn huds_open_wide_and_low() {
    let monitors = vec![monitor(0, 0, 1920, 1080)];

    for id in HUD_IDS {
        let rect = default_rect(&monitors, id);
        assert!(rect.width > rect.height * 2, "{id} is not wide and low: {}x{}", rect.width, rect.height);
    }
    assert_eq!(default_size("unknown"), DEFAULT_SIZE);
}

#[test]
fn requested_window_sizes_stay_in_a_sensible_range() {
    assert_eq!(clamp_window_size(0, 0), (100, 60));
    assert_eq!(clamp_window_size(99_999, 99_999), (4000, 2000));
    assert_eq!(clamp_window_size(1040, 240), (1040, 240));
}
