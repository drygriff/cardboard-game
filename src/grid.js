import { W, H, clamp, dist } from './pattern.js'

// Both drawing and snapping use the same vertices. Removing every third
// column of the staggered triangular lattice leaves a hexagonal mesh.
const grids = new Map()
export function grid(kind) {
  if (grids.has(kind)) return grids.get(kind)
  const square = kind === 'square'
  const dy = square ? 20 : Math.sqrt(3) * 10
  const vertices = new Map()
  const edges = []
  const directions = square
    ? [
        [2, 0],
        [0, 1],
      ]
    : [
        [2, 0],
        [1, 1],
        [-1, 1],
      ]
  for (let j = -Math.floor(H / (2 * dy)); j <= H / (2 * dy); j++) {
    for (let i = -50; i <= 50; i++) {
      if ((i + (square ? 0 : j)) % 2 || (kind === 'hex' && i % 3 === 0)) continue
      const p = [W / 2 + i * 10, H / 2 + j * dy]
      vertices.set(i + ',' + j, p)
      for (const [u, v] of directions) {
        const other = vertices.get(i - u + ',' + (j - v))
        if (other) edges.push([p, other])
      }
    }
  }
  const result = { points: [...vertices.values()], edges }
  grids.set(kind, result)
  return result
}

export function nearest(kind, x, y) {
  let best = Infinity,
    result
  for (const p of grid(kind).points) {
    const d = (p[0] - x) ** 2 + (p[1] - y) ** 2
    if (d < best) {
      best = d
      result = p
    }
  }
  return result
}

export function drawGrid(c, kind, z, overlay = false) {
  const g = grid(kind)
  if (!g.path) {
    g.path = new Path2D()
    for (const [a, b] of g.edges) {
      g.path.moveTo(...a)
      g.path.lineTo(...b)
    }
  }
  c.lineWidth = 1 / z
  c.strokeStyle = overlay ? '#532d1d46' : '#eeffde44'
  c.stroke(g.path)
  if (overlay) {
    const r = 1.25 / z
    c.fillStyle = '#48271696'
    for (const [x, y] of g.points) c.fillRect(x - r, y - r, 2 * r, 2 * r)
  }
}

function pointDistance(p, a, b) {
  const x = b[0] - a[0],
    y = b[1] - a[1]
  const t = clamp(((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1), 0, 1)
  return dist(p, [a[0] + t * x, a[1] + t * y])
}
const side = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
// A fast swipe may pass several creases between two pointer events.
export function touchesCrease(a, b, c, d, r) {
  if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return true
  return (
    Math.min(
      pointDistance(a, c, d),
      pointDistance(b, c, d),
      pointDistance(c, a, b),
      pointDistance(d, a, b),
    ) <= r
  )
}
