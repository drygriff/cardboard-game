import { test } from 'node:test'
import assert from 'node:assert/strict'
import { builtins, importFiles, playCopy } from '../src/catalog.js'
import { toys } from '../src/toys.js'
import { labels, tag } from '../src/labels.js'
import { rig } from '../src/assembly.js'
import { Table, init } from '../src/world.js'
import { pointOn } from '../src/creatures.js'
import { actionFor, targetChoices } from '../src/play.js'

await init()
const list = toys()
const toy = (word) => list.find((d) => tag(d, word))

test('toy patterns are independent, editable library designs with valid joints and labels', () => {
  const library = builtins()
  const copies = importFiles(
    { entries: [], folders: [] },
    list.map((d) => JSON.stringify(d)),
  )
  for (const { design } of copies) {
    const { name } = design
    const entries = library.filter((entry) => entry.design.name === name)
    assert.equal(entries.length, 1, name)
    assert.equal(JSON.stringify(playCopy(entries[0])), JSON.stringify(design), name)
    assert.ok(design.ink.length > 0, name)
    assert.ok(rig(design).size.length() < 12, name)
    for (const { word } of design.labels) {
      const needs = labels[word].requires
      if (needs) assert.ok(tag(design, needs), name + ' needs ' + needs)
    }
  }
  const flier = toy('flying')
  assert.equal(rig(flier).joints.length, 2)
  assert.ok(flier.clips.some((clip) => clip.state === 'fly' && clip.frames.length > 1))
  const pair = list.filter((d) => tag(d, 'portal'))
  assert.equal(pair.length, 2)
  assert.ok(pair.every((d) => tag(d, 'portal').match === 'blue'))
})

test('the dartboard lands upright, the dart prefers it and the popper fires its own star', () => {
  const table = new Table(() => 0.3)
  try {
    table.reset(true)
    const add = (d, x) => table.items.get(table.add(d, x, 0))
    const board = add(toy('target'), 0)
    const dart = add(
      list.find((d) => tag(d, 'throwable')?.match === 'darts'),
      3,
    )
    for (let i = 0; i < 180; i++) table.step()
    const center = pointOn(board, tag(board.d, 'target')).point
    assert.ok(center.y > 0.9, 'The feet should keep the bullseye above the mat')
    assert.equal(actionFor(dart.d), 'Throw')
    assert.equal(targetChoices(table, dart, dart.body.translation())[0]?.matching, true)
    const gun = add(toy('launcher'), -3)
    table.act('host', { type: 'fire', id: gun.id })
    const shot = [...table.items.values()].at(-1)
    assert.ok(tag(shot.d, 'projectile') && tag(shot.d, 'glowing'))
    assert.ok(shot.body.linvel().x > 8)
  } finally {
    table.dispose()
  }
})
