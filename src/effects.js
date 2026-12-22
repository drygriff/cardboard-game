import { Vector3 } from 'three'
import { partFor, lowest } from './creatures.js'
import { clamp } from './pattern.js'
import { tag } from './labels.js'

// A field follows the piece carrying its label. Hinges share momentum and
// materials, but a different loose island is still an independent object.
export function connectedParts(d, model) {
  const parts = []
  for (const [i] of model.groups.entries()) {
    if (parts[i]) continue
    const indices = new Set([i])
    for (const j of indices)
      for (const { a, b } of model.joints) {
        if (a === j) indices.add(b)
        if (b === j) indices.add(a)
      }
    const unit = { indices, settings: Object.create(null), root: i }
    for (const j of indices) parts[j] = unit
  }
  for (const t of d.labels ?? []) {
    if (t !== tag(d, t.word)) continue
    const i = partFor(model, t)
    const unit = parts[i]
    unit.settings[t.word] = t
    unit.root = i
  }
  const creature = tag(d, 'creature')
  if (creature) {
    const i = partFor(model, creature.parts?.torso ?? creature)
    parts[i].root = i
  }
  return parts
}

export function padRadius(size) {
  return clamp(Math.max(size.x, size.z) * 0.52, 0.42, 3)
}
export function setupEffects(item, parts) {
  item.units = [...new Set(parts)]
  for (const u of item.units) {
    u.body = item.bodies[u.root]
    u.bodies = [...u.indices].map((i) => item.bodies[i])
    const size = item.model.groups[u.root].size
    u.radius = padRadius(size)
    u.height = size.y / 2
    u.wait = 0
    const { magnet, repulsor, wind, portal, spring } = u.settings
    u.field = !!(magnet || repulsor || wind || portal || spring)
  }
}
const velocity = (body) => new Vector3().copy(body.linvel())
const movable = (u) => !u.bodies.some((b) => b.isFixed())
const position = (u) => new Vector3().copy(u.body.translation())
function adjust(u, delta) {
  for (const b of u.bodies) b.setLinvel(velocity(b).add(delta).clampLength(0, 30), true)
}
function airborne(item, u) {
  const c = item.creature
  if (!c || !u.indices.has(c.root)) return
  c.grounded = c.onObstacle = c.onMat = false
  c.leaping = true
  c.jumpGrace = 0
}
function flash(item, kind, p) {
  item.flash = [kind, p.x, p.y, p.z, 0]
}
export function chime(item) {
  const note = tag(item.d, 'musical')
  if (!note || (item.flash?.[0] === 'note' && item.flash[4] < 0.09)) return
  const body = item.bodies[partFor(item.model, note)]
  flash(item, 'note', body.translation())
}
export function arm(item, body, carrier) {
  const u = item.units.find((u) => u.bodies.includes(body))
  if (!u) return
  const { returning, explosive } = u.settings
  if (!returning && !explosive) return
  u.throw = { age: 0, origin: position(u), owner: carrier?.id }
  if (returning) u.body.setAngvel({ x: 0, y: 13, z: 0 }, true)
}

function burst(table, source, p, { range, power }) {
  flash(source, 'pop', p)
  for (const item of table.items.values()) {
    if (item.held) continue
    for (const u of item.units) {
      if (!movable(u)) continue
      const dir = position(u).sub(p)
      const distance = dir.length()
      if (distance >= range) continue
      dir.y = Math.max(0.4, dir.y + 0.55)
      const force = item === source ? 0.42 : 1 - distance / range
      adjust(u, dir.setLength(power * force))
      airborne(item, u)
    }
  }
}

function updateThrow(table, item, u, dt) {
  const flight = u.throw
  if (item.held || !movable(u)) {
    u.throw = null
    return
  }
  const t = (flight.age += dt)
  const { returning, explosive } = u.settings
  if (explosive && t >= 0.65) {
    burst(table, item, position(u), explosive)
    u.throw = null
    return
  }
  if (!returning || t < 0.42) return
  const owner = table.items.get(flight.owner)
  const target = owner?.creature ? owner.bodies[owner.creature.root].translation() : flight.origin
  const diff = new Vector3().copy(target).sub(position(u))
  const gap = diff.length()
  if (gap < 0.6 || t > 3.5) {
    adjust(u, velocity(u.body).multiplyScalar(-0.9))
    if (!explosive) u.throw = null
    return
  }
  const goal = diff.setLength(Math.min(returning.speed, gap * 5))
  goal.y += Math.min(2.4, gap)
  adjust(u, goal.sub(velocity(u.body)).multiplyScalar(1 - Math.exp(-9 * dt)))
}

function travel(table, item, u, exit, clearance) {
  const destination = position(exit)
  destination.y += exit.height + clearance + 0.15
  const offset = destination.clone().sub(position(u))
  const group = [...u.bodies]
  // A passenger or held tool goes through with its carrier.
  for (let other = table.items.get(item.carrying); other; other = table.items.get(other.carrying)) {
    const hand = table.hands.get(other.held)
    const part = other.units.find((unit) => unit.bodies.includes(hand?.body))
    if (!part || !movable(part)) return
    group.push(...part.bodies)
  }
  const places = group.map((b) => new Vector3().copy(b.translation()).add(offset))
  if (places.some((p) => Math.abs(p.x) > 11.65 || Math.abs(p.z) > 11.65 || p.y > 20 || p.y < 0)) return
  group.forEach((b, i) => b.setTranslation(places[i], true))
  u.exit = exit
  airborne(item, u)
  flash(item, 'travel', destination)
}
const link = (u) => u.settings.portal.match?.trim().toLowerCase() ?? ''
function affect(table, src, item, u, dt) {
  const { magnet, repulsor, wind, spring } = src.settings
  const delta = position(u).sub(src.center)
  const distance = delta.length()
  const horizontal = Math.hypot(delta.x, delta.z)
  if (wind && horizontal < wind.range && delta.y >= 0 && delta.y < 5) {
    const lift = wind.power * (1 - delta.y / 5)
    const accel = Math.min(lift * 2, (6 - u.body.linvel().y) / dt)
    if (accel > 0) {
      adjust(u, new Vector3(0, accel * dt, 0))
      airborne(item, u)
    }
  }
  for (const field of [magnet, repulsor]) {
    if (!field || distance >= field.range || distance < 0.06) continue
    const toward = field === magnet ? -1 : 1
    const axis = delta.clone().normalize().multiplyScalar(toward)
    const force = 3.5 * field.power * (1 - distance / field.range)
    const amount = Math.min(force * dt, 10 - velocity(u.body).dot(axis))
    if (amount > 0) adjust(u, axis.multiplyScalar(amount))
  }
  if ((!spring && !src.other) || horizontal > src.radius || u.wait > 0 || delta.y < -0.1) return
  let bottom = Infinity
  for (const i of u.indices) bottom = Math.min(bottom, lowest(item.model.groups[i], item.bodies[i]).y)
  const gap = bottom - src.center.y - src.height
  if (src.other && !u.exit && !u.settings.portal && delta.y >= -0.1 && gap < 0.35) {
    travel(table, item, u, src.other, u.body.translation().y - bottom)
  } else if (spring && gap < 0.13 && delta.y >= 0 && u.body.linvel().y <= 0.2) {
    adjust(u, new Vector3(0, spring.power - u.body.linvel().y, 0))
    u.wait = 0.24
    airborne(item, u)
    flash(item, 'jump', src.center)
  }
}

// Collect sources once per fixed step. Ordinary tables skip all pair checks.
export function applyEffects(table, dt) {
  const fields = []
  for (const item of table.items.values()) {
    if (item.flash && (item.flash[4] += dt) > 0.48) item.flash = null
    for (const u of item.units) {
      if (u.wait > 0) u.wait -= dt
      if (u.throw) updateThrow(table, item, u, dt)
      if (!item.running) continue
      const { spinner } = u.settings
      if (spinner && !item.held && movable(u) && !u.settings.creature) {
        const v = u.body.angvel()
        u.body.setAngvel({ x: v.x, y: (spinner.speed * Math.PI) / 180, z: v.z }, true)
      }
      if (u.field) {
        u.center = position(u)
        fields.push(u)
      }
    }
  }
  if (!fields.length) return
  const portals = fields.filter((u) => u.settings.portal)
  for (const [i, u] of portals.entries()) {
    u.other = undefined
    for (let k = 1; k < portals.length; k++) {
      const candidate = portals[(i + k) % portals.length]
      if (link(candidate) === link(u)) {
        u.other = candidate
        break
      }
    }
  }
  for (const item of table.items.values()) {
    for (const u of item.units) {
      if (u.exit) {
        const p = u.body.translation(),
          q = u.exit.center
        if (!portals.includes(u.exit) || Math.hypot(p.x - q.x, p.z - q.z) > u.exit.radius + 0.15)
          u.exit = null
      }
      if (item.held || !movable(u)) continue
      for (const src of fields) if (src !== u) affect(table, src, item, u, dt)
    }
  }
}
