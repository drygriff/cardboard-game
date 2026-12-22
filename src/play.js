import { chime } from './effects.js'
import { Vector3 } from 'three'
import { tag } from './labels.js'
import { carryTarget, freeToMove, pointOn, yawRotation } from './creatures.js'
import { nearestSurface, social } from './steering.js'

// Decisions use capabilities saved on the object, never its display name.
export const throwable = (d) =>
  tag(d, 'throwable') ?? tag(d, 'ball') ?? tag(d, 'returning') ?? tag(d, 'explosive')
export function actionFor(d) {
  if (tag(d, 'launcher')?.ammo) return 'Fire'
  if (tag(d, 'swingable')) return 'Swing'
  if (tag(d, 'musical')) return 'Play'
  if (throwable(d)) return 'Throw'
}
export const aiHand = (item) => 'ai:' + item.id
export function gripFor(item, incidental = false) {
  if (tag(item.d, 'target') || item.bodies.some((b) => b.isFixed())) return
  const label = tag(item.d, 'holdable')
  if (label) return label
  // A tiny creature isn't a loose scrap. A manually added Throwable or Ball
  // can still be carried by its torso without an explicit grip point.
  if (item.creature) {
    if (!throwable(item.d)) return
    const { t } = item.creature
    const { piece, anchor } = t.parts?.torso ?? t
    return { piece, anchor, point: [0, 0, 0], yaw: 0, pitch: 0 }
  }
  // Small scraps can be investigated even if the designer didn't label them.
  if (
    !throwable(item.d) &&
    !tag(item.d, 'musical') &&
    !tag(item.d, 'swingable') &&
    (!incidental || item.size.length() > 1.25)
  )
    return
  return { piece: item.model.groups[0].panels[0].piece, point: [0, 0, 0], yaw: 0, pitch: 0 }
}
// The first option is the one G will pick up. Measure from the actual
// carrying point to the grip, including on articulated designs.
export function pickupChoices(table, carrier) {
  if (carrier.carrying || carrier.held || carrier.ragdoll) return []
  const { point } = carryTarget(carrier)
  const choices = []
  for (const item of table.items.values()) {
    if (item === carrier || item.held) continue
    const grip = gripFor(item)
    if (!grip) continue
    const handle = pointOn(item, grip)
    const gap = point.distanceTo(handle.point)
    if (gap < 3) choices.push({ item, grip, index: handle.index, gap })
  }
  return choices.sort((a, b) => a.gap - b.gap)
}
function weighted(list, random) {
  let at = random() * list.reduce((sum, e) => sum + e.weight, 0)
  return list.find((e) => (at -= e.weight) < 0) ?? list.at(-1)
}
const key = (t) => t?.match?.trim().toLowerCase()
export function targetChoices(table, item, origin, heading) {
  const object = throwable(item.d)
  if (!object) return []
  const choices = []
  for (const target of table.items.values()) {
    const label = tag(target.d, 'target')
    if (!label || target === item || target.held) continue
    const { point, rotation } = pointOn(target, label)
    const to = point.clone().sub(origin)
    const range = Math.hypot(to.x, to.z)
    if (range < 0.55 || range > 14 || point.y < 0 || point.y > 10) continue
    const alignment = heading ? to.clone().setY(0).normalize().dot(heading) : 1
    if (alignment < 0.45) continue
    const matching = key(object) && key(object) === key(label)
    const weight = ((matching ? 6 : 1) * alignment ** 3) / (1 + range * 0.1)
    choices.push({ target, point, rotation, weight, matching })
  }
  return choices
}
// Solve the flight of an ordinary released body under Rapier's gravity
// and linear damping. The target can move away and the shot can still miss.
export function shotVelocity(start, goal, body, dt) {
  const delta = goal.point.clone().sub(start)
  const range = Math.hypot(delta.x, delta.z)
  const normal = new Vector3(0, 0, -1).applyQuaternion(goal.rotation)
  const high = Math.abs(normal.y) > 0.6
  const seconds = Math.max(
    (high ? 0.92 : 0.37) + Math.sqrt(Math.max(0, delta.y) / 7),
    range / (high ? 5.8 : 8),
  )
  const steps = Math.ceil(seconds / dt)
  const damping = 1 / (1 + body.linearDamping() * dt)
  const gravity = 14 * (body.gravityScale?.() ?? 1)
  let distance = 0,
    fall = 0,
    v = 1,
    vy = 0
  for (let i = 0; i < steps; i++) {
    distance += v * dt
    fall += (vy - (gravity / 2) * dt) * dt
    v *= damping
    vy = (vy - gravity * dt) * damping
  }
  delta.y -= fall
  return delta.divideScalar(distance).clampLength(0, 20)
}
function forward(c) {
  return new Vector3(0, 0, -1).applyQuaternion(yawRotation(c.yaw))
}
export function throwChoices(table, hand) {
  const { carrier, item, body } = hand
  if (carrier.held || carrier.ragdoll || actionFor(item.d) !== 'Throw') return []
  return targetChoices(table, item, body.translation(), forward(carrier.creature)).sort(
    (a, b) => b.weight - a.weight,
  )
}
export function useItem(table, user, carrier, choice, aim) {
  const hand = table.hands.get(user)
  if (hand?.carrier !== carrier || carrier.held || carrier.ragdoll) return
  const { item, body } = hand
  switch (actionFor(item.d)) {
    case 'Play':
      return chime(item)
    case 'Fire':
      return table.launch(item)
    case 'Swing':
      if (!carrier.swing) {
        const clip = carrier.d.clips?.find((a) => a.state === 'swing')
        carrier.swing = { time: 0, duration: clip?.duration ?? 0.82 }
      }
      break
    case 'Throw': {
      const p = body.translation()
      let velocity
      if (aim) {
        // Free throws follow the view direction. Only the host sets the speed and lift.
        velocity = new Vector3(...aim).normalize().multiplyScalar(7.5)
        velocity.y += 4.7
      } else {
        const goal = choice ?? throwChoices(table, hand)[0]
        velocity = goal
          ? shotVelocity(p, goal, body, table.world.timestep)
          : forward(carrier.creature).multiplyScalar(6.4).setY(4.7)
      }
      table.release(user)
      // Launch the entire chain together. Only the outer grip was released.
      for (let part = item; part; part = table.items.get(part.carrying)) {
        for (const b of part.bodies) {
          b.setLinvel(velocity, true)
          b.setAngvel({ x: 0, y: 0, z: 0 }, true)
        }
      }
      table.noteThrow(item, body, carrier)
      break
    }
  }
}
export function playGrip(item) {
  if (item.creature || item.size.length() <= 2.65) return gripFor(item, true)
}
function inspect(table, carrier, item, requested = false) {
  if (!item || item === carrier || item.held) return
  const grip = playGrip(item)
  if (!grip) return
  const c = carrier.creature
  const p = carrier.bodies[c.root].translation()
  const { point } = pointOn(item, grip)
  const range = Math.hypot(p.x - point.x, p.z - point.z)
  if (!requested && (range > 15 || Math.abs(point.y - p.y) > 1.65)) return
  const action = actionFor(item.d)
  const dog = c.t.profile === 'dog'
  const use = c.t.profile === 'person' && action
  let weight = dog && throwable(item.d) ? 4 : use ? 3 : 1
  if (use === 'Throw') {
    const goals = targetChoices(table, item, p)
    if (goals.some((g) => g.matching)) weight *= 3
    else if (goals.length) weight *= 1.6
  }
  if (c.lastItem === item.id) weight *= 0.25
  return { item, grip, use, time: 0, weight: weight / (1 + range * 0.35) }
}
export function cancelPlay(table, carrier) {
  const c = carrier.creature
  if (!c) return
  table.release(aiHand(carrier))
  c.intent = null
  c.destination = c.depart = null
  c.wait = 2 + table.random() * 4
}

function canPlay(carrier) {
  const c = carrier.creature
  return c && !carrier.pilot && c.t.speed && !c.guide && !c.target && freeToMove(carrier)
}

// The click is a single request. The creature decides how to use the item.
export function encourage(table, carrier, item) {
  const c = carrier.creature
  if (!canPlay(carrier)) throw Error('The creature needs to be free to move.')
  if (!item || item === carrier) return
  if (item.held) throw Error('Someone is holding this object.')
  // Even a pinned or oversized piece can be approached at its nearest edge.
  c.intent = inspect(table, carrier, item, true) ?? { item, time: 0 }
  c.intent.requested = true
}

function nearby(c, p, q) {
  return Math.abs(p.y - q.y) <= 1.65 && Math.hypot(p.x - q.x, p.z - q.z) <= c.radius + 1.6
}

// Only a player's table grab can offer an item. A creature dropping its
// own toy must not start an endless cycle of picking it back up.
export function noticeDrop(table, item, body) {
  const point = body.translation()
  for (const carrier of table.items.values()) {
    const c = carrier.creature
    if (!canPlay(carrier) || c.behaviour === 'off' || c.intent?.requested || carrier.carrying) continue
    if (!nearby(c, carrier.bodies[c.root].translation(), point)) continue
    const offer = inspect(table, carrier, item)
    if (offer && table.random() < 0.9) c.intent = offer
  }
}

export function play(table, carrier, dt) {
  const c = carrier.creature
  if (!c) return
  if (carrier.swing && (carrier.swing.time += dt) >= carrier.swing.duration) carrier.swing = null
  c.destination = null
  // Pause an autonomous carrier's action and timer while someone carries it.
  if (carrier.held && carrier.carrying) return
  const requested = c.intent?.requested
  if (!canPlay(carrier) || (!requested && (c.behaviour === 'off' || social(c.behaviour)))) {
    if (c.intent) cancelPlay(table, carrier)
    return
  }
  const dog = c.t.profile === 'dog'
  const owner = aiHand(carrier)
  const p = carrier.bodies[c.root].translation()
  const thrown = table.thrown
  if (!requested && c.behaviour === 'chase' && thrown && c.finished !== thrown.serial) {
    if (c.intent) cancelPlay(table, carrier)
    return
  }
  if (!c.grounded && (!c.flight || c.tossed)) return
  // Watch a toy held nearby, but leave the player's grip alone.
  if (!requested && !carrier.carrying) {
    for (const hand of table.hands.values()) {
      if (hand.carrier) continue
      const q = hand.body.translation()
      if (nearby(c, p, q) && playGrip(hand.item)) {
        c.destination = { x: q.x, z: q.z, faceOnly: true }
        return
      }
    }
  }
  if (!c.intent) {
    if (!dog && c.t.profile !== 'person') return
    // Reaching a throw is an opportunity to fetch it, even during a rest.
    if (dog && thrown && c.finished === thrown.serial && c.inspected !== thrown.serial) {
      c.inspected = thrown.serial
      c.intent = inspect(table, carrier, thrown.item)
    }
    if (!c.intent) {
      c.wait = (c.wait ?? 1.25 + table.random() * 2.5) - dt
      if (c.wait > 0) return
      c.wait = 2 + table.random() * 3
      const options = Array.from(table.items.values(), (o) => inspect(table, carrier, o)).filter(Boolean)
      c.intent = weighted(options, table.random)
      if (!c.intent) return
    }
  }
  const intent = c.intent
  const { item, grip } = intent
  if (!table.items.has(item.id)) return cancelPlay(table, carrier)
  intent.time += dt
  if (!intent.holding) {
    if (item.held || intent.time > 8 || (grip && !playGrip(item))) return cancelPlay(table, carrier)
    const surface = nearestSurface(item, p)
    const gap = Math.hypot(p.x - surface.x, p.z - surface.z)
    if (gap > Math.max(0.35, c.radius + 0.16)) {
      c.destination = { x: surface.x, z: surface.z }
      return
    }
    if (!grip) {
      // Turn toward a nearby piece even if we were already beside it.
      const bearing = new Vector3(surface.x - p.x, 0, surface.z - p.z)
      if (gap > 0.13 && bearing.normalize().dot(forward(c)) < 0.97)
        c.destination = { x: surface.x, z: surface.z, faceOnly: true }
      else cancelPlay(table, carrier)
      return
    }
    const handle = pointOn(item, grip)
    if (handle.point.distanceTo(p) > 2.6) return cancelPlay(table, carrier)
    table.hold(owner, carrier, item, grip, handle.index)
    c.lastItem = item.id
    c.roam = c.depart = null
    c.timer = 0.1
    intent.holding = true
    intent.time = 0
    intent.until = 2 + table.random() * 2.8
    if (intent.use === 'Throw') intent.target = weighted(targetChoices(table, item, p), table.random)?.target
  }
  if (item.held !== owner || intent.time > intent.until) return cancelPlay(table, carrier)
  if (!intent.use) return
  let goal
  if (intent.target) {
    goal = targetChoices(table, item, p).find((g) => g.target === intent.target)
    if (goal) c.destination = { x: goal.point.x, z: goal.point.z, faceOnly: true }
  } else c.destination = { x: p.x, z: p.z, faceOnly: true }
  if (intent.time < 0.95) return
  if (goal) {
    const bearing = goal.point.clone().sub(p).setY(0).normalize()
    if (bearing.dot(forward(c)) < 0.97) return
  }
  try {
    useItem(table, owner, carrier, goal)
  } catch {
    // A launcher may be empty, out of bounds or on a full table.
    return cancelPlay(table, carrier)
  }
  intent.use = null
  if (!carrier.carrying) cancelPlay(table, carrier)
  else intent.until = intent.time + (carrier.swing?.duration ?? 0.7) + 0.65
}
