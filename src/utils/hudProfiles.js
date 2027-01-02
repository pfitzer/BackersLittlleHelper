/**
 * Automatic HUD profile detection.
 *
 * `detectProfile` is a pure function of the newest telemetry; `createProfileDetector` adds the
 * hysteresis so that short mode changes (switching seat, a loading hiccup) do not flicker. The
 * frontend decides because it also owns the window manager; the backend only delivers the signals
 * (`locomotion`, `operator_mode` and the game session state).
 */

export const PROFILES = ['foot', 'flight', 'mining', 'salvage']

/** Which HUD windows belong to a profile, until the player changes it. */
export const DEFAULT_MAPPING = {
  foot: ['onfoot'],
  flight: ['flight'],
  mining: ['mining'],
  salvage: ['salvage']
}

export const DEFAULT_DWELL_MS = 1500
export const HIDE_DWELL_MS = 1000

/**
 * What the profile depends on:
 *   connected     the telemetry connection is up
 *   game          `{ state, menuOpen }` of the frame, or null
 *   locomotion    `ON_FOOT`, `EVA`, `SEATED` (names from the SDK catalog) or null
 *   operatorMode  `FLIGHT`, `COMBAT`, `TURRET`, `MISSILE`, `SCANNING`, `MINING`,
 *                 `QUANTUM_NAVIGATION`, `REFUEL`, `SALVAGE`, `INACTIVE` or null
 *
 * Returns `foot`, `flight`, `mining`, `salvage`, or null when no HUD should show (not connected,
 * menu, loading, or not enough data).
 *
 * Seated modes other than mining and salvage (including turrets, missiles, scanning, quantum
 * travel and refuelling) use the flight profile: the player is in a vehicle and the flight HUD is
 * the closest one. The mapping from profile to HUD windows is editable, so a player can change
 * what each profile shows.
 *
 * "Harvesting" (plants, resources) has no telemetry signal, so there is no such profile.
 */
export function detectProfile({ connected, game, locomotion, operatorMode }) {
  if (!connected) return null
  if (!game || game.state !== 'IN_GAME' || game.menuOpen) return null

  switch (locomotion) {
    case 'ON_FOOT':
    case 'EVA':
      return 'foot'
    case 'SEATED':
      if (operatorMode === 'MINING') return 'mining'
      if (operatorMode === 'SALVAGE') return 'salvage'
      return 'flight'
    default:
      return null
  }
}

/** The detector input from a `telemetry://frame` payload and the connection state. */
export function signalFromFrame(frame, connected) {
  const name = field => {
    const value = frame?.fields?.[field]
    return value && typeof value === 'object' && typeof value.name === 'string' ? value.name : null
  }
  return {
    connected: !!connected,
    game: frame?.game ?? null,
    locomotion: name('locomotion'),
    operatorMode: name('operator_mode')
  }
}

/**
 * Keeps the profile stable: a new profile only takes over after it was detected without
 * interruption for `dwellMs`; going to "no HUD" only needs `hideMs`. `now` is in milliseconds and
 * comes from the caller, which keeps the detector testable.
 */
export function createProfileDetector({ dwellMs = DEFAULT_DWELL_MS, hideMs = HIDE_DWELL_MS } = {}) {
  let stable = null
  let candidate = null
  let since = 0

  return {
    get profile() {
      return stable
    },
    setDwell(ms) {
      dwellMs = Math.max(0, Number(ms) || 0)
      hideMs = Math.min(hideMs, dwellMs)
    },
    update(profile, now) {
      if (profile === stable) {
        candidate = stable
        return stable
      }
      if (profile !== candidate) {
        candidate = profile
        since = now
      }
      const needed = profile === null ? hideMs : dwellMs
      if (now - since >= needed) stable = candidate
      return stable
    },
    /** Takes a profile at once, for a profile the player forces. */
    force(profile, now) {
      stable = profile
      candidate = profile
      since = now
      return stable
    }
  }
}
