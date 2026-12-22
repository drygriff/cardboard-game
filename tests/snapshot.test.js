import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3, Quaternion } from 'three'
import { frameIds, checkCatalog, snapshot } from '../src/snapshot.js'
import { View } from '../src/view.js'

const body = (x) => ({
  translation: () => ({ x, y: 2, z: -1 }),
  rotation: () => ({ x: 0, y: 1, z: 0, w: 0 }),
  isFixed: () => x < 0,
})
function frame() {
  const root = body(3)
  return snapshot({
    id: 4,
    body: root,
    bodies: [root, body(-3)],
    held: 'hand',
    running: true,
    pilot: 'pilot',
    clip: 2,
    ragdoll: false,
    carrying: 7,
    swing: true,
    creature: { yaw: 0.3, behaviour: 'chase', guide: 'guide', target: { x: 2, z: 5 } },
  })
}
const part = () => ({ mesh: { position: new Vector3(), quaternion: new Quaternion() } })

test('the compact room row preserves body order, pinning and creature state', () => {
  const row = frame()
  assert.deepEqual(row, [
    4,
    3,
    2,
    -1,
    0,
    1,
    0,
    0,
    false,
    'hand',
    [[-3, 2, -1, 0, 1, 0, 0, true]],
    true,
    'pilot',
    2,
    false,
    7,
    'swing',
    0.3,
    'chase',
    'guide',
    [2, 5],
  ])
  assert.deepEqual(frameIds([row]), new Set([4]))
  const entry = { parts: [part(), part()], d: { labels: [{ word: 'creature' }] } }
  const entries = new Map([[4, entry]])
  checkCatalog([row], entries)
  const view = { entries }
  const update = (smooth) => View.prototype.update.call(view, [row], smooth)
  update(true)
  const [root, other] = entry.parts
  assert.deepEqual(root.mesh.position.toArray(), [3, 2, -1])
  assert.deepEqual(other.mesh.quaternion.toArray(), [0, 1, 0, 0])
  assert.equal(other.mesh.position.x, -3)
  assert.equal(other.pin, true)
  assert.equal(root.pin, false)
  assert.equal(entry.running, true)
  assert.equal(entry.state, 'swing')
  assert.equal(entry.heading, 0.3)
  assert.equal(entry.guide, 'guide')
  assert.deepEqual(entry.target, [2, 5])
  const { p, q } = root
  view.dirty = false
  update(false)
  assert.equal(view.dirty, false)
  row[1] = 6
  update(true)
  assert.equal(root.p, p)
  assert.equal(root.q, q)
  assert.equal(root.p.x, 6)
  assert.equal(root.mesh.position.x, 3)
  update(false)
  assert.equal(root.mesh.position.x, 6)
  assert.equal(view.dirty, true)
})

test('guests reject malformed rows, duplicate IDs and mismatched designs', () => {
  for (const [slot, bad] of [
    [1, NaN],
    [8, 1],
    [10, [[]]],
    [17, Infinity],
    [18, 'unknown'],
    [20, [3, 400]],
  ]) {
    const row = frame()
    row[slot] = bad
    assert.throws(() => frameIds([row]))
  }
  assert.throws(() => frameIds([frame(), frame()]))
  const entry = { parts: [part(), part()], d: {} }
  const entries = new Map([[4, entry]])
  assert.throws(() => checkCatalog([frame()], entries))
  const row = frame()
  row[20] = null
  checkCatalog([row], entries)
  entry.parts.pop()
  assert.throws(() => checkCatalog([row], entries))
})
