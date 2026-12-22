import { labels } from './labels.js'
import { voices, writtenNote } from './notes.js'
import { families, modifiers } from './words.js'
export { families }

const ignore = new Set(
  'the a an and that with is my of it this who very also as at can to its for which has does will likes loves me in on like from really super around when objects things'.split(
    ' ',
  ),
)
export const normalize = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

// Index each family in parent-before-extras order. A manual label
// uses only the first capability, while Describe applies the whole recipe.
function expand(key, path = []) {
  if (!Object.hasOwn(families, key) || path.includes(key))
    throw Error('Invalid vocabulary link ' + [...path, key].join(' → '))
  const { parent = labels[key]?.requires, extra = [] } = families[key]
  const links = parent ? [parent, ...extra] : extra
  return [key, ...links.flatMap((k) => expand(k, [...path, key]))]
}
const isLabel = (key) => Object.hasOwn(labels, key)
const terms = new Map()
const prefixes = new Set()
export const labelNames = []

function index(key, names = [], entry) {
  for (const name of [key, ...(Array.isArray(names) ? names : names.split(' '))]) {
    const word = name.replaceAll(' ', '')
    if (!word || normalize(name) !== name || terms.has(word) || ignore.has(word))
      throw Error('Ambiguous vocabulary name ' + name)
    terms.set(word, entry)
    for (let n = 1; n < word.length; n++) prefixes.add(word.slice(0, n))
    if (entry.label) labelNames.push(name)
  }
}
for (const [trait, names] of Object.entries(modifiers)) index(trait, names, { trait })
for (const [key, def] of Object.entries(families)) {
  const recipe = expand(key)
  index(key, def.names, { recipe, label: recipe.find(isLabel) })
}
labelNames.sort()

// Exact terms take priority over plural guesses. Irregular forms like mice
// are explicit aliases. Only accept a guessed singular if it's a known noun.
function lookup(word) {
  const exact = terms.get(word)
  if (exact || !word.endsWith('s')) return exact
  const forms = [word.slice(0, -1)]
  if (/(?:s|x|z|o|ch|sh)es$/.test(word)) forms.push(word.slice(0, -2))
  if (word.endsWith('ies')) forms.push(word.slice(0, -3) + 'y')
  if (word.endsWith('ves')) forms.push(word.slice(0, -3) + 'f', word.slice(0, -3) + 'fe')
  for (const base of forms) {
    const entry = terms.get(base)
    if (entry?.recipe) return entry
  }
}
const term = (name) => lookup(normalize(name).replaceAll(' ', ''))
export const labelFor = (name) => term(name)?.label
export const familyFor = (name) => term(name)?.recipe?.[0]

// Resolve the longest phrase before checking for a payload. A fire truck
// and a shooting star are nouns even when another word precedes them.
function longest(tokens, start) {
  let compound = tokens[start]
  let entry = lookup(compound)
  let end = start
  for (let j = start + 1; j < tokens.length && prefixes.has(compound); j++) {
    compound += tokens[j]
    const longer = lookup(compound)
    if (longer) {
      entry = longer
      end = j
    }
  }
  return { entry, end }
}

export function interpret(text) {
  text = text.trim().slice(0, 120)
  if (!text) throw Error('Give the object a name first.')
  const tokens = normalize(text).split(' ')
  let payload
  const categories = new Set(),
    traits = new Set(),
    unknown = []
  function add(recipe) {
    for (const key of recipe) categories.add(key)
  }
  for (let i = 0; i < tokens.length; i++) {
    const word = tokens[i]
    const { entry, end } = longest(tokens, i)
    const loaded = word === 'loaded' && tokens[i + 1] === 'with'
    if (
      i &&
      end === i &&
      (loaded ||
        /^(shoots?|fires|shooting|firing|launches|launching)$/.test(word) ||
        (word === 'fire' && categories.has('launcher')))
    ) {
      add(terms.get('launcher').recipe)
      payload =
        tokens
          .slice(i + (loaded ? 2 : 1))
          .join(' ')
          .replace(/^(the|a|an) /, '') || undefined
      break
    }
    if (word === 'leaves' && end === i && ['a', 'an', 'behind'].includes(tokens[i + 1])) continue
    if (entry?.recipe) add(entry.recipe)
    else if (entry?.trait) traits.add(entry.trait)
    else if (word && !ignore.has(word)) unknown.push(word)
    i = end
  }
  if (categories.has('launcher') && categories.has('projectile')) add(terms.get('holdable').recipe)
  if (categories.has('flying')) categories.delete('drivable')
  if (categories.has('creature') && categories.has('bouncy')) traits.add('jumping')
  // Normalization splits a sharp like D#4 into two tokens. Only a musical
  // description consumes those tokens as a pitch.
  const note = categories.has('musical') && writtenNote(text)
  if (note) {
    for (const token of normalize(note.name).split(' ')) {
      const index = unknown.indexOf(token)
      if (index >= 0) unknown.splice(index, 1)
    }
  }
  for (const key of categories) {
    payload ??= families[key].payload
    for (const trait of families[key].traits ?? []) {
      if ((trait === 'fast' || trait === 'slow') && (traits.has('fast') || traits.has('slow'))) continue
      traits.add(trait)
    }
  }
  const words = [...categories].filter(isLabel)
  const kind =
    [
      'person',
      'dog',
      'creature',
      'gun',
      'launcher',
      'target',
      'ball',
      'throwable',
      'tool',
      'holdable',
      'projectile',
      'machine',
    ].find((k) => categories.has(k)) ??
    words[0] ??
    'object'
  return {
    text,
    kind,
    ...(categories.has('musical')
      ? { voice: [...categories].find((k) => Object.hasOwn(voices, k)) ?? 'bell' }
      : {}),
    words,
    match: [...categories].map((k) => families[k].match).find(Boolean),
    traits: [...traits],
    unknown,
    payload,
    machine: categories.has('machine'),
  }
}
