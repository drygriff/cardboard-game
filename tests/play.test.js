import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Table, init } from '../src/world.js'
import { examples, walker } from '../src/examples.js'
import { describe, examplesForDescription, pellet } from '../src/describe.js'
import { basketball, hoop, soccerGoal, sword } from '../src/playthings.js'
import { sheet, compile } from '../src/pattern.js'
import { tag } from '../src/motion.js'
import { carryTarget, pointOn } from '../src/creatures.js'
import { targetChoices, actionFor } from '../src/play.js'
import { nearestSurface } from '../src/steering.js'
import { Vector3 } from 'three'
import { bend, flap } from '../src/drag.js'
await init()
const character = (kind) => describe(examplesForDescription(kind), kind)
const smallPerson = (words = 'person throwable') =>
  describe({ ...examplesForDescription('person'), scale: 0.3 }, words)
const root = (o) => o.bodies[o.creature.root].translation()
function simulate(run) {
  const t = new Table(() => 0.3)
  t.reset(true)
  const add = (design, x = 0, z = 0) => t.items.get(t.add(design, x, z, 0, true))
  const act = (o, type, args = {}) => t.act('player', { id: o.id, type, ...args })
  const until = (condition, frames = 480) => {
    for (let i = 0; i < frames; i++) {
      t.step()
      if (condition()) return
    }
    assert.fail('Condition not reached in ' + frames + ' frames')
  }
  try {
    run({ t, add, act, until })
  } finally {
    t.dispose()
  }
}
test('a pilot can stop, release and reverse an unpinned door without moving the building', () =>
  simulate(({ t, add, act }) => {
    const house = add(examples()[0][0])
    const pilot = add(walker(), 0, 3)
    act(pilot, 'inhabit')
    const [wall, door] = house.bodies
    const start = new Vector3().copy(wall.translation())
    const hinge = flap(house.model, 1, () => false)
    const degrees = () => 55 - (bend(hinge, door.rotation(), wall.rotation()) * 180) / Math.PI
    const args = { pilot: pilot.id, part: 1 }
    const pull = (angle) => {
      act(house, 'grab', { ...args, at: new Vector3().copy(door.translation()).toArray() })
      act(house, 'move', { ...args, angle })
      for (let i = 0; i < 55; i++) t.step()
      act(house, 'release', args)
      for (let i = 0; i < 60; i++) t.step()
      return degrees()
    }
    assert.ok(pull(4) < 1)
    assert.ok(Math.abs(pull(-0.26) - 70) < 1)
    assert.ok(Math.abs(pull(-4) - 110) < 1)
    assert.ok(pull(4) < 1)
    assert.ok(start.distanceTo(wall.translation()) < 0.02)
    assert.equal(pilot.pilot, 'player')
  }))

test('pilot drags work on plain scraps and respect reach, ownership and interruptions', () =>
  simulate(({ t, add, act }) => {
    const pilot = add(walker())
    const scrap = add({ ...sheet(), scale: 0.3 }, 1.8)
    const far = add(sheet(), 7)
    const args = { pilot: pilot.id }
    const grab = (o) => act(o, 'grab', { ...args, at: new Vector3().copy(o.body.translation()).toArray() })
    act(pilot, 'inhabit')
    assert.throws(() => grab(pilot))
    assert.throws(() => grab(far), /closer/)
    assert.throws(() => act(far, 'grab', { ...args, at: [1, 0, 0] }), /moved/)
    act(scrap, 'pin')
    assert.throws(() => grab(scrap), /Unpin/)
    act(scrap, 'pin')
    grab(scrap)
    assert.throws(() => t.act('other', { type: 'grab', id: scrap.id }), /holding/)
    act(scrap, 'move', { ...args, relative: [1.5, 1, 0] })
    for (let i = 0; i < 30; i++) t.step()
    assert.ok(scrap.body.translation().y > 1)
    act(pilot, 'drive', { move: [0, -1], yaw: 0 })
    for (let i = 0; i < 35; i++) t.step()
    assert.ok(scrap.body.translation().z < -0.6)
    act(pilot, 'ragdoll')
    assert.ok(!scrap.held)
    assert.throws(() => grab(scrap))
    act(pilot, 'ragdoll')
    grab(scrap)
    t.forget('player')
    assert.ok(!scrap.held && !t.hands.size)
  }))

test('recipes resolve compound targets and pair keys independently of names', () => {
  for (const [noun, goal, match] of [
    ['basketball', 'basketball hoop', 'basketball'],
    ['soccer ball', 'soccer net', 'soccer'],
    ['football', 'football goal', 'soccer'],
  ]) {
    const d = describe(sheet(), noun),
      target = describe(sheet(), goal)
    assert.equal(tag(d, 'ball').match, match)
    assert.ok(tag(d, 'holdable') && tag(d, 'projectile'))
    assert.equal(actionFor(d), 'Throw')
    assert.equal(tag(target, 'target').match, match)
    assert.equal(actionFor(target), undefined)
  }
  for (const noun of ['sword', 'hammer', 'bat']) assert.equal(actionFor(describe(sheet(), noun)), 'Swing')
  const invalid = basketball()
  tag(invalid, 'ball').match = 123
  assert.throws(() => compile(invalid), /pairing/)
})
test('matching targets are weighted more heavily and other pairings stay available', () =>
  simulate(({ t, add }) => {
    const basket = add(hoop(), 0, -4),
      net = add(soccerGoal(), 0, 4)
    for (const [design, preferred] of [
      [basketball(), basket],
      [basketball(true), net],
      [describe(pellet(), 'throwable'), null],
    ]) {
      const ball = add({ ...design, name: 'untitled' })
      const list = targetChoices(t, ball, { x: 0, y: 0, z: 0 })
      assert.equal(list.length, 2)
      assert.ok(list.every((o) => o.weight > 0))
      if (preferred) assert.equal(list.sort((a, b) => b.weight - a.weight)[0].target, preferred)
    }
  }))
test('pilot highlights follow grip range, ownership and the actual pickup order', () =>
  simulate(({ t, add, act }) => {
    const actor = add(walker())
    const custom = add(describe(pellet(), 'holdable'), 0.4, -1.2)
    const blade = add(sword(), -1.5, -1)
    const pinned = add(basketball(), 0.6, -1)
    const busy = add(basketball(), -0.6, -1)
    add(basketball(), 0, 7)
    add(pellet(), 0, -1)
    add(soccerGoal(), 0, -2)
    act(pinned, 'pin')
    t.act('other', { type: 'grab', id: busy.id })
    act(actor, 'inhabit')
    assert.deepEqual(t.interactions('other'), [])
    assert.deepEqual(t.interactions('player'), [custom.id, blade.id])
    act(actor, 'pickup')
    assert.equal(actor.carrying, custom.id)
    assert.deepEqual(t.interactions('player'), [])
    act(actor, 'pickup')
    act(actor, 'ragdoll')
    assert.deepEqual(t.interactions('player'), [])
    act(actor, 'ragdoll')
    act(custom, 'delete')
    assert.deepEqual(t.interactions('player'), [blade.id])
    act(actor, 'exit')
    assert.deepEqual(t.interactions('player'), [])
  }))
test('creature pickup requires an explicit grip or throwable and respects pins, ownership and self', () =>
  simulate(({ t, add, act }) => {
    const actor = add(smallPerson())
    const plain = add(smallPerson('person'), -1, 0)
    const passenger = add(smallPerson('person holdable'), 0.5, -0.5)
    const pinned = add(smallPerson(), 1, 0)
    act(pinned, 'pin')
    act(actor, 'guide')
    assert.deepEqual(t.interactions('player'), [passenger.id])
    act(actor, 'inhabit')
    assert.deepEqual(t.interactions('player'), [passenger.id])
    for (const o of [actor, plain, pinned]) assert.throws(() => act(actor, 'pickup', { object: o.id }))
    act(actor, 'pickup')
    act(actor, 'use')
    assert.equal(actor.carrying, passenger.id)
    assert.ok(!t.thrown)
    act(actor, 'pickup')
    t.act('guest', { id: passenger.id, type: 'grab' })
    assert.deepEqual(t.interactions('player'), [])
    const manual = smallPerson()
    manual.labels = manual.labels.filter((l) => l.word !== 'holdable')
    const tossable = add(manual, 0, -1)
    act(actor, 'pickup')
    assert.equal(t.hands.get('player').index, tossable.creature.root)
    act(actor, 'use')
    assert.equal(t.thrown.item, tossable)
  }))
test('pilots can lift, drop and throw a chain without losing inner grips or forming a cycle', () =>
  simulate(({ t, add, act, until }) => {
    const top = add(character('person'))
    const middle = add(smallPerson(), 0.65, -0.36)
    const end = add(smallPerson(), 1, -0.8)
    const guest = (user, o, type, extra = {}) => t.act(user, { id: o.id, type, ...extra })
    act(top, 'inhabit')
    guest('two', middle, 'inhabit')
    guest('three', end, 'inhabit')
    guest('two', middle, 'pickup', { object: end.id })
    assert.deepEqual(t.interactions('player'), [middle.id])
    act(top, 'pickup')
    assert.deepEqual(t.interactions('three'), [])
    assert.throws(() => guest('three', end, 'pickup', { object: middle.id }))
    act(top, 'pickup')
    assert.equal(middle.carrying, end.id)
    act(top, 'pickup', { object: middle.id })
    for (let i = 0; i < 90; i++) t.step()
    assert.equal(middle.held, 'player')
    assert.equal(end.held, 'two')
    const start = root(middle).z
    act(top, 'use', { aim: [0, 0, -1] })
    assert.ok(!top.carrying && !middle.held)
    assert.equal(t.thrown.item, middle)
    assert.equal(end.body.linvel().z, middle.body.linvel().z)
    for (let i = 0; i < 25; i++) t.step()
    assert.ok(root(middle).z < start - 2 && !middle.creature.grounded)
    const grip = pointOn(end, tag(end.d, 'holdable')).point
    assert.ok(grip.distanceTo(carryTarget(middle).point) < 0.3)
    until(() => middle.creature.grounded)
    assert.equal(middle.pilot, 'two')
    assert.equal(middle.carrying, end.id)
    guest('two', middle, 'use')
    assert.equal(t.thrown.item, end)
    assert.ok(!end.held && !t.hands.size)
  }))
test('a guided carrier keeps its passenger while lifted, then resumes its action on landing', () =>
  simulate(({ t, add, act, until }) => {
    const top = add(character('person'))
    const middle = add(smallPerson(), 0.65, -0.36)
    const end = add(smallPerson(), 1, -0.8)
    act(top, 'inhabit')
    act(middle, 'behaviour', { mode: 'off' })
    act(end, 'behaviour', { mode: 'off' })
    t.act('guest', { id: middle.id, type: 'guide' })
    t.act('guest', { id: middle.id, type: 'interact', object: end.id })
    until(() => middle.carrying === end.id)
    act(top, 'pickup', { object: middle.id })
    for (let i = 0; i < 240; i++) t.step()
    assert.equal(middle.carrying, end.id)
    act(top, 'use')
    assert.equal(t.thrown.item, middle)
    until(() => middle.creature.grounded)
    assert.equal(middle.carrying, end.id)
    until(() => t.thrown?.item === end)
    assert.ok(!t.hands.size)
  }))
test('a quiet offer of a labeled creature leads to autonomous play and disconnect releases only its own grip', () =>
  simulate(({ t, add, act, until }) => {
    const actor = add(character('person'))
    const passenger = add(smallPerson(), 0.65, -0.36)
    const child = add(smallPerson(), 1, -0.8)
    act(passenger, 'inhabit')
    act(passenger, 'pickup', { object: child.id })
    t.act('guest', { id: passenger.id, type: 'grab' })
    t.act('guest', { type: 'release' })
    assert.equal(actor.creature.intent.item, passenger)
    until(() => actor.carrying === passenger.id)
    t.forget('player')
    assert.equal(actor.carrying, passenger.id)
    assert.ok(!passenger.pilot && !child.held)
    until(() => t.thrown?.item === passenger)
    assert.ok(!t.hands.size)
  }))
test('carrying a ball highlights eligible targets in throw order as the pilot turns', () =>
  simulate(({ t, add, act }) => {
    const actor = add(walker(), 0, 2)
    const ball = add(basketball(), 0.4, 1)
    const basket = add(hoop(), -1, -5)
    const net = add(soccerGoal(), 0, -2)
    const behind = add(soccerGoal(), 0, 7)
    act(actor, 'inhabit')
    assert.deepEqual(t.interactions('player'), [ball.id])
    act(actor, 'pickup')
    assert.deepEqual(t.interactions('player'), [basket.id, net.id])
    act(actor, 'drive', { yaw: Math.PI, move: [0, 0] })
    assert.deepEqual(t.interactions('player'), [behind.id])
    act(actor, 'use')
    assert.equal(t.thrown.item, ball)
    assert.ok(ball.body.linvel().z > 0)
    assert.deepEqual(t.interactions('player'), [ball.id])
  }))
test('human AI takes a real shot through the opening and lets go of the ball', () =>
  simulate(({ t, add, until }) => {
    const actor = add(character('person'), 0, 3),
      ball = add(basketball(), 0.9, 3),
      basket = add(hoop(), 0, -2)
    until(() => actor.carrying === ball.id)
    until(() => !ball.held)
    assert.equal(t.thrown?.item, ball)
    assert.ok(ball.body.linvel().y > 1)
    const aim = () => pointOn(basket, tag(basket.d, 'target')).point
    until(() => ball.body.translation().y > aim().y + 0.4)
    until(() => ball.body.translation().y < aim().y)
    const p = ball.body.translation(),
      q = aim()
    assert.ok(Math.hypot(p.x - q.x, p.z - q.z) < 0.15)
    until(() => ball.body.translation().y < aim().y - 0.35)
    assert.ok(!t.hands.size)
  }))
test('a player can shoot a soccer ball, basketball or custom throwable through a soccer goal', () => {
  for (const d of [basketball(true), basketball(), describe(pellet(), 'throwable')]) {
    simulate(({ t, add, act, until }) => {
      const actor = add(character('person'), 0, 3)
      const ball = add(d, 0.9, 3)
      const net = add(soccerGoal(), 0, -2)
      const aim = () => pointOn(net, tag(net.d, 'target')).point
      act(actor, 'inhabit')
      for (let i = 0; i < 60; i++) t.step()
      act(actor, 'pickup')
      assert.equal(actor.carrying, ball.id)
      for (let i = 0; i < 50; i++) t.step()
      act(actor, 'use')
      assert.equal(t.thrown.item, ball)
      assert.ok(!actor.carrying && !ball.held)
      until(() => ball.body.translation().z < aim().z, 90)
      const p = ball.body.translation(),
        q = aim()
      assert.ok(Math.hypot(p.x - q.x, p.y - q.y) < 0.15)
    })
  }
})
test('a dog stops at the wall of a thrown house and never tries to carry it', () =>
  simulate(({ t, add, act, until }) => {
    const dog = add(character('dog'), 0, 6),
      house = add(examples()[0][0])
    act(house, 'grab')
    house.body.setLinvel({ x: 0, y: 2.7, z: 0 }, true)
    act(house, 'release')
    const serial = t.thrown.serial
    until(() => dog.creature.finished === serial, 200)
    assert.equal(dog.state, 'idle')
    assert.equal(dog.carrying, undefined)
    const p = root(dog),
      wall = nearestSurface(house, p)
    assert.ok(Math.hypot(p.x - wall.x, p.z - wall.z) < 1)
    assert.ok(Math.abs(p.z - house.body.translation().z) > 1.55)
    for (let i = 0; i < 45; i++) t.step()
    assert.equal(dog.state, 'idle')
  }))
test('dogs fetch a small throw, carry and drop it, and let players take it', () =>
  simulate(({ t, add, act, until }) => {
    const dog = add(character('dog'), 0, 4),
      ball = add(basketball())
    act(ball, 'grab')
    ball.body.setLinvel({ x: 0, y: 3, z: 0 }, true)
    act(ball, 'release')
    until(() => dog.carrying === ball.id)
    until(() => ball.body.translation().y > 0.42)
    until(() => !ball.held)
    assert.ok(!dog.carrying)
    until(() => dog.carrying === ball.id, 700)
    act(ball, 'grab')
    assert.equal(ball.held, 'player')
    assert.ok(!dog.carrying)
    assert.equal(t.hands.size, 1)
    act(ball, 'release')
  }))
test('a swing keys the hand and shoulder, leaves legs free and can be interrupted', () =>
  simulate(({ t, add, act, until }) => {
    const person = add(character('person')),
      blade = add(sword(), 1, 0)
    const swing = person.d.clips.find((c) => c.state === 'swing')
    assert.equal(swing.loop, false)
    for (const [i, f] of person.d.folds.entries()) {
      if (/knee|hip/.test(f.role)) assert.ok(swing.frames.every((k) => k[i] == null))
      if (f.role === 'right shoulder') assert.ok(new Set(swing.frames.map((k) => k[i])).size > 2)
    }
    until(() => person.swing)
    assert.equal(person.carrying, blade.id)
    until(() => person.swing?.time > 0.45)
    assert.equal(t.frame()[0][16], 'swing')
    act(person, 'behaviour', { mode: 'off' })
    assert.ok(!blade.held && !person.carrying && !person.swing && !t.hands.size)
    act(person, 'inhabit')
    act(person, 'pickup')
    act(person, 'use')
    assert.ok(person.swing)
    act(person, 'exit')
    assert.ok(!blade.held && !person.carrying)
  }))
test('human AI fires a launcher and releases ordinary items on a takeover or deletion', () =>
  simulate(({ t, add, act, until }) => {
    const person = add(character('person')),
      weapon = add(describe(pellet(), 'pistol'), 1, 0)
    until(() => t.items.size === 3)
    assert.equal(person.carrying, weapon.id)
    act(person, 'guide')
    assert.ok(!weapon.held)
    act(person, 'stopGuide')
    act(weapon, 'delete')
    const scrap = add(describe(pellet(), 'holdable'), -1, 1)
    until(() => person.carrying === scrap.id, 800)
    act(person, 'delete')
    assert.ok(!scrap.held && !t.hands.size)
  }))
test('the guide releases control on a suggestion and the creature chooses its own throw with AI off', () =>
  simulate(({ t, add, act, until }) => {
    const person = add(character('person'), 0, 4)
    const ball = add(basketball(), 0, 0)
    const other = add(sword(), 1, 4)
    const basket = add(hoop(), -5, 0)
    const net = add(soccerGoal(), 0, -5)
    act(person, 'behaviour', { mode: 'off' })
    act(person, 'guide')
    act(person, 'target', { at: [-6, 0] })
    assert.deepEqual(t.interactions('player'), [ball.id, other.id])
    t.act('guest', { type: 'interact', id: person.id, object: other.id })
    assert.equal(person.creature.guide, 'player')
    act(person, 'interact', { object: ball.id })
    assert.ok(!person.creature.guide && !person.creature.target)
    assert.deepEqual(t.interactions('player'), [])
    act(person, 'target', { at: [5, 4] })
    until(() => person.carrying === ball.id, 200)
    act(person, 'interact', { object: net.id })
    assert.equal(person.creature.intent.target, basket)
    until(() => t.thrown?.item === ball)
    assert.ok(ball.body.linvel().x < -4)
    assert.equal(person.creature.behaviour, 'off')
    act(person, 'guide')
    act(person, 'target', { at: [4, 1] })
    until(() => root(person).x > 3)
    assert.ok(!t.hands.size && !person.creature.intent)
  }))
test('a single fetch tracks a moving toy and ignores later clicks until a new guide starts', () =>
  simulate(({ t, add, act, until }) => {
    const dog = add(character('dog'), 0, 4)
    const ball = add(basketball())
    const other = add(basketball(true), -5, 4)
    act(dog, 'guide')
    act(dog, 'interact', { object: ball.id })
    until(() => root(dog).z < 3)
    ball.body.setTranslation({ x: 3, y: 0.18, z: 0 }, true)
    t.noteThrow(other, other.body)
    until(() => dog.carrying === ball.id)
    assert.ok(root(dog).x > 1.8)
    act(dog, 'target', { at: [0, 4], commit: true })
    act(dog, 'interact', { object: other.id })
    assert.equal(dog.carrying, ball.id)
    assert.ok(!dog.creature.guide && !dog.creature.target)
    act(dog, 'guide')
    assert.ok(!ball.held && !dog.creature.intent)
    t.forget('player')
    assert.ok(!other.held && !dog.creature.guide && !dog.creature.intent && !t.hands.size)
  }))
test('suggestions respect pins, player hands, deletion and changes of mind', () =>
  simulate(({ t, add, act, until }) => {
    const person = add(character('person'), 0, 4)
    const blade = add(sword())
    const ball = add(basketball(), 3, 0)
    act(person, 'guide')
    act(blade, 'pin')
    act(person, 'interact', { object: blade.id })
    until(() => !person.creature.intent)
    assert.ok(root(person).z < 1.5 && blade.body.isFixed() && !person.carrying)
    act(blade, 'pin')
    act(person, 'guide')
    act(person, 'interact', { object: blade.id })
    until(() => person.swing)
    act(person, 'guide')
    act(person, 'interact', { object: ball.id })
    assert.ok(!person.carrying && !person.swing && !blade.held)
    t.act('guest', { type: 'grab', id: ball.id })
    until(() => !person.creature.intent)
    assert.equal(ball.held, 'guest')
    act(person, 'guide')
    assert.throws(() => act(person, 'interact', { object: ball.id }), /holding/)
    assert.ok(!person.creature.guide)
    act(person, 'guide')
    act(person, 'interact', { object: blade.id })
    act(blade, 'delete')
    t.step()
    assert.ok(!person.creature.intent)
    assert.ok(!person.creature.guide)
  }))
test('pilot clicks choose among reachable objects and never override range, pins or player ownership', () =>
  simulate(({ t, add, act }) => {
    const actor = add(walker())
    const ball = add(basketball(), 0.4, -1.2)
    const blade = add(sword(), -1.5, -1)
    const far = add(sword(), 7, 7)
    act(actor, 'inhabit')
    assert.throws(() => act(actor, 'pickup', { object: far.id }))
    act(blade, 'pin')
    assert.throws(() => act(actor, 'pickup', { object: blade.id }))
    act(blade, 'pin')
    t.act('guest', { type: 'grab', id: blade.id })
    assert.throws(() => act(actor, 'pickup', { object: blade.id }))
    t.release('guest')
    assert.deepEqual(t.interactions('player'), [ball.id, blade.id])
    act(actor, 'pickup', { object: blade.id })
    act(actor, 'use')
    assert.equal(actor.carrying, blade.id)
    assert.ok(actor.swing)
  }))
test('free throws bypass a valid lock and clicked targets must be eligible', () =>
  simulate(({ t, add, act }) => {
    const actor = add(walker(), 0, 2)
    const ball = add(basketball(), 0.4, 1)
    const basket = add(hoop(), -1, -5)
    const net = add(soccerGoal(), 2, -2)
    const behind = add(soccerGoal(), 0, 7)
    act(actor, 'inhabit')
    act(actor, 'pickup')
    assert.deepEqual(t.interactions('player'), [basket.id, net.id])
    assert.throws(() => act(actor, 'use', { object: behind.id }))
    for (const aim of [
      [0, 0, 0],
      [500, 1, 0],
      [NaN, 0, 1],
      [0, 1],
    ])
      assert.throws(() => act(actor, 'use', { aim }))
    act(actor, 'use', { aim: [1, 0, 0] })
    const v = ball.body.linvel()
    assert.ok(v.x > 7 && v.y > 0 && Math.abs(v.z) < 0.01)
    assert.equal(t.thrown.item, ball)
    act(actor, 'pickup')
    act(actor, 'use', { object: net.id })
    assert.ok(ball.body.linvel().x > 0 && ball.body.linvel().z < 0)
  }))
test('a nearby hand gets attention without losing the item, then a quiet drop can interrupt a rest', () =>
  simulate(({ t, add, act, until }) => {
    const person = add(character('person'))
    const tool = add(describe(pellet(), 'hammer'), 4, 0)
    const far = add(character('dog'), -6, 0)
    person.creature.wait = far.creature.wait = 30
    act(tool, 'grab')
    act(tool, 'move', { p: [1.35, 0.4, 0] })
    until(() => person.creature.yaw < -1.45, 50)
    assert.equal(tool.held, 'player')
    assert.ok(!person.carrying && !far.creature.destination)
    act(tool, 'release')
    assert.ok(!t.thrown && !far.creature.intent)
    until(() => person.swing, 120)
    assert.equal(person.carrying, tool.id)
    until(() => !tool.held)
    assert.ok(!person.creature.intent && !t.hands.size)
  }))
test('drop interest is optional, local and never takes over a guide, disabled AI or pilot', () =>
  simulate(({ t, add, act, until }) => {
    const creature = add(walker())
    const toy = add(basketball(), 1.45, 0)
    const offer = () => {
      act(toy, 'grab')
      act(toy, 'release')
    }
    act(creature, 'behaviour', { mode: 'off' })
    offer()
    assert.ok(!creature.creature.intent)
    act(creature, 'behaviour', { mode: 'wander' })
    act(creature, 'guide')
    offer()
    assert.ok(!creature.creature.intent)
    act(creature, 'inhabit')
    offer()
    assert.ok(!creature.creature.intent)
    act(creature, 'exit')
    t.random = () => 0.99
    offer()
    assert.ok(!creature.creature.intent)
    t.random = () => 0.3
    offer()
    until(() => creature.carrying === toy.id, 90)
    act(toy, 'grab')
    assert.ok(!creature.creature.intent && !creature.carrying)
  }))
