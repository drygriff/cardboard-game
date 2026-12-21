import clip from 'polygon-clipping'
import { sheet } from './pattern.js'
import { combine, uniqueGroup } from './shapes.js'

const rad = Math.PI / 180
export const solids = ['Cube', 'Box', 'Cylinder', 'Prism', 'Pyramid', 'Cone', 'Sphere']

// An odd number of latitude bands leaves one continuous equatorial strip.
// Top and bottom flaps narrow to a pole. Project the radial change onto
// each flat facet to get the slant height and true dihedral angles.
function sphere(r, n, fold) {
  const step = Math.PI / 5,
    slice = Math.PI / n,
    a = Math.cos(slice)
  const w = 2 * r * Math.cos(step / 2) * Math.sin(slice),
    h = 2 * r * Math.sin(step / 2),
    x = (-n * w) / 2
  const slope = (i) => Math.atan2(a * Math.sin(i * step), Math.cos(i * step))
  const rise = (i) => h * Math.hypot(a * Math.sin(i * step), Math.cos(i * step))
  const mid = 2 * r * Math.cos(1.5 * step) * Math.sin(slice)
  const edge = [],
    facets = []
  for (let i = 0; i < n; i++) {
    const u = x + (i + 0.5) * w
    if (i) fold([x + i * w, -h / 2], [x + i * w, h / 2], 360 / n, 'Around')
    const b = h / 2,
      c = b + rise(1),
      tip = c + rise(2)
    const points = [
      [x + i * w, b],
      [u - mid / 2, c],
      [u, tip],
      [u + mid / 2, c],
    ]
    edge.push(...points)
    for (const s of [-1, 1]) {
      const flap = [...points, [x + (i + 1) * w, b]].map(([v, y]) => [v, s * y])
      facets.push({ i, s, flap, center: [u, 0] })
      if (!i) {
        fold([x, s * b], [-x, s * b], slope(1) / rad, 'Shoulders')
        fold([x + (w - mid) / 2, s * c], [-x - (w - mid) / 2, s * c], (slope(2) - slope(1)) / rad, 'Caps')
      }
    }
  }
  edge.push([-x, h / 2])
  return {
    outline: [...edge, ...edge.map(([u, y]) => [u, -y]).reverse()],
    base: [x + (Math.floor(n / 2) + 0.5) * w, 0],
    facets,
  }
}

function prism(width, depth, height, n, box, fold) {
  const side = box ? width : width * Math.sin(Math.PI / n)
  const apothem = box ? depth / 2 : (width * Math.cos(Math.PI / n)) / 2
  const length = box ? 2 * (width + depth) : side * n
  const x = -length / 2,
    b = height / 2
  const capX = x + (box ? 0 : Math.floor(n / 2) * side)
  const edge = [[x, b]]
  const joins = []
  for (let i = 1; i < n; i++)
    joins.push(x + (box ? Math.ceil(i / 2) * width + Math.floor(i / 2) * depth : i * side))
  for (const at of joins) if (at <= capX) edge.push([at, b])
  let u = capX,
    v = b
  for (let i = 1; i < n; i++) {
    const l = box && i % 2 ? depth : side
    u += l * Math.cos(((n / 2 - i) * 2 * Math.PI) / n)
    v += l * Math.sin(((n / 2 - i) * 2 * Math.PI) / n)
    edge.push([u, v])
  }
  edge[edge.length - 1] = [capX + side, b]
  for (const at of joins) if (at > capX + side + 1e-6) edge.push([at, b])
  edge.push([x + length, b])
  const outline = [...edge, ...edge.map(([x, y]) => [x, -y]).reverse()]
  for (const at of joins) fold([at, -b], [at, b], 360 / n, 'Walls')
  for (const sign of [-1, 1]) fold([capX, sign * b], [capX + side, sign * b], 90, 'Caps')
  return { outline, base: [capX + side / 2, b + apothem] }
}
function pyramid(r, height, n, fold) {
  const a = Math.PI / n
  const baseR = r * Math.cos(a)
  const slant = Math.hypot(height, baseR)
  const at = (t, l) => [l * Math.cos(t), l * Math.sin(t)]
  const outline = []
  for (let i = 0; i < n; i++) {
    const t = i * 2 * a
    const start = at(t - a, r)
    outline.push(start, at(t, baseR + slant))
    fold(start, at(t + a, r), 180 - Math.atan2(height, baseR) / rad, 'Sides')
  }
  return { outline, base: [0, 0] }
}

export function primitive(
  kind,
  { size = 120, depth = size, height = size, sides = 8, center = [500, 380], rotation = 0 } = {},
) {
  const a = rotation * rad,
    cs = Math.cos(a),
    sn = Math.sin(a)
  const map = ([x, y]) => [center[0] + cs * x - sn * y, center[1] + sn * x + cs * y]
  const folds = []
  const fold = (a, b, angle, group) => folds.push({ a: map(a), b: map(b), angle, group: kind + ' ' + group })
  let net
  if (kind === 'Sphere') net = sphere(size / 2, sides, fold)
  else if (kind === 'Pyramid' || kind === 'Cone') net = pyramid(size / 2, height, sides, fold)
  else {
    const box = kind === 'Box' || kind === 'Cube'
    net = prism(
      size,
      kind === 'Cube' ? size : depth,
      kind === 'Cube' ? size : height,
      box ? 4 : sides,
      box,
      fold,
    )
  }
  // Fold the poles before the strip so each latitude is still a single cut.
  if (kind === 'Sphere')
    folds.sort((a, b) => Number(b.group.endsWith('Caps')) - Number(a.group.endsWith('Caps')))
  const outline = net.outline.map(map)
  if (kind !== 'Pyramid' && kind !== 'Cone') outline.reverse()
  const facets = net.facets?.map(({ i, s, flap, center }) => ({
    i,
    s,
    flap: flap.map(map),
    center: map(center),
  }))
  return { paper: [[[...outline, outline[0]]]], folds, base: map(net.base), facets }
}
export function blankForPrimitive(d) {
  return (
    !d.layout &&
    !d.ink.length &&
    !d.folds.length &&
    !d.labels?.length &&
    !d.clips?.length &&
    JSON.stringify(d.paper) === JSON.stringify(sheet().paper)
  )
}
export function insertPrimitive(d, net, grid) {
  const { paper, folds, base } = net
  if (blankForPrimitive(d)) return { ...d, paper, folds, base }
  const id = d.paper.length
  if (clip.intersection(d.paper, paper).length)
    return combine(d, { ...sheet(), paper, folds, base, scale: d.scale, stand: d.stand }, grid)
  const existing = d.paper.map((_, i) => i)
  const scope = (f) => ({ ...f, pieces: f.pieces ?? existing })
  const names = new Map()
  for (const f of folds) names.set(f.group, uniqueGroup(d.folds, f.group))
  return {
    ...d,
    paper: [...d.paper, ...paper],
    ink: d.ink.map(scope),
    layout: [...(d.layout ?? existing.map(() => null)), { base, pose: [0, 0, 0, 0, 0, 0, 1] }],
    folds: [...d.folds.map(scope), ...folds.map((f) => ({ ...f, pieces: [id], group: names.get(f.group) }))],
  }
}
