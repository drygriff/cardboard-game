import test from 'node:test'
import assert from 'node:assert/strict'
import { Table, init } from '../src/world.js'
import { newLabel, tag } from '../src/labels.js'
import { walker } from '../src/examples.js'
import { cut, rect, sheet } from '../src/pattern.js'

await init()
function creature(mode, behaviour = 'off') {
  const d = sheet()
  d.paper = cut(d.paper, rect(460, 320, 80, 120), 'keep')
  d.labels = [{ ...newLabel('creature', 0), behaviour }]
  if (mode) d.labels.push(newLabel(mode, 0))
  return d
}
const root = (o) => o.bodies[o.creature.root]
const position = (o) => root(o).translation()
function run(scenario) {
  const t = new Table(() => 0.2)
  try {
    t.reset(true)
    const add = (d, x = 0, z = 0) => t.items.get(t.add(d, x, z, 0, true))
    const act = (o, type, args = {}, user = 'pilot') => t.act(user, { id: o.id, type, ...args })
    const drive = (o, args) => act(o, 'drive', { move: [0, 0], yaw: 0, ...args })
    const step = (n) => {
      for (let i = 0; i < n; i++) t.step()
    }
    scenario({ t, add, act, drive, step })
  } finally {
    t.dispose()
  }
}

test('a pilot can climb, hover, turn, descend and land without leaving the table', () =>
  run(({ t, add, act, drive, step }) => {
    const d = creature('flying')
    tag(d, 'flying').lift = 2
    const o = add(d)
    step(30)
    assert.ok(o.creature.grounded)
    act(o, 'inhabit')
    for (const climb of [-1.01, 1.01, NaN, Infinity, '1']) assert.throws(() => drive(o, { climb }))
    assert.throws(() => act(o, 'drive', { climb: 1, yaw: 0, move: [0, 0] }, 'other'))
    drive(o, { climb: 1 })
    step(60)
    assert.equal(o.state, 'fly')
    assert.ok(position(o).y > 1.7 && position(o).y < 2.2)
    drive(o, { yaw: -Math.PI / 2, pitch: 0.6, move: [0, -1] })
    step(60)
    const hover = position(o)
    assert.ok(hover.x > 2.5)
    drive(o, {})
    step(90)
    assert.ok(Math.abs(position(o).y - hover.y) < 0.02)
    drive(o, { climb: 1 })
    step(300)
    assert.ok(Math.abs(position(o).y - 10) < 0.05)
    drive(o, { climb: -1 })
    step(340)
    assert.ok(o.creature.grounded && position(o).y > 0)
    t.forget('pilot')
    assert.equal(o.creature.climb, 0)
  }))

test('a powered flyer wanders and follows guidance but stops for pins, hands and ragdoll', () =>
  run(({ add, act, step }) => {
    const d = walker()
    d.labels.push(newLabel('flying', 0))
    d.clips.push({ name: 'Soar', state: 'fly', loop: true, duration: 1, frames: [[-12]] })
    tag(d, 'creature').behaviour = 'wander'
    const o = add(d)
    step(125)
    assert.equal(o.state, 'fly')
    const wing = o.motors.find((m) => m.i === 0)
    assert.ok(Math.abs(wing.mid + (wing.pos * 180) / Math.PI + 12) < 0.01)
    assert.ok(position(o).y > 1.6 && Math.hypot(position(o).x, position(o).z) > 0.6)
    act(o, 'guide')
    act(o, 'target', { at: [-3, 2], commit: true })
    step(240)
    assert.equal(o.creature.target, null)
    act(o, 'pin', { part: o.creature.root })
    const fixed = position(o)
    step(60)
    assert.deepEqual(position(o), fixed)
    act(o, 'pin', { part: o.creature.root })
    act(o, 'grab', { part: o.creature.root })
    step(10)
    assert.equal(o.creature.active, false)
    act(o, 'release')
    step(45)
    assert.equal(o.state, 'fly')
    act(o, 'ragdoll')
    step(100)
    assert.ok(position(o).y < 1.4)
    act(o, 'ragdoll')
    step(80)
    assert.equal(o.state, 'fly')
    assert.ok(position(o).y > 1.6)
    act(o, 'behaviour', { mode: 'off' })
    step(120)
    assert.ok(o.creature.grounded)
  }))

test('vehicles accelerate, steer, brake and reverse without strafing or jumping', () =>
  run(({ add, act, step, drive }) => {
    const o = add(creature('drivable'))
    act(o, 'inhabit')
    step(20)
    assert.throws(() => drive(o, { brake: 1 }))
    drive(o, { move: [1, 0], jump: true, climb: 1 })
    step(20)
    assert.ok(Math.abs(position(o).x) < 0.05 && o.creature.grounded)
    drive(o, { move: [0, -1] })
    step(2)
    const initial = -root(o).linvel().z
    step(40)
    assert.ok(-root(o).linvel().z > initial + 1)
    assert.ok(position(o).z < -1)
    drive(o, { move: [1, -1] })
    step(32)
    assert.ok(position(o).x > 0.45 && o.creature.yaw < -1.1)
    drive(o, { brake: true, move: [0, -1] })
    step(8)
    assert.ok(Math.abs(root(o).linvel().x) < 0.05)
    const stopped = position(o).x
    drive(o, { move: [0, 1] })
    step(50)
    assert.ok(position(o).x < stopped - 0.75)
  }))

test('follow and flee react to the nearest creature and yield to guide and pilot input', () =>
  run(({ add, act, step, drive }) => {
    const leader = add(creature(), 4)
    const other = add(creature(), -7)
    const friend = add(creature('drivable', 'follow'))
    act(leader, 'inhabit')
    step(180)
    assert.ok(position(friend).x > 2 && position(friend).x < 3.3)
    drive(leader, { move: [0, -1] })
    step(120)
    drive(leader, {})
    assert.ok(position(friend).z < -2)
    act(friend, 'behaviour', { mode: 'flee' })
    step(170)
    const a = position(friend)
    const b = position(leader)
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 4)
    act(leader, 'exit')
    act(friend, 'guide')
    act(friend, 'target', { at: [0, 3] })
    step(270)
    assert.ok(Math.hypot(position(friend).x, position(friend).z - 3) < 0.35)
    act(friend, 'inhabit')
    act(other, 'delete')
    step(60)
    assert.equal(friend.creature.steering, false)
  }))
