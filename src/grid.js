import { W, H, clamp, dist } from './pattern.js'

// Both drawing and snapping use the same vertices. Removing every third
// column of the staggered triangular lattice leaves a hexagonal mesh.
const grids = new Map()
export function grid(kind) {
  const key = kind
  if (grids.has(key)) return grids.get(key)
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
  grids.set(key, result)
  return result
}

export function nearest(kind, x, y) {
  // Repeat the central cell so long strips can extend beyond a single sheet.
  const dx = Math.round((x - 500) / 120) * 120
  const period = kind === 'square' ? 120 : Math.sqrt(3) * 60
  const dy = Math.round((y - 380) / period) * period
  x -= dx
  y -= dy
  let best = Infinity,
    result
  for (const p of grid(kind).points) {
    const d = (p[0] - x) ** 2 + (p[1] - y) ** 2
    if (d < best) {
      best = d
      result = p
    }
  }
  return dx || dy ? [result[0] + dx, result[1] + dy] : result
}

export function drawGrid(c, kind, z, overlay = false) {
  const g = grid(kind)
  // Tile a period of the lattice. Scrolling and zooming only change how
  // many copies are drawn, even for a very long edge strip.
  const w = 960,
    h = kind === 'square' ? 720 : 360 * Math.sqrt(3)
  if (!g.path) {
    const inTile = ([x, y]) => x >= 500 - w / 2 && x < 500 + w / 2 && y >= 380 - h / 2 && y < 380 + h / 2
    g.path = new Path2D()
    for (const [a, b] of g.edges)
      if (inTile(a)) {
        g.path.moveTo(...a)
        g.path.lineTo(...b)
      }
    g.dots = g.points.filter(inTile)
  }
  const tr = c.getTransform()
  const left = (-tr.e / tr.a - 500) / w,
    top = (-tr.f / tr.d - 380) / h
  const right = left + c.canvas.width / tr.a / w,
    bottom = top + c.canvas.height / tr.d / h
  c.lineWidth = Math.min(1 / z, 3)
  c.strokeStyle = overlay ? '#532d1d46' : '#eeffde44'
  c.fillStyle = '#48271696'
  for (let i = Math.round(left - 0.03); i <= Math.round(right + 0.03); i++) {
    for (let j = Math.round(top - 0.04); j <= Math.round(bottom + 0.04); j++) {
      c.save()
      c.translate(i * w, j * h)
      c.stroke(g.path)
      if (overlay && z > 0.38) {
        const r = 1.25 / z
        for (const [x, y] of g.dots) c.fillRect(x - r, y - r, 2 * r, 2 * r)
      }
      c.restore()
    }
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
