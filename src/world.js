import { chime, applyEffects, arm, connectedParts, setupEffects } from './effects.js'
import { snapshot, pose, coords } from './snapshot.js'
import R from '@dimforge/rapier3d-compat'
import { Quaternion, Vector3 } from 'three'
import { examples } from './examples.js'
import { clamp } from './pattern.js'
import { tableDesign } from './payload.js'
import {
  play,
  aiHand,
  cancelPlay,
  encourage,
  pickupChoices,
  throwChoices,
  noticeDrop,
  playGrip,
  useItem,
} from './play.js'
import { clearContacts, unstick } from './recovery.js'
import { social, wrapYaw } from './steering.js'
import { behaviours, tag, switchable } from './labels.js'
import { withIdle, driveMotors, startMotion } from './motion.js'
import {
  followGrip,
  direction,
  aimedMuzzle,
  maxLookPitch,
  groundCreature,
  groundIK,
  moveCreature,
  resetInput,
  setupCreature,
} from './creatures.js'
import { rig, midpoint } from './assembly.js'
import { bend, flap, reach } from './drag.js'
const rad = Math.PI / 180
export const maxTurnRate = 240 * rad
export const limit = 36
export const init = () => R.init()
const vec = (v) => new Vector3(v.x, v.y, v.z)
const zero = { x: 0, y: 0, z: 0 }
const check = (ok, reason = 'Invalid action.') => {
  if (!ok) throw Error(reason)
}
function surface(collider, settings, round = false) {
  const { bouncy, slippery, heavy, lightweight } = settings
  collider
    .setDensity((round ? 0.6 : 1.2) * (heavy?.mass ?? 1) * (lightweight?.mass ?? 1))
    .setFriction(slippery?.friction ?? (round ? 0.56 : 0.72))
    .setRestitution(bouncy?.bounce ?? (round ? 0.72 : 0.12))
  if (bouncy) collider.setRestitutionCombineRule(R.CoefficientCombineRule.Max)
  if (slippery)
    collider.setFrictionCombineRule(
      slippery.friction > 0.8 ? R.CoefficientCombineRule.Max : R.CoefficientCombineRule.Min,
    )
  return collider
}
export class Table {
  constructor(random = Math.random) {
    this.random = random
    this.serial = 0
    this.throwSerial = 0
    this.revision = 0
    this.items = new Map()
    this.hands = new Map()
    // Rapier's contact filter runs inside the solver. Use only cached handles
    // here, as querying the world in a hook would re-enter the physics engine.
    this.carriers = new Map()
    this.events = new R.EventQueue(true)
    this.hooks = {
      filterContactPair: (_, __, a, b) =>
        this.carriers.get(a)?.has(b) || this.carriers.get(b)?.has(a) ? null : R.SolverFlags.COMPUTE_IMPULSE,
      filterIntersectionPair: () => true,
    }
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
      const surface = this.world.createCollider(
        R.ColliderDesc.cuboid(w, h, b).setTranslation(x, y, z).setFriction(0.81),
      )
      if (y < 0) this.floor = surface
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
    const original = d
    d = tableDesign(original)
    const source = original === d ? undefined : original
    const model = rig(d)
    d = withIdle(d)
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
    const parts = connectedParts(d, model)
    const bodies = [],
      motors = []
    try {
      for (const [index, g] of groups.entries()) {
        const { settings } = parts[index]
        const point = g.position
          .clone()
          .applyQuaternion(rotation)
          .add(new Vector3(x, y, z))
        const body = this.world.createRigidBody(
          R.RigidBodyDesc.dynamic()
            .setTranslation(...point.toArray())
            .setRotation(rotation.clone().multiply(g.rotation))
            .setAngularDamping(1.08)
            .setGravityScale(settings.floating?.gravity ?? 1)
            .setLinearDamping(0.22)
            .setCcdEnabled(true),
        )
        bodies.push(body)
        // A volume folded into a ball should roll across creases. A flat
        // ball drawing keeps the player's actual cardboard silhouette.
        const sides = g.size.toArray()
        if (groups.length === 1 && tag(d, 'ball') && Math.min(...sides) > 0.75 * Math.max(...sides)) {
          const r = sides.reduce((a, b) => a + b) / 6
          this.world.createCollider(surface(R.ColliderDesc.ball(r), settings, true), body)
          continue
        }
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
            if (collider) this.world.createCollider(surface(collider, settings), body)
          }
        check(body.numColliders() > 0, 'This shape is too thin. Try a wider cut.')
      }
      for (const { i, a, b, axis, anchor, hinge, angle } of joints) {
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
            i,
            mid: midpoint(hinge),
            from: (angle - midpoint(hinge)) * rad,
            pos: clamp((angle - midpoint(hinge)) * rad, -half, half),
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
    const item = {
      id,
      d,
      source,
      model,
      size,
      body: bodies[0],
      bodies,
      motors,
      running: !!motors.length || switchable(d),
    }
    setupEffects(item, parts)
    setupCreature(item, yaw)
    if (item.creature) {
      item.creature.members = new Set([...item.creature.chain.keys()].map((i) => bodies[i].handle))
      item.creature.random = this.random
    }
    startMotion(item)
    this.items.set(id, item)
    this.revision++
    return id
  }
  remove(id) {
    const item = this.items.get(id)
    if (!item) return
    if (item.pilot) this.exit(item.pilot)
    if (item.creature) cancelPlay(this, item)
    if (item.held) this.release(item.held)
    for (const body of item.bodies) this.world.removeRigidBody(body)
    if (this.thrown?.item === item) this.thrown = null
    this.items.delete(id)
    this.revision++
  }
  release(user, tossed = false) {
    const hand = this.hands.get(user)
    if (!hand) return
    this.hands.delete(user)
    if (hand.carrier) {
      this.gripContacts(hand, false)
      delete hand.carrier.carrying
      hand.carrier.swing = null
    }
    delete hand.item.held
    hand.body.setAngularDamping(1.08)
    if (hand.hinge) {
      // Let go without flinging the flap through the rest of its arc.
      const base = hand.item.bodies[hand.hinge.base]
      hand.body.setAngvel(base.angvel(), true)
      hand.body.setLinvel(base.velocityAtPoint(hand.body.translation()), true)
      return
    }
    if (tossed && !hand.carrier && (!hand.item.creature || playGrip(hand.item))) {
      const v = hand.body.linvel()
      if (Math.hypot(v.x, v.y, v.z) > 2.25) this.noteThrow(hand.item, hand.body)
      else noticeDrop(this, hand.item, hand.body)
    }
  }
  noteThrow(item, body, carrier) {
    arm(item, body, carrier)
    this.thrown = { item, body, serial: ++this.throwSerial, age: 0 }
    const c = item.creature
    if (c) {
      // A thrown dog mustn't chase itself. Let the launch clear the ground
      // even if pickup and release both happened between physics steps.
      c.finished = c.inspected = this.throwSerial
      c.grounded = c.onObstacle = false
      c.jumpGrace = 0
      c.tossed = c.leaping = true
    }
  }
  // Only the host stores undo records. A client can restore its own most recent
  // deletion, but cannot choose another player's object or supply a pose.
  forget(user) {
    this.release(user)
    this.exit(user)
    this.deleted.delete(user)
  }
  stopGuide(user) {
    for (const item of this.items.values())
      if (item.creature?.guide === user) {
        item.creature.guide = null
        item.creature.target = null
      }
  }
  exit(user) {
    this.stopGuide(user)
    for (const item of this.items.values())
      if (item.pilot === user) {
        this.release(user)
        resetInput(item)
        delete item.pilot
      }
  }
  interactions(user) {
    for (const item of this.items.values()) {
      if (item.creature?.guide === user) {
        return [...this.items.values()].filter((o) => o !== item && !o.held && playGrip(o)).map((o) => o.id)
      }
      if (item.pilot !== user) continue
      const hand = this.hands.get(user)
      if (hand?.carrier === item) return throwChoices(this, hand).map((o) => o.target.id)
      return pickupChoices(this, item).map((o) => o.item.id)
    }
    return []
  }
  pickup(user, carrier, object) {
    if (carrier.carrying && object == null) return this.release(user)
    const choices = pickupChoices(this, carrier)
    const best = object == null ? choices[0] : choices.find((o) => o.item.id === object)
    check(best, 'Move closer to a Holdable item.')
    this.hold(user, carrier, best.item, best.grip, best.index)
  }
  hold(user, carrier, item, grip, index) {
    // Only an unheld creature with a free hand can lift another unheld
    // object. Joining two distinct chains this way can never close a loop.
    check(carrier !== item && !carrier.held && !carrier.carrying && !item.held)
    this.act(user, { type: 'grab', id: item.id, part: index })
    const hand = this.hands.get(user)
    hand.carrier = carrier
    hand.grip = grip
    hand.index = index
    carrier.carrying = hand.item.id
    this.gripContacts(hand, true)
  }
  gripContacts(hand, held) {
    // Only the connected part in the hand passes through its carrier.
    // A loose scrap on the same sheet is still an ordinary obstacle.
    const parts = new Set([hand.index])
    for (const i of parts) {
      for (const { a, b } of hand.item.model.joints) {
        if (a === i) parts.add(b)
        if (b === i) parts.add(a)
      }
      const body = hand.item.bodies[i]
      if (held) this.carriers.set(body.handle, hand.carrier.creature.members)
      else this.carriers.delete(body.handle)
      for (let k = 0; k < body.numColliders(); k++)
        body.collider(k).setActiveHooks(held ? R.ActiveHooks.FILTER_CONTACT_PAIRS : R.ActiveHooks.NONE)
    }
  }
  launch(item) {
    const t = tag(item.d, 'launcher')
    check(t?.ammo, 'Choose a payload for the Launcher.')
    if (item.cooldown > 0) return
    const hand = this.hands.get(item.held)
    const pilot = hand?.carrier?.pilot ? hand.carrier : item.pilot ? item : null
    const reference = pilot === item ? item.creature.t : hand?.grip
    const { point, rotation } = aimedMuzzle(item, t, pilot?.creature, reference)
    check(
      Math.abs(point.x) < 11.8 && Math.abs(point.z) < 11.8 && point.y >= -0.15 && point.y < 24,
      'Aim the muzzle inside the play area.',
    )
    const id = this.add(t.ammo, point.x, point.z)
    const shot = this.items.get(id)
    const velocity = new Vector3(0, 0, -t.speed).applyQuaternion(rotation)
    // A bullet drawn alongside the barrel already faces the right way.
    // Rotate the pair together when the player turns or carries the gun.
    const linked = item.source && item.source.paper.length > item.d.paper.length
    if (linked) rotation.multiply(direction(t).invert())
    const inverse = rotation.clone().invert()
    const halfExtent = (axis) => {
      const { x, y, z } = axis.clone().applyQuaternion(inverse)
      return shot.size.dot(new Vector3(Math.abs(x), Math.abs(y), Math.abs(z))) / 2
    }
    if (linked || shot.size.length() > 1) {
      const forward = velocity.clone().normalize()
      point.addScaledVector(forward, Math.max(0, halfExtent(forward) - 0.12))
    }
    // The muzzle extends past the tip, sometimes just under the mat as the gun tips over.
    point.y = Math.max(point.y, halfExtent(new Vector3(0, 1, 0)) + 0.006)
    shot.bodies.forEach((b, i) => {
      const g = shot.model.groups[i]
      b.setTranslation(g.position.clone().applyQuaternion(rotation).add(point), true)
      b.setRotation(rotation.clone().multiply(g.rotation), true)
      b.setLinvel(velocity, true)
    })
    if (shot.creature) {
      // Let the payload fly before its walking controller takes over.
      const facing = new Vector3(0, 0, -1).applyQuaternion(rotation)
      shot.creature.yaw = wrapYaw(shot.creature.yaw + Math.atan2(-facing.x, -facing.z))
      this.noteThrow(shot, shot.bodies[shot.creature.root])
    }
    if (!shot.creature) arm(shot, shot.body, hand?.carrier ?? item)
    item.cooldown = t.cooldown
  }
  act(user, m) {
    if (m?.type === 'restore') {
      const history = this.deleted.get(user)
      const entry = history?.at(-1)
      check(entry, 'Nothing to restore.')
      const id = this.add(entry.d, entry.poses[0][0], entry.poses[0][2])
      const item = this.items.get(id)
      item.running = entry.running
      Object.assign(item, entry.motion)
      if (item.creature) {
        item.creature.yaw = entry.yaw
        item.creature.behaviour = entry.behaviour
      }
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
    if (m?.type === 'exit') return this.exit(user)
    if (m?.type === 'stopGuide') return this.stopGuide(user)
    if (m?.type === 'release') {
      if (m.pilot != null && this.hands.get(user)?.actor?.id !== m.pilot) return
      this.release(user, true)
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
      return this.add(item.source ?? item.d, p.x + (p.x > 5 ? -1 : 1) * item.size.x, p.z + 0.4)
    }
    if (m.type === 'inhabit') {
      check(item.creature, 'Add a Creature label first.')
      check(!item.pilot || item.pilot === user, 'This creature is occupied.')
      check(!item.bodies[item.creature.root].isFixed(), 'Unpin the creature first.')
      this.exit(user)
      this.release(user)
      cancelPlay(this, item)
      item.creature.guide = null
      item.creature.target = null
      resetInput(item)
      item.pilot = user
      return
    }
    if (['behaviour', 'guide', 'target', 'interact', 'unstick'].includes(m.type)) {
      const c = item.creature
      check(c, 'Select a creature first.')
      check(!item.pilot || item.pilot === user, 'This creature is occupied.')
      if (m.type === 'unstick') {
        check(!item.held, 'Release the creature first.')
        check(![...c.chain.keys()].some((i) => item.bodies[i].isFixed()), 'Unpin the creature first.')
        cancelPlay(this, item)
        check(unstick(this, item), 'Make some room on the table first.')
      } else if (m.type === 'behaviour') {
        check(behaviours.includes(m.mode))
        if (m.mode === 'off' || social(m.mode)) cancelPlay(this, item)
        c.behaviour = m.mode
        c.roam = c.depart = null
        c.timer = 0.1
      } else if (m.type === 'guide') {
        check(!item.pilot, 'Leave the creature first.')
        check(!c.guide || c.guide === user, 'Someone is guiding this creature.')
        this.stopGuide(user)
        cancelPlay(this, item)
        c.target = c.roam = null
        c.guide = user
      } else if (c.guide === user && m.type === 'interact') {
        this.stopGuide(user)
        encourage(this, item, this.items.get(m.object))
      } else if (c.guide === user) {
        check(coords(m.at, 2))
        c.target = { x: clamp(m.at[0], -11.2, 11.2), z: clamp(m.at[1], -11.2, 11.2) }
        // Keep the last point, but release the guide so late cursor updates are ignored.
        if (m.commit === true) c.guide = null
      }
      return
    }
    if (m.type === 'drive' || m.type === 'pickup' || m.type === 'use') {
      check(item.pilot === user, 'Inhabit this creature first.')
      if (m.type === 'pickup') return this.pickup(user, item, m.object)
      if (m.type === 'use') {
        if (m.aim != null) {
          check(coords(m.aim, 3) && Math.abs(Math.hypot(...m.aim) - 1) < 0.001 && m.object == null)
          return useItem(this, user, item, undefined, m.aim)
        }
        if (m.object == null) return useItem(this, user, item)
        const hand = this.hands.get(user)
        check(hand?.carrier === item, 'Pick up an item first.')
        const goal = throwChoices(this, hand).find((o) => o.target.id === m.object)
        check(goal, 'Face a target within reach.')
        return useItem(this, user, item, goal)
      }
      check(coords(m.move, 2) && Number.isFinite(m.yaw) && Math.abs(m.yaw) <= Math.PI + 0.001)
      check(m.pitch === undefined || (Number.isFinite(m.pitch) && Math.abs(m.pitch) <= maxLookPitch))
      check(m.climb === undefined || (Number.isFinite(m.climb) && Math.abs(m.climb) <= 1))
      check(m.brake === undefined || typeof m.brake === 'boolean')
      item.creature.move = m.move
      if (item.creature.car) item.creature.lookOffset = wrapYaw(m.yaw - item.creature.yaw)
      else item.creature.yaw = m.yaw
      item.creature.climb = m.climb ?? 0
      item.creature.brake = m.brake === true
      if (m.pitch !== undefined) item.creature.pitch = m.pitch
      item.creature.jump ||= m.jump === true
      return
    }
    if (m.type === 'ragdoll' && item.creature) {
      check(!item.pilot || item.pilot === user, 'This creature is occupied.')
      item.ragdoll = !item.ragdoll
      if (item.ragdoll) {
        cancelPlay(this, item)
        if (item.carrying || this.hands.get(user)?.actor === item) this.release(user)
      }
      for (const b of item.bodies) b.wakeUp()
      return
    }
    // A player can always take an item from an autonomous creature.
    const holder = this.hands.get(item.held)?.carrier
    if (
      holder &&
      m.pilot == null &&
      item.held === aiHand(holder) &&
      ['grab', 'pin', 'delete'].includes(m.type)
    )
      cancelPlay(this, holder)
    check(!item.held || item.held === user, 'Someone is holding this object.')
    if (m.type === 'note') return chime(item)
    if (m.type === 'fire') {
      check(!item.pilot || item.pilot === user)
      return this.launch(item)
    }
    if (m.type === 'clip') {
      check(Number.isInteger(m.clip) && m.clip >= -1 && m.clip < (item.d.clips?.length ?? 0))
      item.clip = m.clip
      item.state = 'change'
      if (m.clip >= 0) item.running = true
      return
    }
    if (m.type === 'delete') {
      const history = this.deleted.get(user) || []
      history.push({
        d: item.source ?? item.d,
        poses: item.bodies.map(pose),
        running: item.running,
        motion: {
          clock: item.clock,
          clip: item.clip,
          age: item.age,
          state: item.state,
          ragdoll: item.ragdoll,
        },
        yaw: item.creature?.yaw,
        behaviour: item.creature?.behaviour,
        phases: item.motors.map(({ pos, from }) => ({ pos, from })),
      })
      if (history.length > 20) history.shift()
      this.deleted.set(user, history)
      return this.remove(id)
    }
    if (m.type === 'power' && (item.motors.length || switchable(item.d))) {
      item.running = !item.running
      for (const { joint } of item.motors) joint.setMotorMaxForce(item.running ? 100 : 0)
      for (const b of item.bodies) b.wakeUp()
      return
    }
    if (m.type === 'pin') {
      cancelPlay(this, item)
      this.release(user)
      const pinned = body.isFixed()
      body.setBodyType(pinned ? R.RigidBodyType.Dynamic : R.RigidBodyType.Fixed, true)
      if (pinned) body.wakeUp()
      return
    }
    if (m.type === 'grab') {
      check(!body.isFixed(), 'Unpin this object to move it.')
      const hand = { item, body, turn: new Vector3(), target: vec(body.translation()) }
      if (m.pilot != null) {
        const actor = this.items.get(m.pilot)
        check(actor?.pilot === user && actor !== item && !actor.held && !actor.ragdoll && !actor.carrying)
        check(!item.held && coords(m.at, 3))
        const root = actor.bodies[actor.creature.root]
        const point = new Vector3(...m.at)
        check(point.distanceTo(root.translation()) <= reach + 0.2, 'Move closer to grab that.')
        let near = false
        for (let k = 0; k < body.numColliders() && !near; k++) {
          const hit = body.collider(k).projectPoint(point, true)
          near = hit && point.distanceTo(hit.point) < 0.4
        }
        check(near, 'That piece moved. Try again.')
        hand.actor = actor
        hand.root = root
        hand.relative = hand.target.clone().sub(root.translation())
        hand.offset = point.sub(hand.target).applyQuaternion(new Quaternion().copy(body.rotation()).invert())
        hand.hinge = flap(item.model, index, (i) => item.bodies[i].isFixed())
        if (hand.hinge)
          hand.angle = bend(hand.hinge, body.rotation(), item.bodies[hand.hinge.base].rotation())
      }
      if (!item.carrying || !playGrip(item)) cancelPlay(this, item)
      this.release(user)
      item.held = user
      body.setAngularDamping(18)
      this.hands.set(user, hand)
    }
    const hand = this.hands.get(user)
    if (m.type === 'move' && item.held === user && hand?.body === body && hand.actor?.id === m.pilot) {
      if (hand.hinge) {
        if (Number.isFinite(m.angle)) hand.angle = clamp(m.angle, -hand.hinge.limit, hand.hinge.limit)
        return
      }
      if (hand.actor) {
        if (coords(m.relative, 3)) hand.relative.fromArray(m.relative)
        return
      }
      if (!coords(m.p, 3)) return
      const [x, y, z] = m.p
      hand.target.set(clamp(x, -10, 10), clamp(y, 0.06, 10), clamp(z, -10, 10))
      if (!coords(m.axis, 3)) return
      // Keep at most 50 ms of motion. Neither high polling rates nor a burst
      // of guest commands can bypass the fixed-step angular speed limit.
      hand.turn.add(new Vector3(...m.axis)).clampLength(0, maxTurnRate * 0.05)
    }
  }
  step() {
    const dt = this.world.timestep
    if (this.thrown && ((this.thrown.age += dt) > 9 || this.thrown.item.held || this.thrown.body.isFixed()))
      this.thrown = null
    for (const item of this.items.values()) {
      if (item.cooldown > 0) item.cooldown -= dt
      play(this, item, dt)
      const state = moveCreature(item, dt, this)
      const run = item.running && !item.ragdoll
      if (!run) item.state = state
      if (run) {
        driveMotors(item, state, dt)
        if (state === 'walk' && item.creature.t.ik) groundIK(item)
      }
      for (const { joint, a, b, pos, inChain } of item.motors) {
        joint.setMotorMaxForce(run ? 100 : 0)
        if (!run) continue
        // Supported limbs also get a post-solve correction. A softer motor
        // lets the joint yield under contact instead of fighting that correction.
        if (inChain && item.creature.supported) joint.configureMotorPosition(pos, 180, 24)
        else joint.configureMotorPosition(pos, 1200, 60)
        item.bodies[a].wakeUp()
        item.bodies[b].wakeUp()
      }
    }
    for (const hand of this.hands.values()) {
      if (hand.carrier) followGrip(hand)
      const { body, target, turn } = hand
      hand.before = new Quaternion().copy(body.rotation()).normalize()
      if (hand.actor) {
        const root = vec(hand.root.translation())
        const offset = hand.offset.clone().applyQuaternion(hand.before)
        const point = offset.clone().add(body.translation())
        if (hand.actor.held || hand.actor.ragdoll || point.distanceTo(root) > reach + 0.6) {
          this.release(hand.item.held)
          continue
        }
        if (hand.hinge) {
          // Drive along the arc so the grab doesn't lift an unpinned support.
          const base = hand.item.bodies[hand.hinge.base]
          const error = hand.angle - bend(hand.hinge, hand.before, base.rotation())
          const spin = hand.hinge.axis
            .clone()
            .applyQuaternion(hand.before)
            .multiplyScalar(clamp(error * 17, -maxTurnRate, maxTurnRate))
          const arm = hand.hinge.arm.clone().applyQuaternion(hand.before)
          body.setAngvel(spin.clone().add(base.angvel()), true)
          body.setLinvel(spin.cross(arm).add(base.velocityAtPoint(body.translation())), true)
          continue
        }
        target.copy(hand.relative).add(offset).clampLength(0, reach).add(root).sub(offset)
      }
      const delta = turn.clone().clampLength(0, maxTurnRate * this.world.timestep)
      turn.sub(delta)
      body.setAngvel(delta.divideScalar(this.world.timestep), true)
      const vel = target.clone().sub(vec(body.translation())).multiplyScalar(17).clampLength(0, 17)
      const carrier = hand.carrier
      if (carrier && (carrier.held || carrier.creature.tossed || tag(hand.item.d, 'launcher'))) {
        // Correct grip error relative to the moving carrier, including in flight.
        vel.add(carrier.bodies[carrier.creature.root].linvel()).clampLength(0, 20)
      } else vel.y += 14 / 60
      body.setLinvel(vel, true)
    }
    applyEffects(this, dt)
    if (this.carriers.size) this.world.step(this.events, this.hooks)
    else this.world.step()
    for (const item of this.items.values()) {
      groundCreature(item, dt)
      clearContacts(this, item, dt)
    }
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
    return Array.from(this.items.values(), snapshot)
  }
  dispose() {
    this.events.free()
    this.world.free()
  }
}
