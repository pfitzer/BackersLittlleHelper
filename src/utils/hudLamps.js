/**
 * How a lamp looks for the raw value of a field:
 *  - annunciator enum (NOMINAL, OFF, MINOR_ON, MINOR_FLASHING, MAJOR_ON, MAJOR_FLASHING)
 *  - availability (`{enabled, active}`, the IFCS settings): on, idle (can be toggled, not in effect), off
 *  - bool: on or off
 * Anything else, and missing data, is `unknown` (dim, never an alarm).
 */
export function lampState(raw) {
  if (raw === true) return { state: 'on', flash: false }
  if (raw === false) return { state: 'off', flash: false }
  if (raw && typeof raw === 'object') {
    if ('active' in raw) {
      if (!raw.enabled) return { state: 'off', flash: false }
      return { state: raw.active ? 'on' : 'idle', flash: false }
    }
    const name = typeof raw.name === 'string' ? raw.name.replace(/^ANNUNCIATOR_STATE_/, '') : ''
    if (name === 'NOMINAL') return { state: 'ok', flash: false }
    if (name === 'OFF') return { state: 'off', flash: false }
    if (name.startsWith('MINOR')) return { state: 'minor', flash: name.endsWith('FLASHING') }
    if (name.startsWith('MAJOR')) return { state: 'major', flash: name.endsWith('FLASHING') }
  }
  return { state: 'unknown', flash: false }
}

/** True when an annunciator reports a major issue (used by the warning widget). */
export function isMajorAnnunciator(raw) {
  return lampState(raw).state === 'major'
}
