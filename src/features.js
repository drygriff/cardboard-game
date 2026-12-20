import { Vector3, Triangle, Box3 } from 'three'
import { compile, inside, clamp } from './pattern.js'
import { interior } from './assembly.js'

const V = () => new Vector3()
export function findPanel(m, point) {
  return m.panels.find((p) => p.piece === point.piece && inside(p.poly, point.anchor))
}
export function worldPoint(m, mark) {
  const p = findPanel(m, mark)
  if (!p) return null
  return new Vector3(mark.anchor[0], 0, mark.anchor[1])
    .applyMatrix4(p.m)
    .multiplyScalar(m.scale)
    .sub(m.center)
}
// A point on a cut edge may belong to either face. Nudge it into the nearest
// triangle so partFor can always recover the intended piece after a reload.
export function anchorAt(m, p, position) {
  let best = Infinity,
    hit
  for (let n = 0; n < p.tri.length; n += 3) {
    const triangle = new Triangle(...p.tri.slice(n, n + 3).map((i) => p.xyz[i]))
    const at = triangle.closestPointToPoint(position, V())
    const distance = at.distanceToSquared(position)
    if (distance >= best || !Number.isFinite(distance)) continue
    best = distance
    const local = at
      .lerp(triangle.getMidpoint(V()), 0.015)
      .add(m.center)
      .divideScalar(m.scale)
      .applyMatrix4(p.m.clone().invert())
    hit = [local.x, local.z]
  }
  return { piece: p.piece, anchor: hit && inside(p.poly, hit) ? hit : interior(p) }
}
export function graph(m, root) {
  // A glue bond is a rigid edge. A crease is a candidate even before the
  // player enables its hinge. Parallel seam segments count as one edge.
  const edges = new Map(m.panels.map((p) => [p, []]))
  function link(a, b, i, line, side) {
    if (edges.get(a).some((e) => e.to === b && e.i === i)) return
    const mid = line?.[0].clone().lerp(line[1], 0.5)
    const axis = line?.[1].clone().sub(line[0]).normalize().multiplyScalar(side)
    edges.get(a).push({ to: b, i, mid, axis })
    edges.get(b).push({ to: a, i, mid, axis: axis?.clone().negate() })
  }
  for (const [i, seams] of m.hinges.entries()) for (const h of seams) link(h.p, h.q, i, h.line, h.side)
  for (const [a, b] of m.links) link(a, b, null)
  const remaining = new Set(m.panels),
    components = []
  while (remaining.size) {
    const list = [remaining.values().next().value]
    remaining.delete(list[0])
    let area = 0
    for (const p of list) {
      area += p.area
      for (const { to } of edges.get(p)) if (remaining.delete(to)) list.push(to)
    }
    components.push({ list, area })
  }
  const panels = (
    components.find((c) => c.list.includes(root)) ?? components.sort((a, b) => b.area - a.area)[0]
  ).list
  const box = new Box3().setFromPoints(panels.flatMap((p) => p.xyz))
  const size = box.getSize(V()),
    center = box.getCenter(V()),
    span = size.length()
  const samples = []
  for (const panel of panels) {
    let k = 0
    for (const ring of panel.poly) {
      const n = ring.length - 1
      for (let j = 0; j < n; j++) {
        const a = panel.xyz[k + j],
          b = panel.xyz[k + ((j + 1) % n)]
        const count = Math.max(1, Math.ceil((36 * a.distanceTo(b)) / span))
        for (let l = 0; l < count; l++) samples.push({ p: panel, v: a.clone().lerp(b, l / count) })
      }
      k += n
    }
  }
  const best = (score, points = samples) => {
    let winner,
      max = -Infinity
    for (const pt of points) {
      const value = score(pt)
      if (value > max) {
        winner = pt
        max = value
      }
    }
    return winner
  }
  const tree = (base) => {
    const paths = new Map([[base, []]])
    for (const [p, path] of paths)
      for (const edge of edges.get(p)) if (!paths.has(edge.to)) paths.set(edge.to, [...path, edge])
    return paths
  }
  // Never animate an edge in a closed circuit of faces.
  const bridges = new Set()
  for (const [p, adj] of edges) {
    if (!panels.includes(p)) continue
    for (const e of adj) {
      if (e.i == null || bridges.has(e.i)) continue
      const visited = new Set([p])
      for (const v of visited) for (const other of edges.get(v)) if (other.i !== e.i) visited.add(other.to)
      if (!visited.has(e.to)) bridges.add(e.i)
    }
  }
  return {
    m,
    panels,
    edges,
    tree,
    box,
    center,
    size,
    span,
    samples,
    best,
    bridges,
    loose: components.length - 1,
  }
}

// Intersect a flat outline with a scan line. Pairing intersections also
// handles holes and negative space between limbs.
function bands(poly, axis, v) {
  const hits = []
  for (const ring of poly)
    for (let i = 1; i < ring.length; i++) {
      const a = ring[i - 1],
        b = ring[i],
        j = 1 - axis
      if (a[axis] > v === b[axis] > v) continue
      hits.push(a[j] + ((b[j] - a[j]) * (v - a[axis])) / (b[axis] - a[axis]))
    }
  hits.sort((a, b) => a - b)
  const result = []
  for (let i = 1; i < hits.length; i += 2) if (hits[i] - hits[i - 1] > 4) result.push([hits[i - 1], hits[i]])
  return result
}
export function suggestCreases(d, kind) {
  if (
    d.paper.length !== 1 ||
    d.folds.some((f) => Math.abs(f.angle) > 1) ||
    d.layout?.[0]?.glue ||
    !['person', 'dog'].includes(kind)
  )
    return d
  const poly = d.paper[0],
    xs = poly[0].map((p) => p[0]),
    ys = poly[0].map((p) => p[1])
  const x = Math.min(...xs),
    y = Math.min(...ys),
    w = Math.max(...xs) - x,
    h = Math.max(...ys) - y
  if (w < 38 || h < 60) return d
  const folds = []
  function add(axis, at, band) {
    const point = (u) => (axis ? [u, at] : [at, u])
    if (band && band[1] - band[0] >= 6)
      folds.push({ a: point(band[0] + 0.5), b: point(band[1] - 0.5), angle: 0, suggested: true })
  }
  // Require persistent separate lower lobes. A rectangle stays rigid.
  const rows = Array.from({ length: 25 }, (_, n) => {
    const at = y + h * (0.42 + n * 0.021)
    return { at, pairs: bands(poly, 1, at) }
  })
  const valid = rows.map(
    (r) =>
      r.pairs.length >= 2 &&
      r.pairs.length <= (kind === 'dog' ? 4 : 2) &&
      r.pairs.every(([a, b]) => b - a < w * 0.46),
  )
  const start = valid.findIndex((ok, n) => ok && valid[n + 1] && valid[n + 2] && valid[n + 4])
  if (start < 0) return d
  for (const row of [rows[start + 1], rows[Math.round((start + 24) / 2)]]) {
    if (row.pairs.length !== rows[start].pairs.length) continue
    for (const band of row.pairs) add(1, row.at, band)
  }
  if (kind === 'person') {
    // Outstretched arms are thin vertical sections outside a deeper trunk.
    for (const sign of [-1, 1]) {
      const column = (t) => x + w * (0.5 + t * sign)
      const arm = (t) =>
        bands(poly, 0, column(t)).find(([a, b]) => a < y + h * 0.43 && b > y + h * 0.14 && b - a < h * 0.23)
      let at = 0.4
      if (!arm(at)) continue
      while (at > 0.11 && arm(at - 0.02)) at -= 0.02
      if (at > 0.32) continue
      for (const t of [at + 0.01, (at + 0.48) / 2]) add(0, column(t), arm(t))
    }
    const neck = Array.from({ length: 12 }, (_, i) => {
      const at = y + h * (0.1 + i * 0.012),
        band = bands(poly, 1, at)
      return { at, band: band[0], width: band.length === 1 ? band[0][1] - band[0][0] : Infinity }
    }).sort((a, b) => a.width - b.width)[0]
    if (neck.width < w * 0.32) add(1, neck.at, neck.band)
  }
  try {
    // Fill only clear gaps. Never move, split or replace a drawn joint.
    const model = compile(d)
    const extra = folds.filter((f) => {
      const mid = f.a.map((a, i) => (a + f.b[i]) / 2)
      return !model.hinges.flat().some(({ start: a, stop: b }) => {
        const x = b[0] - a[0],
          y = b[1] - a[1]
        const k = clamp(((mid[0] - a[0]) * x + (mid[1] - a[1]) * y) / (x * x + y * y), 0, 1)
        return Math.hypot(mid[0] - a[0] - k * x, mid[1] - a[1] - k * y) < Math.max(w, h) * 0.075
      })
    })
    if (!extra.length) return d
    const next = { ...d, folds: [...d.folds, ...extra] },
      m = compile(next)
    if (
      m.hinges.slice(d.folds.length).every((g) => g.length === 1) &&
      graph(m).bridges.size === next.folds.length
    )
      return next
  } catch {}
  return d
}

// Determine the longest horizontal axis in a folded silhouette. Quantiles of
// its end heights distinguish a barrel from the deeper end with the grip.
export function horizontal(g) {
  let xx = 0,
    xz = 0,
    zz = 0
  for (const { v } of g.samples) {
    const a = v.clone().sub(g.center)
    xx += a.x * a.x
    xz += a.x * a.z
    zz += a.z * a.z
  }
  const theta = Math.atan2(2 * xz, xx - zz) / 2
  return new Vector3(Math.cos(theta), 0, Math.sin(theta))
}
export function range(g, axis) {
  const coords = g.samples.map((s) => s.v.dot(axis)),
    lo = Math.min(...coords),
    hi = Math.max(...coords)
  return (pt) => (pt.v.dot(axis) - lo) / Math.max(0.0001, hi - lo)
}
export function pointLabel(g, model, hit, direction, offset = 0) {
  const { p, v } = hit
  const bind = anchorAt(g.m, p, v)
  const group = model.groups.find((a) => a.panels.some((b) => b.panelIndex === g.m.panels.indexOf(p)))
  const point = v.clone().addScaledVector(direction, offset).sub(group.position)
  return {
    ...bind,
    point: point.toArray().map((n) => clamp(+n.toFixed(4), -12, 12)),
    yaw: (Math.atan2(-direction.x, -direction.z) * 180) / Math.PI,
    pitch: clamp((Math.asin(clamp(direction.y, -1, 1)) * 180) / Math.PI, -85, 85),
  }
}
export function toolPoints(g, model, kind) {
  const up = new Vector3(0, 1, 0)
  const axis = horizontal(g),
    along = range(g, axis),
    height = range(g, up)
  const back = g.samples.filter((s) => along(s) < 0.35),
    front = g.samples.filter((s) => along(s) > 0.65)
  const low = (pts) => Math.min(...pts.map(height))
  if (low(back) > low(front) + 0.08 || (Math.abs(low(back) - low(front)) <= 0.08 && axis.z > 0)) axis.negate()
  const u = range(g, axis),
    end = g.samples.filter((s) => u(s) > 0.94)
  const midpoint = (pts) => pts.reduce((sum, s) => sum.add(s.v), V()).divideScalar(pts.length || 1)
  const tip = { v: midpoint(end), p: g.best((s) => u(s), end).p }
  const bottom = g.samples.filter((s) => height(s) < 0.2)
  const gripU = low(back) + low(front) > 0.15 ? bottom.reduce((n, s) => n + u(s), 0) / bottom.length : 0.23
  const gripBand = g.samples.filter((s) => Math.abs(u(s) - gripU) < 0.12 && height(s) < 0.55)
  const gripSample =
    g.best((s) => -Math.abs(u(s) - gripU) - Math.abs(height(s) - 0.28), gripBand) ?? g.best((s) => -u(s))
  const grip = { p: gripSample.p, v: gripBand.length ? midpoint(gripBand) : gripSample.v }
  if (kind === 'tool' || kind === 'holdable') {
    const vertical = g.size.y > Math.max(g.size.x, g.size.z)
    const t = vertical ? height : u
    const sections = Array.from({ length: 7 }, (_, i) => {
      const at = 0.14 + i * 0.12
      const points = g.samples.filter((s) => Math.abs(t(s) - at) < 0.055)
      const size = new Box3().setFromPoints(points.map((s) => s.v)).getSize(V())
      return {
        points,
        score: points.length > 1 ? size.length() / g.span + Math.abs(at - 0.3) * 0.07 : Infinity,
      }
    }).sort((a, b) => a.score - b.score)
    const s = sections[0]
    if (Number.isFinite(s.score)) {
      grip.v = midpoint(s.points)
      grip.p = s.points[0].p
    }
    axis.set(0, 0, -1)
  }
  return { holdable: pointLabel(g, model, grip, axis), launcher: pointLabel(g, model, tip, axis, 0.15) }
}
