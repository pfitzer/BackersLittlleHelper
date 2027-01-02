// The four shield faces as arcs around the centre of a 100 x 100 drawing. Shared by the shield and
// the silhouette widget. `fields` are the faces in the order front, back, left, right.
const RADIUS = 40
const SPAN = 76 // degrees covered by one face
const CENTRES = { front: -90, right: 0, back: 90, left: 180 }
const ORDER = ['front', 'back', 'left', 'right']

const point = degrees => {
  const radians = (degrees * Math.PI) / 180
  return `${(50 + RADIUS * Math.cos(radians)).toFixed(2)} ${(50 + RADIUS * Math.sin(radians)).toFixed(2)}`
}
const arc = centre => `M ${point(centre - SPAN / 2)} A ${RADIUS} ${RADIUS} 0 0 1 ${point(centre + SPAN / 2)}`

/** No ratio (no data) draws an empty face, never a full one. */
export function shieldFaces(fields, displays) {
  return ORDER.map((name, index) => {
    const display = displays[fields[index]]
    return {
      name,
      path: arc(CENTRES[name]),
      filled: Math.round((display?.ratio ?? 0) * 100),
      levelClass: display?.level ? `hud-level-${display.level}` : ''
    }
  })
}
