import { test } from 'node:test'
import assert from 'node:assert/strict'
import { insertKey, deleteKeys, moveKey, sample, timesOf } from '../src/keyframes.js'
import { withIdle } from '../src/motion.js'
import { walker } from '../src/examples.js'
import { compile } from '../src/pattern.js'

const hinge = (angle, speed) => ({
  angle,
  hinge: { powered: true, min: -90, max: 90, ...(speed ? { speed } : {}) },
})
const folds = [hinge(0), hinge(10)]
const clip = {
  duration: 2,
  loop: false,
  frames: [
    [0, 10],
    [80, -30],
  ],
}
test('keying a joint preserves timing and interpolation for other tracks', () => {
  const keyed = insertKey(clip, 0.25, [[0, -30]])
  assert.deepEqual(timesOf(keyed), [0, 0.25, 1])
  assert.deepEqual(sample(keyed, 0.5, folds), [-30, 0])
  assert.deepEqual(sample(keyed, 1.25, folds), [25, -15])
  assert.deepEqual(sample({ ...keyed, ease: 'hold' }, 1.25, folds), [-30, 10])
  assert.deepEqual(sample({ ...clip, ease: 'smooth' }, 0.5, folds), [12.5, 3.75])
  assert.deepEqual(deleteKeys(keyed, 1, [0]).frames, clip.frames)
  assert.deepEqual(timesOf(clip), [0, 1])
})
test('drag a single channel or whole pose, merge keys, clamp to limits and loop through the seam', () => {
  let c = moveKey(clip, 0, 0.25, [0])
  assert.deepEqual(c.frames, [[null, 10], [0], [80, -30]])
  c = moveKey(c, 2, 0.75, null)
  assert.deepEqual(c.times, [0, 0.25, 0.75])
  assert.deepEqual(sample({ ...c, loop: true }, 2, folds), [40, 10])
  c = moveKey(c, 0, 0.25, [1])
  assert.deepEqual(c.frames, clip.frames)
  assert.deepEqual(sample({ ...c, loop: true }, 0, folds), [40, -10])
  c = insertKey(c, 1, [[0, 140]])
  assert.equal(sample({ ...c, loop: true }, 2, folds)[0], 90)
  assert.deepEqual(clip.frames, [
    [0, 10],
    [80, -30],
  ])
})
test('migrate speed-based machines once, preserving unrelated animations and differing periods', () => {
  const legacy = { folds: [hinge(0, 90), hinge(45, 180)] }
  const d = withIdle(legacy)
  assert.deepEqual(
    d.clips.map((c) => c.duration),
    [4, 2],
  )
  assert.deepEqual(sample(d.clips[0], 1, d.folds), [90, null])
  assert.deepEqual(sample(d.clips[1], 0.25, d.folds), [null, 90])
  assert.deepEqual(sample(d.clips[1], 1.25, d.folds), [null, -90])
  assert.equal(d.folds[0].hinge.speed, undefined)
  assert.equal(legacy.folds[0].hinge.speed, 90)
  assert.equal(withIdle(d), d)
  const partial = withIdle({ ...legacy, clips: [d.clips[0]] })
  assert.deepEqual(partial.clips, d.clips)
  const creature = walker()
  assert.equal(withIdle(creature), creature)
})
test('powering a second hinge extends Idle without rewriting authored keys', () => {
  const first = withIdle({ folds: [hinge(0), { angle: 10 }] })
  const c = insertKey(first.clips[0], 0.1, [[0, 12]])
  const next = withIdle({ ...first, folds, clips: [c] }, first)
  assert.equal(next.clips.length, 1)
  assert.equal(next.clips[0].name, 'Idle')
  assert.deepEqual(sample(next.clips[0], 0, folds), [0, 10])
  assert.ok(Math.abs(sample(next.clips[0], 0.3, folds)[0] - 12) < 1e-6)
  assert.equal(sample(next.clips[0], (3 * 80) / 360, folds)[1], 90)
})
test('malformed timing and interpolation are rejected when opening a design', () => {
  const d = walker()
  for (const times of [[0], [0, 0], [1, 0], [0, 1.1], [0, NaN]]) {
    assert.throws(() => compile({ ...d, clips: [{ ...d.clips[0], times }] }))
  }
  assert.throws(() => compile({ ...d, clips: [{ ...d.clips[0], ease: 'unknown' }] }))
})
