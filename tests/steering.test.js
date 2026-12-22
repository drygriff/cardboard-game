import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Table, init } from '../src/world.js'
import { walker } from '../src/examples.js'
import { lowest } from '../src/creatures.js'
import { sheet, compile } from '../src/pattern.js'
import { describe, examplesForDescription } from '../src/describe.js'
import { tag } from '../src/labels.js'
await init()
function simulation(run) {
  const t = new Table()
  t.reset(true)
  const create = (d, x = 0, z = 0, rest = false) => t.items.get(t.add(d, x, z, 0, rest))
  const act = (o, type, extra = {}) => t.act('p', { id: o.id, type, ...extra })
  const advance = (n) => {
    for (let i = 0; i < n; i++) t.step()
  }
  try {
    run({ t, create, act, advance })
  } finally {
    t.dispose()
  }
}
const root = (o) => o.bodies[o.creature.root].translation()
const floor = (o) => Math.min(...o.bodies.map((b, i) => lowest(o.model.groups[i], b).y))
test('a pilot can walk immediately when authored yaw exceeds half a turn', () => {
  for (const degrees of [-270, 270])
    simulation(({ create, act, advance, t }) => {
      const d = describe({ ...sheet(), scale: 0.35 }, 'static person')
      tag(d, 'creature').yaw = degrees
      const o = create(d, 0, 0, true)
      act(o, 'inhabit')
      const yaw = t.frame()[0][17]
      act(o, 'drive', { yaw, move: [0, -1] })
      advance(30)
      assert.ok(root(o).x * Math.sign(degrees) > 0.5)
      assert.equal(tag(o.d, 'creature').yaw, degrees)
      assert.throws(() => act(o, 'drive', { yaw: 4, move: [0, 0] }))
    })
})
test('a launched creature combines its heading with muzzle yaw before pilot input', () =>
  simulation(({ create, act, t }) => {
    const d = describe({ ...sheet(), scale: 0.35 }, 'gun')
    const ammo = describe({ ...sheet(), scale: 0.35 }, 'static person')
    tag(ammo, 'creature').yaw = -150
    Object.assign(tag(d, 'launcher'), { ammo, yaw: -90, pitch: 0 })
    act(create(d), 'fire')
    const shot = t.items.get(t.serial)
    act(shot, 'inhabit')
    const yaw = t.frame().at(-1)[17]
    assert.ok(Math.abs(yaw - (2 * Math.PI) / 3) < 1e-6)
    act(shot, 'drive', { yaw, move: [0, -1] })
  }))
test('a table click leaves a marker until arrival, independent of further pointer input or AI', () =>
  simulation(({ create, act, advance, t }) => {
    const o = create(walker(), 0, 0, true)
    act(o, 'behaviour', { mode: 'off' })
    act(o, 'guide')
    act(o, 'target', { at: [-2, 1] })
    assert.deepEqual(t.frame()[0].slice(19), ['p', [-2, 1]])
    t.act('b', { id: o.id, type: 'target', at: [5, 3], commit: true })
    assert.equal(o.creature.guide, 'p')
    act(o, 'target', { at: [4, -2], commit: true })
    act(o, 'target', { at: [-5, 5] })
    act(o, 'stopGuide')
    advance(35)
    assert.deepEqual(t.frame()[0].slice(19), ['', [4, -2]])
    advance(220)
    assert.ok(Math.hypot(root(o).x - 4, root(o).z + 2) < 0.25)
    assert.deepEqual(t.frame()[0].slice(19), ['', null])
    act(o, 'guide')
    act(o, 'target', { at: [0, 0], commit: true })
    act(o, 'guide')
    assert.deepEqual(t.frame()[0].slice(19), ['p', null])
    act(o, 'target', { at: [1, -2] })
    act(o, 'stopGuide')
    assert.deepEqual(t.frame()[0].slice(19), ['', null])
  }))
test('a pilot can jump just after leaving a ledge, once and only within the grace period', () => {
  for (const delay of [5, 8])
    simulation(({ create, act, advance }) => {
      const platform = create(sheet(), 0, 0, true)
      platform.body.setTranslation({ x: 0, y: 1.8, z: 0 }, true)
      act(platform, 'pin')
      const o = create(walker())
      act(o, 'inhabit')
      advance(150)
      assert.ok(o.creature.grounded && floor(o) > 1.8)
      const drive = (jump) => act(o, 'drive', { yaw: 0, move: [0, -1], jump })
      drive(false)
      // Both feet can briefly lift during a stride while still over the platform.
      for (let n = 0; n < 160 && (root(o).z > -platform.size.z / 2 || o.creature.grounded); n++) advance(1)
      assert.ok(!o.creature.grounded && floor(o) > 1)
      advance(delay)
      drive(true)
      advance(1)
      assert.equal(o.state, delay === 5 ? 'jump' : 'fall')
      const vy = o.bodies[o.creature.root].linvel().y
      assert.equal(vy > 0, delay === 5)
      drive(true)
      advance(1)
      assert.ok(o.bodies[o.creature.root].linvel().y < vy)
    })
})
test('default wandering, opt-out, static descriptions and manual steering without hinges', () =>
  simulation(({ create, act, advance, t }) => {
    const d = describe({ ...sheet(), scale: 0.35 }, 'person')
    const o = create(d)
    assert.equal(o.creature.behaviour, 'wander')
    assert.throws(() => act(o, 'behaviour', { mode: 'bad' }))
    advance(155)
    assert.ok(Math.hypot(root(o).x, root(o).z) > 0.35)
    act(o, 'behaviour', { mode: 'off' })
    advance(90)
    const p = root(o)
    advance(140)
    assert.ok(Math.hypot(p.x - root(o).x, p.z - root(o).z) < 0.08)
    act(o, 'guide')
    assert.throws(() => t.act('b', { id: o.id, type: 'guide' }), /guiding/)
    t.act('b', { id: o.id, type: 'target', at: [-6, 1] })
    assert.equal(o.creature.target, null)
    act(o, 'target', { at: [3, -2] })
    advance(250)
    assert.ok(Math.hypot(3 - root(o).x, -2 - root(o).z) < 0.3)
    t.forget('p')
    assert.ok(!o.creature.guide && !o.creature.target)
    act(o, 'guide')
    act(o, 'inhabit')
    assert.ok(!o.creature.guide)
    assert.throws(() => t.act('b', { id: o.id, type: 'unstick' }), /occupied/)
    assert.equal(create(describe(sheet(), 'static dog'), -5, 5).creature.behaviour, 'off')
    d.labels[0].behaviour = 'bad'
    assert.throws(() => compile(d), /creature settings/)
  }))
test('a dog pursues a throw, ignores quiet releases and relinquishes control to a pilot', () =>
  simulation(({ t, create, act, advance }) => {
    const o = create(describe(examplesForDescription('dog'), 'dog'), 3, 0)
    assert.equal(o.creature.behaviour, 'chase')
    advance(48)
    const ball = create({ ...sheet(), scale: 0.3 }, -4, 0, true)
    act(ball, 'grab')
    act(ball, 'release')
    assert.ok(!t.thrown)
    act(ball, 'grab')
    ball.body.setLinvel({ x: 0, y: 2.6, z: 0 }, true)
    act(ball, 'release')
    assert.ok(t.thrown)
    advance(115)
    assert.ok(root(o).x < -1)
    act(o, 'inhabit')
    advance(6)
    assert.equal(o.creature.steering, false)
    act(ball, 'delete')
    advance(5)
    assert.ok(!t.thrown)
  }))
test('a supported creature can stand on cardboard and leave it without snapping into the mat', () =>
  simulation(({ create, act, advance }) => {
    const platform = create(sheet(), 0, 0, true)
    platform.body.setTranslation({ x: 0, y: 1.2, z: 0 }, true)
    act(platform, 'pin')
    const o = create(walker())
    act(o, 'behaviour', { mode: 'off' })
    advance(205)
    assert.ok(floor(o) > 1.2 && floor(o) < 1.28)
    assert.equal(o.state, 'idle')
    act(o, 'guide')
    act(o, 'target', { at: [0, -5] })
    advance(18)
    assert.ok(floor(o) > 1.18, 'Walking on the platform must not snap feet to the mat')
    let falling = false
    for (let i = 0; i < 100; i++) {
      const y = root(o).y
      advance(1)
      assert.ok(y - root(o).y < 0.25)
      if (o.state === 'fall' && root(o).z < -2 && floor(o) > 0.4) falling = true
    }
    assert.ok(falling)
    advance(102)
    assert.ok(root(o).z < -3 && floor(o) < 0.05)
  }))
test('prolonged overlap in a narrow gap clears automatically without a player command', () =>
  simulation(({ create, act, advance }) => {
    for (const z of [-0.026, 0.026]) act(create({ ...sheet(), stand: true }, 0, z, true), 'pin')
    const o = create(walker(), 0, 0, true)
    act(o, 'behaviour', { mode: 'off' })
    advance(80)
    assert.ok(Math.abs(root(o).z) > o.size.z / 2)
    assert.equal(o.creature.wedged, 0)
    assert.ok(floor(o) >= 0)
  }))
test('walking into a pinned wall does not trap limbs and unstick restores a clear pose', () =>
  simulation(({ t, create, act, advance }) => {
    const wall = create({ ...sheet(), stand: true }, 0, 0, true)
    act(wall, 'pin')
    const o = create(walker(), 0, 2)
    act(o, 'guide')
    act(o, 'target', { at: [0, -4] })
    advance(200)
    assert.ok(root(o).z > 0.1 && root(o).z < 1.4)
    act(o, 'target', { at: [0, 4] })
    advance(165)
    assert.ok(root(o).z > 3)
    act(o, 'stopGuide')
    act(o, 'pin')
    assert.throws(() => act(o, 'unstick'), /Unpin/)
    act(o, 'pin')
    act(o, 'grab')
    assert.throws(() => act(o, 'unstick'), /Release/)
    act(o, 'release')
    act(o, 'ragdoll')
    for (const b of o.bodies) b.setTranslation({ x: 0, y: 1, z: 0 }, true)
    act(o, 'unstick')
    assert.equal(o.ragdoll, false)
    assert.ok(Math.abs(root(o).z) > o.size.z / 2 + wall.size.z / 2)
    for (const b of o.bodies) assert.equal(b.linvel().y, 0)
    advance(10)
    assert.ok(floor(o) > -0.001)
    const before = t.frame().find((row) => row[0] === o.id)
    assert.equal(before[18], 'wander')
  }))
