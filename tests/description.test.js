import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { compile, sheet, cut, rect } from '../src/pattern.js'
import { attach, rig, recut } from '../src/assembly.js'
import { combine } from '../src/shapes.js'
import { describe, examplesForDescription, pellet } from '../src/describe.js'
import { suggestCreases, findPanel } from '../src/features.js'
import { tag, withIdle } from '../src/motion.js'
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
  d.folds.push({ a: [420, 546], b: [496, 546], angle: 12 })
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
    ['idle', 'walk', 'jump', 'fall'],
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
  assert.equal(actor.clips.length, 4)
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
test('a generated person walks without buckling, can jump, go limp and be grabbed', () => {
  const table = new Table()
  try {
    table.reset(true)
    const id = table.add(describe(person(), 'person'), 0, 0),
      item = table.items.get(id)
    const root = item.bodies[item.creature.root]
    assert.notEqual(item.creature.root, partFor(item.model, tag(item.d, 'creature')))
    assert.ok(item.creature.hand)
    const act = (type, extra = {}) => table.act('a', { id, type, ...extra })
    act('inhabit')
    for (let i = 0; i < 100; i++) table.step()
    act('drive', { move: [0, -1], yaw: 0 })
    for (let n = 0; n < 120; n++) {
      table.step()
      assert.ok(root.translation().y > 1.75)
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
