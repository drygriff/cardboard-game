import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sheet, rect, oval, cut } from '../src/pattern.js'
import { describe, examplesForDescription } from '../src/describe.js'
import { suggestCreases } from '../src/features.js'
import { predictions } from '../src/detection.js'
import { rig } from '../src/assembly.js'

// Independent synthetic cutouts. The dimensions give known landmarks
// without checking a particular player's drawing into the repository.
function figure({
  head = 62,
  neck = 0,
  round = true,
  torso = 92,
  legs = 95,
  left = 60,
  right = left,
  reach = 42,
} = {}) {
  const d = sheet()
  const top = 120 + head + neck,
    hip = top + torso,
    arm = top + 32
  d.paper = cut(d.paper, rect(450, top, 100, torso), 'keep')
  const add = (p) => (d.paper = cut(d.paper, p, 'add'))
  if (neck || round) add(rect(480, top - neck - 15, 40, neck + 20))
  add(round ? oval(500, 120 + head / 2, head * 0.6, head / 2, 42) : rect(460, 120, 80, head))
  for (const side of [-1, 1]) {
    const drop = side < 0 ? left : right
    const span = drop ? reach : 116
    add(rect(500 + side * 49, top, side * (span + 26), 32))
    if (drop) add(rect(500 + side * (span + 44), top, side * 31, 32 + drop))
    add(rect(500 + side * 11, hip - 10, side * 39, legs + 10))
  }
  return { d, top, hip, arm, legs }
}
const joint = (d, role) => {
  const matches = d.folds.filter((f) => f.role === role)
  assert.equal(matches.length, 1, role)
  return matches[0]
}
test('hips follow the leg split, even when the hands reach past it or down to the feet', () => {
  for (const params of [
    { left: 84, right: 70 },
    { left: 155, right: 144 },
    { head: 104, torso: 68, legs: 50, left: 53, neck: 12 },
    { head: 44, torso: 127, legs: 154, round: false, left: 107 },
    { round: false, neck: 22, reach: 16 },
  ]) {
    const { d, top, hip, arm, legs } = figure(params)
    const { automatic, accepted } = predictions(d, 'person')
    assert.equal(automatic.folds.length, 0)
    assert.equal(automatic.clips.length, 0)
    assert.ok(accepted)
    const neck = joint(accepted, 'neck')
    assert.ok(neck.a[1] <= top && neck.a[1] >= top - (params.neck ?? 0) - 8)
    for (const side of ['left', 'right']) {
      const mark = automatic.labels[0].parts[side + ' hand']
      assert.ok(mark.anchor[1] > arm)
      const shoulder = joint(accepted, side + ' shoulder')
      assert.ok(shoulder.a[1] >= arm && shoulder.a[1] < arm + 15)
      const root = (joint(accepted, side + ' hip').a[1] - hip) / legs
      const knee = (joint(accepted, side + ' knee').a[1] - hip) / legs
      assert.ok(root > 0 && root < 0.18)
      assert.ok(knee > 0.43 && knee < 0.65)
    }
    assert.equal(accepted.clips.length, 4)
    assert.equal(rig(accepted).joints.length, accepted.folds.length)
    assert.equal(suggestCreases(accepted, 'person'), accepted)
  }
})
test('each arm can hang or extend independently, with elbows only on long limbs', () => {
  for (const sign of [-1, 1]) {
    const { d } = figure({ left: 56, right: 0, neck: 10 })
    d.paper = d.paper.map((poly) =>
      poly.map((ring) => ring.map(([x, y]) => [640 + sign * (x - 500) * 1.4, 40 + y * 1.25])),
    )
    const side = sign === 1 ? 'left' : 'right'
    const other = sign === 1 ? 'right' : 'left'
    const { accepted } = predictions(d, 'person')
    const down = joint(accepted, side + ' shoulder')
    assert.equal(down.a[1], down.b[1])
    assert.ok(!accepted.folds.some((f) => f.role === side + ' elbow'))
    for (const role of ['shoulder', 'elbow']) {
      const out = joint(accepted, other + ' ' + role)
      assert.equal(out.a[0], out.b[0])
    }
    assert.equal(accepted.folds.length, 8)
  }
})
test('handmade joints and hand overrides take priority when filling gaps', () => {
  const { d, arm, hip } = figure()
  d.folds = [
    { a: [365, arm + 1], b: [425, arm + 7], angle: 0, group: 'Sleeves' },
    { a: [443, hip + 7], b: [499, hip + 4], angle: 0 },
  ]
  const manual = { piece: 0, anchor: [401, arm + 26], manual: true }
  const result = describe(d, 'person', [], { suggest: true, parts: { 'left hand': manual } })
  assert.equal(result.folds.length, 7)
  for (const [i, f] of d.folds.entries()) {
    assert.deepEqual(result.folds[i].a, f.a)
    assert.deepEqual(result.folds[i].b, f.b)
    assert.equal(result.folds[i].group, f.group)
  }
  assert.deepEqual(result.labels[0].parts['left hand'], manual)
  assert.equal(suggestCreases(result, 'person'), result)
})
test('holes do not count as splits and dog silhouettes do not get human arms', () => {
  const d = sheet()
  d.paper = cut(d.paper, rect(480, 340, 40, 250))
  assert.equal(suggestCreases(d, 'person'), d)
  const dog = examplesForDescription('dog')
  const { accepted } = predictions({ ...dog, folds: [] }, 'dog')
  assert.deepEqual(
    accepted.folds.map((f) => f.role),
    ['back left hip', 'front left hip', 'back left knee', 'front left knee'],
  )
})
