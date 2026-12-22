import { Euler, Quaternion, Vector3 } from 'three'
import { steer, wrapYaw } from './steering.js'
import { tag, defaultBehaviour } from './labels.js'
import { worldPoint } from './features.js'
import { clamp, inside, compile } from './pattern.js'

const up = new Vector3(0, 1, 0),
  rad = Math.PI / 180
export const maxLookPitch = 1.36
const lookRotation = (c) =>
  new Quaternion().setFromEuler(new Euler(c.pitch, c.yaw + (c.lookOffset ?? 0), 0, 'YXZ'))
export const locomotion = (d) => tag(d, 'flying') ?? tag(d, 'drivable')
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
  const body = item.bodies?.[index]
  const mesh = item.parts?.[index].mesh
  const q = orientation(item.model, index, body ? body.rotation() : mesh.quaternion)
  return {
    point: new Vector3(...t.point).applyQuaternion(q).add(body ? body.translation() : mesh.position),
    rotation: q.multiply(direction(t)),
    index,
  }
}
// The sight and the host use the same aim even between physics steps.
// Keep the physical muzzle position and its authored angle to the grip.
export function aimedMuzzle(item, t, look, reference) {
  const muzzle = pointOn(item, t)
  if (look && reference) {
    const offset = pointOn(item, reference).rotation.invert().multiply(muzzle.rotation)
    muzzle.rotation = lookRotation(look).multiply(offset)
  }
  return muzzle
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
      if (k >= 0 && !chain.has(k)) {
        const motor = item.motors.find((m) => m.a === j.a && m.b === j.b)
        if (motor) motor.inChain = true
        chain.set(k, { joint: j, parent: i, motor })
      }
    }
  }
  // A neck can use several creases drawn in either direction. Only the
  // component about the character's right axis can nod the head.
  const right = new Vector3(1, 0, 0).applyQuaternion(yawRotation(t.yaw * rad))
  const neck = []
  for (let i = partFor(item.model, t.parts?.head ?? t); chain.get(i);) {
    const { joint, parent, motor } = chain.get(i)
    const fold = item.d.folds[joint.i]
    if (motor && (fold.manualRole ?? fold.role) === 'neck') {
      const axis = joint.axis.clone().applyQuaternion(item.model.groups[parent].rotation)
      motor.nod = axis.dot(right) * (parent === joint.a ? 1 : -1)
      neck.push(motor)
    }
    i = parent
  }
  const weight = Math.max(
    1,
    neck.reduce((sum, m) => sum + Math.abs(m.nod), 0),
  )
  for (const m of neck) m.nod /= weight
  const mode = locomotion(item.d)
  let flight
  if (mode?.word === 'flying') {
    // Measure the connected shape only. An unrelated scrap can sit far below it.
    const low = Math.min(...Array.from(chain.keys(), (i) => lowest(item.model.groups[i], item.bodies[i]).y))
    flight = { lift: mode.lift, floor: item.bodies[root].translation().y - low + 0.004, time: 0 }
  }
  item.creature = {
    t,
    hand,
    root,
    chain,
    flight,
    car: mode?.word === 'drivable',
    behaviour: defaultBehaviour(t, item.d),
    timer: 0.8,
    // Ignore loose scraps when deciding how close the snout can get.
    radius: Math.max(
      ...Array.from(chain.keys(), (i) => {
        const g = item.model.groups[i],
          base = item.model.groups[root].position
        return Math.hypot(
          Math.abs(g.position.x - base.x) + g.size.x / 2,
          Math.abs(g.position.z - base.z) + g.size.z / 2,
        )
      }),
    ),
    yaw: wrapYaw(yaw + t.yaw * rad),
    pitch: clamp(t.pitch * rad, -maxLookPitch, maxLookPitch),
    nod: 0,
    move: [0, 0],
    grounded: false,
    jump: false,
    jumpGrace: 0,
  }
  item.ragdoll = false
}
export function resetInput(item) {
  if (!item.creature) return
  item.creature.pitch = clamp(item.creature.t.pitch * rad, -maxLookPitch, maxLookPitch)
  item.creature.move = [0, 0]
  item.creature.climb = item.creature.lookOffset = 0
  item.creature.brake = false
  if (item.creature.flight) item.creature.flight.height = null
  item.creature.jump = false
  item.creature.jumpGrace = 0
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
export function freeToMove(item) {
  return (
    item.creature &&
    !item.ragdoll &&
    !item.held &&
    ![...item.creature.chain.keys()].some((i) => item.bodies[i].isFixed())
  )
}
// Steer towards a height with the same velocity controller used on the mat.
// Bound the lead when a roof or a hand blocks the climb, so release doesn't
// send the pilot racing to a target that accumulated behind the obstacle.
function climbRate(item, dt, y) {
  const c = item.creature
  const f = c.flight
  const ceiling = Math.max(f.floor, 10)
  if (item.pilot) {
    const height = clamp(f.height ?? y, y - 0.45, y + 0.45)
    f.height = clamp(height + c.climb * f.lift * dt, f.floor, ceiling)
  } else {
    f.time += dt
    const cruise = c.intent && !item.carrying ? 0.15 : 1.8 + Math.sin(f.time * 1.6) * 0.24
    f.height = Math.min(ceiling, f.floor + cruise)
  }
  return clamp((f.height - y) * 14, -f.lift, f.lift)
}
function driveCar(c, body, dt) {
  if (!c.grounded) return
  const v = body.linvel()
  const forward = -v.x * Math.sin(c.yaw) - v.z * Math.cos(c.yaw)
  const turn = clamp(c.move[0], -1, 1) * clamp(forward, -1, 1)
  c.yaw = wrapYaw(c.yaw - turn * 2.8 * dt)
}
export function moveCreature(item, dt, table) {
  if (!item.creature) return ''
  const c = item.creature
  c.active = freeToMove(item)
  if (!c.active || c.grounded) c.tossed = false
  steer(item, dt, table)
  c.supported = c.active && item.running && item.motors.some((m) => m.inChain)
  // Ease into the look pose, softening the last part of the camera's arc.
  const nod = item.pilot && c.supported ? 0.45 * Math.tanh((c.pitch - c.t.pitch * rad) * 1.15) : 0
  c.nod += (nod - c.nod) * (1 - Math.exp(-14 * dt))
  if (!c.active) {
    if (c.flight) c.flight.height = null
    c.grounded = c.leaping = false
    c.jump = false
    c.jumpGrace = 0
    return 'idle'
  }
  const { root, t, chain, move, grounded, car, flight } = c
  const body = item.bodies[root]
  // Pilot movement would brake a throw almost instantly. Resume on landing.
  const controlled = !c.tossed && (item.pilot || c.steering)
  if (car && item.pilot && controlled) driveCar(c, body, dt)
  if (flight && !controlled) flight.height = null
  const rise = flight && controlled ? climbRate(item, dt, body.translation().y) : 0
  const moving = controlled && (car ? !c.brake && move[1] !== 0 : move[0] !== 0 || move[1] !== 0)
  // Keep jump eligibility for 100 ms after stepping off an edge without
  // extending floor contact, IK, or the walking animation into the fall.
  if (item.pilot && grounded) c.jumpGrace = 0.1
  const jumping = !car && !flight && !!item.pilot && c.jump && c.jumpGrace > 0 && t.jump > 0
  if (jumping || !item.pilot) c.jumpGrace = 0
  else if (!grounded) c.jumpGrace = Math.max(0, c.jumpGrace - dt)
  c.jump = false
  if (!c.supported) standUpright(item, dt)
  body.setAngvel({ x: 0, y: 0, z: 0 }, true)
  if (controlled && (!car || grounded)) {
    const throttle = car ? (c.brake ? 0 : Math.min(move[1], 0.6)) : move[1]
    const desired = new Vector3(car ? 0 : move[0], 0, throttle)
      .clampLength(0, 1)
      .applyQuaternion(yawRotation(c.yaw))
      .multiplyScalar(t.speed)
    // Wheels resist sideways motion while coasting along their heading.
    const axle = car && new Vector3(Math.cos(c.yaw), 0, -Math.sin(c.yaw))
    for (const i of chain.keys()) {
      const b = item.bodies[i],
        v = b.linvel()
      let gain = i === root ? 0.48 : 0.21
      if (car) {
        const slip = axle.dot(v) * 0.24
        v.x -= axle.x * slip
        v.z -= axle.z * slip
        // A fixed acceleration limit lets a slow, wandering car overcome
        // static friction without a racing car reaching top speed instantly.
        const delta = Math.hypot(desired.x - v.x, desired.z - v.z)
        gain = c.brake ? 0.6 : throttle ? Math.min(0.65, (24 * dt) / Math.max(delta, 0.01)) : 0.02
      }
      v.x += (desired.x - v.x) * gain
      v.z += (desired.z - v.z) * gain
      if (jumping) v.y = t.jump
      if (flight) v.y += (rise - v.y) * 0.45 - table.world.gravity.y * b.gravityScale() * dt
      b.setLinvel(v, true)
    }
  }
  if (flight && controlled) {
    if (rise > 0.05) c.grounded = c.onMat = false
    if (!c.grounded) return 'fly'
  }
  if (jumping) {
    c.grounded = false
    c.leaping = true
  }
  if (!c.grounded) return c.leaping && body.linvel().y > 0.05 ? 'jump' : 'fall'
  return moving ? 'walk' : 'idle'
}
function standUpright(item, dt) {
  const { root, t, yaw } = item.creature
  const body = item.bodies[root]
  const target = yawRotation(yaw - t.yaw * rad).multiply(item.model.groups[root].rotation)
  const q = new Quaternion().copy(body.rotation()).normalize()
  body.setRotation(q.rotateTowards(target, 9 * dt), true)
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
      const { joint: j, parent, motor: m } = chain.get(k)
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
    const { parent, joint: j, motor } = link
    if (!motor) continue
    const a = item.bodies[parent],
      b = item.bodies[child]
    const q = new Quaternion().copy(a.rotation()).normalize()
    const goal = q
      .clone()
      .multiply(new Quaternion().setFromAxisAngle(j.axis, (parent === j.a ? 1 : -1) * motor.pos))
    // Hold the commanded angle firmly at rest, including deliberate bends.
    // Limit recovery speed when standing up from a ragdoll or a grab.
    const pose = new Quaternion().copy(b.rotation()).normalize()
    const strength = item.creature.grounded && item.state === 'idle' ? 0.6 : 0.42
    pose.rotateTowards(goal, Math.min(12 * rad, pose.angleTo(goal) * strength))
    const offset = (i) => j.anchor.clone().sub(item.model.groups[i].center)
    const pivot = offset(parent).applyQuaternion(q).add(a.translation())
    b.setRotation(pose, true)
    b.setTranslation(pivot.sub(offset(child).applyQuaternion(pose)), true)
    if (!item.creature.grounded) continue
    // Bleed off relative motion left over from the pre-correction pose.
    b.setLinvel(new Vector3().copy(b.linvel()).lerp(a.linvel(), strength), true)
    b.setAngvel(new Vector3().copy(b.angvel()).lerp(a.angvel(), strength), true)
  }
}
export function groundCreature(item, dt) {
  const c = item.creature
  if (!c?.active) return
  const { chain, root } = c
  // IK adjusts the walking targets. Resisting gravity is needed even
  // without a gait, without inferred anatomy, and between footsteps.
  if (c.supported) {
    // Righting a fallen torso before the solve can drive it into the mat.
    // Recover the whole pose together before measuring floor clearance.
    standUpright(item, dt)
    supportPose(item)
  }
  let y = Infinity
  for (const i of chain.keys()) y = Math.min(y, lowest(item.model.groups[i], item.bodies[i]).y)
  const body = item.bodies[root]
  const height = body.translation().y
  // Folding a planted leg shortens the stance, even when the torso has
  // barely moved. Follow that change without starting a fall/idle cycle.
  const planted = c.supported && c.grounded && c.onMat && height - c.lastHeight < 0.04
  c.grounded = (planted || y < 0.023) && (!c.leaping || body.linvel().y < 0)
  c.onMat = c.grounded
  // Never pull a creature standing on a roof or platform down to the mat.
  if (c.onObstacle && !c.leaping && !c.onMat) {
    c.grounded = true
    c.lastHeight = height
    return
  }
  if (c.grounded) c.leaping = false
  if (c.supported && c.grounded) {
    // Moving the stance onto the mat has resolved the impact. Leaving
    // its vertical speed in the solver can launch the next pose.
    const impact = body.linvel().y
    for (const [i, link] of chain) {
      if (link && !link.motor) continue
      const b = item.bodies[i]
      const v = b.linvel()
      v.y = (v.y - impact) * 0.35
      if (!item.pilot && !c.steering) {
        v.x *= 0.85
        v.z *= 0.85
      }
      b.setLinvel(v, true)
    }
    y -= 0.004
  } else if (item.state === 'walk' && c.grounded && y > 0.005) y -= 0.005
  else y = Math.min(0, y)
  c.lastHeight = height - y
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
  const c = item.creature
  if (c.t.profile === 'dog') {
    // A quadruped carries just ahead of its snout, including side-on cutouts.
    const root = item.bodies[c.root].translation()
    const q = yawRotation(c.yaw)
    const muzzle = new Vector3(0, 0.03, -c.radius - 0.15).applyQuaternion(q).add(root)
    muzzle.y = Math.max(muzzle.y, point.y - 0.1)
    return { point: muzzle, rotation: q }
  }
  if (c.hand)
    return {
      point: pointOn(item, item.creature.hand).point.add(new Vector3(0, 0, -0.22).applyQuaternion(rotation)),
      rotation,
    }
  return { point: point.add(new Vector3(0.38, -0.24, -1).applyQuaternion(rotation)), rotation }
}
export function followGrip(hand) {
  const { point, rotation } = carryTarget(hand.carrier)
  const t = hand.grip
  const i = hand.index
  const swing = hand.carrier.swing
  // The viewpoint may itself be on a tilting neck. Aim from the pilot's
  // absolute view angles so head motion isn't applied to the gun twice.
  if (hand.carrier.pilot && tag(hand.item.d, 'launcher')) rotation.copy(lookRotation(hand.carrier.creature))
  if (swing) {
    const u = Math.min(swing.time / swing.duration, 1)
    const angle = u < 0.25 ? u * 1.9 : u < 0.68 ? 0.475 - (u - 0.25) * 4.7 : (-1.546 * (1 - u)) / 0.32
    rotation.multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), angle))
  }
  const desired = rotation.multiply(direction(t).invert())
  hand.target.copy(point).sub(new Vector3(...t.point).applyQuaternion(desired))
  desired.multiply(hand.item.model.groups[i].rotation)
  const q = new Quaternion().copy(hand.body.rotation()).normalize()
  hand.body.setRotation(q.rotateTowards(desired, swing ? 0.21 : 0.12), true)
}
