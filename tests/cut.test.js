import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gridRect, gridOffset } from '../src/grid.js'
import { sheet, compile, cut, rect } from '../src/pattern.js'
import { attach, recut } from '../src/assembly.js'
import { combine } from '../src/shapes.js'
import { extractPieces, movePieces } from '../src/selection.js'

test('snapped rectangles contain the starting cell for clicks and drags in every direction', () => {
  assert.deepEqual(gridRect('square', [519, 399], [519, 399]), [
    [500, 380],
    [520, 400],
  ])
  assert.deepEqual(gridRect('square', [519, 399], [578, 454]), [
    [500, 380],
    [580, 460],
  ])
  assert.deepEqual(gridRect('square', [501, 381], [465, 301]), [
    [520, 400],
    [460, 300],
  ])
  assert.deepEqual(gridRect('square', [520, 400], [460, 300], true), [
    [520, 400],
    [420, 300],
  ])
  for (const grid of ['square', 'triangle', 'hex']) {
    for (const x of [-43, 501, 543])
      for (const y of [-413, 381, 435]) {
        for (const a of [-50, 0, 50])
          for (const b of [-20, 0, 20]) {
            const [p, q] = gridRect(grid, [x, y], [x + a, y + b])
            assert.ok((x - p[0]) * (x - q[0]) <= 0 && (y - p[1]) * (y - q[1]) <= 0)
            assert.ok(Math.abs(p[0] - q[0]) >= 19.99)
          }
      }
  }
})
test('copy and drag translations preserve lattice alignment', () => {
  assert.deepEqual(gridOffset('square', 45, 37), [40, 40])
  assert.deepEqual(gridOffset('hex', 58, 1), [60, 0])
  const d = pair()
  const pasted = combine(d, d, 'square')
  assert.equal((pasted.paper[2][0][0][0] - d.paper[0][0][0][0]) % 20, 0)
})
function pair() {
  const d = sheet()
  d.paper = cut(cut(d.paper, rect(200, 200, 120, 100), 'keep'), rect(440, 200, 120, 100), 'add')
  d.folds = [{ a: [185, 250], b: [580, 250], angle: 10, hinge: { min: 0, max: 90, powered: true } }]
  d.clips = [{ name: 'Test', duration: 1, loop: true, state: 'default', frames: [[10], [80]] }]
  d.base = [465, 275]
  d.ink = [
    {
      p: [
        [220, 270],
        [500, 270],
      ],
      w: 12,
      c: '#fa2211',
    },
    { p: [[520, 291]], w: 10, c: '#dddddd', erase: true },
  ]
  d.labels = [{ word: 'projectile', piece: 1, anchor: [473, 272] }]
  return d
}
test('moving part of a shared fold splits its keys, marker and eraser masks and keeps anchors', () => {
  const d = pair(),
    m = compile(d)
  const moved = movePieces(d, m, new Set([1]), [0, 200])
  assert.deepEqual(moved.base, [465, 475])
  assert.deepEqual(moved.labels[0].anchor, [473, 472])
  assert.deepEqual(
    moved.ink.map((s) => s.pieces),
    [[0], [1], [1]],
  )
  assert.deepEqual(moved.ink[2].p, [[520, 491]])
  assert.deepEqual(moved.clips[0].frames, [
    [10, 10],
    [80, 80],
  ])
  assert.deepEqual(
    compile(moved).hinges.map((g) => g.length),
    [1, 1],
  )
  assert.throws(() => movePieces(d, m, new Set([1]), [-240, 0]), /space/)
  const copy = extractPieces(moved, compile(moved), new Set([1]))
  assert.equal(copy.labels[0].piece, 0)
  assert.equal(copy.folds.length, 1)
  const added = combine(moved, copy)
  assert.equal(compile(added).hinges.length, 3)
  assert.deepEqual(added.ink.at(-1).pieces, [2])
  assert.equal(added.ink.at(-1).erase, true)
  assert.deepEqual(added.clips.at(-1).frames[1], [null, null, 80])
  const left = recut(added, [added.paper[0]], compile(added))
  assert.equal(left.ink.length, 1)
  compile(left)
})
test('adding a bridge between moved islands keeps both ink layers', () => {
  const d = pair()
  const moved = movePieces(d, compile(d), new Set([1]), [40, 0])
  const merged = recut(moved, cut(moved.paper, rect(295, 265, 210, 30), 'add'), compile(moved))
  assert.equal(merged.paper.length, 1)
  assert.deepEqual(
    merged.ink.map((s) => s.pieces),
    [[0], [0], [0]],
  )
  assert.equal(merged.labels[0].piece, 0)
  compile(merged)
})
test('glued pieces keep their relative pose on a sheet move and detach when copied alone', () => {
  for (const stand of [true, false]) {
    const d = { ...pair(), stand }
    const m = compile(d)
    const glued = attach(d, m.pieces[1].panels[0], m.pieces[0].panels[0])
    const model = compile(glued)
    const next = movePieces(glued, model, new Set([1]), [120, 180])
    const moved = compile(next)
    assert.equal(moved.links.length, 1)
    for (const [i, p] of model.panels.entries())
      for (const [j, pt] of p.xyz.entries()) assert.ok(pt.distanceTo(moved.panels[i].xyz[j]) < 1e-5)
    const loose = extractPieces(next, moved, new Set([1]))
    assert.equal(compile(loose).links.length, 0)
  }
})
