import test from 'node:test'
import assert from 'node:assert/strict'
import { compile, cut, slit, sheet, rect, oval, inside } from '../src/pattern.js'
import { examples } from '../src/examples.js'
const vertical = (x, angle = 90) => ({ a: [x, 140], b: [x, 620], angle })
const close = (a, b) => assert.ok(Math.abs(a - b) < 0.00001, a + ' != ' + b)
test('subtraction, relief slits, addition and holes preserve area', () => {
  const d = sheet()
  d.paper = cut(d.paper, rect(300, 300, 100, 100))
  const [p] = compile(d).panels
  close(p.area, 640 * 440 - 10000)
  assert.ok(!inside(p.poly, [340, 375]))
  assert.ok(p.parts.length >= 4)
  let area = 0
  for (const part of p.parts) {
    for (let i = 0; i < part.length; i++) {
      const [a, b, c] = [0, 1, 2].map((k) => p.points[part[(i + k) % part.length]])
      assert.ok((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) >= 0)
      area += 0.5 * (a[0] * b[1] - a[1] * b[0])
    }
  }
  close(area, p.area)
  d.paper = cut(d.paper, rect(300, 300, 100, 100), 'add')
  close(compile(d).panels[0].area, 640 * 440)
  assert.equal(slit(d.paper, [400, 80], [400, 740]).length, 2)
  assert.throws(() => cut(d.paper, rect(0, 0, 1000, 760)))
})
test('parallel folds move children and survive arbitrary order', () => {
  const d = sheet()
  d.base = [200, 300]
  d.folds = [vertical(500), vertical(700)]
  const a = compile(d)
  assert.equal(a.panels.length, 3)
  close(a.size.y, 200 * a.scale + a.thickness)
  d.folds.reverse()
  const b = compile(d)
  close(b.size.y, a.size.y)
  assert.ok(b.panels.some((p) => p.normal.y < -0.99))
})
test('a crease can span a circular opening without closing it', () => {
  const d = sheet()
  d.paper = cut(d.paper, oval(500, 350, 55, 55))
  d.folds = [vertical(500, 43)]
  const m = compile(d)
  assert.equal(m.panels.length, 2)
  assert.equal(m.hinges[0].length, 2)
})
test('a slit frees a flap at the intersection of two creases', () => {
  const d = sheet()
  d.folds = [vertical(500), { a: [100, 340], b: [900, 340], angle: 40 }]
  assert.throws(() => compile(d), /cross/)
  d.paper = slit(d.paper, [170, 340], [500, 340], 4)
  const m = compile(d)
  assert.equal(m.panels.length, 4)
  assert.equal(m.hinges.flat().length, 3)
})
test('starter nets round-trip and generate finite geometry and active hinges', () => {
  for (const [d] of examples()) {
    const m = compile(JSON.parse(JSON.stringify(d)))
    assert.ok(m.hinges.every((g) => g.length))
    for (const p of m.panels) {
      assert.ok(p.xyz.every((v) => v.toArray().every(Number.isFinite)))
      assert.ok(p.parts.length > 0)
    }
    if (d.name === 'Little cottage') assert.equal(m.panels.length, 7)
  }
})
test('rejects oversized and invalid patterns', () => {
  assert.throws(() => compile({ ...sheet(), scale: Infinity }))
  for (const baseThickness of [NaN, -1, 0, 1, '0.065'])
    assert.throws(() => compile({ ...sheet(), baseThickness }))
  assert.throws(() => compile({ ...sheet(), folds: Array(100).fill(vertical(300)) }))
  assert.throws(() => compile({ ...sheet(), ink: [{ c: 'red', w: 5, p: [[1, 1]] }] }))
})
