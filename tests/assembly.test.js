import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Matrix4, Vector3, Quaternion } from 'three'
import { rig, attach, transformPiece, recut } from '../src/assembly.js'
import { sheet, compile, cut, rect, slit } from '../src/pattern.js'
import { init, Table, maxTurnRate } from '../src/world.js'
import { snapAngle, snapCut, snapPiece } from '../src/snapping.js'
import { toHSV, fromHSV } from '../src/colours.js'
await init()

const fold = (x, angle = 35, powered = true) => ({
  a: [x, 125],
  b: [x, 645],
  angle,
  hinge: { min: -30, max: 95, powered, speed: 90 },
})
function loose() {
  const d = sheet()
  d.paper = slit(d.paper, [650, 0], [650, 760], 20)
  d.folds = [fold(450)]
  return d
}
function bonded() {
  let d = loose()
  d = transformPiece(d, 1, new Matrix4().makeTranslation(-300, 14, 0))
  const model = compile(d)
  return attach(
    d,
    model.pieces[1].panels[0],
    model.pieces[0].panels.find((p) => p.parent),
  )
}

test('loose islands simulate independently and glue carries a piece with the hinged panel', () => {
  const d = loose()
  assert.equal(rig(d).groups.length, 3)
  const glued = bonded()
  const r = rig(glued)
  assert.equal(r.groups.length, 2)
  assert.equal(r.joints.length, 1)
  const compare = (design) => {
    const model = compile(design),
      [a, b] = model.links[0]
    return b.m.clone().invert().multiply(a.m).elements
  }
  const before = compare(glued)
  glued.folds[0].angle = 90
  compare(glued).forEach((v, i) => assert.ok(Math.abs(v - before[i]) < 1e-6))
  const recarved = recut(glued, cut(glued.paper, rect(265, 220, 50, 50)), compile(glued))
  assert.equal(rig(recarved).groups.length, 2)
  const m = compile(recarved)
  assert.throws(() => compile(attach(recarved, m.pieces[0].panels[0], m.pieces[1].panels[0])), /loop/)
})
test('joint-local geometry reconstructs the chosen pose, including chained asymmetric hinges', () => {
  const d = sheet()
  d.folds = [fold(280, -20), fold(640, 90), fold(740, 70)]
  d.stand = true
  const r = rig(d),
    model = compile(d)
  assert.equal(r.joints.length, 3)
  for (const g of r.groups)
    for (const p of g.panels) {
      const expected = model.panels.find((a) => JSON.stringify(p.points) === JSON.stringify(a.points))
      p.xyz.forEach((v, i) =>
        assert.ok(v.clone().applyQuaternion(g.rotation).add(g.position).distanceTo(expected.xyz[i]) < 1e-6),
      )
    }
})
test('a pinned hinge sweeps, respects stops, becomes passive and restores all bodies', () => {
  const t = new Table()
  try {
    t.reset(true)
    const d = sheet()
    d.folds = [fold(400)]
    const id = t.add(d, 0, 0)
    t.act('a', { type: 'pin', id })
    const item = t.items.get(id)
    const angle = () => 32.5 - (2 * Math.asin(item.bodies[1].rotation().z) * 180) / Math.PI
    let low = 180,
      high = -180
    for (let i = 0; i < 420; i++) {
      t.step()
      low = Math.min(low, angle())
      high = Math.max(high, angle())
    }
    assert.ok(low >= -31 && low < -27 && high <= 96 && high > 89, [low, high].join())
    t.act('a', { type: 'power', id })
    for (let i = 0; i < 180; i++) t.step()
    assert.ok(Math.abs(angle() + 30) < 1, 'Gravity returns an unpowered flap to the stop')
    const poses = t.frame()[0]
    t.act('a', { type: 'delete', id })
    assert.equal(t.world.impulseJoints.len(), 0)
    const fresh = t.act('a', { type: 'restore' })
    assert.equal(t.items.get(fresh).running, false)
    assert.equal(t.world.impulseJoints.len(), 1)
    assert.equal(t.frame()[0][8], true)
    t.frame()[0][10][0].forEach((v, i) =>
      assert.ok(v === poses[10][0][i] || Math.abs(v - poses[10][0][i]) < 1e-6),
    )
    t.act('b', { type: 'grab', id: fresh, part: 1 })
    t.act('b', { type: 'move', id: fresh, part: 1, p: [-2, 4, 0] })
    for (let i = 0; i < 100; i++) t.step()
    assert.ok(t.items.get(fresh).bodies[1].translation().y > 2)
  } finally {
    t.dispose()
  }
})
test('turn limit is shared across axes, bounded per physics tick and drops excessive input', () => {
  const t = new Table()
  try {
    t.reset(true)
    const id = t.add(sheet(), 0, 0),
      body = t.items.get(id).body
    t.act('a', { type: 'grab', id })
    for (let j = 0; j < 150; j++) t.act('a', { type: 'move', id, p: [0, 3, 0], axis: [10, 5, 4] })
    for (let i = 0; i < 8; i++) {
      const q = new Quaternion().copy(body.rotation()).normalize()
      t.step()
      const delta = q.angleTo(new Quaternion().copy(body.rotation()).normalize())
      assert.ok(delta <= maxTurnRate / 60 + 0.00001)
      if (i === 0) assert.ok(delta > 0.01)
      if (i >= 4) assert.ok(delta < 0.0001)
    }
  } finally {
    t.dispose()
  }
})
test('smart snaps find cut edges, piece edges and common angles', () => {
  const d = sheet(),
    m = compile(d)
  assert.deepEqual(snapCut([501, 161], m, null, 8), [500, 160])
  assert.equal(snapAngle(89, true), 90)
  assert.equal(snapAngle(89, false), 89)
  d.paper = slit(d.paper, [400, 0], [400, 760], 20)
  const delta = snapPiece(compile(d), 0, d, new Vector3(0.125, 0, 0), 0.04)
  assert.ok(Math.abs(delta.x - 0.136) < 1e-7)
})
test('HSV round trips primaries, neutral colours and custom hex', () => {
  for (const h of ['#ffffff', '#000000', '#888888', '#fa349c', '#00ff00', '#ff0000', '#00ffff', '#375adc'])
    assert.equal(fromHSV(...toHSV(h)), h)
})
test('invalid movement settings and poses are rejected before building bodies', () => {
  const d = loose()
  d.folds[0].hinge.min = 56
  assert.throws(() => rig(d))
  d.folds[0].hinge.min = -50
  d.folds[0].hinge.speed = Infinity
  assert.throws(() => rig(d))
  d.folds = []
  d.layout = [null, { pose: [9, 8, 7, 6, 5, 4, 3] }]
  assert.throws(() => rig(d))
})

test('reusing the compiled pose leaves the sheet untouched and still validates new metadata', () => {
  for (const design of [sheet(), bonded()]) {
    const model = compile(design)
    const before = model.panels.map((p) => p.xyz.map((v) => v.toArray()))
    const fresh = rig(design)
    const reused = rig(design, model)
    assert.deepEqual(
      reused.groups.map((g) => g.position),
      fresh.groups.map((g) => g.position),
    )
    assert.deepEqual(reused.joints, fresh.joints)
    assert.deepEqual(
      model.panels.map((p) => p.xyz.map((v) => v.toArray())),
      before,
    )
    assert.ok(model.panels.every((p) => !('block' in p)))
    assert.throws(() => rig({ ...design, clips: [{}] }, model))
  }
})
