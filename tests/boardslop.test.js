import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { regular, nearestEdge, strip, wrapEdge, combine } from '../src/shapes.js'
import { sheet, compile, cut, dist, rect } from '../src/pattern.js'
import { rig, recut } from '../src/assembly.js'
import { wordFor, labels, filterFolds, sample } from '../src/motion.js'
import { walker } from '../src/examples.js'
import { lowest, pointOn } from '../src/creatures.js'
import { Table, init } from '../src/world.js'
await init()
const close = (a, b, eps = 1e-5) => assert.ok(Math.abs(a - b) < eps, a + ' != ' + b)
const label = (word) => ({ word, piece: 0, ...structuredClone(labels[word].defaults) })
const advance = (t, n) => {
  for (let j = 0; j < n; j++) t.step()
}
const small = () => ({ ...sheet(), paper: cut(sheet().paper, rect(460, 340, 80, 80), 'keep') })
test('regular polygon radius and equal sides follow the chosen corner', () => {
  for (const n of [3, 6, 9, 64]) {
    const r = regular([400, 300], [450, 330], n)
    assert.deepEqual(r[0], [450, 330])
    for (let i = 0; i < n; i++) close(dist(r[i], r[(i + 1) % n]), dist(r[0], r[1]))
  }
})
test('rotated edge strips meet every corner of convex and concave cutouts in 3D', () => {
  for (const outline of [
    regular([500, 380], [620, 460], 7),
    [
      [250, 270],
      [460, 270],
      [460, 320],
      [380, 320],
      [380, 380],
      [250, 380],
    ],
  ]) {
    const d = sheet()
    d.paper = cut(d.paper, outline, 'keep')
    const edge = nearestEdge(d, outline[0], 5)
    const plan = strip(edge, outline.length, [920, 150], 15, 70)
    const n = wrapEdge(d, edge, plan, true)
    const m = compile(n)
    assert.ok(n.folds.every((f) => f.group === 'Edge strip'))
    assert.equal(m.links.length, 1)
    assert.equal(n.folds.length, outline.length - 1)
    for (const p of m.pieces[1].panels)
      for (const v of p.xyz) {
        const pos = v.clone().add(m.center).divideScalar(m.scale)
        assert.ok(outline.some((a) => dist(a, [pos.x, pos.z]) < 0.001))
        assert.ok(Math.min(Math.abs(pos.y), Math.abs(pos.y - 70)) < 0.001)
      }
  }
})
test('strip snaps lengthwise on the starting edge, with an editable edge count', () => {
  const d = sheet(),
    edge = nearestEdge(d, [550, 160], 2)
  const s = strip(edge, 3, [690, 157], 40, 48, 10)
  assert.ok(s.snapped)
  close(s.length, 640 + 440 + 640)
  close(s.folds[0].a[0], 820)
  close(dist(s.folds[1].a, s.folds[1].b), 48)
  const next = wrapEdge(d, edge, s, false)
  assert.equal(compile(next).links.length, 0)
  assert.throws(() => wrapEdge(d, edge, strip(edge, 2, [360, 380], 0, 60), true), /overlaps/)
})
test('import preserves orientation, scale, glued poses, independent channels and group membership', () => {
  const a = walker(),
    b = small()
  const edge = nearestEdge(b, [480, 340], 2)
  const saved = wrapEdge(b, edge, strip(edge, 4, [480, 340], 0, 45, 5), true)
  saved.stand = true
  saved.scale = 1.4
  saved.labels = [label('holdable')]
  saved.ink = [
    {
      p: [
        [488, 377],
        [502, 383],
      ],
      c: '#c33a3a',
      w: 3,
    },
  ]
  const combined = combine(a, saved)
  const source = compile(saved),
    all = compile(combined)
  assert.equal(all.links.length, 1)
  assert.equal(combined.layout[2].glue.target, 1)
  for (const [i, part] of source.pieces.entries()) {
    const imported = all.pieces[i + 1]
    // Vertices differ by one common translation; face thickness follows the receiver.
    const before = part.panels.flatMap((p) => p.xyz)
    const after = imported.panels.flatMap((p) => p.xyz)
    for (const p of before) {
      const corner = after.find((q) => p.clone().sub(before[0]).distanceTo(q.clone().sub(after[0])) < 1e-4)
      assert.ok(corner)
    }
  }
  const more = combine(combined, a)
  assert.equal(more.clips[4].frames[0][0], null)
  assert.equal(more.clips[4].frames[0][7], -58)
  assert.notEqual(more.folds[0].group, more.folds[7].group)
  more.folds[7].angle = -75
  assert.equal(a.folds[0].angle, -58)
  const removed = filterFolds(more, (_, i) => i !== 2)
  assert.equal(removed.clips[4].frames[0][6], -58)
  assert.equal(rig(removed).joints.length, 7)
  const trimmed = recut(combined, combined.paper.slice(0, 1), all)
  assert.equal(trimmed.labels.length, 1)
})
test('clip interpolation wraps, clamps and holds, and aliases validate', () => {
  const d = walker(),
    c = d.clips[0]
  close(sample(c, 0.5, d.folds)[0], -60.5)
  close(sample(c, 1.5, d.folds)[0], -60.5)
  close(sample({ ...c, loop: false }, 4, d.folds)[0], -63)
  assert.equal(wordFor('  HuMaNoid '), 'creature')
  assert.equal(wordFor('Tool'), 'holdable')
  assert.equal(wordFor('ammo'), 'projectile')
  assert.equal(wordFor('gun'), 'launcher')
  assert.equal(wordFor('unknown'), undefined)
  assert.throws(() => compile({ ...d, labels: [{ ...label('creature'), speed: Infinity }] }))
  assert.throws(() => compile({ ...d, clips: [{ ...c, duration: 0 }] }))
  assert.throws(() =>
    compile({ ...d, labels: [{ ...label('launcher'), ammo: { ...sheet(), labels: [label('launcher')] } }] }),
  )
})
test('walking stays above the floor, blends, jumps, falls, and remains grabbable while inhabited', () => {
  const t = new Table()
  try {
    t.reset(true)
    const id = t.add(walker(), 0, 0),
      item = t.items.get(id)
    const act = (type, extra = {}) => t.act('a', { type, id, ...extra })
    act('inhabit')
    assert.throws(() => t.act('b', { type: 'inhabit', id }), /occupied/)
    assert.throws(() => t.act('b', { type: 'drive', id, move: [0, 1], yaw: 0 }))
    advance(t, 100)
    assert.equal(item.state, 'idle')
    const before = item.motors[0].pos
    act('drive', { move: [0, -1], yaw: 0 })
    t.step()
    close(item.motors[0].pos, before, 0.1)
    for (let j = 0; j < 70; j++) {
      t.step()
      for (const [i, g] of item.model.groups.entries()) assert.ok(lowest(g, item.bodies[i]).y >= -1e-5)
    }
    assert.equal(item.state, 'walk')
    assert.ok(item.body.translation().z < -1)
    const height = item.body.translation().y
    act('drive', { move: [0, 0], yaw: 0, jump: true })
    advance(t, 12)
    assert.equal(item.state, 'jump')
    assert.ok(item.body.translation().y > height + 0.3)
    advance(t, 20)
    assert.equal(item.state, 'fall')
    advance(t, 70)
    act('ragdoll')
    const pos = item.motors[0].pos
    advance(t, 15)
    close(item.motors[0].pos, pos)
    t.act('b', { id, type: 'grab' })
    t.act('b', { id, type: 'move', p: [1, 4, 0] })
    advance(t, 30)
    assert.ok(item.body.translation().y > 2)
    t.release('b')
    act('ragdoll')
    act('clip', { clip: 2 })
    advance(t, 24)
    assert.equal(item.clip, 2)
    t.forget('a')
    assert.equal(item.pilot, undefined)
  } finally {
    t.dispose()
  }
})
test('creatures without hinges can carry, fire and drop a labelled design', () => {
  const t = new Table()
  try {
    t.reset(true)
    const id = t.add({ ...small(), labels: [label('creature')] }, 0, 0)
    const tool = { ...small(), labels: [label('holdable'), { ...label('launcher'), ammo: small() }] }
    const weapon = t.add(tool, 1, 0)
    t.act('p', { type: 'inhabit', id })
    advance(t, 70)
    t.act('p', { type: 'pickup', id })
    advance(t, 30)
    assert.equal(t.items.get(id).carrying, weapon)
    const gun = t.items.get(weapon)
    const muzzle = pointOn(gun, tool.labels[1])
    assert.ok(muzzle.point.y > 0)
    t.act('p', { type: 'fire', id: weapon })
    t.act('p', { type: 'fire', id: weapon })
    assert.equal(t.items.size, 3)
    const payload = t.items.get(t.serial)
    assert.ok(new Vector3().copy(payload.body.translation()).distanceTo(muzzle.point) < 1e-4)
    close(payload.body.linvel().z, -8, 0.1)
    t.act('p', { type: 'exit' })
    assert.equal(gun.held, undefined)
  } finally {
    t.dispose()
  }
})
