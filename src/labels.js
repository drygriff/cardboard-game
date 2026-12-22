// Saved capabilities. A noun can resolve to several of these in Describe,
// or to its primary capability when added by hand in Labels.
export const behaviours = ['wander', 'chase', 'off']
export const enabledBehaviour = (t) => (t.profile === 'dog' ? 'chase' : 'wander')
export const defaultBehaviour = (t, d) =>
  t.behaviour ?? (d.description?.traits?.includes('still') ? 'off' : enabledBehaviour(t))
export const tag = (d, word) => d.labels?.find((t) => t.word === word)
export const maxLabels = 24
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
}

export function newLabel(word, piece, recipe) {
  const t = { word, piece, ...structuredClone(labels[word].defaults) }
  if ('match' in t) t.match = recipe?.match ?? ''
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
        (t.behaviour == null || behaviours.includes(t.behaviour)) && typeof t.ik === 'boolean',
        'Check creature settings.',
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
