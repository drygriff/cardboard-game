import { editHinge, hingeFor, limitAngle } from '../src/hinges.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { grid, nearest, touchesCrease } from '../src/grid.js'
import { sheet, compile, dist } from '../src/pattern.js'
import { init, Table } from '../src/world.js'
await init()

test('grid edges and snap points agree with each grid topology', () => {
  for (const [kind, neighbors] of [
    ['square', 4],
    ['triangle', 6],
    ['hex', 3],
  ]) {
    const { edges } = grid(kind)
    const point = nearest(kind, 520, 380)
    assert.deepEqual(point, [520, 380])
    assert.equal(edges.filter((pair) => pair.includes(point)).length, neighbors)
    for (const [a, b] of edges) assert.ok(Math.abs(dist(a, b) - 20) < 1e-5)
    assert.deepEqual(nearest(kind, 519, 378), point)
  }
})
test('eraser handles taps, fast swipes and near misses', () => {
  const a = [400, 200],
    b = [400, 550]
  assert.ok(touchesCrease([0, 300], [700, 300], a, b, 10))
  assert.ok(touchesCrease([409, 200], [409, 200], a, b, 10))
  assert.ok(!touchesCrease([400, 20], [400, 175], a, b, 10))
})
test('base and hinge coordinates are stable in the preview frame', () => {
  const d = sheet()
  d.folds = [{ a: [340, 160], b: [340, 600], angle: 0 }]
  const flat = compile(d)
  for (const angle of [-165, -61, 90, 120, 180]) {
    d.folds[0].angle = angle
    const m = compile(d)
    const offset = m.center.clone().sub(flat.center)
    for (const [i, p] of m.panels[0].xyz.entries())
      assert.ok(p.clone().add(offset).distanceTo(flat.panels[0].xyz[i]) < 1e-6)
    for (const [i, p] of m.hinges[0][0].line.entries())
      assert.ok(p.clone().add(offset).distanceTo(flat.hinges[0][0].line[i]) < 1e-6)
  }
})
test('only the holder can turn the body and undo is scoped to the deleting player', () => {
  const t = new Table()
  try {
    const id = 6
    const move = { type: 'move', id, p: [3, 4, 2], axis: [0, 0.4, 0] }
    const before = t.frame()[5]
    t.act('a', { type: 'grab', id })
    assert.throws(() => t.act('b', move))
    assert.deepEqual(t.frame()[5].slice(4, 8), before.slice(4, 8))
    t.act('a', move)
    t.step()
    assert.notDeepEqual(t.frame()[5].slice(4, 8), before.slice(4, 8))
    t.act('a', { type: 'pin', id })
    const pose = t.frame()[5].slice(1)
    t.act('a', { type: 'delete', id })
    t.act('a', { type: 'delete', id: 5 })
    assert.throws(() => t.act('b', { type: 'restore' }))
    assert.equal(t.items.get(t.act('a', { type: 'restore' })).d.name, 'Lucky star')
    t.act('a', { type: 'restore' })
    assert.deepEqual(t.frame().at(-1).slice(1), pose)
    assert.throws(() => t.act('a', { type: 'restore' }))
    t.act('a', { type: 'delete', id: 1 })
    t.reset(true)
    assert.throws(() => t.act('a', { type: 'restore' }))
  } finally {
    t.dispose()
  }
})

test('group and single edits keep valid stops without changing previous folds', () => {
  const fold = { angle: 140, autoJoint: true }
  assert.deepEqual(hingeFor(fold), { min: -90, max: 140, powered: false })
  const powered = editHinge(fold, 'powered', true)
  const shorter = editHinge(powered, 'max', 30)
  assert.equal(shorter.angle, 30)
  assert.equal(shorter.autoJoint, undefined)
  assert.equal(limitAngle(shorter, -180), -90)
  const closed = editHinge(shorter, 'min', 70)
  assert.deepEqual(closed.hinge, { min: 29, max: 30, powered: true })
  assert.equal(editHinge(closed, 'enabled', false).hinge, null)
  assert.equal(powered.hinge.max, 140)
  assert.deepEqual(fold, { angle: 140, autoJoint: true })
})
