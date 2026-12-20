import { Euler, Quaternion, Vector3 } from 'three'
import { tag } from './motion.js'
import { worldPoint } from './features.js'
import { clamp, inside, compile } from './pattern.js'

const up = new Vector3(0, 1, 0),
  rad = Math.PI / 180
export const yawRotation = (yaw) => new Quaternion().setFromAxisAngle(up, yaw)
export const direction = (t) => new Quaternion().setFromEuler(new Euler(t.pitch * rad, t.yaw * rad, 0, 'YXZ'))
export function partFor(model, label) {
  if (label.anchor) {
    const i = model.groups.findIndex((g) =>
      g.panels.some((p) => p.piece === label.piece && inside(p.poly, label.anchor)),
    )
    if (i >= 0) return i
  }
  return Math.max(
    0,
    model.groups.findIndex((g) => g.panels.some((p) => p.piece === label.piece)),
  )
}
export function orientation(model, index, q) {
  return new Quaternion().copy(q).multiply(model.groups[index].rotation.clone().invert()).normalize()
}
export function pointOn(item, t) {
  const index = partFor(item.model, t)
  const b = item.bodies[index]
  const q = orientation(item.model, index, b.rotation())
  return {
    point: new Vector3(...t.point).applyQuaternion(q).add(b.translation()),
    rotation: q.multiply(direction(t)),
    index,
  }
}
export function setupCreature(item, yaw) {
  const t = tag(item.d, 'creature')
  if (!t) return
  const root = partFor(item.model, t.parts?.torso ?? t)
  const grip = t.parts?.['right hand'] ?? t.parts?.['left hand']
  let hand
  if (grip) {
    const i = partFor(item.model, grip)
    const p = worldPoint(compile(item.d), grip)
    if (p) hand = { ...grip, point: p.sub(item.model.groups[i].position).toArray(), yaw: 0, pitch: 0 }
  }
  const chain = new Map([[root, null]])
  for (const i of chain.keys()) {
    for (const j of item.model.joints) {
      const k = j.a === i ? j.b : j.b === i ? j.a : -1
      if (k >= 0 && !chain.has(k)) chain.set(k, { joint: j, parent: i })
    }
  }
  item.creature = { t, hand, root, chain, yaw: yaw + t.yaw * rad, move: [0, 0], grounded: false, jump: false }
  item.ragdoll = false
}
export function resetInput(item) {
  if (!item.creature) return
  item.creature.move = [0, 0]
  item.creature.jump = false
}
export function lowest(group, body) {
  const q = body.rotation(),
    v = new Vector3(),
    best = new Vector3(0, Infinity, 0)
  for (const p of group.panels) {
    const half = p.normal
      .clone()
      .applyQuaternion(q)
      .multiplyScalar(group.thickness / 2)
    if (half.y > 0) half.negate()
    for (const pt of p.xyz) {
      v.copy(pt).applyQuaternion(q).add(half)
      if (v.y < best.y) best.copy(v)
    }
  }
  return best.add(body.translation())
}
function free(item) {
  return (
    item.creature &&
    !item.ragdoll &&
    !item.held &&
    ![...item.creature.chain.keys()].some((i) => item.bodies[i].isFixed())
  )
}
export function moveCreature(item, dt) {
  if (!item.creature) return ''
  const c = item.creature
  if (!free(item)) {
    c.jump = false
    return 'idle'
  }
  const { root, t, chain, move, grounded, yaw } = c
  const body = item.bodies[root]
  const moving = !!item.pilot && (move[0] !== 0 || move[1] !== 0)
  const jumping = !!item.pilot && c.jump && grounded && t.jump > 0
  c.jump = false
  const target = yawRotation(yaw - t.yaw * rad).multiply(item.model.groups[root].rotation)
  const q = new Quaternion().copy(body.rotation()).normalize()
  // Only stabilize the torso. Other parts still use dynamic Rapier joints.
  body.setRotation(q.rotateTowards(target, 9 * dt), true)
  body.setAngvel({ x: 0, y: 0, z: 0 }, true)
  if (item.pilot) {
    const desired = new Vector3(move[0], 0, move[1])
      .clampLength(0, 1)
      .applyQuaternion(yawRotation(yaw))
      .multiplyScalar(t.speed)
    for (const i of chain.keys()) {
      const b = item.bodies[i],
        v = b.linvel()
      const gain = i === root ? 0.48 : 0.21
      v.x += (desired.x - v.x) * gain
      v.z += (desired.z - v.z) * gain
      if (jumping) v.y = t.jump
      b.setLinvel(v, true)
    }
  }
  if (jumping) {
    c.grounded = false
    c.leaping = true
  }
  if (!c.grounded) return c.leaping && body.linvel().y > 0.05 ? 'jump' : 'fall'
  return moving ? 'walk' : 'idle'
}
// Optional one-dimensional Jacobian IK on terminal links near the floor.
// Each motor contributes the vertical component of axis × lever arm.
// Bound corrections so a raised foot still clears the ground during a stride.
export function groundIK(item) {
  const { chain, root } = item.creature
  const parents = new Set([...chain.values()].map((edge) => edge?.parent))
  for (const [end] of chain) {
    if (end === root || parents.has(end)) continue
    const foot = lowest(item.model.groups[end], item.bodies[end])
    if (foot.y > 0.15) continue
    let sum = 0.002
    const terms = []
    for (let k = end; k !== root;) {
      const { joint: j, parent } = chain.get(k)
      const m = item.motors.find((m) => m.a === j.a && m.b === j.b)
      if (m) {
        const b = item.bodies[parent],
          q = b.rotation()
        const pivot = j.anchor
          .clone()
          .sub(item.model.groups[parent].center)
          .applyQuaternion(q)
          .add(b.translation())
        const axis = j.axis
          .clone()
          .applyQuaternion(q)
          .multiplyScalar(parent === j.a ? 1 : -1)
        const slope = axis.cross(foot.clone().sub(pivot)).y
        terms.push([m, slope])
        sum += slope * slope
      }
      k = parent
    }
    for (const [m, slope] of terms) {
      const correction = clamp(((0.004 - foot.y) * slope) / sum, -0.22, 0.22)
      m.pos = clamp(m.pos + correction, -m.half, m.half)
    }
  }
}
// A long, light leg can buckle under the table's friction. Stabilize the
// powered chain about each physical pivot after contact resolution. Traverse
// from the torso out so the next anchor sees its corrected parent.
function supportPose(item) {
  for (const [child, link] of item.creature.chain) {
    if (!link) continue
    const { parent, joint: j } = link
    const motor = item.motors.find((m) => m.a === j.a && m.b === j.b)
    if (!motor) continue
    const a = item.bodies[parent],
      b = item.bodies[child]
    const q = new Quaternion().copy(a.rotation()).normalize()
    const goal = q
      .clone()
      .multiply(new Quaternion().setFromAxisAngle(j.axis, (parent === j.a ? 1 : -1) * motor.pos))
    const pose = new Quaternion().copy(b.rotation()).normalize().slerp(goal, 0.42)
    const offset = (i) => j.anchor.clone().sub(item.model.groups[i].center)
    const pivot = offset(parent).applyQuaternion(q).add(a.translation())
    b.setRotation(pose, true)
    b.setTranslation(pivot.sub(offset(child).applyQuaternion(pose)), true)
  }
}
export function groundCreature(item) {
  if (!free(item)) return
  const { chain, root } = item.creature
  if (item.state === 'walk' && item.running && item.creature.t.parts && item.creature.t.ik) supportPose(item)
  let y = Infinity
  for (const i of chain.keys()) y = Math.min(y, lowest(item.model.groups[i], item.bodies[i]).y)
  const c = item.creature
  c.grounded = y < 0.04 && (!c.leaping || item.bodies[root].linvel().y < 0)
  if (c.grounded) c.leaping = false
  if (item.state === 'walk' && !c.leaping && y < 0.1) {
    c.grounded = true
    if (y > 0.005) y -= 0.005
    else y = Math.min(0, y)
  } else y = Math.min(0, y)
  if (y !== 0)
    for (const i of chain.keys()) {
      const b = item.bodies[i],
        p = b.translation()
      p.y -= y
      b.setTranslation(p, true)
    }
}
export function carryTarget(item) {
  const { point, rotation } = pointOn(item, tag(item.d, 'creature'))
  if (item.creature.hand)
    return {
      point: pointOn(item, item.creature.hand).point.add(new Vector3(0, 0, -0.16).applyQuaternion(rotation)),
      rotation,
    }
  return { point: point.add(new Vector3(0.38, -0.24, -1).applyQuaternion(rotation)), rotation }
}
export function followGrip(hand) {
  const { point, rotation } = carryTarget(hand.carrier)
  const t = tag(hand.item.d, 'holdable')
  const i = partFor(hand.item.model, t)
  const desired = rotation.multiply(direction(t).invert())
  hand.target.copy(point).sub(new Vector3(...t.point).applyQuaternion(desired))
  desired.multiply(hand.item.model.groups[i].rotation)
  const q = new Quaternion().copy(hand.body.rotation()).normalize()
  hand.body.setRotation(q.rotateTowards(desired, 0.06), true)
}
