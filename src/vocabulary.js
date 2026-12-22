// Describe and Labels share these nouns. Saves contain the resolved result.
// Use an array for names with spaces. Compact spellings still work.
export const families = {
  creature: {
    names:
      'character animal monster critter beast player pet dinosaur dragon alien fish shark snake frog rabbit bunny bird chicken duck mouse lizard turtle squirrel whale penguin octopus slug snail worm',
  },
  person: {
    parent: 'creature',
    names:
      'human humanoid biped man woman boy girl kid child guy lady dude knight warrior hero wizard astronaut clown zombie pirate giant pedestrian villager robot stickman puppet doll ninja dancer skeleton soldier',
  },
  dog: {
    parent: 'creature',
    names:
      'puppy pup doggy doggo hound canine retriever bulldog poodle corgi husky wolf fox quadruped cat kitten feline tiger lion leopard horse pony cow sheep goat deer pig bear',
  },
  bug: {
    parent: 'creature',
    names: 'insect spider ant beetle fly bee wasp cricket ladybug centipede crab scorpion',
  },
  holdable: { names: 'item handheld grabbable portable carryable' },
  tool: {
    parent: 'holdable',
    names: 'wand shovel spear stick shield staff umbrella paddle torch key wrench',
  },
  swingable: {
    names: 'sword sabre saber blade dagger knife hammer axe ax bat club mallet pickaxe',
    extra: ['tool'],
  },
  throwable: { names: 'tossable rock stone frisbee', extra: ['holdable'] },
  ball: {
    names: ['orb', 'sphere', 'volleyball', 'baseball', 'softball', 'tennis ball', 'handball', 'dodgeball'],
    extra: ['holdable', 'projectile'],
  },
  basketball: { parent: 'ball', match: 'basketball', names: 'bball' },
  'soccer ball': { parent: 'ball', match: 'soccer', names: 'football' },
  target: { names: 'goal net hoop basket bullseye' },
  'basketball hoop': {
    parent: 'target',
    match: 'basketball',
    names: ['basketball net', 'basketball goal', 'basketball basket', 'bball hoop'],
  },
  'soccer net': {
    parent: 'target',
    match: 'soccer',
    names: ['soccer goal', 'football goal', 'football net'],
  },
  launcher: { names: 'shooter cannon turret catapult' },
  gun: {
    parent: 'launcher',
    extra: ['holdable'],
    names: 'pistol rifle blaster shotgun revolver bazooka slingshot bow crossbow handgun weapon musket',
  },
  projectile: { names: 'bullet ammo missile rocket pellet dart arrow snowball cannonball bolt grenade' },
  machine: { names: 'moving motorized motorised animated flapping fan motor engine propeller' },
}
const modifiers = {
  fast: 'quick speedy swift racing rapid turbo hyper',
  slow: 'lazy sluggish sleepy',
  jumping: 'springy bouncy leaping hopping',
  tiny: 'mini miniature small little',
  huge: 'massive enormous gigantic big large',
  still: 'rigid stationary static',
  automatic: 'repeating',
}
const ignore = new Set(
  'the a an and that with is my of it this who very also as at can to its for'.split(' '),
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
  const { parent, extra = [] } = families[key]
  const links = parent ? [parent, ...extra] : extra
  return [key, ...links.flatMap((k) => expand(k, [...path, key]))]
}
const isLabel = (key) => !families[key].parent && key !== 'machine'
const namesOf = (key, names = []) => [key, ...(Array.isArray(names) ? names : names.split(' '))]
const adjectives = new Map()
for (const [key, names] of Object.entries(modifiers)) {
  for (const name of namesOf(key, names)) {
    if (adjectives.has(name) || ignore.has(name)) throw Error('Ambiguous modifier ' + name)
    adjectives.set(name, key)
  }
}

const nouns = new Map()
const prefixes = new Set()
export const labelNames = []
for (const [key, def] of Object.entries(families)) {
  const recipe = expand(key)
  const label = recipe.find(isLabel)
  for (const name of namesOf(key, def.names)) {
    const word = name.replaceAll(' ', '')
    if (nouns.has(word) || adjectives.has(word) || ignore.has(word))
      throw Error('Ambiguous vocabulary name ' + name)
    nouns.set(word, recipe)
    for (let n = 1; n < word.length; n++) prefixes.add(word.slice(0, n))
    if (label) labelNames.push(name)
  }
}
labelNames.sort()

const noun = (word) => nouns.get(word) ?? (word.endsWith('s') ? nouns.get(word.slice(0, -1)) : undefined)
export const labelFor = (name) => noun(normalize(name).replaceAll(' ', ''))?.find(isLabel)

export function interpret(text) {
  text = text.trim().slice(0, 120)
  if (!text) throw Error('Give the object a name first.')
  const [phrase, payload] = normalize(text).split(
    /\s+(?:shoots?|fires?|shooting|firing|launches|that shoots|that fires|loaded with)\s+/,
  )
  const categories = new Set(),
    traits = new Set(),
    unknown = []
  function add(recipe) {
    for (const key of recipe) categories.add(key)
  }
  // Prefer the longest noun, so a basketball hoop is only a target.
  const tokens = phrase.split(' ')
  for (let i = 0; i < tokens.length; i++) {
    const word = tokens[i]
    let compound = word
    let recipe = noun(word)
    for (let j = i + 1; j < tokens.length && prefixes.has(compound); j++) {
      compound += tokens[j]
      const longer = noun(compound)
      if (longer) {
        recipe = longer
        i = j
      }
    }
    if (recipe) add(recipe)
    else if (adjectives.has(word)) traits.add(adjectives.get(word))
    else if (word && !ignore.has(word)) unknown.push(word)
  }
  if (payload) add(nouns.get('launcher'))
  if (categories.has('launcher') && categories.has('projectile')) add(nouns.get('holdable'))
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
    ].find((k) => categories.has(k)) ?? 'object'
  return {
    text,
    kind,
    words: [...categories].filter(isLabel),
    match: [...categories].map((k) => families[k].match).find(Boolean),
    traits: [...traits],
    unknown,
    payload: payload?.replace(/^(the|a|an) /, ''),
    machine: categories.has('machine'),
  }
}
