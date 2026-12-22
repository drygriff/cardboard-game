import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Table, init } from '../src/world.js'
import { describe, examplesForDescription, pellet } from '../src/describe.js'
import { labelGroups, ideas, matches } from '../src/ideas.js'
import { families, interpret } from '../src/vocabulary.js'
import { labels, newLabel, tag, pigments, defaultBehaviour } from '../src/labels.js'
import { sheet, validate, rect, cut, compile } from '../src/pattern.js'
import { rig } from '../src/assembly.js'
import { frameIds, readState } from '../src/snapshot.js'
import { actionFor } from '../src/play.js'
await init()

test('each label is reachable once, and every suggested phrase makes a usable design', () => {
  assert.deepEqual(Object.values(labelGroups).flat().sort(), Object.keys(labels).sort())
  assert.ok(matches('soccer').includes('soccer goal'))
  for (const text of [...Object.values(ideas).flat(), ...Object.keys(families)]) {
    const recipe = interpret(text)
    assert.deepEqual(recipe.unknown, [], text)
    const d = describe(sheet(), text)
    assert.ok(d.labels.length || recipe.machine, text)
    assert.equal(d.description.text, text)
    rig(JSON.parse(JSON.stringify(d)))
  }
})
test('colours are normal editable ink below drawings, including on separate pieces', () => {
  const base = examplesForDescription('person')
  const first = describe(base, 'red dancing knight')
  const next = describe(first, 'blue waving knight')
  assert.equal(next.ink[0].c, pigments.blue)
  assert.deepEqual(next.ink.slice(1), base.ink)
  assert.equal(first.ink[0].c, pigments.red)
  assert.ok(first.clips.some((c) => c.name === 'Dance' && c.state === 'idle'))
  assert.ok(next.clips.some((c) => c.name === 'Wave'))
  const two = { ...sheet(), paper: cut(sheet().paper, rect(473, 80, 48, 600)) }
  const marked = describe(two, 'purple portal')
  assert.equal(tag(marked, 'portal').match, 'purple')
  assert.deepEqual(
    marked.ink.map((s) => s.pieces),
    [[0], [1]],
  )
  compile(marked)
})
test('AI temperament, flight and gesture clips resolve once and survive plain JSON', () => {
  const actor = examplesForDescription('person')
  for (const [trait, mode] of [
    ['friendly', 'follow'],
    ['shy', 'flee'],
    ['playful', 'chase'],
  ]) {
    const d = describe(actor, trait + ' happy flying person')
    const saved = JSON.parse(JSON.stringify(d))
    saved.description.text = 'ordinary box'
    validate(saved)
    assert.equal(defaultBehaviour(tag(saved, 'creature'), saved), mode)
    assert.ok(saved.clips.some((c) => c.state === 'fly' && c.loop))
    assert.ok(saved.clips.some((c) => c.name === 'Cheer'))
    const off = describe(actor, 'static ' + trait + ' person')
    assert.equal(defaultBehaviour(tag(off, 'creature'), off), 'off')
    assert.equal(off.clips.length, 0)
  }
})
test('custom launcher effects belong to the shot, and saved or cut ammunition wins', () => {
  const d = describe(sheet(), 'gun that shoots blue fireballs')
  const shot = tag(d, 'launcher').ammo
  for (const word of ['explosive', 'trail', 'glowing', 'projectile']) {
    assert.ok(tag(shot, word))
    assert.equal(tag(d, word), undefined)
  }
  assert.equal(shot.ink[0].c, pigments.blue)
  const custom = { ...pellet(), name: 'Blue fireball' }
  const named = describe(sheet(), 'gun that shoots blue fireballs', [custom])
  assert.deepEqual(tag(named, 'launcher').ammo, custom)
  const linked = describe({ ...sheet(), paper: cut(sheet().paper, rect(495, 0, 10, 760)) }, 'laser gun')
  assert.equal(tag(linked, 'launcher').ammoPiece, 1)
  const nested = describe(sheet(), 'launcher that shoots a cannon that shoots a cannon')
  assert.equal(tag(tag(nested, 'launcher').ammo, 'launcher'), undefined)
  const table = new Table()
  try {
    table.reset(true)
    const id = table.add(d, 0, 0)
    table.act('host', { id, type: 'fire' })
    const fired = [...table.items.values()].at(-1)
    for (let i = 0; i < 42; i++) table.step()
    assert.equal(fired.flash?.[0], 'pop')
    const frame = table.frame()
    assert.equal(frameIds(frame).size, 2)
    const state = {}
    readState(frame.at(-1), state)
    assert.deepEqual(state.flash, fired.flash)
    const events = structuredClone(frame)
    events.at(-1)[21][0] = 'bogus'
    assert.throws(() => frameIds(events))
    events.at(-1)[21] = ['pop', NaN, 0, 0, 0]
    assert.throws(() => frameIds(events))
    for (let i = 0; i < 36; i++) table.step()
    assert.equal(fired.flash, null)
    assert.equal(frame[1].length, 22)
    assert.equal(table.frame()[1].length, 21)
  } finally {
    table.dispose()
  }
})
test('material settings have physical effects, scoped to the correct island', () => {
  const table = new Table()
  try {
    table.reset(true)
    const two = { ...sheet(), paper: cut(sheet().paper, rect(480, 80, 40, 600)) }
    const d = { ...two, labels: ['heavy', 'bouncy', 'slippery', 'floating'].map((word) => newLabel(word, 0)) }
    const item = table.items.get(table.add(d, 0, 0))
    const [a, b] = item.bodies
    assert.ok(a.mass() > 4.8 * b.mass())
    assert.ok(a.collider(0).friction() < 0.04)
    assert.ok(a.collider(0).restitution() > 0.9)
    assert.ok(b.collider(0).friction() > 0.7)
    for (let i = 0; i < 50; i++) table.step()
    assert.ok(a.translation().y > 1.3)
    assert.ok(b.translation().y < 0.1)
    const base = { ...pellet(), labels: [] }
    const light = table.items.get(table.add(describe(base, 'lightweight'), 5, 5))
    const plain = table.items.get(table.add(base, -5, -5))
    assert.ok(Math.abs(light.body.mass() / plain.body.mass() - 0.25) < 0.01)
  } finally {
    table.dispose()
  }
})
test('a playable instrument can be tapped, pinned and played from a pilot grip', () => {
  const d = describe(pellet(), 'guitar A4')
  const t = tag(d, 'musical')
  assert.equal(t.voice, 'guitar')
  assert.equal(t.pitch, 69)
  assert.equal(actionFor(d), 'Play')
  assert.throws(() => validate({ ...d, labels: [{ ...t, voice: 'bad' }] }))
  const table = new Table()
  try {
    table.reset(true)
    const id = table.add(d, 0, -0.5, 0, true)
    const instrument = table.items.get(id)
    const actor = table.add(describe(examplesForDescription('person'), 'static person'), 0, 0, 0, true)
    const act = (type, item = id) => table.act('a', { type, id: item })
    act('pin')
    act('note')
    assert.equal(instrument.flash[0], 'note')
    for (let i = 0; i < 36; i++) table.step()
    assert.equal(instrument.flash, null)
    act('pin')
    act('inhabit', actor)
    act('pickup', actor)
    act('use', actor)
    assert.equal(instrument.flash[0], 'note')
    assert.equal(instrument.held, 'a')
  } finally {
    table.dispose()
  }
})
