import { clamp } from './pattern.js'

function wander(c, p, dt) {
  c.timer -= dt
  if (c.timer <= 0) {
    if (c.roam) {
      c.roam = null
      c.timer = 0.65 + Math.random() * 1.6
    } else {
      const angle = Math.random() * Math.PI * 2,
        r = 2 + Math.random() * 3
      c.roam = { x: clamp(p.x + r * Math.cos(angle), -9, 9), z: clamp(p.z + r * Math.sin(angle), -9, 9) }
      c.timer = 2.5 + Math.random() * 2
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
  if (!c.active || !c.t.speed || (!c.guide && c.behaviour === 'off')) return
  const p = item.bodies[c.root].translation()
  if (!c.grounded && !c.onObstacle) return
  c.steering = true
  let goal = c.target,
    speed = 1,
    stop = 0.13
  if (!c.guide) {
    if (c.behaviour === 'chase' && thrown && thrown.serial !== c.finished) {
      goal = thrown.body.translation()
      stop = clamp(0.9 * (thrown.radius + c.radius), 0.32, 1.55)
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
    if (!c.guide) {
      if (goal === c.roam) c.timer = 0
      else if (thrown.age > 0.3) c.finished = thrown.serial
    }
    return
  }
  const delta = Math.atan2(-x, -z) - c.yaw
  const turn = Math.atan2(Math.sin(delta), Math.cos(delta))
  const yaw = c.yaw + clamp(turn, -4.5 * dt, 4.5 * dt)
  c.yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw))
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
