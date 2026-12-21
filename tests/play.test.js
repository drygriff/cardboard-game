import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Table, init } from '../src/world.js'
import { examples } from '../src/examples.js'
import { describe, examplesForDescription, pellet } from '../src/describe.js'
import { basketball, hoop, soccerGoal, sword } from '../src/playthings.js'
import { sheet, compile } from '../src/pattern.js'
import { tag } from '../src/motion.js'
import { pointOn } from '../src/creatures.js'
import { targetChoices, actionFor } from '../src/play.js'
import { nearestSurface } from '../src/steering.js'
await init()
const character = (kind) => describe(examplesForDescription(kind), kind)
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
