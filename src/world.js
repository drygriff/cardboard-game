import R from '@dimforge/rapier3d-compat'
import { Quaternion, Vector3 } from 'three'
import { examples } from './examples.js'
import { compile, clamp } from './pattern.js'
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
    const model = compile(d)
    const { size, panels, thickness } = model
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
    const shapes = []
    for (const { parts, xyz, normal } of panels) {
      for (const part of parts) {
        const vertices = []
        for (const dir of [1, -1])
          for (const i of part)
            vertices.push(
              ...xyz[i]
                .clone()
                .addScaledVector(normal, (dir * thickness) / 2)
                .toArray(),
            )
        const collider = R.ColliderDesc.convexHull(new Float32Array(vertices))
        if (collider) shapes.push(collider.setDensity(1.2).setFriction(0.72).setRestitution(0.12))
      }
    }
    check(shapes.length, 'This shape is too thin. Try a wider cut.')
    const body = this.world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(x, y, z)
        .setRotation(rotation)
        .setAngularDamping(1.08)
        .setLinearDamping(0.22)
        .setCcdEnabled(true),
    )
    try {
      for (const shape of shapes) this.world.createCollider(shape, body)
    } catch (e) {
      this.world.removeRigidBody(body)
      throw e
    }
    if (rest) body.sleep()
    if (replaces) this.remove(replaces)
    const id = ++this.serial
    this.items.set(id, { id, d, model, size, body })
    this.revision++
    return id
  }
  remove(id) {
    const item = this.items.get(id)
    if (!item) return
    if (item.held) this.release(item.held)
    this.world.removeRigidBody(item.body)
    this.items.delete(id)
    this.revision++
  }
  release(user) {
    const hand = this.hands.get(user)
    if (!hand) return
    this.hands.delete(user)
    delete hand.item.held
    hand.item.body.setAngularDamping(1.08)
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
      const id = this.add(entry.d, entry.position.x, entry.position.z)
      const { body } = this.items.get(id)
      body.setRotation(entry.rotation, true)
      body.setTranslation(entry.position, true)
      if (entry.pinned) body.setBodyType(R.RigidBodyType.Fixed, true)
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
    const { body, id } = item
    if (m.type === 'copy') {
      const p = body.translation()
      return this.add(item.d, p.x + (p.x > 5 ? -1 : 1) * item.size.x, p.z + 0.4)
    }
    check(!item.held || item.held === user, 'Someone is holding this object.')
    if (m.type === 'delete') {
      const history = this.deleted.get(user) || []
      history.push({
        d: item.d,
        position: body.translation(),
        rotation: body.rotation(),
        pinned: body.isFixed(),
      })
      if (history.length > 20) history.shift()
      this.deleted.set(user, history)
      return this.remove(id)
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
      this.hands.set(user, { item, target: vec(body.translation()) })
    }
    if (m.type === 'move' && item.held === user && coords(m.p, 3)) {
      const [x, y, z] = m.p
      this.hands.get(user).target.set(clamp(x, -10, 10), clamp(y, 0.06, 10), clamp(z, -10, 10))
      if (!coords(m.axis, 3)) return
      const axis = new Vector3(...m.axis)
      const rot = new Quaternion().setFromAxisAngle(
        axis.clone().normalize(),
        Math.min(axis.length(), Math.PI / 2),
      )
      body.setRotation(rot.multiply(new Quaternion().copy(body.rotation())), true)
      body.setAngvel(zero, true)
    }
  }
  step() {
    for (const {
      item: { body },
      target,
    } of this.hands.values()) {
      const vel = target.clone().sub(vec(body.translation())).multiplyScalar(17).clampLength(0, 17)
      vel.y += 14 / 60
      body.setLinvel(vel, true)
    }
    this.world.step()
    for (const { body } of this.items.values()) {
      const p = body.translation()
      if (!(Math.abs(p.x) < 14 && Math.abs(p.z) < 14 && p.y > -2 && p.y < 28)) {
        body.setTranslation({ x: 0, y: 5, z: 0 }, true)
        body.setAngvel(zero, true)
        body.setLinvel(zero, true)
      }
    }
  }
  frame() {
    return Array.from(this.items.values(), ({ id, body, held }) => {
      const { x, y, z } = body.translation(),
        q = body.rotation()
      return [id, x, y, z, q.x, q.y, q.z, q.w, body.isFixed(), held || '']
    })
  }
  dispose() {
    this.world.free()
  }
}
