import { validateLabels } from './labels.js'
import { validateMotion } from './motion.js'
import clip from 'polygon-clipping'
import earcut from 'earcut'
import { Matrix4, Vector3, Box3, Quaternion } from 'three'

// Sheet coordinates run right and down. A positive fold lifts a flap toward the viewer.
export const maxFolds = 64
export const minPanelArea = 80
export const W = 1000,
  H = 760
const minScale = 0.3,
  maxScale = 2.5
export const sheetThickness = (d) => (d.baseThickness ?? 0.065) * Math.sqrt(d.scale)
export const rect = (x, y, w, h) => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
]
export const oval = (x, y, w, h, n = 44) =>
  Array.from({ length: n }, (_, i) => [
    x + w * Math.cos((i * 2 * Math.PI) / n),
    y + h * Math.sin((i * 2 * Math.PI) / n),
  ])
export const sheet = () => ({
  version: 1,
  name: 'Untitled',
  paper: clip.union([rect(180, 160, 640, 440)]),
  folds: [],
  ink: [],
  scale: 1,
  stand: false,
})
export const dist = ([x, y], [u, v]) => Math.hypot(x - u, y - v)
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
export const round = ([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]
export function cut(paper, outline, mode = 'cut') {
  const fn = { keep: clip.intersection, cut: clip.difference, add: clip.union }[mode]
  const result = fn(paper, [outline])
  if (!result.length) throw Error('That removes the whole sheet. Try a smaller cut.')
  return result
}
export function slit(paper, [x, y], [u, v], width = 4) {
  const len = Math.hypot(u - x, v - y)
  if (len < 1) throw Error('Drag a longer line.')
  const a = (((v - y) / len) * width) / 2,
    b = (((x - u) / len) * width) / 2
  return cut(paper, [
    [x + a, y + b],
    [u + a, v + b],
    [u - a, v - b],
    [x - a, y - b],
  ])
}
export function simplify(points, epsilon = 1.8) {
  if (points.length < 3) return points
  const a = points[0],
    b = points.at(-1),
    x = b[0] - a[0],
    y = b[1] - a[1]
  let max = epsilon,
    index = -1
  for (let i = 1; i < points.length - 1; i++) {
    const [u, v] = points[i],
      t = clamp(((u - a[0]) * x + (v - a[1]) * y) / (x * x + y * y || 1), 0, 1)
    const d = Math.hypot(u - a[0] - x * t, v - a[1] - y * t)
    if (d > max) {
      max = d
      index = i
    }
  }
  return index < 0
    ? [a, b]
    : [
        ...simplify(points.slice(0, index + 1), epsilon).slice(0, -1),
        ...simplify(points.slice(index), epsilon),
      ]
}
function check(ok, message = 'Invalid design.') {
  if (!ok) throw Error(message)
}
export function validate(d) {
  const point = (p) =>
    Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && p.every((n) => Math.abs(n) <= 5000)
  check(
    d?.version === 1 &&
      typeof d.name === 'string' &&
      d.name.length <= 36 &&
      typeof d.stand === 'boolean' &&
      Number.isFinite(d.scale) &&
      d.scale >= minScale &&
      d.scale <= maxScale &&
      (d.baseThickness == null ||
        (Number.isFinite(d.baseThickness) &&
          d.baseThickness >= sheetThickness({ scale: minScale }) &&
          d.baseThickness <= sheetThickness({ scale: maxScale }))),
  )
  check(
    Array.isArray(d.paper) && d.paper.length && d.paper.length <= 24,
    'Too many scraps. Remove some pieces.',
  )
  let nodes = 0
  for (const p of d.paper) {
    check(Array.isArray(p) && p.length && p.length <= 40)
    for (const r of p) {
      check(Array.isArray(r) && r.length > 3 && r.every(point) && dist(r[0], r.at(-1)) < 0.001)
      nodes += r.length
    }
  }
  check(nodes <= 650, 'Too many edges. Simplify the outline.')
  check(d.base == null || point(d.base))
  check(Array.isArray(d.folds) && d.folds.length <= maxFolds, 'Use up to 64 creases.')
  for (const f of d.folds)
    check(
      point(f.a) && point(f.b) && dist(f.a, f.b) >= 3 && Number.isFinite(f.angle) && Math.abs(f.angle) <= 180,
      'Draw a longer crease.',
    )
  check(d.folds.filter((f) => f.hinge).length <= 24, 'Use up to 24 flexible creases.')
  for (const { hinge: h, angle } of d.folds)
    if (h != null) {
      check(
        [h.min, h.max].every(Number.isFinite) &&
          h.min >= -180 &&
          h.max <= 180 &&
          h.min <= angle &&
          angle <= h.max &&
          h.max - h.min >= 1 &&
          (h.speed == null || (Number.isFinite(h.speed) && h.speed >= 1 && h.speed <= 360)) &&
          typeof h.powered === 'boolean',
        'Check hinge limits.',
      )
    }
  validateMotion(d, check)
  validateLabels(d, check, validate, point)
  if (d.layout != null) {
    check(Array.isArray(d.layout) && d.layout.length === d.paper.length)
    for (const a of d.layout)
      if (a != null) {
        check(
          (a.base == null || point(a.base)) &&
            Array.isArray(a.pose) &&
            a.pose.length === 7 &&
            a.pose.every((n) => Number.isFinite(n) && Math.abs(n) < 10000) &&
            Math.abs(Math.hypot(...a.pose.slice(3)) - 1) < 0.0001,
        )
        if (a.glue != null)
          check(
            Number.isInteger(a.glue.target) &&
              a.glue.target >= 0 &&
              a.glue.target < d.paper.length &&
              point(a.glue.src) &&
              point(a.glue.dst),
          )
      }
  }
  check(Array.isArray(d.ink) && d.ink.length <= 240, 'The ink layer is full.')
  let strokes = 0
  for (const s of d.ink) {
    check(
      (s.erase == null || typeof s.erase === 'boolean') &&
        (s.pieces == null ||
          (Array.isArray(s.pieces) &&
            s.pieces.length <= 24 &&
            s.pieces.every((i) => Number.isInteger(i) && i >= 0 && i < d.paper.length))) &&
        Array.isArray(s.p) &&
        s.p.length > 0 &&
        s.p.every(point) &&
        typeof s.c === 'string' &&
        /^#[0-9a-f]{6}$/i.test(s.c) &&
        Number.isFinite(s.w) &&
        s.w >= 0 &&
        s.w <= 120,
    )
    strokes += s.p.length
  }
  check(strokes <= 3600, 'The ink layer is full.')
}
export function axis({ a: [x, y], b }) {
  const l = dist([x, y], b),
    u = (b[0] - x) / l,
    v = (b[1] - y) / l
  return {
    l,
    at: (t, h = 0) => [x + u * t - v * h, y + v * t + u * h],
    side: ([a, b]) => u * (b - y) - v * (a - x),
    along: ([a, b]) => u * (a - x) + v * (b - y),
  }
}
function intervals(poly, line) {
  const result = []
  for (const ring of poly) {
    for (let i = 1; i < ring.length; i++) {
      const a = ring[i - 1],
        b = ring[i]
      if (Math.abs(line.side(a)) < 1e-5 && Math.abs(line.side(b)) < 1e-5) {
        const x = line.along(a),
          y = line.along(b)
        result.push([Math.min(x, y), Math.max(x, y), Math.sign(y - x)])
      }
    }
  }
  return result
}
// Boolean cuts simplify straight edges, which can drop the vertices at
// the ends of folds. Restore those vertices on the temporary outline.
function seamVertices(poly, folds, piece) {
  const [ring, ...holes] = poly
  const ends = folds.filter((f) => !f.pieces || f.pieces.includes(piece)).flatMap((f) => [f.a, f.b])
  if (!ends.length) return poly
  const result = [ring[0]]
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1],
      b = ring[i]
    if (dist(a, b) > 1e-6) {
      const edge = axis({ a, b })
      const points = ends.filter(
        (p) => Math.abs(edge.side(p)) < 1e-6 && edge.along(p) > 1e-6 && edge.along(p) < edge.l - 1e-6,
      )
      for (const p of points.sort((x, y) => edge.along(x) - edge.along(y)))
        if (dist(result.at(-1), p) > 1e-6) result.push(p)
    }
    result.push(b)
  }
  return result.length === ring.length ? poly : [result, ...holes]
}
// A net with creases ending exactly at corners can be split without
// extrapolating a line through unrelated flaps. Reuse its vertices so
// rotations cannot introduce hairline slivers at a shared corner.
function splitCorners(poly, line) {
  const ring = poly[0].slice(0, -1)
  const eps = 1e-6
  // Use general clipping when a seam cuts through a window.
  for (const hole of poly.slice(1)) {
    const sides = hole.map(line.side)
    if (Math.min(...sides) <= eps && Math.max(...sides) >= -eps) {
      const ts = hole.map(line.along)
      if (Math.min(...ts) <= line.l && Math.max(...ts) >= 0) return null
    }
  }
  const vertices = []
  for (const [i, p] of ring.entries()) {
    const q = ring[(i + 1) % ring.length],
      a = line.side(p),
      b = line.side(q)
    if (Math.abs(a) < eps) {
      const t = line.along(p)
      if (t >= -eps && t <= line.l + eps) vertices.push({ p, t })
    } else if (Math.abs(b) >= eps && a * b < 0) {
      const t = line.along(p) + ((line.along(q) - line.along(p)) * a) / (a - b)
      if (t > eps && t < line.l - eps) return null
    }
  }
  vertices.sort((a, b) => a.t - b.t)
  if (!vertices.length || vertices[0].t > eps || vertices.at(-1).t < line.l - eps) {
    // A previous crease can put an entire segment on another panel.
    if (vertices.length < 2 && !inside(poly, line.at(line.l / 2))) return [poly]
    return null
  }
  const rings = [ring]
  for (let i = 1; i < vertices.length; i++) {
    const a = vertices[i - 1],
      b = vertices[i]
    if (!inside(poly, line.at((a.t + b.t) / 2))) continue
    const face = rings.find((r) => r.includes(a.p) && r.includes(b.p))
    if (!face) return null
    const [j, k] = [face.indexOf(a.p), face.indexOf(b.p)].sort((a, b) => a - b)
    if (k - j === 1 || k - j === face.length - 1) continue
    rings.push(face.slice(j, k + 1))
    face.splice(j + 1, k - j - 1)
  }
  const parts = rings.map((r) => [[...r, r[0]]])
  for (const hole of poly.slice(1)) {
    const part = parts.find((p) => inside(p, hole[0]))
    if (!part) return null
    part.push(hole)
  }
  return parts
}
function split(poly, line, corners) {
  if (corners) {
    const result = splitCorners(poly, line)
    if (result) return result
  }
  const ds = poly[0].map(line.side)
  if (Math.min(...ds) > -0.001 || Math.max(...ds) < 0.001) return [poly]
  function intersect(points) {
    return [1, -1].map((s) =>
      clip.intersection(poly, [
        [line.at(-18000), ...points, line.at(18000), line.at(18000, 18000 * s), line.at(-18000, 18000 * s)],
      ]),
    )
  }
  let halves
  try {
    halves = intersect([])
  } catch {
    // Scaling a net can put a corner a few floating-point units off the
    // extrapolated cut. Retry with the actual stroke on the clip boundary.
    halves = intersect([line.at(0), line.at(line.l)])
  }
  if (!halves[0].some((p) => intervals(p, line).some(([a, b]) => b > 0 && a < line.l))) return [poly]
  // Rejoin material along sections of the infinite line missed by the stroke.
  const parts = halves.flat(),
    groups = parts.map((_, i) => i)
  const cuts = parts.map((p) => intervals(p, line))
  for (let i = 0; i < halves[0].length; i++)
    for (let j = halves[0].length; j < parts.length; j++) {
      for (const [a, b] of cuts[i])
        for (const [c, e] of cuts[j]) {
          const t = Math.max(a, c),
            end = Math.min(b, e)
          if (end - t < 0.001 || (end > 0 && t < line.l)) continue
          const old = groups[i]
          for (let k = 0; k < groups.length; k++) if (groups[k] === old) groups[k] = groups[j]
        }
    }
  return [...new Set(groups)].flatMap((g) => {
    const members = parts.filter((_, i) => groups[i] === g)
    return members.length === 1 ? members : clip.union(...members)
  })
}
const vec = ([x, y]) => new Vector3(x, 0, y)
const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
// Greedily combine triangle neighbors into convex prisms for the compound collider.
function convexParts(points, tri) {
  const parts = []
  for (let i = 0; i < tri.length; i += 3) parts.push(tri.slice(i, i + 3))
  for (let i = 0; i < parts.length; i++) {
    let a = parts[i]
    for (let j = i + 1; j < parts.length; j++) {
      const b = parts[j]
      const k = a.findIndex((v, h) => {
        const l = b.indexOf(v)
        return l >= 0 && b[(l + b.length - 1) % b.length] === a[(h + 1) % a.length]
      })
      if (k < 0) continue
      const l = b.indexOf(a[k])
      const joined = [...a.slice(0, k), ...b.slice(l), ...b.slice(0, l), ...a.slice(k + 2)]
      if (k === a.length - 1) joined.shift()
      if (
        joined.every(
          (v, h) =>
            cross(
              points[v],
              points[joined[(h + 1) % joined.length]],
              points[joined[(h + 2) % joined.length]],
            ) >= -1e-6,
        )
      ) {
        a = parts[i] = joined
        parts.splice(j, 1)
        j = i
      }
    }
  }
  return parts
}
export function inside(poly, [x, y]) {
  let hit = false
  for (const ring of poly)
    for (let i = 1; i < ring.length; i++) {
      const [u, v] = ring[i - 1],
        [a, b] = ring[i]
      if (v > y !== b > y && x < ((a - u) * (y - v)) / (b - v) + u) hit = !hit
    }
  return hit
}
export function compile(d) {
  validate(d)
  const outlines = d.paper.map((poly, piece) => seamVertices(poly, d.folds, piece))
  let polygons = outlines.map((poly, piece) => ({ poly, piece }))
  const lines = d.folds.map(axis)
  for (const [i, line] of lines.entries()) {
    const f = d.folds[i]
    const corners = outlines.map(([ring]) => [f.a, f.b].every((p) => ring.some((q) => dist(p, q) < 1e-6)))
    polygons = polygons.flatMap(({ poly, piece }) =>
      (d.folds[i].pieces && !d.folds[i].pieces.includes(piece)
        ? [poly]
        : split(poly, line, corners[piece])
      ).map((poly) => ({
        poly,
        piece,
      })),
    )
    check(polygons.length <= 80, 'Too many intersecting folds.')
  }
  const panels = polygons
    .map(({ poly, piece }) => {
      const points = [],
        holes = []
      for (const ring of poly) {
        if (points.length) holes.push(points.length)
        points.push(...ring.slice(0, -1))
      }
      const tri = earcut(points.flat(), holes)
      let area = 0
      for (let i = 0; i < tri.length; i += 3)
        area += Math.abs(cross(points[tri[i]], points[tri[i + 1]], points[tri[i + 2]])) / 2
      return { poly, piece, points, tri, area, edges: [], parts: convexParts(points, tri) }
    })
    .filter((p) => p.area > 0.05)
    .sort((a, b) => b.area - a.area)
  check(panels.length && panels[0].area >= minPanelArea, 'Keep a larger piece of cardboard.')
  check(panels.reduce((s, p) => s + p.parts.length, 0) <= 240, 'Too many small cuts. Simplify this shape.')
  for (const [piece, layout] of (d.layout ?? []).entries()) {
    if (!layout?.base) continue
    const first = panels.findIndex((p) => p.piece === piece)
    const i = panels.findIndex((p) => p.piece === piece && inside(p.poly, layout.base))
    if (i > first) panels.splice(first, 0, ...panels.splice(i, 1))
  }
  if (d.base) {
    const i = panels.findIndex((p) => inside(p.poly, d.base))
    if (i > 0) panels.unshift(...panels.splice(i, 1))
  }
  const hinges = lines.map((line, i) => {
    const segments = []
    const borders = panels.map((p) => intervals(p.poly, line))
    for (const [j, p] of panels.entries())
      for (let k = 0; k < j; k++) {
        for (const [a, b, side] of borders[j])
          for (const [c, e] of borders[k]) {
            const t = Math.max(a, c),
              end = Math.min(b, e)
            if (end - t < 0.001) continue
            const q = panels[k]
            if (p.piece !== q.piece || (d.folds[i].pieces && !d.folds[i].pieces.includes(p.piece))) continue
            if (end <= 0 || t >= line.l) continue
            if (!side) continue
            const start = line.at(t),
              stop = line.at(end)
            p.edges.push({ to: q, i, side: -side })
            q.edges.push({ to: p, i, side })
            segments.push({ p, q, side, start, stop })
          }
      }
    return segments
  })
  return posePanels(d, panels, hinges)
}

// For animation only the angles change. Reuse triangulation, convex hulls
// and adjacency, keeping the editable model and its transforms untouched.
export function poseFrame(d, base) {
  const map = new Map(base.panels.map((p) => [p, { ...p, m: null, parent: null }]))
  for (const [p, copy] of map) copy.edges = p.edges.map((e) => ({ ...e, to: map.get(e.to) }))
  const hinges = base.hinges.map((g) => g.map((h) => ({ ...h, p: map.get(h.p), q: map.get(h.q) })))
  return posePanels(d, [...map.values()], hinges)
}
function posePanels(d, panels, hinges) {
  const bounds = new Box3()
  const scale = 0.0068 * d.scale,
    thickness = sheetThickness(d)
  // Walking shared edges propagates parent rotations to nested flaps, independent of drawing order.
  for (const root of panels) {
    if (root.m) continue
    root.m = new Matrix4().makeRotationX(d.stand ? Math.PI / 2 : 0)
    const queue = [root]
    for (const p of queue) {
      for (const { to, i, side } of p.edges) {
        const f = d.folds[i],
          origin = vec(f.a),
          dir = vec(f.b).sub(origin).normalize()
        const m = p.m
          .clone()
          .multiply(new Matrix4().makeTranslation(origin))
          .multiply(new Matrix4().makeRotationAxis(dir, (-side * f.angle * Math.PI) / 180))
          .multiply(new Matrix4().makeTranslation(origin.negate()))
        if (!to.m) {
          to.parent = { panel: p, i, side }
          to.m = m
          queue.push(to)
        } else
          check(
            to.points.every((x) => vec(x).applyMatrix4(m).distanceTo(vec(x).applyMatrix4(to.m)) < 0.1),
            'These creases cross. Cut a slit to free the flap or flatten a fold.',
          )
      }
    }
  }
  for (const p of panels) {
    p.local = p.m
  }
  const pieces = d.paper.map((_, i) => ({ panels: panels.filter((p) => p.piece === i) }))
  const links = []
  function place(i) {
    const part = pieces[i]
    if (part.matrix) return part.matrix
    check(!part.busy, 'Unglue a piece first to avoid a loop.')
    part.busy = true
    const layout = d.layout?.[i],
      glue = layout?.glue
    const matrix = layout ? unpack(layout.pose) : new Matrix4()
    if (glue) {
      place(glue.target)
      const a = part.panels.find((p) => inside(p.poly, glue.src))
      const b = pieces[glue.target].panels.find((p) => inside(p.poly, glue.dst))
      check(a && b, 'The cut removes a glue point. Unglue the piece first.')
      matrix.premultiply(b.m).multiply(a.local.clone().invert())
      links.push([a, b])
    }
    part.matrix = matrix
    for (const p of part.panels) p.m = matrix.clone().multiply(p.local)
    return matrix
  }
  pieces.forEach((_, i) => place(i))
  for (const p of panels) {
    p.normal = new Vector3(0, 1, 0).transformDirection(p.m)
    p.xyz = p.points.map((v) => vec(v).applyMatrix4(p.m).multiplyScalar(scale))
    const offset = p.normal.clone().multiplyScalar(thickness / 2)
    for (const v of p.xyz) {
      bounds.expandByPoint(v.clone().add(offset))
      bounds.expandByPoint(v.clone().sub(offset))
    }
  }
  const center = bounds.getCenter(new Vector3())
  for (const p of panels) for (const v of p.xyz) v.sub(center)
  for (const group of hinges)
    for (const h of group)
      h.line = [h.start, h.stop].map((v) => vec(v).applyMatrix4(h.p.m).multiplyScalar(scale).sub(center))
  return { panels, pieces, links, hinges, center, size: bounds.getSize(new Vector3()), thickness, scale }
}

export const pack = (m) => [
  ...new Vector3().setFromMatrixPosition(m).toArray(),
  ...new Quaternion().setFromRotationMatrix(m).normalize().toArray(),
]
export const unpack = (pose) =>
  new Matrix4()
    .makeRotationFromQuaternion(new Quaternion().fromArray(pose, 3).normalize())
    .setPosition(...pose.slice(0, 3))
