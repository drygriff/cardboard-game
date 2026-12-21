import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sheet, compile, rect, cut } from '../src/pattern.js'
import { solids, primitive, insertPrimitive } from '../src/primitives.js'
import { rig, recut } from '../src/assembly.js'
import { movePieces } from '../src/selection.js'

test('rotated primitive nets keep every corner, face, and grouped seam', () => {
  for (const kind of solids) {
    for (const rotation of [0, 17, 45, 90, 231.2]) {
      const counts =
        kind === 'Sphere' ? [4, 6, 8, 13, 16] : ['Box', 'Cube'].includes(kind) ? [4] : [3, 4, 8, 13, 24]
      for (const sides of counts) {
        const net = primitive(kind, { sides, rotation, size: 120, height: 165, depth: 80 })
        const design = insertPrimitive(sheet(), net)
        const m = compile(design)
        const expected = {
          Cube: 6,
          Box: 6,
          Prism: sides + 2,
          Cylinder: sides + 2,
          Pyramid: sides + 1,
          Cone: sides + 1,
          Sphere: sides * 5,
        }
        assert.equal(m.panels.length, expected[kind], kind + ' at ' + rotation)
        assert.ok(m.hinges.every((segments) => segments.length))
        assert.ok(design.folds.every((f) => f.group))
        if (kind !== 'Sphere') {
          const y = m.panels.flatMap((p) => p.xyz.map((v) => v.y))
          assert.ok(
            Math.abs((Math.max(...y) - Math.min(...y)) / m.scale - (kind === 'Cube' ? 120 : 165)) < 0.001,
          )
        }
      }
    }
  }
})
test('cutting a window into a rotated net preserves the hole and all other seams', () => {
  for (const kind of solids) {
    for (const rotation of [0, 17, 45, 90, 231]) {
      const d = insertPrimitive(sheet(), primitive(kind, { rotation, sides: 8 }))
      const [x, y] = d.base
      const original = compile(d)
      const edited = recut(d, cut(d.paper, rect(x - 6, y - 6, 12, 12)), original)
      const after = compile(edited)
      assert.equal(after.panels.length, original.panels.length, kind + ' at ' + rotation)
      assert.equal(after.panels.filter((p) => p.poly.length === 2).length, 1)
      assert.ok(after.hinges.every((g) => g.length))
    }
  }
})
test('placement keeps an edited sheet and produces editable ordinary geometry', () => {
  const base = insertPrimitive(sheet(), primitive('Cube'))
  base.ink = [{ p: [[315, 380]], w: 10, c: '#771111' }]
  const extra = insertPrimitive(base, primitive('Sphere', { rotation: 21 }))
  assert.equal(extra.paper.length, 2)
  assert.deepEqual(extra.ink[0].pieces, [0])
  assert.equal(rig(extra).groups.length, 2)
  const moved = movePieces(extra, compile(extra), new Set([1]), [87, 230])
  assert.ok(compile(moved).hinges.every((g) => g.length))
  const again = insertPrimitive(extra, primitive('Cube', { center: [-320, 500] }))
  assert.equal(again.paper.length, 3)
  assert.notEqual(again.folds[0].group, again.folds.at(-5).group)
  assert.equal(rig(again).groups.length, 3)
})
