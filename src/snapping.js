import { clamp, dist } from './pattern.js'
import { Vector3 } from 'three'

export function snapAngle(value, enabled) {
  const nearest = Math.round(value / 15) * 15
  return enabled && Math.abs(value - nearest) <= 2.5 ? nearest : value
}
export function snapCut(p, model, origin, pixels) {
  let vertex,
    edge,
    best = pixels,
    near = pixels * 0.65
  for (const panel of model.panels) {
    for (const ring of panel.poly)
      for (let i = 1; i < ring.length; i++) {
        const a = ring[i - 1],
          b = ring[i],
          x = b[0] - a[0],
          y = b[1] - a[1]
        for (const u of [a, [a[0] + x / 2, a[1] + y / 2]]) {
          const delta = dist(u, p)
          if (delta < best) {
            vertex = u
            best = delta
          }
        }
        const f = clamp(((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1), 0, 1)
        const projected = [a[0] + x * f, a[1] + y * f]
        const delta = dist(p, projected)
        if (delta < near) {
          edge = projected
          near = delta
        }
      }
  }
  if (vertex) return vertex
  const q = edge || p
  if (origin && dist(origin, q) > pixels * 2) {
    if (Math.abs(q[0] - origin[0]) < pixels * 0.7) return [origin[0], q[1]]
    if (Math.abs(q[1] - origin[1]) < pixels * 0.7) return [q[0], origin[1]]
  }
  return edge
}

function marks(piece) {
  const points = []
  for (const panel of piece.panels) {
    let n = 0
    for (const ring of panel.poly) {
      const len = ring.length - 1
      for (let i = 0; i < len; i++) {
        const p = panel.xyz[n + i]
        points.push(p, p.clone().lerp(panel.xyz[n + ((i + 1) % len)], 0.5))
      }
      n += len
    }
  }
  return points
}
export function snapPiece(model, index, d, delta, tolerance) {
  const source = marks(model.pieces[index])
  let fix,
    nearest = tolerance * tolerance
  const v = new Vector3()
  for (const [j, piece] of model.pieces.entries()) {
    let parent = j
    while (parent != null && parent !== index) parent = d.layout?.[parent]?.glue?.target
    if (parent === index) continue
    for (const p of marks(piece))
      for (const q of source) {
        v.subVectors(p, q).sub(delta)
        const dd = v.lengthSq()
        if (dd < nearest) {
          nearest = dd
          fix = v.clone()
        }
      }
  }
  return fix ? delta.clone().add(fix) : delta
}
