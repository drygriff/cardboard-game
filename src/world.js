import R from '@dimforge/rapier3d-compat'
import { Quaternion, Vector3 } from 'three'
import { examples } from './examples.js'
import { clamp } from './pattern.js'
import { rig, midpoint } from './assembly.js'
const rad = Math.PI / 180
export const maxTurnRate = 240 * rad
const pose = (body) => {
  const { x, y, z } = body.translation(),
    q = body.rotation()
  return [x, y, z, q.x, q.y, q.z, q.w, body.isFixed()]
}
export const limit = 36
export const init = () => R.init()
const vec = (v) => new Vector3(v.x, v.y, v.z)
const zero = { x: 0, y: 0, z: 0 }
export const coords = (a, n) =>
  Array.isArray(a) && a.length === n && a.every((x) => Number.isFinite(x) && Math.abs(x) < 200)
const check = (ok, reason = 'Invalid action.') => {
  if (!ok) throw Error(reason)
}
export class Table {
  constructor() {
    this.serial = 0
    this.revision = 0
    this.items = new Map()
    this.hands = new Map()
    this.deleted = new Map()
    this.world = new R.World({ x: 0, y: -14, z: 0 })
    this.world.numSolverIterations = 6
    for (const [x, y, z, w, h, b] of [
      [0, -0.25, 0, 14, 0.25, 14],
      [12, 6, 0, 0.2, 9, 12],
      [-12, 6, 0, 0.2, 9, 12],
      [0, 6, -12, 12, 9, 0.2],
      [0, 6, 12, 12, 9, 0.2],
    ]) {
      this.world.createCollider(R.ColliderDesc.cuboid(w, h, b).setTranslation(x, y, z).setFriction(0.81))
    }
    this.reset()
  }
  reset(empty = false) {
    this.deleted.clear()
    for (const id of this.items.keys()) this.remove(id)
    if (!empty) for (const [d, x, z, yaw] of examples()) this.add(d, x, z, yaw, true)
  }
  add(d, x, z, yaw = 0, rest = false, replaces) {
    check(this.items.has(replaces) || this.items.size < limit, 'The table is full. Delete an object first.')
    const model = rig(d)
    const { size, groups, joints } = model
    check(size.length() < 12, 'Scale this design down before placing it.')
    if (this.items.has(replaces)) {
      const p = this.items.get(replaces).body.translation()
      x = p.x
      z = p.z
    }
    x = clamp(x, -9, 9)
    z = clamp(z, -9, 9)
    let y = size.y / 2 + 0.006
    if (!rest) {
      y += 1.4
      for (const [id, o] of this.items) {
        if (id === replaces) continue
        const p = o.body.translation()
        if (Math.hypot(p.x - x, p.z - z) < (o.size.length() + size.length()) * 0.4)
          y = Math.max(y, p.y + (o.size.length() + size.y) / 2 + 0.16)
      }
      y = Math.min(12, y)
    }
    const rotation = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw)
    const bodies = [],
      motors = []
    try {
      for (const g of groups) {
        const point = g.position
          .clone()
          .applyQuaternion(rotation)
          .add(new Vector3(x, y, z))
        const body = this.world.createRigidBody(
          R.RigidBodyDesc.dynamic()
            .setTranslation(...point.toArray())
            .setRotation(rotation.clone().multiply(g.rotation))
            .setAngularDamping(1.08)
            .setLinearDamping(0.22)
            .setCcdEnabled(true),
        )
        bodies.push(body)
        for (const { parts, xyz, normal } of g.panels)
          for (const part of parts) {
            const vertices = []
            for (const dir of [1, -1])
              for (const i of part)
                vertices.push(
                  ...xyz[i]
                    .clone()
                    .addScaledVector(normal, (dir * g.thickness) / 2)
                    .toArray(),
                )
            const collider = R.ColliderDesc.convexHull(new Float32Array(vertices))
            if (collider)
              this.world.createCollider(collider.setDensity(1.2).setFriction(0.72).setRestitution(0.12), body)
          }
        check(body.numColliders() > 0, 'This shape is too thin. Try a wider cut.')
      }
      for (const { a, b, axis, anchor, hinge, angle } of joints) {
        const desc = R.JointData.revolute(
          anchor.clone().sub(groups[a].center),
          anchor.clone().sub(groups[b].center),
          axis,
        )
        const joint = this.world.createImpulseJoint(desc, bodies[a], bodies[b], true)
        joint.setContactsEnabled(false)
        const half = Math.min(179.95, (hinge.max - hinge.min) / 2) * rad
        joint.setLimits(-half, half)
        if (hinge.powered) {
          joint.setMotorMaxForce(100)
          motors.push({
            joint,
            a,
            b,
            half,
            speed: hinge.speed * rad,
            pos: clamp((angle - midpoint(hinge)) * rad, -half, half),
            sign: 1,
          })
        }
      }
    } catch (e) {
      for (const body of bodies) this.world.removeRigidBody(body)
      throw e
    }
    if (rest) for (const body of bodies) body.sleep()
    if (replaces) this.remove(replaces)
    const id = ++this.serial
    this.items.set(id, { id, d, model, size, body: bodies[0], bodies, motors, running: !!motors.length })
    this.revision++
    return id
  }
  remove(id) {
    const item = this.items.get(id)
    if (!item) return
    if (item.held) this.release(item.held)
    for (const body of item.bodies) this.world.removeRigidBody(body)
    this.items.delete(id)
    this.revision++
  }
  release(user) {
    const hand = this.hands.get(user)
    if (!hand) return
    this.hands.delete(user)
    delete hand.item.held
    hand.body.setAngularDamping(1.08)
  }
  // Only the host stores undo records. A client can restore its own most recent
  // deletion, but cannot choose another player's object or supply a pose.
  forget(user) {
    this.release(user)
    this.deleted.delete(user)
  }
  act(user, m) {
    if (m?.type === 'restore') {
      const history = this.deleted.get(user)
      const entry = history?.at(-1)
      check(entry, 'Nothing to restore.')
      const id = this.add(entry.d, entry.poses[0][0], entry.poses[0][2])
      const item = this.items.get(id)
      item.running = entry.running
      item.bodies.forEach((body, i) => {
        const [x, y, z, a, b, c, w, pin] = entry.poses[i]
        body.setRotation({ x: a, y: b, z: c, w }, true)
        body.setTranslation({ x, y, z }, true)
        if (pin) body.setBodyType(R.RigidBodyType.Fixed, true)
      })
      item.motors.forEach((motor, i) => Object.assign(motor, entry.phases[i]))
      history.pop()
      if (!history.length) this.deleted.delete(user)
      return id
    }
    if (m?.type === 'release') {
      this.release(user)
      return
    }
    if (m?.type === 'place') {
      check(coords(m.at, 2))
      if (m.id != null)
        check(
          this.items.has(m.id) && !this.items.get(m.id).held,
          'The original moved or was deleted. Place a copy instead.',
        )
      return this.add(m.d, ...m.at, 0, false, m.id)
    }
    const item = this.items.get(m?.id)
    if (!item) return
    const { id } = item
    const index = m.part ?? 0
    check(Number.isInteger(index) && index >= 0 && index < item.bodies.length)
    const body = item.bodies[index]
    if (m.type === 'copy') {
      const p = body.translation()
      return this.add(item.d, p.x + (p.x > 5 ? -1 : 1) * item.size.x, p.z + 0.4)
    }
    check(!item.held || item.held === user, 'Someone is holding this object.')
    if (m.type === 'delete') {
      const history = this.deleted.get(user) || []
      history.push({
        d: item.d,
        poses: item.bodies.map(pose),
        running: item.running,
        phases: item.motors.map(({ pos, sign }) => ({ pos, sign })),
      })
      if (history.length > 20) history.shift()
      this.deleted.set(user, history)
      return this.remove(id)
    }
    if (m.type === 'power' && item.motors.length) {
      item.running = !item.running
      for (const { joint } of item.motors) joint.setMotorMaxForce(item.running ? 100 : 0)
      for (const b of item.bodies) b.wakeUp()
      return
    }
    if (m.type === 'pin') {
      this.release(user)
      const pinned = body.isFixed()
      body.setBodyType(pinned ? R.RigidBodyType.Dynamic : R.RigidBodyType.Fixed, true)
      if (pinned) body.wakeUp()
      return
    }
    if (m.type === 'grab') {
      check(!body.isFixed(), 'Unpin this object to move it.')
      this.release(user)
      item.held = user
      body.setAngularDamping(18)
      this.hands.set(user, { item, body, turn: new Vector3(), target: vec(body.translation()) })
    }
    if (m.type === 'move' && item.held === user && this.hands.get(user)?.body === body && coords(m.p, 3)) {
      const [x, y, z] = m.p
      this.hands.get(user).target.set(clamp(x, -10, 10), clamp(y, 0.06, 10), clamp(z, -10, 10))
      if (!coords(m.axis, 3)) return
      // Keep at most 50 ms of motion. Neither high polling rates nor a burst
      // of guest commands can bypass the fixed-step angular speed limit.
      this.hands
        .get(user)
        .turn.add(new Vector3(...m.axis))
        .clampLength(0, maxTurnRate * 0.05)
    }
  }
  step() {
    for (const item of this.items.values())
      if (item.running) {
        for (const motor of item.motors) {
          const { half, joint, speed, a, b } = motor
          motor.pos += motor.sign * speed * this.world.timestep
          if (Math.abs(motor.pos) >= half) {
            motor.pos = Math.sign(motor.pos) * half
            motor.sign = -Math.sign(motor.pos)
          }
          joint.configureMotorPosition(motor.pos, 1200, 60)
          item.bodies[a].wakeUp()
          item.bodies[b].wakeUp()
        }
      }
    for (const hand of this.hands.values()) {
      const { body, target, turn } = hand
      hand.before = new Quaternion().copy(body.rotation()).normalize()
      const delta = turn.clone().clampLength(0, maxTurnRate * this.world.timestep)
      turn.sub(delta)
      body.setAngvel(delta.divideScalar(this.world.timestep), true)
      const vel = target.clone().sub(vec(body.translation())).multiplyScalar(17).clampLength(0, 17)
      vel.y += 14 / 60
      body.setLinvel(vel, true)
    }
    this.world.step()
    for (const { body, before, item } of this.hands.values()) {
      // Asymmetric inertia and contacts can turn a body farther during the solve.
      const q = new Quaternion().copy(body.rotation()).normalize()
      const angle = before.angleTo(q),
        limit = maxTurnRate * this.world.timestep
      if (angle > limit) {
        const limited = before.slerp(q, limit / angle)
        const i = item.bodies.indexOf(body)
        // Rotate about the pinned hinge rather than pulling the seam apart.
        const pinned = item.model.joints.find(
          ({ a, b }) => (a === i && item.bodies[b].isFixed()) || (b === i && item.bodies[a].isFixed()),
        )
        if (pinned) {
          const k = pinned.a === i ? pinned.b : pinned.a
          const fixed = item.bodies[k]
          const offset = (n) => pinned.anchor.clone().sub(item.model.groups[n].center)
          const pivot = offset(k).applyQuaternion(fixed.rotation()).add(fixed.translation())
          body.setTranslation(pivot.sub(offset(i).applyQuaternion(limited)), true)
        }
        body.setRotation(limited, true)
      }
      const actual = vec(body.angvel())
      if (actual.length() > maxTurnRate) body.setAngvel(actual.setLength(maxTurnRate), true)
    }
    for (const item of this.items.values())
      if (
        item.bodies.some((body) => {
          const p = body.translation()
          return !(Math.abs(p.x) < 14 && Math.abs(p.z) < 14 && p.y > -8 && p.y < 28)
        })
      ) {
        if (item.held) this.release(item.held)
        item.bodies.forEach((body, i) => {
          const g = item.model.groups[i]
          body.setTranslation(g.position.clone().add(new Vector3(0, 7, 0)), true)
          body.setRotation(g.rotation, true)
          body.setAngvel(zero, true)
          body.setLinvel(zero, true)
        })
      }
  }
  frame() {
    return Array.from(this.items.values(), ({ id, body, bodies, held, running }) => [
      id,
      ...pose(body),
      held || '',
      bodies.slice(1).map(pose),
      running,
    ])
  }
  dispose() {
    this.world.free()
  }
}
