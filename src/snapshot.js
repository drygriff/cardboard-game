import { behaviours, tag } from './labels.js'

// The room sends the same compact rows that drive the solo view. The first
// body is inline after the ID. Extra bodies each have their own pose array.
export function pose(body) {
  const { x, y, z } = body.translation()
  const q = body.rotation()
  return [x, y, z, q.x, q.y, q.z, q.w, body.isFixed()]
}
export function snapshot(item) {
  const { id, body, bodies, held, running, pilot, clip, ragdoll, carrying, state, swing, creature } = item
  const extra = []
  for (let i = 1; i < bodies.length; i++) extra.push(pose(bodies[i]))
  const row = [
    id,
    ...pose(body),
    held || '',
    extra,
    running,
    pilot || '',
    clip,
    !!ragdoll,
    carrying || 0,
    swing ? 'swing' : state,
    creature?.yaw ?? 0,
    creature?.behaviour ?? 'off',
    creature?.guide ?? '',
    creature?.target ? [creature.target.x, creature.target.z] : null,
  ]
  if (item.flash) row.push([...item.flash])
  return row
}

// Reuse the destination on every frame. Body poses stay in the input row.
export function readState(row, out) {
  out.held = row[9]
  out.running = row[11]
  out.pilot = row[12]
  out.clip = row[13]
  out.ragdoll = row[14]
  out.carrying = row[15]
  out.state = row[16]
  out.heading = row[17]
  out.behaviour = row[18]
  out.guide = row[19]
  out.target = row[20]
  out.flash = row[21]
  return row[10]
}

const coordinate = (x) => Number.isFinite(x) && Math.abs(x) < 200
export const coords = (a, n) => Array.isArray(a) && a.length === n && a.every(coordinate)
function validPose(row, start) {
  for (let i = start; i < start + 7; i++) if (!coordinate(row[i])) return false
  return typeof row[start + 7] === 'boolean'
}
const validExtra = (p) => Array.isArray(p) && p.length === 8 && validPose(p, 0)

// Validate untrusted rows before changing the catalog, then check their
// body counts and destinations against the newly added designs.
export function frameIds(rows) {
  const ids = new Set()
  const item = {}
  for (const row of rows) {
    if (!Array.isArray(row) || (row.length !== 21 && row.length !== 22)) throw Error('Invalid snapshot.')
    const extra = readState(row, item)
    if (
      (row.length === 22 &&
        (!Array.isArray(item.flash) ||
          item.flash.length !== 5 ||
          !['pop', 'jump', 'travel', 'note'].includes(item.flash[0]) ||
          !coords(item.flash.slice(1), 4) ||
          item.flash[4] < 0 ||
          item.flash[4] > 0.5)) ||
      !Number.isSafeInteger(row[0]) ||
      ids.has(row[0]) ||
      !validPose(row, 1) ||
      !Array.isArray(extra) ||
      extra.length > 79 ||
      !extra.every(validExtra) ||
      typeof item.held !== 'string' ||
      typeof item.running !== 'boolean' ||
      typeof item.pilot !== 'string' ||
      !Number.isInteger(item.clip) ||
      typeof item.ragdoll !== 'boolean' ||
      !Number.isSafeInteger(item.carrying) ||
      typeof item.state !== 'string' ||
      !Number.isFinite(item.heading) ||
      !behaviours.includes(item.behaviour) ||
      typeof item.guide !== 'string' ||
      (item.target !== null && !coords(item.target, 2))
    )
      throw Error('Invalid snapshot.')
    ids.add(row[0])
  }
  return ids
}
export function checkCatalog(rows, entries) {
  for (const row of rows) {
    const entry = entries.get(row[0])
    if (entry?.parts.length !== row[10].length + 1 || (row[20] && !tag(entry.d, 'creature')))
      throw Error('Snapshot does not match the table.')
  }
}
