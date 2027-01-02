/**
 * Fake telemetry for developing the HUDs without the game (browser dev server, `#/hud/<id>`).
 * It mimics the shape of the backend: a field catalog and frames with `fields` and `display`.
 */

export const MOCK_CATALOG = [
  { id: 'locomotion', label: 'LOCO', longLabel: 'Locomotion', unit: null, kind: 'enum', low: [null, null, null], high: [null, null, null], states: ['ON_FOOT', 'IN_VEHICLE'] },
  { id: 'operator_mode', label: 'MODE', longLabel: 'Operator mode', unit: null, kind: 'enum', low: [null, null, null], high: [null, null, null], states: ['PILOT', 'GUNNER'] },
  { id: 'veh_name', label: 'SHIP', longLabel: 'Vehicle', unit: null, kind: 'enum', low: [null, null, null], high: [null, null, null], states: [] },
  { id: 'speed', label: 'SPEED', longLabel: 'Speed', unit: 'm/s', kind: 'scalar', low: [null, null, null], high: [null, null, null], states: [] },
  { id: 'alt', label: 'ALT', longLabel: 'Altitude', unit: 'm', kind: 'scalar', low: [null, null, null], high: [null, null, null], states: [] },
  { id: 'heading', label: 'HDG', longLabel: 'Heading', unit: '°', kind: 'scalar', low: [null, null, null], high: [null, null, null], states: [] },
  { id: 'health', label: 'HEALTH', longLabel: 'Health', unit: '%', kind: 'ratio', low: [50, 20, null], high: [null, null, null], states: [] },
  { id: 'hull', label: 'HULL', longLabel: 'Hull', unit: '%', kind: 'ratio', low: [50, 25, 10], high: [null, null, null], states: [] },
  { id: 'ann_misl', label: 'MISSILE', longLabel: 'Missile warning', unit: null, kind: 'bool', low: [null, null, null], high: [null, null, null], states: [] },
  { id: 'qt_state', label: 'QT', longLabel: 'Quantum state', unit: null, kind: 'enum', low: [null, null, null], high: [null, null, null], states: ['IDLE', 'SPOOLING', 'JUMPING'] }
]

const level = (info, number) => {
  const pick = (limits, passed) => limits.reduce((worst, limit, index) => (limit !== null && passed(number, limit) ? index : worst), -1)
  const index = Math.max(pick(info.low, (n, l) => n <= l), pick(info.high, (n, l) => n >= l))
  return index < 0 ? null : ['warning', 'danger', 'critical'][index]
}

const QT_STATES = ['IDLE', 'IDLE', 'SPOOLING', 'JUMPING']

/** The frame a running game might send at `seconds` after start. Pure, so it is testable. */
export function mockFrame(seconds, fieldIds) {
  const health = Math.max(0, 100 - ((seconds * 4) % 110))
  const values = {
    locomotion: { ordinal: 1, name: 'IN_VEHICLE' },
    operator_mode: { ordinal: 1, name: 'PILOT' },
    veh_name: 'Aurora MR',
    speed: 120 + 80 * Math.sin(seconds / 3),
    alt: 2500 + 400 * Math.sin(seconds / 7),
    heading: (seconds * 20) % 360,
    health,
    hull: 100 - ((seconds * 2) % 100),
    ann_misl: Math.floor(seconds / 5) % 4 === 3,
    qt_state: { ordinal: 0, name: QT_STATES[Math.floor(seconds / 4) % QT_STATES.length] }
  }
  const fields = {}
  const display = {}
  for (const id of fieldIds) {
    const info = MOCK_CATALOG.find(entry => entry.id === id)
    if (!info || !(id in values)) continue
    const value = values[id]
    fields[id] = value
    let text
    if (typeof value === 'number') text = `${value.toFixed(info.kind === 'ratio' ? 0 : 1)}${info.unit ? ` ${info.unit}` : ''}`
    else if (typeof value === 'boolean') text = value ? 'ON' : 'OFF'
    else text = typeof value === 'object' ? value.name : String(value)
    display[id] = {
      text,
      level: typeof value === 'number' ? level(info, value) : null,
      ratio: info.kind === 'ratio' ? Math.min(Math.max(value / 100, 0), 1) : null
    }
  }
  return { sequence: Math.floor(seconds * 10), fields, display }
}
