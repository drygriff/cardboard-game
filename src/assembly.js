import clip from 'polygon-clipping'
import { Box3, Quaternion, Vector3 } from 'three'
import { compile, inside, pack, poseFrame, validate } from './pattern.js'

export const midpoint = (h) => (h.min + h.max) / 2
export function bounds(panels, thickness = 0) {
  const box = new Box3()
  for (const p of panels)
    for (const v of p.xyz) {
      box.expandByPoint(v.clone().addScaledVector(p.normal, thickness / 2))
      box.expandByPoint(v.clone().addScaledVector(p.normal, -thickness / 2))
    }
  return box
}

// Rapier uses the same local axis on both sides of a revolute joint.
// Build local shapes at the midpoint of each allowed arc, then pose each
// body at the edited angle. This also handles arcs crossing the ±180° seam.
// Pass an existing pose only for the same sheet, layout and fold angles.
// Adding motors changes hinge metadata, never the split or triangulation.
export function rig(d, initial) {
  if (initial) validate(d)
  else initial = compile(d)
  const rest = d.folds.some((f) => f.hinge)
    ? poseFrame(
        { ...d, folds: d.folds.map((f) => (f.hinge ? { ...f, angle: midpoint(f.hinge) } : f)) },
        initial,
      )
    : initial
  const { panels, hinges, links, scale, thickness } = rest
  const set = new Map(panels.map((p) => [p, p]))
  const root = (p) => (set.get(p) === p ? p : root(set.get(p)))
  const merge = (a, b) => set.set(root(a), root(b))
  for (const [i, seams] of hinges.entries()) if (!d.folds[i].hinge) for (const { p, q } of seams) merge(p, q)
  for (const [p, q] of links) merge(p, q)
  const groups = []
  const ids = new Map()
  for (const p of panels) {
    if (!ids.has(root(p))) {
      ids.set(root(p), groups.length)
      groups.push({ panels: [], thickness })
    }
    groups[ids.get(root(p))].panels.push(p)
  }
  const joints = []
  for (const [i, seams] of hinges.entries()) {
    const { hinge, angle } = d.folds[i]
    if (!hinge) continue
    const seen = new Set()
    for (const { p, q, side, line } of seams) {
      const a = ids.get(root(p)),
        b = ids.get(root(q))
      if (a === b) throw Error('This hinge is locked by another fold. Cut a slit to free the flap.')
      const pair = [Math.min(a, b), Math.max(a, b)].join(',')
      if (seen.has(pair)) continue
      seen.add(pair)
      const axis = line[1].clone().sub(line[0]).normalize().multiplyScalar(side)
      joints.push({ a, b, axis, anchor: line[0], i, hinge, angle })
    }
  }
  // Multiple independent axes in a closed loop would over-constrain the solver.
  for (const { a, b } of joints) {
    const p = groups[a].panels[0],
      q = groups[b].panels[0]
    if (root(p) === root(q)) throw Error('These hinges form a closed loop. Cut a slit to free a flap.')
    merge(p, q)
  }
  const indices = new Map(panels.map((p, i) => [p, i]))
  for (const g of groups) {
    const first = g.panels[0],
      start = initial.panels[indices.get(first)]
    const box = bounds(g.panels, thickness)
    const center = box.getCenter(new Vector3())
    g.center = center
    g.size = box.getSize(new Vector3())
    const m = start.m.clone().multiply(first.m.clone().invert())
    g.rotation = new Quaternion().setFromRotationMatrix(m).normalize()
    g.position = center
      .clone()
      .add(rest.center)
      .divideScalar(scale)
      .applyMatrix4(m)
      .multiplyScalar(scale)
      .sub(initial.center)
    g.panels = g.panels.map((p) => ({
      ...p,
      panelIndex: indices.get(p),
      xyz: p.xyz.map((v) => v.clone().sub(center)),
    }))
  }
  return { groups, joints, size: initial.size }
}

export function setLayout(d, i, entry) {
  const layout = d.layout?.slice() || d.paper.map(() => null)
  const base = d.layout?.[i]?.base
  layout[i] = base ? { base, pose: [0, 0, 0, 0, 0, 0, 1], ...entry } : entry
  return { ...d, layout }
}
export function transformPiece(d, index, matrix) {
  return setLayout(d, index, { pose: pack(matrix) })
}
// Triangle centroids are interior points even for concave panels with holes.
export function interior(p) {
  let best = 0,
    point
  for (let k = 0; k < p.tri.length; k += 3) {
    const [a, b, c] = p.tri.slice(k, k + 3).map((i) => p.points[i])
    const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]))
    if (area > best) {
      best = area
      point = a.map((n, i) => (n + b[i] + c[i]) / 3)
    }
  }
  return point
}
export function attach(d, source, target) {
  if (source.piece === target.piece) throw Error('Choose a different piece to glue to.')
  // Store the bond in the two panel frames. A flap can carry a glued-on part.
  const relative = target.m.clone().invert().multiply(source.m)
  return setLayout(d, source.piece, {
    pose: pack(relative),
    glue: { target: target.piece, src: interior(source), dst: interior(target) },
  })
}
export function recut(d, paper, model) {
  const next = { ...d, paper }
  if (!d.layout && !d.labels && !d.ink.some((s) => s.pieces) && !d.folds.some((f) => f.pieces)) return next
  // Boolean operations may reorder islands. Reassociate by material overlap.
  const plain = compile({ ...next, ink: [], layout: undefined, folds: [], labels: [], clips: [] })
  const origins = plain.pieces.map((piece) => {
    if (!piece.panels.length) return -1
    const sample = interior(piece.panels[0])
    return d.paper.findIndex(
      (poly, i) =>
        inside(poly, sample) || model.pieces[i].panels.some((p) => inside(piece.panels[0].poly, interior(p))),
    )
  })
  // An Add operation can join two islands. Both contribute scoped ink
  // and creases even though only one layout can own the resulting piece.
  const sources = paper.map((poly, j) =>
    d.paper.flatMap((old, i) => (i === origins[j] || clip.intersection(old, poly).length ? [i] : [])),
  )
  return remapPieces(d, paper, model, origins, sources)
}
export function remapPieces(d, paper, model, origins, sources = origins.map((i) => [i])) {
  const remap = (ids) => sources.flatMap((old, j) => (old.some((i) => ids.includes(i)) ? [j] : []))
  const next = { ...d, paper }
  next.ink = d.ink.flatMap((s) => {
    if (!s.pieces) return [s]
    const pieces = remap(s.pieces)
    return pieces.length ? [{ ...s, pieces }] : []
  })
  if (d.labels)
    next.labels = d.labels.flatMap((t) => {
      const anchored = t.anchor ? paper.findIndex((p) => inside(p, t.anchor)) : -1
      const piece = anchored >= 0 ? anchored : sources.findIndex((old) => old.includes(t.piece))
      const parts =
        t.parts &&
        Object.fromEntries(
          Object.entries(t.parts).flatMap(([k, m]) => {
            const index = paper.findIndex((poly) => inside(poly, m.anchor))
            return index < 0 ? [] : [[k, { ...m, piece: index }]]
          }),
        )
      if (piece < 0) return []
      const label = { ...t, piece, parts }
      if (t.ammoPiece != null) {
        const ammo = sources.findIndex((old) => old.includes(t.ammoPiece))
        label.ammoPiece = ammo < 0 || ammo === piece ? undefined : ammo
      }
      return [label]
    })
  next.folds = d.folds.map((f) => (f.pieces ? { ...f, pieces: remap(f.pieces) } : f))
  if (!d.layout) return next
  next.layout = origins.map((i, j) => {
    if (i < 0 || !d.layout[i]) return null
    const { glue, pose, base } = d.layout[i]
    if (!glue) return { pose, base }
    const target = paper.findIndex(
      (poly, k) => k !== j && origins[k] === glue.target && inside(poly, glue.dst),
    )
    if (target >= 0 && inside(paper[j], glue.src)) return { pose, base, glue: { ...glue, target } }
    return { base, pose: pack(model.pieces[i].matrix) }
  })
  return next
}
