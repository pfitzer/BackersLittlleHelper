/**
 * Fake telemetry for developing the HUDs without the game (browser dev server, `#/hud/<id>`).
 * It mimics the shape of the backend: a field catalog and frames with `fields`, `display` and the
 * tracked `contract`. Limits are those of the SDK catalog.
 */

const NONE = [null, null, null]
const info = (id, label, longLabel, unit, kind, low = NONE, high = NONE, states = []) => ({ id, label, longLabel, unit, kind, low, high, states })

export const MOCK_CATALOG = [
  info('locomotion', 'LOCO', 'Locomotion', null, 'enum', NONE, NONE, ['ON_FOOT', 'EVA', 'SEATED']),
  info('operator_mode', 'MODE', 'Operator mode', null, 'enum', NONE, NONE, ['FLIGHT', 'MINING']),
  info('veh_name', 'SHIP', 'Vehicle', null, 'enum'),
  info('speed', 'SPEED', 'Speed', 'm/s', 'scalar'),
  info('alt', 'ALT', 'Altitude', 'm', 'scalar'),
  info('heading', 'HDG', 'Heading', '°', 'scalar'),
  info('health', 'HEALTH', 'Health', null, 'gauge', [50, 25, 10]),
  info('hull', 'HULL', 'Hull', '%', 'ratio', [50, 25, 10]),
  info('ann_misl', 'MISSILE', 'Missile warning', null, 'bool'),
  info('qt_state', 'QT', 'Quantum state', null, 'enum', NONE, NONE, ['IDLE', 'SPOOLING', 'JUMPING']),
  info('oxygen', 'OXYGEN', 'Blood Oxygen', '%', 'gauge', [50, 25, 10]),
  info('hunger', 'HUNGER', 'Hunger', null, 'gauge'),
  info('thirst', 'THIRST', 'Thirst', null, 'gauge'),
  info('body_temp', 'BODY T', 'Body temperature', '°', 'gauge', [35.5, 35, 34], [38, 39, 40]),
  info('heart_rate', 'HEART', 'Heart rate', 'BPM', 'scalar'),
  info('ext_temp', 'EXT T', 'External temperature', '°C', 'scalar', [-20, null, null], [40, null, null]),
  info('ambient_radiation', 'RAD', 'Radiation', null, 'scalar', NONE, [0.3, 0.7, 1.5]),
  info('breathable', 'AIR', 'Breathable', null, 'bool'),
  info('gravity', 'GRAV', 'Gravity', 'G', 'scalar'),
  info('pressure', 'PRESS', 'Pressure', 'hPa', 'scalar'),
  info('location', 'LOC', 'Location', null, 'enum'),
  info('jurisdiction', 'LAW', 'Jurisdiction', null, 'enum'),
  info('crime_stat', 'CRIME', 'CrimeStat', null, 'count'),
  info('uec', 'aUEC', 'Balance', 'aUEC', 'count')
]

const BY_ID = Object.fromEntries(MOCK_CATALOG.map(entry => [entry.id, entry]))

const levelOf = (entry, number) => {
  const pick = (limits, passed) => limits.reduce((worst, limit, index) => (limit !== null && passed(number, limit) ? index : worst), -1)
  const index = Math.max(pick(entry.low, (n, l) => n <= l), pick(entry.high, (n, l) => n >= l))
  return index < 0 ? null : ['warning', 'danger', 'critical'][index]
}

const QT_STATES = ['IDLE', 'IDLE', 'SPOOLING', 'JUMPING']
const wave = (seconds, period, low, high) => low + ((high - low) * (1 + Math.sin((seconds * 2 * Math.PI) / period))) / 2
const gauge = (current, max = 100) => ({ current, max })

/** The values a game might send at `seconds` after start, in the shapes the backend uses. */
function mockValues(seconds) {
  return {
    locomotion: { ordinal: 1, name: 'ON_FOOT' },
    operator_mode: { ordinal: 1, name: 'FLIGHT' },
    veh_name: 'Aurora MR',
    speed: 120 + 80 * Math.sin(seconds / 3),
    alt: 2500 + 400 * Math.sin(seconds / 7),
    heading: (seconds * 20) % 360,
    health: gauge(Math.max(0, 100 - ((seconds * 4) % 110))),
    hull: 100 - ((seconds * 2) % 100),
    ann_misl: Math.floor(seconds / 5) % 4 === 3,
    qt_state: { ordinal: 0, name: QT_STATES[Math.floor(seconds / 4) % QT_STATES.length] },
    oxygen: gauge(wave(seconds, 40, 0.12, 1), 1),
    hunger: gauge(wave(seconds, 90, 35, 100)),
    thirst: gauge(wave(seconds, 70, 20, 100)),
    body_temp: gauge(wave(seconds, 50, 34.2, 39.5), 42),
    heart_rate: wave(seconds, 20, 62, 140),
    ext_temp: wave(seconds, 60, -30, 50),
    ambient_radiation: wave(seconds, 45, 0, 1.2),
    breathable: Math.floor(seconds / 10) % 3 !== 2,
    gravity: 0.38,
    pressure: 1013,
    location: { ordinal: 1, name: 'Lorville' },
    jurisdiction: { ordinal: 1, name: 'United Empire of Earth' },
    crime_stat: Math.floor(seconds / 15) % 3,
    uec: 123456
  }
}

/** The number that is checked against the limits, in the units shown. */
function shownNumber(id, value) {
  if (typeof value === 'number') return value
  if (value && typeof value === 'object' && 'current' in value) return id === 'oxygen' ? value.current * 100 : value.current
  return null
}

function format(entry, value) {
  const number = shownNumber(entry.id, value)
  if (number !== null) {
    const digits = entry.kind === 'count' ? 0 : ['ratio', 'gauge'].includes(entry.kind) && entry.unit === '%' ? 0 : 1
    const text = entry.kind === 'count' ? number.toLocaleString('en-US') : number.toFixed(digits)
    return `${text}${entry.unit ? ` ${entry.unit}` : ''}`
  }
  if (typeof value === 'boolean') return value ? 'ON' : 'OFF'
  return typeof value === 'object' ? value.name : String(value)
}

function ratioOf(entry, value) {
  if (value && typeof value === 'object' && 'current' in value) return Math.min(Math.max(value.current / value.max, 0), 1)
  if (entry.kind === 'ratio') return Math.min(Math.max(value / 100, 0), 1)
  return null
}

const CONTRACT_OBJECTIVES = ['Collect 3 packages', 'Deliver packages to Area18', 'Return to the client']

/** The tracked contract of the fake game: it progresses over time. */
function mockContract(seconds, now) {
  const completed = Math.min(Math.floor(seconds / 20), 2)
  return {
    revision: 1 + completed,
    pending: false,
    title: 'Courier Run',
    giver: 'Covalex Shipping',
    objective: CONTRACT_OBJECTIVES[completed],
    completed,
    total: 3,
    endsAtMs: now + 20 * 60 * 1000 - seconds * 1000
  }
}

/** The frame a running game might send at `seconds` after start. Pure, so it is testable. */
export function mockFrame(seconds, fieldIds, now = 0) {
  const values = mockValues(seconds)
  const fields = {}
  const display = {}
  for (const id of fieldIds) {
    const entry = BY_ID[id]
    if (!entry || !(id in values)) continue
    const value = values[id]
    fields[id] = value
    const number = shownNumber(id, value)
    display[id] = {
      text: format(entry, value),
      level: number !== null ? levelOf(entry, number) : null,
      ratio: ratioOf(entry, value)
    }
  }
  return {
    sequence: Math.floor(seconds * 10),
    fields,
    display,
    game: { state: 'IN_GAME', menuOpen: false },
    contract: mockContract(seconds, now)
  }
}
