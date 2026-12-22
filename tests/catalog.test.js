import { test } from 'node:test'
import assert from 'node:assert/strict'
import { combine } from '../src/shapes.js'
import { bounds } from '../src/assembly.js'
import { sheet, compile, dist } from '../src/pattern.js'
import {
  changeFolder,
  readLibrary,
  writeLibrary,
  backup,
  importFiles,
  builtins,
  matching,
  playCopy,
  putDesign,
} from '../src/catalog.js'
import { examples, walker } from '../src/examples.js'
import { describe, examplesForDescription } from '../src/describe.js'
import { predictions, replay, detectionReport } from '../src/detection.js'
const json = JSON.stringify
const storage = (list = []) => ({
  value: json(list),
  getItem(key) {
    assert.equal(key, 'cardboard.designs')
    return this.value
  },
  setItem(key, value) {
    assert.equal(key, 'cardboard.designs')
    this.value = value
  },
})
test('legacy saves keep independent identities even for identical names and survive quota failure', () => {
  const old = [walker(), walker()]
  const s = storage(old)
  const lib = readLibrary(s)
  assert.equal(s.value, json(old))
  const [a, b] = lib.entries
  assert.notEqual(a.id, b.id)
  putDesign(lib, { ...b.design, name: 'New' }, b.id)
  assert.equal(lib.entries.length, 2)
  assert.deepEqual(lib.entries[1].design, old[0])
  assert.throws(
    () =>
      writeLibrary(
        {
          setItem() {
            throw Error('full')
          },
        },
        lib,
      ),
    /storage/,
  )
  writeLibrary(s, lib)
  assert.deepEqual(readLibrary(s), lib)
  assert.throws(() => readLibrary(storage({ version: 999 })))
})
test('backups preserve empty folders and full designs, single imports respect destination and cannot replace a built-in', () => {
  const library = readLibrary(storage())
  changeFolder(library, '', 'Animals')
  changeFolder(library, '', 'Spare')
  const d = describe(sheet(), 'cannon')
  putDesign(library, d, null, 'Animals')
  const snap = backup(library)
  const copy = readLibrary(storage())
  importFiles(copy, [json(snap)])
  assert.deepEqual(json(backup(copy)), json(snap))
  assert.notEqual(copy.entries[0].id, library.entries[0].id)
  const fresh = importFiles(copy, [json(walker()), json(walker())], 'Animals')
  assert.notEqual(fresh[0].id, fresh[1].id)
  assert.equal(copy.entries.length, 3)
  assert.deepEqual(fresh[0].design, walker())
  changeFolder(copy, 'Animals', 'Friends')
  assert.ok(copy.entries.every((e) => e.folder === 'Friends'))
  changeFolder(copy, 'Friends', '')
  assert.ok(copy.entries.every((e) => e.folder === ''))
  assert.equal(copy.entries.length, 3)
  assert.throws(() => changeFolder(copy, '', 'spare'))
})
test('malformed imports leave the whole selection untouched', () => {
  const lib = readLibrary(storage([sheet()]))
  const original = structuredClone(lib)
  for (const invalid of [
    'no',
    '{}',
    json({ ...sheet(), scale: 0 }),
    json({ ...walker(), folds: [] }),
    json({ ...backup(lib), folders: [1] }),
  ]) {
    assert.throws(() => importFiles(lib, [json(walker()), invalid]))
    assert.deepEqual(lib, original)
  }
})
test('all starter objects use table designs and creature examples fit the cottage scale', () => {
  const starters = builtins().map((e) => e.design)
  assert.ok(starters.length >= 14)
  for (const [d] of examples()) assert.ok(starters.some((a) => json(a) === json(d)))
  const [cottage, person] = starters
  assert.equal(cottage.scale, 1)
  assert.equal(person.scale, 1)
  const door = cottage.folds.find((f) => f.hinge)
  const doorHeight = dist(door.a, door.b) * compile(cottage).scale
  const [pal, dog, skitter] = starters.slice(1, 4).map((d) => compile(d).size.y)
  assert.ok(pal < doorHeight && pal > doorHeight * 0.8 && dog < pal && skitter < pal)
  // The previous 30% person and 162% cottage already fit together on the table.
  assert.ok(Math.abs(pal - 546 * 0.3 * 0.0068) < 1e-9)
  assert.ok(Math.abs(doorHeight - 118 * 1.62 * 0.0068) < 1e-9)
  assert.equal(compile(person).thickness, compile({ ...sheet(), scale: 0.3 }).thickness)
  assert.equal(compile(cottage).thickness, compile({ ...sheet(), scale: 1.62 }).thickness)
})
test('search and placement share template answers without reinterpreting personal saves', () => {
  const starters = builtins()
  assert.ok(matching(starters, 'car', 'builtins').some((entry) => entry.design.name === 'Redline racer'))
  assert.ok(matching(starters, 'trampoline', 'builtins').some((entry) => entry.design.name === 'Jump pad'))
  const [pal] = matching(starters, ' PERSON ', 'builtins')
  assert.equal(pal.design.name, 'Paper pal')
  const original = structuredClone(pal.design)
  const placed = playCopy(pal)
  assert.equal(placed.description.kind, 'person')
  placed.folds[0].angle = 75
  assert.deepEqual(playCopy(pal), describe(original, 'person'))
  assert.deepEqual(pal.design, original)

  const saved = { design: describe(original, 'static person'), folder: 'Toys' }
  const list = [saved, ...starters]
  assert.deepEqual(matching(list, 'person', 'mine'), [saved])
  assert.deepEqual(matching(list, 'creature', 'folder:Toys'), [saved])
  assert.deepEqual(matching(list, 'TOYS'), [saved])
  assert.deepEqual(playCopy(saved), saved.design)
  assert.notEqual(playCopy(saved).paper, saved.design.paper)
})
test('every pair of built-ins combines without dropping a crease or overlapping in Fold', () => {
  const list = builtins()
  for (const { design: a } of list)
    for (const { design: b } of list) {
      const d = combine(a, b),
        m = compile(d)
      assert.equal(m.hinges.length, a.folds.length + b.folds.length)
      assert.ok(
        m.hinges.every((g) => g.length > 0),
        a.name + ' + ' + b.name,
      )
      const left = bounds(
        m.panels.filter((p) => p.piece < a.paper.length),
        m.thickness,
      )
      const right = bounds(
        m.panels.filter((p) => p.piece >= a.paper.length),
        m.thickness,
      )
      assert.ok(left.max.x < right.min.x)
      assert.ok(Math.abs(left.min.y - right.min.y) < 0.06)
      assert.ok(m.size.length() < 12)
    }
})
test('replay keeps the pre-suggestion input and manual corrections separate', () => {
  const input = { ...examplesForDescription('person'), folds: [] }
  const answer = 'a fast person'
  const result = predictions(input, answer)
  assert.equal(result.suggestions.length, 9)
  assert.equal(input.folds.length, 0)
  const current = describe(result.accepted, answer, [], { roles: { 2: 'fixed' } })
  const report = JSON.parse(json(detectionReport(input, answer, result, current, 'Check joint 3')))
  assert.deepEqual(JSON.parse(json(replay(report))), report.result)
  assert.equal(report.current.folds[2].manualRole, 'fixed')
  assert.notEqual(report.result.accepted.folds[2].manualRole, 'fixed')
  const [entry] = importFiles(readLibrary(storage()), [json(report)])
  assert.deepEqual(entry.design, report.input)
})
test('replay includes only the selected projectile, not the rest of the library', () => {
  const input = sheet(),
    answer = 'gun that shoots beans'
  const result = predictions(input, answer, [
    { ...sheet(), name: 'Other save' },
    { ...sheet(), name: 'Bean' },
  ])
  const report = detectionReport(input, answer, result, result.automatic)
  assert.ok(!json(report).includes('Other save'))
  assert.equal(json(replay(report)), json(result))
})
