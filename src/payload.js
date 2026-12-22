import { compile, cut, minPanelArea, rect, sheet } from './pattern.js'
import { tag, maxLabels } from './labels.js'
import { extractPieces, idsOf } from './pieces.js'
import { normalize } from './vocabulary.js'

export function pellet() {
  const d = sheet()
  return {
    ...d,
    name: 'Paper pellet',
    paper: cut(d.paper, rect(488, 368, 24, 24), 'keep'),
    scale: 0.72,
    labels: [{ word: 'projectile', piece: 0 }],
  }
}

// Glue joins pieces into a single load. Never extract the launcher itself
// or fire a design that contains another launcher.
export function loads(d, piece, model) {
  const groups = new Map()
  for (const i of idsOf(d)) {
    let root = i
    // The compiled model has already checked for glue cycles.
    while (d.layout?.[root]?.glue) root = d.layout[root].glue.target
    if (!groups.has(root)) groups.set(root, new Set())
    groups.get(root).add(i)
  }
  return [...groups.values()].filter(
    (ids) =>
      !ids.has(piece) &&
      !d.labels?.some((t) => t.word === 'launcher' && ids.has(t.piece)) &&
      model.panels.some((p) => ids.has(p.piece) && p.area >= minPanelArea),
  )
}

export function defaultPayload(d, piece, model, saved = [], name, fallback = pellet) {
  const key = name && normalize(name).replace(/s$/, '')
  const named = key && saved.find((s) => !tag(s, 'launcher') && normalize(s.name).replace(/s$/, '') === key)
  if (named) return { ammo: structuredClone(named) }
  const choices = loads(d, piece, model)
  const marked = d.labels?.find((t) => t.word === 'projectile' && choices.some((ids) => ids.has(t.piece)))
  const ammoPiece = marked?.piece ?? choices[0]?.values().next().value
  return ammoPiece == null ? { ammo: fallback(name) } : { ammo: null, ammoPiece }
}

export function currentPayload(d, t, model) {
  if (t.ammo) return t
  if (t.ammoPiece == null) return defaultPayload(d, t.piece, model)
  return loads(d, t.piece, model).some((ids) => ids.has(t.ammoPiece)) ? t : { ammo: pellet() }
}

export function markProjectile(d, piece) {
  if (
    piece == null ||
    d.labels.length >= maxLabels ||
    d.labels.some((t) => t.word === 'projectile' && t.piece === piece)
  )
    return d
  return { ...d, labels: [...d.labels, { word: 'projectile', piece, generated: true }] }
}

// A player's choice supersedes the automatic assignment, including when
// they swap the gun and bullet. Leave unrelated hand-authored labels alone.
export function setPayload(d, weapon, change) {
  const next = { ...weapon, ...change, generated: false }
  if (next.ammo) delete next.ammoPiece
  else if (next.piece !== weapon.piece) {
    const moved = { ...d, labels: d.labels.filter((t) => t !== weapon) }
    const model = compile(moved)
    if (!loads(moved, next.piece, model).some((ids) => ids.has(next.ammoPiece))) {
      delete next.ammoPiece
      Object.assign(next, defaultPayload(moved, next.piece, model))
    }
  }
  const before = weapon.ammoPiece
  const piece = next.ammoPiece
  const labels = d.labels.flatMap((t) => {
    if (t === weapon) return [next]
    if (t.word !== 'projectile' || t.piece !== before || before === piece) return [t]
    if (d.labels.some((other) => other.word === 'projectile' && other.piece === piece)) return []
    if (piece != null) return [{ ...t, piece, anchor: undefined }]
    return t.generated ? [] : [t]
  })
  return markProjectile({ ...d, labels }, piece)
}

export function piecePayload(d, model, ids, piece) {
  const ammo = extractPieces(markProjectile(d, piece), model, ids)
  ammo.name = 'Piece ' + (piece + 1)
  delete ammo.description
  compile(ammo)
  return ammo
}

// The editor, library and room keep the entire pattern. Only the table
// separates the launcher and its ammunition into independent designs.
export function tableDesign(d) {
  const weapon = tag(d, 'launcher')
  if (!weapon || weapon.ammo) return d
  const model = compile(d)
  const load = currentPayload(d, weapon, model)
  const ids = loads(d, weapon.piece, model).find((group) => group.has(load.ammoPiece))
  const ammo = ids ? piecePayload(d, model, ids, load.ammoPiece) : load.ammo
  const body = ids ? extractPieces(d, model, new Set(idsOf(d).filter((i) => !ids.has(i)))) : d
  const gun = tag(body, 'launcher')
  if (!gun) throw Error('Choose a separate piece for the projectile.')
  return { ...body, labels: body.labels.map((t) => (t === gun ? { ...t, ammoPiece: undefined, ammo } : t)) }
}
