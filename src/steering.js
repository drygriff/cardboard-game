import { clamp } from './pattern.js'

// Labels allow a full turn in either direction. Pilot input uses ±π radians.
export const wrapYaw = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle))

// The centre of a house or a concave design may never be reachable.
// Project onto the real cardboard, including the panels of hinged doors.
export function nearestSurface(item, p) {
  let gap = Infinity,
    nearest
  for (const body of item.bodies)
    for (let k = 0; k < body.numColliders(); k++) {
      const hit = body.collider(k).projectPoint(p, true)
      if (!hit) continue
      const q = hit.point
      const d = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z)
      if (d < gap) {
        gap = d
        nearest = q
      }
    }
  return nearest ?? item.body.translation()
}
function wander(c, p, dt) {
  c.timer -= dt
  if (c.timer <= 0) {
    if (c.roam) {
      c.roam = null
      c.timer = 0.65 + c.random() * 1.6
    } else {
      const angle = c.random() * Math.PI * 2,
        r = 2 + c.random() * 3
      c.roam = c.depart ?? {
        x: clamp(p.x + r * Math.cos(angle), -9, 9),
        z: clamp(p.z + r * Math.sin(angle), -9, 9),
      }
      c.depart = null
      c.progress = null
      c.timer = 2.5 + c.random() * 2
    }
  }
  return c.roam
}

// Only the host chooses waypoints. Player input always takes precedence.
export function steer(item, dt, thrown) {
  const c = item.creature
  c.steering = false
  if (item.pilot) return
  c.move = [0, 0]
  if (!c.active || !c.t.speed) return
  const directed = c.guide || c.target || c.destination
  if (!directed && c.behaviour === 'off') return
  const p = item.bodies[c.root].translation()
  if (!c.grounded && !c.onObstacle) return
  c.steering = true
  let goal = c.destination ?? c.target,
    speed = 1,
    stop = 0.13
  if (!directed) {
    if (c.behaviour === 'chase' && thrown && thrown.serial !== c.finished) {
      goal = nearestSurface(thrown.item, p)
      stop = Math.max(0.26, c.radius + 0.12)
    } else {
      goal = wander(c, p, dt)
      speed = 0.42
    }
  }
  if (!goal) return
  const x = goal.x - p.x,
    z = goal.z - p.z,
    distance = Math.hypot(x, z)
  if (distance <= stop) {
    if (goal === c.target && !c.guide) {
      c.target = null
      c.timer = 0.8
    } else if (!directed) {
      if (goal === c.roam) c.timer = 0
      else if (thrown.age > 0.3) {
        c.finished = thrown.serial
        c.roam = null
        c.timer = 1.3
        if (distance > 0.02)
          c.depart = {
            x: clamp(p.x - (2 * x) / distance, -10, 10),
            z: clamp(p.z - (2 * z) / distance, -10, 10),
          }
      }
    }
    return
  }
  const turn = wrapYaw(Math.atan2(-x, -z) - c.yaw)
  c.yaw = wrapYaw(c.yaw + clamp(turn, -4.5 * dt, 4.5 * dt))
  if (goal.faceOnly) return
  const pace = Math.min(speed, (4 * distance) / c.t.speed) * Math.max(0, Math.cos(turn))
  if (pace > 0.02) c.move = [0, -pace]
  // When a wall blocks a wanderer, choose a new heading after a short pause.
  if (goal === c.roam) {
    if (!c.progress || Math.hypot(p.x - c.progress.x, p.z - c.progress.z) > 0.12) {
      c.progress = p
      c.blocked = 0
    } else if ((c.blocked += dt) > 0.85) {
      c.timer = 0
      c.progress = null
    }
  }
}
