import { pointLimit, directionFields } from './labels.js'
import { Vector3, Triangle, Box3 } from 'three'
import { compile, inside, clamp } from './pattern.js'
import { silhouette } from './silhouette.js'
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

export function suggestCreases(d, kind) {
  const shape = silhouette(d, kind)
  if (!shape) return d
  const { folds, w, h } = shape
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
export function bindPoint(m, model, hit, direction, offset = 0) {
  const { p, v } = hit
  const bind = anchorAt(m, p, v)
  const group = model.groups.find((a) => a.panels.some((b) => b.panelIndex === m.panels.indexOf(p)))
  const point = v.clone().sub(group.position)
  if (offset) point.addScaledVector(direction, offset)
  return {
    ...bind,
    point: point.toArray().map((n) => clamp(+n.toFixed(4), -pointLimit, pointLimit)),
  }
}
export function pointLabel(g, model, hit, direction, offset = 0) {
  return {
    ...bindPoint(g.m, model, hit, direction, offset),
    yaw: (Math.atan2(-direction.x, -direction.z) * 180) / Math.PI,
    pitch: clamp(
      (Math.asin(clamp(direction.y, -1, 1)) * 180) / Math.PI,
      directionFields.pitch.min,
      directionFields.pitch.max,
    ),
  }
}
// Prefer the centre of a cut opening. Bind to the material on its rim
// so the aim point follows the correct fold even though it sits in air.
export function targetPoint(g, model) {
  let best = 0,
    hit = { p: g.panels[0], v: g.center }
  for (const p of g.panels) {
    let index = p.poly[0].length - 1
    for (const hole of p.poly.slice(1)) {
      const corners = p.xyz.slice(index, index + hole.length - 1)
      index += corners.length
      const bounds = new Box3().setFromPoints(corners)
      const span = bounds.getSize(V()).length()
      if (span > best) {
        best = span
        hit = { p, v: bounds.getCenter(V()) }
      }
    }
  }
  return pointLabel(g, model, hit, hit.p.normal)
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
