import clip from 'polygon-clipping'
import { Matrix4, Vector3 } from 'three'
import { axis, clamp, compile, dist, inside, pack, unpack } from './pattern.js'
import { gridOffset } from './grid.js'
import { attach, interior } from './assembly.js'

export function regular([x, y], [u, v], sides) {
  return Array.from({ length: sides }, (_, i) => {
    const t = (2 * Math.PI * i) / sides
    return [
      x + (u - x) * Math.cos(t) - (v - y) * Math.sin(t),
      y + (u - x) * Math.sin(t) + (v - y) * Math.cos(t),
    ]
  })
}
export function nearestEdge(d, p, radius) {
  let best
  for (const [piece, poly] of d.paper.entries())
    for (const ring of poly) {
      for (let i = 0; i < ring.length - 1; i++) {
        const a = ring[i],
          b = ring[i + 1],
          line = axis({ a, b })
        const gap = dist(p, line.at(clamp(line.along(p), 0, line.l)))
        if (gap < radius && line.l >= 1) {
          radius = gap
          const path = ring.slice(i, -1).concat(ring.slice(0, i + 1))
          best = { piece, path, line }
        }
      }
    }
  return best
}
export function uniqueGroup(folds, name) {
  const used = new Set(folds.map((f) => f.group))
  let s = name
  for (let n = 2; used.has(s); n++) s = name.slice(0, 31) + ' ' + n
  return s
}
const tangent = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0])
const rad = Math.PI / 180
export function strip(edge, count, origin, rotation, width, snap = 0) {
  const { path, line } = edge
  const heading = tangent(path[0], path[1])
  let theta = rotation * rad,
    snapped = false
  // Match the first panel, even if the pointer is partway along the edge.
  if (
    snap &&
    Math.abs(line.side(origin)) < snap &&
    line.along(origin) >= -snap &&
    line.along(origin) <= line.l + snap
  ) {
    theta = heading
    origin = line.at(0, -3)
    snapped = true
  }
  // Align a later panel when its long side is dragged into contact.
  // Its starting corner is offset by the sum of all preceding edges.
  if (snap && !snapped) {
    let offset = line.l
    for (let i = 1; i < count; i++) {
      const other = axis({ a: path[i], b: path[i + 1] })
      const t = tangent(path[i], path[i + 1])
      if (
        Math.abs(other.side(origin)) < snap &&
        Math.cos(theta - t) > 0.99 &&
        Math.abs(other.along(origin) + offset) < other.l + snap
      ) {
        theta = t
        origin = other.at(-offset, -3)
        snapped = true
        break
      }
      offset += other.l
    }
  }
  const u = Math.cos(theta),
    v = Math.sin(theta)
  const at = (t, h = 0) => [origin[0] + u * t + v * h, origin[1] + v * t - u * h]
  const folds = []
  let length = 0
  for (let i = 1; i <= count; i++) {
    length += dist(path[i - 1], path[i])
    if (i < count) {
      const turn = tangent(path[i], path[i + 1]) - tangent(path[i - 1], path[i])
      const angle = Math.atan2(Math.sin(turn), Math.cos(turn)) / rad
      folds.push({ a: at(length), b: at(length, width), angle })
    }
  }
  return { snapped, length, folds, at, outline: [at(0), at(0, width), at(length, width), at(length)] }
}
const vec = ([x, y]) => new Vector3(x, 0, y)
function basis(a, b, c) {
  const x = vec(b).sub(vec(a)).normalize()
  const z = c instanceof Vector3 ? c : vec(c).sub(vec(a)).normalize()
  return new Matrix4().makeBasis(x, z.clone().cross(x), z).setPosition(vec(a))
}
const indices = (d) => d.paper.map((_, i) => i)
const scoped = (d) => d.folds.map((f) => ({ ...f, pieces: f.pieces ?? indices(d) }))
const layouts = (d) => d.layout ?? d.paper.map(() => null)
export function wrapEdge(d, edge, plan, glue) {
  const { outline, folds } = plan,
    index = d.paper.length
  const shape = clip.union([outline])
  if (glue && plan.snapped && clip.intersection(d.paper, shape).length) {
    // At re-entrant corners or holes, keep the exact 3D fit and lay the
    // flat strip in a clear row so no part of the cutout gets swallowed.
    const [[left], [, bottom]] = limits(d)
    return wrapEdge(
      d,
      edge,
      strip(
        edge,
        folds.length + 1,
        [left, bottom + dist(outline[0], outline[1]) + 24],
        0,
        dist(outline[0], outline[1]),
      ),
      true,
    )
  }
  if (clip.intersection(d.paper, shape).length)
    throw Error('The strip overlaps another piece. Try a clear area or rotate it.')
  const group = uniqueGroup(d.folds, 'Edge strip')
  const next = {
    ...d,
    paper: [...d.paper, ...shape],
    layout: [...layouts(d), null],
    folds: [...scoped(d), ...folds.map((f) => ({ ...f, group, pieces: [index] }))],
  }
  if (!glue) return next
  const m = compile(next)
  const [a, b] = edge.path
  const targetPoint = edge.line.at(edge.line.l / 2, 0.01)
  const target =
    m.pieces[edge.piece].panels.find((p) => inside(p.poly, targetPoint)) ?? m.pieces[edge.piece].panels[0]
  const source = m.pieces[index].panels.find((p) => inside(p.poly, plan.at(edge.line.l / 2, 1)))
  if (!source) throw Error('Make the strip wider.')
  const relative = basis(a, b, new Vector3(0, 1, 0)).multiply(
    basis(outline[0], outline[3], outline[1]).invert(),
  )
  return attach(next, { ...source, m: target.m.clone().multiply(relative) }, target)
}
function limits(d) {
  const pts = [...d.paper.flat(2), ...d.ink.flatMap((s) => s.p), ...d.folds.flatMap((f) => [f.a, f.b])]
  return [0, 1].map((i) => [Math.min(...pts.map((p) => p[i])), Math.max(...pts.map((p) => p[i]))])
}
export function combine(d, saved, gridKind = null) {
  const add = structuredClone(saved),
    model = compile(add)
  const n = d.paper.length,
    k = add.scale / d.scale
  const [[x1, x2], [y1, y2]] = limits(d),
    [[a, b], [c, e]] = limits(add)
  // A uniform scale and translation in sheet space must also be applied
  // to glue frames. The receiving design keeps its own upright setting.
  let dx = x2 + 45 - a * k,
    dy = (y1 + y2 - (c + e) * k) / 2
  if (dx + b * k > 5000 || x2 - x1 + (b - a) * k > Math.max(y2 - y1, (e - c) * k) * 2.6) {
    dy = y2 + 45 - c * k
    dx = (x1 + x2 - (a + b) * k) / 2
  }
  if (gridKind) [dx, dy] = gridOffset(gridKind, dx, dy)
  const move = ([x, y]) => [x * k + dx, y * k + dy]
  const shift = new Matrix4().makeTranslation(dx, 0, dy)
  const turn = new Matrix4().makeRotationX(((Number(add.stand) - Number(d.stand)) * Math.PI) / 2)
  const scalePosition = (m) => m.setPosition(new Vector3().setFromMatrixPosition(m).multiplyScalar(k))
  // Leave space for the unfolded pattern in Cut, but place the folded
  // models side by side on the same floor regardless of their net sizes.
  const receiver = compile(d)
  const offset = receiver.center.clone().sub(model.center)
  offset.x += (receiver.size.x + model.size.x) / 2 + 0.16
  offset.y += (model.size.y - receiver.size.y) / 2
  const place = new Matrix4().makeTranslation(offset.divideScalar(receiver.scale))
  const layout = layouts(add).map((entry, i) => {
    const base = move(interior(model.pieces[i].panels[0]))
    const g = entry?.glue
    if (g) {
      const pose = shift
        .clone()
        .multiply(scalePosition(unpack(entry.pose)))
        .multiply(shift.clone().invert())
      return { base, pose: pack(pose), glue: { target: g.target + n, src: move(g.src), dst: move(g.dst) } }
    }
    const sheetOffset = vec([dx, dy]).applyAxisAngle(new Vector3(1, 0, 0), (Number(d.stand) * Math.PI) / 2)
    const s = new Matrix4().makeTranslation(sheetOffset)
    const m = place
      .clone()
      .multiply(scalePosition(model.pieces[i].matrix.clone()))
      .multiply(turn)
      .multiply(s.invert())
    return { base, pose: pack(m) }
  })
  const folds = scoped(d),
    names = new Map()
  for (const f of scoped(add)) {
    if (f.group && !names.has(f.group)) names.set(f.group, uniqueGroup(folds, f.group))
    folds.push({
      ...f,
      group: names.get(f.group),
      autoJoint: undefined,
      a: move(f.a),
      b: move(f.b),
      pieces: f.pieces.map((i) => i + n),
    })
  }
  return {
    ...d,
    folds,
    paper: [...d.paper, ...add.paper.map((poly) => poly.map((r) => r.map(move)))],
    layout: [...layouts(d), ...layout],
    ink: [
      ...d.ink.map((s) => ({ ...s, pieces: s.pieces ?? indices(d) })),
      ...add.ink.map((s) => ({
        ...s,
        pieces: (s.pieces ?? indices(add)).map((i) => i + n),
        p: s.p.map(move),
        w: Math.min(s.w * k, 120),
      })),
    ],
    labels: [
      ...(d.labels ?? []),
      ...(add.labels ?? []).map((t) => ({
        ...t,
        generated: undefined,
        parts:
          t.parts &&
          Object.fromEntries(
            Object.entries(t.parts).map(([name, p]) => [
              name,
              { ...p, piece: p.piece + n, anchor: move(p.anchor) },
            ]),
          ),
        piece: t.piece + n,
        ...(t.ammoPiece != null && { ammoPiece: t.ammoPiece + n }),
        anchor: t.anchor ? move(t.anchor) : undefined,
      })),
    ],
    clips: [
      ...(d.clips ?? []),
      ...(add.clips ?? []).map((c) => ({
        ...c,
        generated: undefined,
        frames: c.frames.map((a) => [...d.folds.map(() => null), ...a]),
      })),
    ],
  }
}
