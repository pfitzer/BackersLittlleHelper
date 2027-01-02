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
  info('veh_type', 'TYPE', 'Vehicle Type', null, 'enum', NONE, NONE, ['SPACESHIP', 'GROUND']),
  info('veh_name', 'SHIP', 'Vehicle', null, 'enum'),
  info('speed', 'SPEED', 'Speed', 'km/h', 'scalar'),
  info('radar_alt', 'R-ALT', 'Radar altitude', 'm', 'scalar'),
  info('vsi', 'VSI', 'Vertical Speed', 'm/s', 'scalar'),
  info('g_current', 'G', 'G-Force', 'G', 'scalar'),
  info('h2_fuel', 'H2 FUEL', 'Hydrogen Fuel', '%', 'ratio', [50, 20, null]),
  info('qt_fuel', 'Q FUEL', 'Quantum Fuel', '%', 'ratio', [50, 20, null]),
  info('boost_reserves', 'BOOST', 'Boost Reserves', null, 'ratio'),
  info('shield_front', 'SHLD F', 'Front Shield', '%', 'ratio'),
  info('shield_back', 'SHLD B', 'Back Shield', '%', 'ratio'),
  info('shield_left', 'SHLD L', 'Left Shield', '%', 'ratio'),
  info('shield_right', 'SHLD R', 'Right Shield', '%', 'ratio'),
  info('master_mode', 'MODE', 'Master Mode', null, 'enum', NONE, NONE, ['NAVIGATION', 'SCM']),
  info('gear', 'GEAR', 'Landing Gear', null, 'enum'),
  info('vtol', 'VTOL', 'VTOL Thrusters', null, 'enum'),
  info('is_landed', 'LANDED', 'Landed', null, 'bool'),
  info('ifcs_coupled', 'DECOUPLE', 'Decoupled Flight Mode', null, 'availability'),
  info('ifcs_esp', 'ESP', 'Enhanced Stick Precision', null, 'availability'),
  info('ifcs_cruise', 'CRUISE', 'Cruise Control', null, 'availability'),
  info('ifcs_speed_limiter', 'SPD LIM', 'Speed Limiter', null, 'availability'),
  info('location_system', 'SYSTEM', 'System', null, 'enum'),
  ...['plants', 'engines', 'weapons', 'coolers', 'shields', 'sensors', 'life_support'].map(id => info(`pwr_${id}`, id.replace('_', ' ').toUpperCase(), `${id} power`, null, 'bool')),
  info('qt_dest', 'QT DEST', 'Quantum Destination', null, 'enum'),
  info('qt_eta', 'QT ETA', 'Quantum Arrival In', 's', 'scalar'),
  info('qt_dist', 'QT DIST', 'Quantum Distance Left', 'km', 'scalar'),
  ...['pwr', 'wpn', 'thr', 'shld', 'cool', 'qdrv', 'radr', 'prox', 'hit'].map(id => info(`ann_${id}`, id.toUpperCase(), `${id} Annunciator`, null, 'enum')),
  info('alt', 'ALT', 'Altitude', 'm', 'scalar'),
  info('heading', 'HDG', 'Heading', '°', 'scalar'),
  info('health', 'HEALTH', 'Health', null, 'gauge', [50, 25, 10]),
  info('hull', 'HULL', 'Hull', '%', 'ratio', [50, 25, 10]),
  info('ann_misl', 'MISL', 'Missile Annunciator', null, 'enum'),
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
const annunciator = name => ({ ordinal: 1, name })

/** The values a game might send at `seconds` after start, in the shapes the backend uses. */
function mockValues(seconds) {
  return {
    locomotion: { ordinal: 1, name: 'ON_FOOT' },
    operator_mode: { ordinal: 1, name: 'FLIGHT' },
    veh_name: 'Aurora MR',
    veh_type: { ordinal: 1, name: 'SPACESHIP' },
    speed: 430 + 290 * Math.sin(seconds / 3),
    radar_alt: Math.max(0, 1800 + 400 * Math.sin(seconds / 7)),
    vsi: 12 * Math.cos(seconds / 3),
    g_current: 1 + 0.4 * Math.sin(seconds / 2),
    h2_fuel: wave(seconds, 120, 15, 100),
    qt_fuel: wave(seconds, 200, 40, 100),
    boost_reserves: wave(seconds, 25, 0, 100),
    shield_front: wave(seconds, 30, 20, 100),
    shield_back: wave(seconds, 37, 40, 100),
    shield_left: wave(seconds, 23, 10, 100),
    shield_right: wave(seconds, 41, 60, 100),
    master_mode: { ordinal: 1, name: Math.floor(seconds / 12) % 2 ? 'NAVIGATION' : 'SCM' },
    gear: { ordinal: 0, name: 'RETRACTED' },
    vtol: { ordinal: 0, name: 'RETRACTED' },
    is_landed: false,
    ifcs_coupled: { enabled: true, active: Math.floor(seconds / 10) % 2 === 0 },
    ifcs_esp: { enabled: true, active: true },
    ifcs_cruise: { enabled: true, active: false },
    ifcs_speed_limiter: { enabled: Math.floor(seconds / 30) % 2 === 0, active: true },
    location_system: { ordinal: 1, name: 'Stanton' },
    pwr_plants: true,
    pwr_engines: true,
    pwr_weapons: Math.floor(seconds / 15) % 2 === 0,
    pwr_coolers: true,
    pwr_shields: true,
    pwr_sensors: true,
    pwr_life_support: true,
    qt_dest: { ordinal: 1, name: 'Hurston' },
    qt_eta: Math.floor(seconds / 4) % 4 === 3 ? 240 - ((seconds * 5) % 240) : 0,
    qt_dist: Math.floor(seconds / 4) % 4 === 3 ? 1200 - ((seconds * 20) % 1200) : 0,
    ann_pwr: annunciator('NOMINAL'),
    ann_wpn: annunciator('NOMINAL'),
    ann_thr: annunciator(Math.floor(seconds / 6) % 3 === 1 ? 'MINOR_ON' : 'NOMINAL'),
    ann_shld: annunciator('NOMINAL'),
    ann_cool: annunciator(Math.floor(seconds / 9) % 3 === 2 ? 'MINOR_FLASHING' : 'NOMINAL'),
    ann_qdrv: annunciator('OFF'),
    ann_radr: annunciator('NOMINAL'),
    ann_prox: annunciator('NOMINAL'),
    ann_hit: annunciator(Math.floor(seconds / 7) % 4 === 3 ? 'MAJOR_ON' : 'NOMINAL'),
    alt: 2500 + 400 * Math.sin(seconds / 7),
    heading: (seconds * 20) % 360,
    health: gauge(Math.max(0, 100 - ((seconds * 4) % 110))),
    hull: 100 - ((seconds * 2) % 100),
    ann_misl: annunciator(Math.floor(seconds / 5) % 4 === 3 ? 'MAJOR_FLASHING' : 'NOMINAL'),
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
  if (value && typeof value === 'object' && 'active' in value) return !value.enabled ? 'OFF' : value.active ? 'ON' : 'IDLE'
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
