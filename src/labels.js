import { voices, noteFor } from './notes.js'
// Saved capabilities. A noun can resolve to several of these in Describe,
// or to its primary capability when added by hand in Labels.
const setting = (label, min, max, step = 0.1) => ({ label, min, max, step })
const powerField = setting('Power', 1, 30, 0.5)
const rangeField = setting('Range', 0.5, 9)
const force = (power, range, hint) => ({
  defaults: { power, range },
  fields: { power: powerField, range: rangeField },
  switchable: true,
  hint,
})
export const pigments = {
  red: '#e74538',
  orange: '#fc8331',
  yellow: '#ffce3c',
  green: '#42b56d',
  blue: '#3695eb',
  purple: '#a269df',
  pink: '#fe77ae',
  white: '#fff6dc',
  black: '#2f2431',
  brown: '#945630',
  cyan: '#32ded7',
  turquoise: '#23b8a5',
  gray: '#96969f',
  gold: '#f9b82d',
  silver: '#c8d4df',
  lime: '#abe633',
  teal: '#0b978d',
}
export const pigmentOf = (traits) => traits?.find((word) => Object.hasOwn(pigments, word))
export const personalities = { friendly: 'follow', shy: 'flee', playful: 'chase' }
export const aiModes = { wander: 'Explore', chase: 'Fetch', follow: 'Follow', flee: 'Shy' }
export const behaviours = [...Object.keys(aiModes), 'off']
export const enabledBehaviour = (t) =>
  t.behaviour && t.behaviour !== 'off'
    ? t.behaviour
    : (t.nature ?? (t.profile === 'dog' ? 'chase' : 'wander'))
export const defaultBehaviour = (t, d) =>
  t.behaviour ?? (d.description?.traits?.includes('still') ? 'off' : enabledBehaviour(t))
export const tag = (d, word) => d.labels?.find((t) => t.word === word)
export const maxLabels = 32
export const matchLength = 32
export const pointLimit = 12
export const directionFields = {
  yaw: { label: 'Yaw', min: -360, max: 360, step: 1 },
  pitch: { label: 'Pitch', min: -85, max: 85, step: 1 },
}
const anchored = (y = 0, z = 0) => ({ point: [0, y, z], yaw: 0, pitch: 0 })
export const labels = {
  creature: {
    defaults: { speed: 3, jump: 5, ik: false, ...anchored(0.45) },
    pointName: 'Viewpoint',
    color: '#72f5eb',
    fields: {
      speed: { label: 'Speed', min: 0, max: 10, step: 0.1 },
      jump: { label: 'Jump', min: 0, max: 12, step: 0.1 },
    },
    hint: 'Inhabit it to walk and jump, or let it explore with AI.',
  },
  holdable: {
    defaults: anchored(),
    pointName: 'Grip',
    color: '#ffda58',
    hint: 'Pick it up with G as a creature.',
  },
  launcher: {
    defaults: { ...anchored(0, -0.5), speed: 8, cooldown: 0.6, ammo: null },
    pointName: 'Muzzle',
    color: '#ff835b',
    fields: {
      speed: { label: 'Speed', min: 1, max: 25, step: 0.1 },
      cooldown: { label: 'Delay', min: 0.2, max: 10, step: 0.1 },
    },
    hint: 'Press X on the table to fire.',
  },
  swingable: { defaults: {}, hint: 'Pick up with G and swing with F.' },
  throwable: { defaults: { match: '' }, hint: 'Pick up with G and throw with F.' },
  ball: { defaults: { match: '' }, hint: 'Pick up with G and throw with F.' },
  target: {
    defaults: { match: '', ...anchored() },
    pointName: 'Aim point',
    color: '#e39afa',
    hint: 'Throwables can aim here. Pick a point on the model to move the target.',
  },
  projectile: { defaults: {}, hint: 'Save to use as a payload.' },
  musical: {
    defaults: { pitch: 60, voice: 'bell' },
    fields: { pitch: setting('Note (MIDI)', 36, 84, 1) },
    hint: 'Tap it on the table to play, or pick it up with G and play with F.',
  },
  flying: {
    defaults: { lift: 4 },
    fields: { lift: setting('Climb speed', 1, 9) },
    requires: 'creature',
    hint: 'Inhabit to fly. Hold Space to rise or Shift to descend.',
  },
  drivable: {
    defaults: {},
    requires: 'creature',
    hint: 'Inhabit to drive. W/S for throttle, A/D to steer, Space to brake.',
  },
  returning: {
    defaults: { speed: 9 },
    fields: { speed: setting('Return speed', 2, 18) },
    hint: 'Throw it with F or fling it by hand. It curves back to the thrower.',
  },
  explosive: {
    defaults: { power: 8, range: 3 },
    fields: { power: powerField, range: rangeField },
    hint: 'Throw or fire it for a burst that pushes nearby cardboard away.',
  },
  spring: {
    defaults: { power: 8 },
    fields: { power: setting('Launch speed', 2, 15, 0.5) },
    switchable: true,
    hint: 'Drop something onto this pad to bounce it up. Pin the pad to keep it in place.',
  },
  wind: force(12, 2, 'Lifts loose objects in a column above it. Pin it to make an updraft.'),
  magnet: force(9, 4, 'Pulls nearby loose objects toward it. Pin it or drag it around.'),
  repulsor: force(9, 4, 'Pushes nearby loose objects away. Pin it to make a barrier.'),
  portal: {
    defaults: { match: '' },
    switchable: true,
    hint: 'Place two with the same link. Drop or walk through one to travel to the other.',
  },
  spinner: {
    defaults: { speed: 160 },
    fields: { speed: setting('Degrees per second', -720, 720, 5) },
    switchable: true,
    hint: 'Spins around the vertical axis. Use a negative speed to reverse.',
  },
  glowing: {
    defaults: { brightness: 1 },
    fields: { brightness: setting('Brightness', 0.1, 3) },
    switchable: true,
    hint: 'Glows on the table using its first ink colour.',
  },
  trail: {
    defaults: { duration: 0.7 },
    fields: { duration: setting('Trail seconds', 0.1, 2.5) },
    switchable: true,
    hint: 'Leaves a fading trail of colour as it moves.',
  },
  bouncy: {
    defaults: { bounce: 0.92 },
    fields: { bounce: setting('Bounce', 0, 1, 0.05) },
    hint: 'Rebounds from the mat and other cardboard.',
  },
  slippery: {
    defaults: { friction: 0.03 },
    fields: { friction: setting('Friction', 0, 2, 0.01) },
    hint: 'Slides across the mat. Turn friction up for more grip.',
  },
  heavy: {
    defaults: { mass: 5 },
    fields: { mass: setting('Mass multiplier', 1, 15, 0.25) },
    hint: 'Adds weight to push light objects aside.',
  },
  lightweight: {
    defaults: { mass: 0.25 },
    fields: { mass: setting('Mass multiplier', 0.1, 1, 0.05) },
    hint: 'Moves easily when hit by heavier objects.',
  },
  floating: {
    defaults: { gravity: 0 },
    fields: { gravity: setting('Gravity', 0, 1, 0.05) },
    hint: 'Stays aloft. Raise gravity toward 1 for a slow fall.',
  },
}

export const switchable = (d) => d.labels?.some((t) => labels[t.word]?.switchable) ?? false

export function newLabel(word, piece, recipe) {
  const t = { word, piece, ...structuredClone(labels[word].defaults) }
  if (word === 'musical' && recipe) Object.assign(t, noteFor(recipe))
  if ('match' in t) t.match = word === 'portal' ? (pigmentOf(recipe?.traits) ?? '') : (recipe?.match ?? '')
  if (word === 'creature' && ['dog', 'person'].includes(recipe?.kind)) t.profile = recipe.kind
  return t
}

function validFields(t, fields) {
  return Object.entries(fields).every(
    ([key, { min, max }]) => Number.isFinite(t[key]) && t[key] >= min && t[key] <= max,
  )
}
export function validateLabels(d, check, validateAmmo, point) {
  const index = (i) => Number.isInteger(i) && i >= 0 && i < d.paper.length
  const list = d.labels ?? []
  check(Array.isArray(list) && list.length <= maxLabels, 'Use up to ' + maxLabels + ' labels.')
  for (const t of list) {
    check(typeof t?.word === 'string' && Object.hasOwn(labels, t.word) && index(t.piece))
    const def = labels[t.word]
    check(t.generated == null || typeof t.generated === 'boolean')
    if (t.parts != null)
      check(
        typeof t.parts === 'object' &&
          Object.keys(t.parts).length <= 16 &&
          Object.entries(t.parts).every(([k, p]) => k.length <= 36 && p && index(p.piece) && point(p.anchor)),
      )
    if (t.profile != null) check(['person', 'dog', 'creature'].includes(t.profile))
    if (t.anchor != null) check(point(t.anchor))
    if (t.match != null)
      check(typeof t.match === 'string' && t.match.length <= matchLength, 'Use a short pairing name.')
    if (def.defaults.point || t.point != null)
      check(
        Array.isArray(t.point) &&
          t.point.length === 3 &&
          t.point.every((n) => Number.isFinite(n) && Math.abs(n) <= pointLimit) &&
          validFields(t, directionFields),
        'Check point and direction.',
      )
    if (def.fields) check(validFields(t, def.fields), 'Check ' + t.word + ' settings.')
    if (t.word === 'creature')
      check(
        (t.behaviour == null || behaviours.includes(t.behaviour)) &&
          (t.nature == null || Object.hasOwn(aiModes, t.nature)) &&
          typeof t.ik === 'boolean',
        'Check creature settings.',
      )
    if (t.word === 'musical')
      check(
        typeof t.voice === 'string' && Object.hasOwn(voices, t.voice) && Number.isInteger(t.pitch),
        'Check note and instrument.',
      )
    if (t.word === 'launcher') {
      check(
        t.ammoPiece == null || (index(t.ammoPiece) && t.ammoPiece !== t.piece && t.ammo == null),
        'Check the launcher payload.',
      )
      if (t.ammo != null) {
        check(!tag(t.ammo, 'launcher'), 'Choose ammunition without another launcher.')
        validateAmmo(t.ammo)
      }
    }
  }
}
