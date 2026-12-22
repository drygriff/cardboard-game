import { test } from 'node:test'
import assert from 'node:assert/strict'
import { families, interpret, labelFor, labelNames, normalize } from '../src/vocabulary.js'
import { labels, newLabel, matchLength, directionFields } from '../src/labels.js'
import { sheet, validate } from '../src/pattern.js'

test('every family resolves to valid labels and each suggested name has the same meaning in Describe', () => {
  const seen = new Set()
  for (const [key, def] of Object.entries(families)) {
    const recipe = interpret(key)
    const names = Array.isArray(def.names) ? def.names : (def.names?.split(' ') ?? [])
    assert.deepEqual(recipe.unknown, [], key)
    assert.ok(recipe.machine || recipe.words.length, key)
    for (const word of recipe.words) assert.ok(Object.hasOwn(labels, word), key + ' → ' + word)
    if (recipe.match) {
      assert.ok(recipe.match.length <= matchLength)
      assert.ok(
        recipe.words.some((word) => 'match' in labels[word].defaults),
        key,
      )
    }
    for (const name of [key, ...names]) {
      assert.equal(normalize(name), name)
      assert.deepEqual(interpret(name), { ...recipe, text: name })
      assert.equal(labelFor(name), recipe.words[0], name)
      if (recipe.words.length) seen.add(name)
    }
  }
  assert.deepEqual(labelNames, [...seen].sort())
  for (const word of Object.keys(labels)) assert.equal(labelFor(word), word)
})

test('manual entry keeps the original aliases and adds only the primary label of a noun', () => {
  const aliases = {
    creature: ['character', 'animal', 'humanoid', 'player', 'critter', 'dog', 'person', 'human'],
    holdable: ['item', 'tool', 'grabbable', 'handheld'],
    launcher: ['gun', 'shooter', 'cannon'],
    swingable: ['sword', 'blade', 'bat', 'axe', 'hammer'],
    throwable: ['tossable', 'rock', 'frisbee'],
    ball: ['basketball', 'soccer ball', 'football'],
    target: ['hoop', 'goal', 'net', 'basketball hoop', 'soccer net'],
    projectile: ['bullet', 'ammo', 'missile'],
  }
  for (const [word, names] of Object.entries(aliases))
    for (const name of names) assert.equal(labelFor(name), word, name)
  assert.equal(labelFor('  KNIGHT '), 'creature')
  assert.equal(labelFor('rocket'), 'projectile')
  assert.equal(labelFor('crossbow'), 'launcher')
  for (const name of ['', 'fan', 'fast', 'fast dog', 'ball and hoop', 'gun that fires seeds', 'unknown'])
    assert.equal(labelFor(name), undefined, name)
})

test('the longest noun wins, including punctuation, compact spellings and plurals', () => {
  for (const name of ['basketball hoop', 'basket ball hoop', 'Basketball-hoops', 'basketballnet']) {
    const recipe = interpret(name)
    assert.deepEqual(recipe.words, ['target'])
    assert.equal(recipe.match, 'basketball')
    assert.equal(labelFor(name), 'target')
  }
  const ball = interpret('a soccer ball and a ball')
  assert.deepEqual(ball.words, ['ball', 'holdable', 'projectile'])
  assert.equal(ball.match, 'soccer')
  assert.deepEqual(interpret('sword').words, ['swingable', 'holdable'])
  assert.deepEqual(interpret('launcher and bullet').words, ['launcher', 'projectile', 'holdable'])
})

test('traits, names and payloads stay separate from label selection', () => {
  const text = 'a quick repeating purple gun that fires a tiny dog'
  assert.deepEqual(interpret(text), {
    text,
    kind: 'gun',
    words: ['launcher', 'holdable'],
    match: undefined,
    traits: ['fast', 'automatic'],
    unknown: ['purple'],
    payload: 'tiny dog',
    machine: false,
  })
  assert.equal(interpret('slow beetle').kind, 'creature')
  assert.equal(interpret('handheld dog').kind, 'dog')
  assert.throws(() => interpret('  '), /Give the object a name/)
})

test('label defaults and editable numeric bounds agree with saved design validation', () => {
  for (const [word, def] of Object.entries(labels)) {
    const t = newLabel(word, 0)
    const design = { ...sheet(), labels: [t] }
    validate(design)
    if (t.point) {
      assert.ok(def.pointName && def.color)
      assert.notEqual(t.point, def.defaults.point)
    }
    for (const [key, { min, max }] of Object.entries({ ...def.fields, ...(t.point && directionFields) })) {
      for (const value of [min, max]) validate({ ...design, labels: [{ ...t, [key]: value }] })
      for (const value of [NaN, Infinity, min - 0.01, max + 0.01])
        assert.throws(() => validate({ ...design, labels: [{ ...t, [key]: value }] }))
    }
  }
})
