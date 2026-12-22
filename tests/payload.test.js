import { test } from 'node:test'
import assert from 'node:assert/strict'
import { init, Table } from '../src/world.js'
import { compile, cut, rect, sheet } from '../src/pattern.js'
import { attach } from '../src/assembly.js'
import { combine } from '../src/shapes.js'
import { extractPieces } from '../src/pieces.js'
import { tag } from '../src/labels.js'
import { assignLauncher, describe, examplesForDescription } from '../src/describe.js'
import { pellet, tableDesign, setPayload } from '../src/payload.js'
import { builtins } from '../src/catalog.js'
import { launcherSheet } from './launcher.js'

await init()
const saved = { ...pellet(), name: 'Seed' }
const launcher = (d) => tag(d, 'launcher')
const projectile = (d) => tag(d, 'projectile')

test('gun descriptions link the second piece even without a Projectile label', () => {
  for (const words of ['gun', 'gun and bullet', 'launcher and projectile']) {
    for (const labelled of [false, true]) {
      const d = launcherSheet()
      if (labelled) d.labels = [{ word: 'projectile', piece: 1 }]
      const result = describe(d, words, [saved])
      assert.equal(tag(result, 'holdable').piece, 0)
      assert.equal(launcher(result).piece, 0)
      assert.equal(launcher(result).ammoPiece, 1)
      assert.equal(projectile(result).piece, 1)
      assert.equal(result.labels.filter((t) => t.word === 'projectile').length, 1)
      assert.equal(launcher(describe(result, words)).ammoPiece, 1)
    }
  }
  const big = launcherSheet()
  big.paper = cut([big.paper[0]], rect(600, 200, 210, 270), 'add')
  assert.equal(launcher(describe(big, 'gun')).piece, 0)
})

test('shots copy the edited piece, including its ink, without spawning loose ammunition', () => {
  const d = JSON.parse(JSON.stringify(describe(launcherSheet(), 'gun')))
  d.ink[1].c = '#abcdef'
  const table = new Table()
  try {
    table.reset(true)
    const id = table.add(d, 0, 0)
    const gun = table.items.get(id)
    assert.equal(gun.bodies.length, 1)
    assert.deepEqual(gun.d.paper, [d.paper[0]])
    assert.equal(gun.d.ink.length, 1)
    assert.equal(gun.source, d)
    const fire = () => table.act('player', { type: 'fire', id })
    fire()
    fire()
    assert.equal(table.items.size, 2)
    const shot = table.items.get(table.serial)
    assert.deepEqual(shot.d.paper, [d.paper[1]])
    assert.equal(shot.d.ink.length, 1)
    assert.equal(shot.d.ink[0].c, '#abcdef')
    assert.equal(projectile(shot.d).piece, 0)
    assert.ok(shot.body.linvel().x > 8)
    for (let i = 0; i < 40; i++) table.step()
    assert.ok(shot.body.translation().x > 3)
    fire()
    assert.equal(table.items.size, 3)
    assert.notEqual(table.items.get(table.serial).body.handle, shot.body.handle)
    const copy = table.act('player', { type: 'copy', id })
    assert.deepEqual(table.items.get(copy).source, d)
    table.act('player', { type: 'delete', id })
    const restored = table.act('player', { type: 'restore' })
    assert.deepEqual(table.items.get(restored).source, d)
  } finally {
    table.dispose()
  }
})

test('pilots and autonomous creatures can pick up a launcher and fire the linked cutout', () => {
  const d = describe(launcherSheet(), 'gun')
  for (const piloted of [true, false]) {
    const table = new Table(() => 0.3)
    try {
      table.reset(true)
      const id = table.add(describe(examplesForDescription('person'), 'person'), 0, 0, 0, true)
      const object = table.add(d, 0.8, 0, 0, true)
      if (piloted) {
        table.act('player', { type: 'inhabit', id })
        table.act('player', { type: 'pickup', id, object })
        for (let i = 0; i < 46; i++) table.step()
        table.act('player', { type: 'use', id })
        assert.ok(table.items.get(table.serial).body.linvel().z < -8)
      } else {
        for (let i = 0; i < 480 && table.items.size < 3; i++) table.step()
      }
      assert.equal(table.items.get(id).carrying, object)
      assert.equal(table.items.size, 3)
      assert.deepEqual(table.items.get(table.serial).d.paper, [d.paper[1]])
    } finally {
      table.dispose()
    }
  }
})

test('launcher and payload corrections follow edits, combination and extraction', () => {
  const d = describe(launcherSheet(), 'gun')
  const swap = assignLauncher(d, 1)
  assert.equal(tag(swap, 'holdable').piece, 1)
  assert.equal(launcher(swap).piece, 1)
  assert.equal(launcher(swap).ammoPiece, 0)
  assert.equal(projectile(swap).piece, 0)
  assert.equal(launcher(describe(swap, 'gun')).ammoPiece, 0)
  assert.deepEqual(tableDesign(swap).paper, [d.paper[1]])
  const combined = combine(pellet(), d)
  assert.equal(launcher(combined).ammoPiece, 2)
  const trimmed = extractPieces(combined, compile(combined), new Set([1, 2]))
  assert.equal(launcher(trimmed).ammoPiece, 1)
  const alone = extractPieces(trimmed, compile(trimmed), new Set([0]))
  assert.equal(launcher(tableDesign(alone)).ammo.name, 'Paper pellet')
  const external = setPayload(d, launcher(d), { ammo: saved })
  assert.equal(launcher(external).ammoPiece, undefined)
  assert.equal(projectile(external), undefined)
  assert.equal(launcher(d).ammoPiece, 1)
  const invalid = structuredClone(d)
  launcher(invalid).ammoPiece = 2
  assert.throws(() => compile(invalid), /payload/)
  launcher(invalid).ammoPiece = 1
  launcher(invalid).ammo = saved
  assert.throws(() => compile(invalid), /payload/)
})

test('explicit labels take priority and glued or folded ammunition travels together', () => {
  const d = launcherSheet()
  d.paper = cut(d.paper, rect(730, 275, 45, 30), 'add')
  d.labels = [{ word: 'projectile', piece: 2 }]
  assert.equal(launcher(describe(d, 'gun')).ammoPiece, 2)
  d.folds = [{ a: [650, 255], b: [650, 330], angle: 45, pieces: [1] }]
  const m = compile(d)
  const glued = attach(d, m.pieces[2].panels[0], m.pieces[1].panels[0])
  const gun = tableDesign(describe(glued, 'gun'))
  const { ammo } = launcher(gun)
  assert.equal(gun.paper.length, 1)
  assert.equal(gun.folds.length, 0)
  assert.equal(ammo.paper.length, 2)
  assert.equal(ammo.folds.length, 1)
  assert.equal(compile(ammo).links.length, 1)
  assert.equal(projectile(ammo).piece, 1)
})

test('single bodies and tiny scraps default to pellets, explicit named saves still work', () => {
  const d = launcherSheet()
  const m = compile(d)
  const glued = attach(d, m.pieces[1].panels[0], m.pieces[0].panels[0])
  const offcut = sheet()
  offcut.paper = cut(offcut.paper, rect(880, 300, 5, 4), 'add')
  for (const input of [sheet(), glued, offcut]) {
    const gun = describe(input, 'gun', [saved])
    assert.equal(launcher(gun).ammo.name, 'Paper pellet')
    assert.equal(projectile(gun), undefined)
  }
  const named = describe(d, 'gun that shoots seeds', [saved])
  assert.equal(launcher(named).ammo.name, 'Seed')
  assert.notEqual(launcher(named).ammo, saved)
  assert.equal(tableDesign(named), named)
})

test('a built-in payload retains its behaviour when fired', () => {
  const d = describe(launcherSheet(), 'gun')
  const ammo = builtins().find((e) => e.design.name === 'Basketball').design
  const table = new Table()
  try {
    table.reset(true)
    const id = table.add(setPayload(d, launcher(d), { ammo }), 0, 0)
    table.act('player', { type: 'fire', id })
    const shot = table.items.get(table.serial)
    assert.equal(shot.d.name, 'Basketball')
    assert.ok(tag(shot.d, 'holdable'))
    assert.ok(shot.body.linvel().x > 8)
  } finally {
    table.dispose()
  }
})
