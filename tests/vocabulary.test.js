import { test } from 'node:test'
import assert from 'node:assert/strict'
import { families, interpret, labelFor, labelNames, normalize } from '../src/vocabulary.js'
import { modifiers } from '../src/words.js'
import { labels, newLabel, matchLength, directionFields, pigments, personalities } from '../src/labels.js'
import { sheet, validate } from '../src/pattern.js'

test('every family resolves to valid labels and each suggested name has the same meaning in Describe', () => {
  const seen = new Set()
  for (const [key, def] of Object.entries(families)) {
    const recipe = interpret(key)
    const names = Array.isArray(def.names) ? def.names : (def.names?.split(' ') ?? [])
    assert.deepEqual(recipe.unknown, [], key)
    assert.ok(recipe.machine || recipe.words.length, key)
    assert.deepEqual(recipe.words, [...new Set(recipe.words)], key)
    for (const trait of recipe.traits) assert.ok(Object.hasOwn(modifiers, trait), key + ' → ' + trait)
    if (!def.parent && key !== 'machine') assert.ok(Object.hasOwn(labels, key), key)
    if (recipe.payload) {
      assert.ok(recipe.words.includes('launcher'), key)
      const payload = interpret(recipe.payload)
      assert.deepEqual(payload.unknown, [], key)
      assert.ok(!payload.words.includes('launcher'), key)
    }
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
  const text = 'a quick repeating purple Zorbo gun that fires a tiny dog'
  assert.deepEqual(interpret(text), {
    text,
    kind: 'gun',
    words: ['launcher', 'holdable'],
    match: undefined,
    traits: ['fast', 'automatic', 'purple'],
    unknown: ['zorbo'],
    payload: 'tiny dog',
    machine: false,
  })
  assert.equal(interpret('slow beetle').kind, 'creature')
  assert.equal(interpret('handheld dog').kind, 'dog')
  assert.throws(() => interpret('  '), /Give the object a name/)
})

test('adjectives combine with nouns and stay out of manual label search', () => {
  for (const key of [...Object.keys(pigments), ...Object.keys(personalities)])
    assert.deepEqual(interpret(key).traits, [key])
  for (const [key, aliases] of Object.entries(modifiers)) {
    for (const word of [key, ...(Array.isArray(aliases) ? aliases : aliases.split(' '))]) {
      assert.deepEqual(interpret(word).traits, [key], word)
      assert.equal(labelFor(word), undefined, word)
    }
  }
  const pal = interpret('a tiny happy purple stick figure that dances and waves hello')
  assert.equal(pal.kind, 'person')
  assert.deepEqual(pal.traits, ['tiny', 'happy', 'purple', 'dancing', 'waving'])
  assert.deepEqual(pal.unknown, [])
  assert.deepEqual(interpret('sleepy racing car').traits, ['slow'])
  assert.deepEqual(interpret('a springy dog that follows me').traits, ['jumping', 'friendly'])
  assert.deepEqual(interpret('a fox that runs away').traits, ['shy'])
  assert.deepEqual(interpret('a robot that plays fetch').traits, ['playful'])
})

test('plurals, professions, vehicles and fantasy creatures retain the correct pilot profile', () => {
  for (const name of ['nurses', 'elves', 'witches', 'children', 'race car drivers', 'basketball players']) {
    assert.equal(interpret(name).kind, 'person', name)
    assert.deepEqual(interpret(name).words, ['creature'], name)
  }
  for (const name of ['puppies', 'foxes', 'wolves']) assert.equal(interpret(name).kind, 'dog')
  for (const name of ['aeroplanes', 'paper planes', 'butterflies', 'geese', 'dragons', 'flying cars'])
    assert.deepEqual(interpret(name).words, ['flying', 'creature'], name)
  assert.equal(interpret('a fast flying dog').kind, 'dog')
  assert.equal(interpret('a fairy').kind, 'person')
  assert.deepEqual(interpret('a red fire truck').words, ['drivable', 'creature'])
  assert.deepEqual(interpret('a car that can fly').words, ['creature', 'flying'])
  assert.deepEqual(interpret('a tank').words, ['drivable', 'creature', 'launcher'])
  assert.equal(labelFor('knives'), 'swingable')
})

test('sports recipes have paired targets and phrases do not turn players or tools into balls', () => {
  const items = new Set(),
    targets = new Set()
  for (const key of Object.keys(families)) {
    const { words, match } = interpret(key)
    if (!match) continue
    if (words.includes('target')) targets.add(match)
    if (words.includes('ball') || words.includes('throwable')) items.add(match)
  }
  assert.deepEqual(items, targets)
  for (const [item, target] of [
    ['frisbee', 'disc golf basket'],
    ['hockey puck', 'ice hockey goal'],
    ['bean bag', 'cornhole board'],
    ['darts', 'dartboard'],
    ['ping pong ball', 'table tennis net'],
  ]) {
    assert.ok(interpret(item).match)
    assert.equal(interpret(item).match, interpret(target).match)
    assert.deepEqual(interpret(target).words, ['target'])
  }
  assert.deepEqual(interpret('baseball bat').words, ['swingable', 'holdable'])
})

test('effects combine once and colours can link portals', () => {
  for (const [description, word] of [
    ['trampoline', 'spring'],
    ['updraft', 'wind'],
    ['spinning top', 'spinner'],
    ['black hole', 'magnet'],
    ['force field', 'repulsor'],
    ['neon', 'glowing'],
    ['rubber', 'bouncy'],
    ['block of ice', 'slippery'],
    ['anvil', 'heavy'],
    ['feather', 'lightweight'],
    ['zero gravity', 'floating'],
    ['speed trail', 'trail'],
  ])
    assert.ok(interpret(description).words.includes(word), description)
  const portal = interpret('a blue teleport gate')
  assert.equal(newLabel('portal', 0, portal).match, 'blue')
  assert.equal(newLabel('portal', 0, interpret('sky blue portal')).match, 'blue')
  assert.deepEqual(interpret('a plane that leaves a rainbow trail').words, ['flying', 'creature', 'trail'])
  const boomerang = interpret('a glowing throwable boomerang with a trail')
  assert.deepEqual(boomerang.words, ['glowing', 'throwable', 'holdable', 'returning', 'trail'])
  assert.equal(labelFor('boomerang'), 'returning')
  const gun = interpret('a rapid-fire blaster that shoots green fireballs')
  assert.deepEqual(gun.words, ['launcher', 'holdable'])
  assert.deepEqual(gun.traits, ['automatic'])
  assert.equal(gun.payload, 'green fireballs')
  const payload = interpret(gun.payload)
  assert.deepEqual(payload.traits, ['green'])
  assert.deepEqual(payload.words, ['explosive', 'throwable', 'holdable', 'projectile', 'glowing', 'trail'])
})

test('launcher compounds supply a payload without applying its effects to the launcher', () => {
  const dragon = interpret('a flying fire-breathing dragon')
  assert.deepEqual(dragon.words, ['flying', 'creature', 'launcher'])
  assert.equal(dragon.payload, 'fireball')
  assert.equal(interpret('laser gun').payload, 'laser')
  assert.equal(interpret('bow and arrow').payload, 'arrow')
  assert.equal(interpret('grenade launcher loaded with the green orb').payload, 'green orb')
  assert.equal(interpret('a laser cannon that fires a magic bean').payload, 'magic bean')
  assert.equal(interpret('a bright shooting star').payload, undefined)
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
