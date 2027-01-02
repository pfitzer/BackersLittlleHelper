/**
 * Own, simplified ship silhouettes (top view, nose up, drawn on a 100 x 100 grid) per ship CLASS. They
 * are original drawings of generic shapes and do not trace any particular ship or any game file.
 *
 * Which class a ship belongs to comes from a small table of our own (`NAME_HINTS`, keywords of ship
 * names) and the vehicle type of the telemetry. Unknown ships get the neutral shape. The table is
 * a best effort; a wrong or missing entry only changes the drawing.
 */

export const SHAPES = {
  fighter: 'M50 6 L58 36 L88 62 L88 72 L60 66 L58 88 L66 94 L34 94 L42 88 L40 66 L12 72 L12 62 L42 36 Z',
  heavy: 'M50 8 L62 30 L92 50 L92 70 L66 66 L64 90 L36 90 L34 66 L8 70 L8 50 L38 30 Z',
  cargo: 'M40 8 L60 8 L66 22 L66 70 L80 74 L80 92 L60 92 L60 86 L40 86 L40 92 L20 92 L20 74 L34 70 L34 22 Z',
  industrial: 'M30 14 L70 14 L78 30 L78 44 L92 56 L92 80 L72 72 L68 92 L32 92 L28 72 L8 80 L8 56 L22 44 L22 30 Z',
  explorer: 'M50 4 L64 20 L68 60 L84 78 L84 90 L62 84 L60 96 L40 96 L38 84 L16 90 L16 78 L32 60 L36 20 Z',
  ground: 'M32 10 L68 10 L74 28 L74 82 L68 92 L32 92 L26 82 L26 28 Z',
  hover: 'M50 12 L78 30 L78 66 L50 88 L22 66 L22 30 Z',
  boat: 'M50 6 L70 30 L70 86 L30 86 L30 30 Z',
  neutral: 'M50 10 L80 86 L50 70 L20 86 Z'
}

export const CATEGORIES = Object.keys(SHAPES)

// Keywords of ship names by class (lower case letters and digits only, see `normalize`)
const NAME_HINTS = {
  fighter: [
    'gladius', 'arrow', 'hornet', 'sabre', 'talon', 'scythe', 'glaive', 'blade', 'khartu', 'mustang', 'aurora',
    '100i', '125a', '135c', '300i', '315p', '325a', '350r', 'm50', 'merlin', 'archimedes', 'santok',
    'f7a', 'f7c', 'lightning', 'razor', 'ares', 'stinger', 'avenger', 'mantis', 'prowler', 'nox'
  ],
  heavy: [
    'vanguard', 'redeemer', 'hammerhead', 'retaliator', 'eclipse', 'cutlass', 'gladiator', 'hurricane', 'defender',
    'sentinel', 'valkyrie', 'ironclad', 'buccaneer', 'firebird', 'warden'
  ],
  cargo: [
    'freelancer', 'caterpillar', 'hercules', 'starfarer', 'raft', 'mercury', 'starlancer', 'c2', 'm2', 'a2', 'hull',
    'nomad', 'spirit', 'crucible', 'pioneer', 'liberator'
  ],
  industrial: ['prospector', 'mole', 'orion', 'reclaimer', 'vulture', 'salvation', 'golem', 'expanse', 'fortune'],
  explorer: ['constellation', '400i', '600i', '890', 'carrack', 'corsair', 'odyssey', 'terrapin', 'zeus', 'apollo', 'pisces', 'endeavor']
}

// Vehicle types of the telemetry that have a class of their own
const TYPE_CLASSES = { GROUND: 'ground', GRAVLEV: 'hover', BOAT: 'boat' }

const normalize = text => String(text ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')

/** The silhouette class for a ship name (raw `veh_name`) and vehicle type (raw `veh_type`, `{name}`). */
export function shipCategory(name, type) {
  const typeName = typeof type === 'object' && type ? type.name : type
  const byType = TYPE_CLASSES[String(typeName ?? '').replace(/^VEHICLE_TYPE_/, '')]
  if (byType) return byType
  const key = normalize(name)
  if (!key) return 'neutral'
  // Longer keywords first, so "f7a" does not lose against a shorter word that is part of it
  for (const [category, hints] of Object.entries(NAME_HINTS)) {
    const hit = [...hints].sort((a, b) => b.length - a.length).find(hint => key.includes(hint))
    if (hit) return category
  }
  return 'neutral'
}
