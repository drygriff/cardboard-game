import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Quaternion, Vector3 } from 'three'
import { compile, sheet, cut, rect } from '../src/pattern.js'
import { attach, rig, recut } from '../src/assembly.js'
import { combine } from '../src/shapes.js'
import { describe, examplesForDescription, pellet } from '../src/describe.js'
import { suggestCreases, findPanel } from '../src/features.js'
import { tag } from '../src/labels.js'
import { withIdle } from '../src/motion.js'
import { walker } from '../src/examples.js'
import { direction, lowest, partFor } from '../src/creatures.js'
import { init, Table } from '../src/world.js'
await init()
const roles = (d) => d.folds.map((f) => f.role)
const person = () => examplesForDescription('person')
test('a description resolves once, supports traits and aliases, and preserves hand-drawn crease locations', () => {
  const d = person()
  d.folds[3].angle = 18
  d.folds[3].hinge = { min: 10, max: 65, powered: false }
  const knee = d.folds[6]
  const below = ([x, y]) => [x, y + 2]
  d.folds.push({ a: below(knee.a), b: below(knee.b), angle: 12 })
  const r = describe(d, 'a fast jumping knight')
  assert.equal(r.description.kind, 'person')
  const t = tag(r, 'creature')
  assert.equal(t.jump, 8)
  assert.ok(t.speed > 3)
  for (const name of ['head', 'torso', 'left hand', 'right hand', 'left foot', 'right foot'])
    assert.ok(t.parts[name])
  assert.ok(roles(r).includes('right elbow'))
  assert.equal(roles(r).filter((n) => n === 'left knee').length, 2)
  assert.deepEqual(
    r.folds.map(({ a, b, angle }) => [a, b, angle]),
    d.folds.map(({ a, b, angle }) => [a, b, angle]),
  )
  assert.equal(r.folds[3].hinge.min, 10)
  for (const clip of r.clips) for (const f of clip.frames) assert.ok(f[3] >= 10 && f[3] <= 65)
  assert.deepEqual(
    r.clips.map((c) => c.state),
    ['idle', 'walk', 'jump', 'fall', 'swing'],
  )
  assert.equal(d.clips, undefined)
  const insect = describe(sheet(), 'tiny purple beetle')
  assert.equal(insect.description.kind, 'creature')
  assert.equal(insect.scale, 0.48)
  insect.description.text = 'person'
  const reload = JSON.parse(JSON.stringify(insect))
  compile(reload)
  assert.equal(tag(reload, 'creature').profile, 'creature')
})
test('rigid actors stay rigid unless the player accepts a proposal, including after undo or re-description', () => {
  const flat = { ...person(), folds: [], stand: false }
  const rigid = describe(flat, 'person')
  assert.equal(rigid.stand, true)
  assert.equal(rigid.clips.length, 0)
  assert.equal(rig(rigid).groups.length, 1)
  const proposed = suggestCreases(rigid, 'person')
  assert.equal(proposed.folds.length, 9)
  assert.equal(rigid.folds.length, 0)
  const animated = describe(rigid, 'person', [], { suggest: true })
  assert.equal(roles(animated).filter(Boolean).length, 9)
  const still = describe(animated, 'static person')
  assert.equal(still.clips.length, 0)
  assert.equal(rig(still).groups.length, 1)
  assert.equal(still.folds.length, 9)
  const partial = { ...flat, folds: person().folds.slice(0, 2) }
  const extended = describe(partial, 'person', [], { suggest: true })
  assert.equal(extended.folds.length, 9)
  assert.deepEqual(
    extended.folds.slice(0, 2).map((f) => f.a),
    partial.folds.map((f) => f.a),
  )
  assert.equal(suggestCreases(sheet(), 'dog').folds.length, 0)
})
test('detects a side-view dog and a folded four-legged body with no pre-enabled hinges', () => {
  const flat = describe(examplesForDescription('dog'), 'puppy')
  assert.ok(roles(flat).includes('tail'))
  assert.ok(roles(flat).includes('front left knee'))
  assert.equal(flat.clips[1].name, 'Trot')
  const folded = walker()
  delete folded.labels
  delete folded.clips
  for (const f of folded.folds) delete f.hinge
  const r = describe(folded, 'dog')
  assert.equal(r.stand, false)
  assert.deepEqual(
    new Set(roles(r)),
    new Set(['front left hip', 'front right hip', 'back left hip', 'back right hip']),
  )
  assert.equal(rig(r).groups.length, 5)
})
test('a glued arm joins the torso graph while a loose scrap stays separate', () => {
  const d = sheet()
  d.stand = true
  d.paper = cut(cut(d.paper, rect(460, 230, 80, 270), 'keep'), rect(560, 290, 200, 60), 'add')
  d.paper = cut(d.paper, rect(200, 200, 50, 50), 'add')
  d.folds = [
    { a: [580, 250], b: [580, 366], angle: 0 },
    { a: [669, 250], b: [669, 366], angle: 0 },
  ]
  const m = compile(d)
  const arm = m.panels.find((p) => p.points.some(([x]) => x === 560))
  const glued = attach(d, arm, m.panels[0])
  const r = describe(glued, 'person')
  const t = tag(r, 'creature')
  assert.equal(t.parts.torso.piece, m.panels[0].piece)
  assert.equal(t.parts['right hand'].piece, arm.piece)
  assert.equal(r.description.loose, 1)
  assert.deepEqual(roles(r), ['right shoulder', 'right elbow'])
  const added = combine(pellet(), r)
  const mod = compile(added)
  for (const part of Object.values(tag(added, 'creature').parts)) assert.ok(findPanel(mod, part))
  const trimmed = recut(added, cut(added.paper, rect(481, 361, 8, 8)), mod)
  compile(trimmed)
  assert.equal(rig(r).groups.length, 4)
})
test('role overrides regenerate only automatic tracks, and authored animations remain available', () => {
  const r = describe(person(), 'person')
  const handAuthored = { ...r.clips[1], name: 'My custom walk', generated: false }
  r.clips[1] = handAuthored
  const updated = describe(r, 'slow person', [], { roles: { 2: 'left wrist', 6: 'fixed' } })
  assert.equal(updated.folds[2].role, 'left wrist')
  assert.equal(updated.folds[6].role, undefined)
  assert.deepEqual(
    updated.clips.filter((c) => c.state === 'walk'),
    [handAuthored],
  )
  const powered = person()
  powered.folds[0].hinge = { min: -70, max: 70, powered: true }
  const actor = describe(withIdle(powered), 'person')
  assert.equal(actor.clips.length, 5)
  assert.equal(actor.folds[0].hinge.min, -70)
})
test('detects either barrel direction, uses a named projectile snapshot and fires it', () => {
  const ammo = { ...pellet(), name: 'Pebble' }
  for (const flip of [false, true]) {
    const d = sheet()
    const outline = [
      [300, 300],
      [730, 300],
      [730, 350],
      [375, 350],
      [375, 480],
      [300, 480],
    ]
    d.paper = cut(d.paper, flip ? outline.map(([x, y]) => [1000 - x, y]) : outline, 'keep')
    const r = describe(d, 'an automatic pistol that shoots Pebbles', [{ ...ammo, name: 'Fallback' }, ammo])
    const muzzle = tag(r, 'launcher'),
      grip = tag(r, 'holdable')
    assert.ok(grip.point[1] < muzzle.point[1])
    assert.ok(new Vector3(0, 0, -1).applyQuaternion(direction(muzzle)).x * (flip ? -1 : 1) > 0.98)
    assert.equal(muzzle.ammo.name, 'Pebble')
    assert.notEqual(muzzle.ammo, ammo)
    const table = new Table()
    try {
      table.reset(true)
      const id = table.add(r, 0, 0)
      table.act('player', { type: 'fire', id })
      assert.equal(table.items.size, 2)
    } finally {
      table.dispose()
    }
  }
  assert.ok(tag(describe(sheet(), 'cannon'), 'launcher').ammo)
})
// A wide, heavy torso on thin legs used to fold down onto its knees
// after a few seconds at rest, even with the motors targeting zero.
function tallActor(links) {
  const d = sheet()
  d.stand = true
  d.paper = cut(d.paper, rect(240, 170, 520, 170), 'keep')
  for (const x of [390, 610]) {
    d.paper = cut(d.paper, rect(x - 12, 320, 24, 320), 'add')
    for (let i = 0; i < links; i++) {
      const y = 350 + (280 * i) / links
      d.folds.push({ a: [x - 20, y], b: [x + 20, y], angle: 0 })
    }
  }
  const actor = describe(d, 'person')
  tag(actor, 'creature').behaviour = 'off'
  return actor
}
test('weight-bearing joints support the torso at rest, after stopping and on ragdoll recovery', () => {
  const table = new Table()
  try {
    table.reset(true)
    const d = tallActor(3)
    const idle = d.clips.find((c) => c.state === 'idle')
    for (const row of idle.frames)
      assert.deepEqual(
        row,
        d.folds.map((f) => f.angle),
      )
    const id = table.add(d, 0, 0),
      item = table.items.get(id)
    const root = item.creature.root
    const expected = item.size.y / 2 + item.model.groups[root].position.y
    const checkStanding = () => {
      const height = item.bodies[root].translation().y
      assert.ok(Math.abs(height - expected) < 0.03, 'Expected ' + expected + ' but got ' + height)
      for (const [i, b] of item.bodies.entries()) {
        const angle = item.model.groups[i].rotation.angleTo(new Quaternion().copy(b.rotation()).normalize())
        assert.ok(angle < 0.075, 'Unexpected tilt of ' + angle + ' radians on link ' + i)
      }
    }
    const act = (type, extra = {}) => table.act('a', { type, id, ...extra })
    const advance = (n) => {
      for (let i = 0; i < n; i++) table.step()
    }
    advance(120)
    for (let i = 0; i < 180; i++) {
      table.step()
      checkStanding()
    }
    act('inhabit')
    act('drive', { move: [0, -1], yaw: 0 })
    advance(75)
    assert.equal(item.state, 'walk')
    act('drive', { move: [0, 0], yaw: 0 })
    advance(90)
    checkStanding()
    act('ragdoll')
    // Disturb the perfectly balanced stance so gravity can fold the legs.
    item.bodies[root].setLinvel({ x: 0, y: 0, z: 2 }, true)
    advance(90)
    assert.ok(item.bodies[root].translation().y < expected * 0.8)
    act('ragdoll')
    advance(120)
    checkStanding()
  } finally {
    table.dispose()
  }
})
test('manual creatures without IK hold commanded bends and release when power is off', () => {
  const table = new Table()
  try {
    table.reset(true)
    const d = tallActor(2)
    delete d.labels[0].parts
    d.labels[0].ik = false
    d.clips = [{ name: 'Crouch', state: 'manual', duration: 1, loop: true, frames: [[30, -36, 30, -36]] }]
    for (const f of d.folds) f.hinge = { min: -52, max: 77, powered: true }
    const id = table.add(d, 0, 0),
      item = table.items.get(id)
    const root = item.creature.root
    const expected = item.size.y / 2 + item.model.groups[root].position.y
    const height = () => item.bodies[root].translation().y / expected
    const act = (type, extra = {}) => table.act('a', { type, id, ...extra })
    const settle = () => {
      for (let i = 0; i < 120; i++) table.step()
    }
    settle()
    assert.ok(height() > 0.98)
    act('clip', { clip: 0 })
    settle()
    assert.ok(height() > 0.9 && height() < 0.97)
    act('clip', { clip: -1 })
    settle()
    assert.ok(height() > 0.98)
    act('power')
    item.bodies[root].setLinvel({ x: 0, y: 0, z: 2 }, true)
    settle()
    assert.ok(height() < 0.8)
    act('power')
    settle()
    assert.ok(height() > 0.98)
  } finally {
    table.dispose()
  }
})
test('a small creature lying flat can right itself without kicking off the mat', () => {
  const table = new Table()
  try {
    table.reset(true)
    const d = tallActor(2)
    d.scale = 0.4
    const id = table.add(d, 0, 0)
    const item = table.items.get(id)
    const root = item.creature.root
    const expected = item.size.y / 2 + item.model.groups[root].position.y
    const flat = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2)
    table.act('a', { type: 'ragdoll', id })
    item.model.groups.forEach((g, i) => {
      const b = item.bodies[i]
      b.setRotation(flat.clone().multiply(g.rotation), true)
      b.setTranslation(
        g.position
          .clone()
          .applyQuaternion(flat)
          .add(new Vector3(0, 0.04, 0)),
        true,
      )
    })
    for (let i = 0; i < 60; i++) table.step()
    assert.ok(item.bodies[root].translation().y < expected * 0.2)
    table.act('a', { type: 'ragdoll', id })
    for (let i = 0; i < 100; i++) {
      table.step()
      const height = item.bodies[root].translation().y
      assert.ok(height < expected + 0.05)
      if (i > 50) assert.ok(Math.abs(height - expected) < 0.03)
    }
  } finally {
    table.dispose()
  }
})
test('landing and rapidly changing leg length do not launch an idle creature', () => {
  const table = new Table()
  try {
    const actor = tallActor(1)
    actor.scale = 1.3
    for (const f of actor.folds) f.hinge = { min: -90, max: 90, powered: true }
    actor.clips = [
      {
        name: 'Bend',
        state: 'idle',
        loop: true,
        duration: 0.9,
        frames: [
          [65, 65],
          [-65, -65],
        ],
      },
    ]
    for (const d of [walker(), actor]) {
      tag(d, 'creature').behaviour = 'off'
      table.reset(true)
      const id = table.add(d, 0, 0)
      const item = table.items.get(id)
      const root = item.bodies[item.creature.root]
      const floor = () => Math.min(...item.model.groups.map((g, i) => lowest(g, item.bodies[i]).y))
      assert.ok(floor() > 1)
      let landed = false
      const heights = []
      for (let i = 0; i < 300; i++) {
        table.step()
        if (floor() < 0.04) landed = true
        if (!landed) continue
        assert.ok(floor() >= -1e-5 && floor() < 0.04, 'Lost contact at frame ' + i)
        assert.ok(Math.abs(root.linvel().y) < 0.25)
        heights.push(root.translation().y)
      }
      assert.ok(heights.length > 200)
      if (d === actor) assert.ok(Math.max(...heights) - Math.min(...heights) > 0.75)
    }
  } finally {
    table.dispose()
  }
})
test('jumping and throwing a supported creature both release its stance until landing', () => {
  const table = new Table()
  try {
    table.reset(true)
    const id = table.add(walker(), 0, 0)
    table.act('a', { id, type: 'behaviour', mode: 'off' })
    const item = table.items.get(id)
    const part = item.creature.root
    const act = (type, extra = {}) => table.act('a', { id, part, type, ...extra })
    const advance = (n) => {
      for (let i = 0; i < n; i++) table.step()
    }
    const floor = () => Math.min(...item.model.groups.map((g, i) => lowest(g, item.bodies[i]).y))
    advance(100)
    act('inhabit')
    act('drive', { move: [0, 0], yaw: 0, jump: true })
    advance(18)
    assert.equal(item.state, 'jump')
    assert.ok(floor() > 0.6)
    advance(100)
    assert.equal(item.state, 'idle')
    assert.ok(floor() < 0.04)
    act('exit')
    act('grab')
    act('move', { p: [0, item.bodies[part].translation().y + 2, 0] })
    advance(7)
    act('release')
    const released = floor()
    advance(10)
    assert.ok(floor() > released + 0.3)
    advance(180)
    assert.ok(floor() < 0.04)
    assert.equal(item.state, 'idle')
  } finally {
    table.dispose()
  }
})
test('a generated person walks without buckling, can jump, go limp and be grabbed', () => {
  const table = new Table()
  try {
    table.reset(true)
    const id = table.add(describe(person(), 'person'), 0, 0),
      item = table.items.get(id)
    const root = item.bodies[item.creature.root]
    const standing = item.size.y / 2 + item.model.groups[item.creature.root].position.y
    assert.notEqual(item.creature.root, partFor(item.model, tag(item.d, 'creature')))
    assert.ok(item.creature.hand)
    const act = (type, extra = {}) => table.act('a', { id, type, ...extra })
    act('inhabit')
    for (let i = 0; i < 100; i++) table.step()
    act('drive', { move: [0, -1], yaw: 0 })
    for (let n = 0; n < 120; n++) {
      table.step()
      assert.ok(root.translation().y > standing * 0.8)
      for (const [i, g] of item.model.groups.entries()) assert.ok(lowest(g, item.bodies[i]).y >= -1e-5)
    }
    assert.ok(root.translation().z < -3)
    act('drive', { move: [0, 0], yaw: 0, jump: true })
    for (let i = 0; i < 8; i++) table.step()
    assert.equal(item.state, 'jump')
    act('ragdoll')
    table.act('b', { type: 'grab', id })
    assert.equal(item.held, 'b')
  } finally {
    table.dispose()
  }
})
