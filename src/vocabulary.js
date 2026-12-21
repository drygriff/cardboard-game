// Recipes are expanded only when the player submits a description.
// A saved object contains the resulting labels, points, folds and clips.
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
  holdable: { names: 'item handheld tool grabbable portable carryable' },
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
    names: 'orb sphere volleyball baseball softball tennisball handball dodgeball',
    extra: ['holdable', 'projectile'],
  },
  basketball: { parent: 'ball', match: 'basketball', names: 'bball' },
  soccerball: { parent: 'ball', match: 'soccer', names: 'football' },
  target: { names: 'goal net hoop basket bullseye' },
  basketballhoop: {
    parent: 'target',
    match: 'basketball',
    names: 'basketballnet basketballgoal basketballbasket bballhoop',
  },
  soccernet: { parent: 'target', match: 'soccer', names: 'soccergoal footballgoal footballnet' },
  launcher: { names: 'shooter cannon turret catapult' },
  gun: {
    parent: 'launcher',
    extra: ['holdable'],
    names: 'pistol rifle blaster shotgun revolver bazooka slingshot bow crossbow handgun weapon musket',
  },
  projectile: { names: 'bullet ammo missile rocket pellet dart arrow snowball cannonball bolt grenade' },
  machine: { names: 'moving motorized motorised animated flapping fan motor engine propeller' },
}
const aliases = new Map()
for (const [key, def] of Object.entries(families)) {
  for (const word of [key, ...def.names.split(' ')]) aliases.set(word, key)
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
const adjectives = new Map()
for (const [key, words] of Object.entries(modifiers))
  for (const w of [key, ...words.split(' ')]) adjectives.set(w, key)
const ignore = new Set(
  'the a an and that with is my of it this who very also as at can to its for'.split(' '),
)
export const normalize = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
export function interpret(text) {
  text = text.trim().slice(0, 120)
  if (!text) throw Error('Give the object a name first.')
  const [phrase, payload] = normalize(text).split(
    /\s+(?:shoots?|fires?|shooting|firing|launches|that shoots|that fires|loaded with)\s+/,
  )
  const categories = new Set(),
    words = new Set(),
    traits = new Set(),
    unknown = []
  function add(key) {
    if (categories.has(key)) return
    categories.add(key)
    const def = families[key]
    if (def.parent) add(def.parent)
    else if (key !== 'machine') words.add(key)
    for (const x of def.extra ?? []) add(x)
  }
  // Resolve multi-word nouns before their components, so a basketball hoop
  // gets a target point without also becoming a throwable basketball.
  const tokens = phrase.split(' ')
  for (let i = 0; i < tokens.length; i++) {
    let word = tokens[i]
    for (let n = Math.min(3, tokens.length - i); n > 1; n--) {
      const compound = tokens.slice(i, i + n).join('')
      if (aliases.has(compound)) {
        word = compound
        i += n - 1
        break
      }
    }
    if (!word || ignore.has(word)) continue
    const key = aliases.get(word) ?? (word.endsWith('s') ? aliases.get(word.slice(0, -1)) : null)
    if (key) add(key)
    else if (adjectives.has(word)) traits.add(adjectives.get(word))
    else unknown.push(word)
  }
  if (payload) add('launcher')
  if (words.has('launcher') && words.has('projectile')) add('holdable')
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
    words: [...words],
    match: [...categories].map((k) => families[k].match).find(Boolean),
    traits: [...traits],
    unknown,
    payload: payload?.replace(/^(the|a|an) /, ''),
    machine: categories.has('machine'),
  }
}
