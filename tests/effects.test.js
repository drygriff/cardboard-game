import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Table, init } from '../src/world.js'
import { toys } from '../src/toys.js'
import { walker } from '../src/examples.js'
import { tag } from '../src/labels.js'

await init()
const designs = toys()
const position = (item) => item.body.translation()

function scene(t) {
  const table = new Table(() => 0.3)
  t.after(() => table.dispose())
  table.reset(true)
  function add(source, x = 0, z = 0, rest = true) {
    const d = typeof source === 'string' ? designs.find((d) => tag(d, source)) : source
    return table.items.get(table.add(d, x, z, 0, rest))
  }
  const act = (item, type, args) => table.act('player', { id: item.id, type, ...args })
  function step(n) {
    for (let i = 0; i < n; i++) table.step()
  }
  function carry(object) {
    const pilot = add(walker(), 0, 3)
    act(pilot, 'inhabit')
    act(pilot, 'pickup', { object: object.id })
    step(45)
    assert.equal(pilot.carrying, object.id)
    return pilot
  }
  return { add, act, step, carry }
}

for (const [field, sign] of [
  ['magnet', -1],
  ['repulsor', 1],
]) {
  test(field + ' moves only nearby loose objects while powered', (t) => {
    const { add, act, step } = scene(t)
    const source = add(field)
    const free = add('slippery', 2)
    const fixed = add('slippery', -2)
    const distant = add('slippery', 5)
    act(source, 'pin')
    act(fixed, 'pin')
    act(source, 'power')
    step(30)
    assert.ok(Math.abs(position(free).x - 2) < 0.02)
    act(source, 'power')
    step(20)
    assert.ok((position(free).x - 2) * sign > 0.5)
    assert.equal(position(fixed).x, -2)
    assert.ok(Math.abs(position(distant).x - 5) < 0.02)
  })
}

test('pinning stops the pinwheel and switching off lets it coast to a stop', (t) => {
  const { add, act, step } = scene(t)
  const wheel = add('spinner')
  step(40)
  assert.ok(wheel.body.angvel().y > 2)
  act(wheel, 'pin')
  const angle = wheel.body.rotation().w
  step(60)
  assert.equal(wheel.body.rotation().w, angle)
  act(wheel, 'pin')
  step(40)
  assert.ok(wheel.body.angvel().y > 2)
  act(wheel, 'power')
  step(60)
  assert.ok(Math.abs(wheel.body.angvel().y) < 0.1)
})

test('the turbine lifts the puck in its column and releases it when switched off', (t) => {
  const { add, act, step } = scene(t)
  const fan = add('wind')
  act(fan, 'pin')
  const puck = add('slippery', 0, 0, false)
  const outside = add('slippery', 3, 0, false)
  step(80)
  assert.ok(position(puck).y > 2)
  assert.ok(position(outside).y < 0.2)
  act(fan, 'power')
  step(120)
  assert.ok(position(puck).y < 0.2)
})

test('a powered jump pad launches Skitter when its feet reach the pad', (t) => {
  const { add, act, step, carry } = scene(t)
  const pad = add('spring')
  act(pad, 'pin')
  const pilot = carry(add('slippery', 1, 2))
  act(pilot, 'drive', { move: [0, -1], yaw: 0 })
  step(60)
  assert.ok(position(pilot).y > 1.5)
  act(pad, 'power')
  act(pilot, 'drive', { move: [0, 0], yaw: 0 })
  step(120)
  assert.ok(position(pilot).y < 1)
})

test('only matching, powered portals move a puck and it stays on the exit', (t) => {
  const { add, act, step } = scene(t)
  const [sun, moon] = designs.filter((d) => tag(d, 'portal'))
  const wrong = structuredClone(moon)
  tag(wrong, 'portal').match = 'green'
  act(add(sun), 'pin')
  act(add(wrong, -5), 'pin')
  const exit = add(moon, 5)
  act(exit, 'pin')
  act(exit, 'power')
  const puck = add('slippery', 0, 0, false)
  step(80)
  assert.ok(Math.abs(position(puck).x) < 0.2)
  act(exit, 'power')
  step(10)
  assert.ok(position(puck).x > 4.8)
  step(120)
  assert.ok(position(puck).x > 4.8)

  // Dragging clear of the exit rearms it, even without releasing the puck in between.
  act(puck, 'grab')
  act(puck, 'move', { p: [2.5, 1, 1] })
  step(45)
  assert.ok(position(puck).x < 3)
  act(puck, 'move', { p: [5, 1, 0] })
  step(45)
  act(puck, 'release')
  step(60)
  assert.ok(Math.abs(position(puck).x) < 0.2)
})

test('a walking pilot and the item in its hand travel together on the same tick', (t) => {
  const { add, act, step, carry } = scene(t)
  const [sun, moon] = designs.filter((d) => tag(d, 'portal'))
  act(add(sun), 'pin')
  act(add(moon, 5), 'pin')
  const puck = add('slippery', 1, 2)
  const pilot = carry(puck)
  act(pilot, 'drive', { move: [0, -1], yaw: 0 })
  for (let i = 0; i < 90 && position(pilot).x < 4; i++) step(1)
  assert.ok(position(pilot).x > 4.8 && position(puck).x > 4)
  assert.equal(pilot.carrying, puck.id)
  act(pilot, 'drive', { move: [0, 0], yaw: 0 })
  step(90)
  assert.ok(position(pilot).x > 4.8 && position(puck).x > 4)
})

test('a thrown party cracker pushes nearby loose toys after a delay and respects pins', (t) => {
  const { add, act, step, carry } = scene(t)
  const cracker = add('explosive', 0, 1.4)
  const loose = add('slippery', 1, -2.2)
  const pinned = add('slippery', -1, -2.2)
  act(pinned, 'pin')
  const pilot = carry(cracker)
  act(pilot, 'use', { aim: [0, 0, -1] })
  step(30)
  assert.ok(Math.abs(position(loose).x - 1) < 0.02)
  step(20)
  assert.ok(position(loose).x > 1.5)
  assert.equal(position(pinned).x, -1)
})

test('a flicked boomerang curves back toward the release point', (t) => {
  const { add, act, step } = scene(t)
  const boomerang = add('returning', 0, 0, false)
  act(boomerang, 'grab')
  act(boomerang, 'move', { p: [0, 1, -2] })
  step(3)
  const origin = position(boomerang)
  act(boomerang, 'release')
  step(21)
  assert.ok(position(boomerang).z < origin.z - 3)
  step(90)
  assert.ok(Math.abs(position(boomerang).z - origin.z) < 1)
})

test('the boomerang returns to a moving pilot after a throw', (t) => {
  const { add, act, step, carry } = scene(t)
  const boomerang = add('returning', 0, 1.4)
  const pilot = carry(boomerang)
  act(pilot, 'use', { aim: [0, 0, -1] })
  act(pilot, 'drive', { move: [1, 0], yaw: 0 })
  step(25)
  assert.ok(position(boomerang).z < 0)
  step(17)
  act(pilot, 'drive', { move: [0, 0], yaw: 0 })
  step(30)
  const a = position(boomerang),
    b = position(pilot)
  assert.ok(a.x > 1.5 && Math.hypot(a.x - b.x, a.z - b.z) < 1)
})
