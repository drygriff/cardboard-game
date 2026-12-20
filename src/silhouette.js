// Cross-sections of a flat cutout. Pairing intersections respects holes.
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

const width = (s) => s.b - s.a
const middle = (s) => (s.b + s.a) / 2
const rows = 160
// Trace the outside contour downwards. A band can split into more than
// one limb. Track how far each child goes, even if other limbs overlap
// its height range. Internal holes are checked when placing the stroke.
function trace(outline, y, h) {
  const forks = [],
    sections = []
  let prev = []
  for (let i = 0; i < rows; i++) {
    const at = y + (h * (i + 0.5)) / rows
    const row = bands([outline], 1, at).map(([a, b]) => ({ a, b, at, i, children: [], end: i }))
    for (const s of row) {
      const parents = prev.filter((p) => p.a < s.b && p.b > s.a)
      if (!parents.length) continue
      // A raised shoulder can join the trunk from above. Keep following
      // the band with the most overlap rather than losing the head.
      const overlap = (p) => Math.min(p.b, s.b) - Math.max(p.a, s.a)
      s.parent = parents.reduce((a, b) => (overlap(a) > overlap(b) ? a : b))
      s.parent.children.push(s)
    }
    for (const p of prev) if (p.children.length > 1) forks.push(p)
    sections.push(...row)
    prev = row
  }
  // Only follow branches that persist to a tip. A hand may itself
  // fork into fingers, so follow its longest continuation.
  for (const s of sections.reverse()) {
    if (s.parent) s.parent.end = Math.max(s.parent.end, s.end)
  }
  return forks
}

function section(root, t) {
  const target = root.i + Math.round((root.end - root.i) * t)
  let s = root
  while (s.i < target && s.children.length) s = s.children.reduce((a, b) => (a.end >= b.end ? a : b))
  return s
}

// Follow the trunk up from the hips. A round crown can be very narrow
// too, so look for an expansion *after* a substantial head above it.
function neckline(trunk, w) {
  const look = Math.round(rows * 0.05)
  let peak = 0,
    best,
    score = 0
  for (let i = 0; i + look < trunk.length; i++) {
    const s = trunk[i]
    peak = Math.max(peak, width(s))
    if (i < rows * 0.09 || s.i > rows * 0.52 || width(s) < peak * 0.2) continue
    const gain = width(trunk[i + look]) - width(s)
    const step = width(trunk[i + 1]) - width(s)
    if (gain < Math.max(0.09 * w, 0.25 * peak) || width(trunk[i + look]) < peak * 0.95) continue
    const value = gain + Math.min(peak * 0.3, Math.max(0, step)) * 0.35
    if (value > score) {
      best = s
      score = value
    }
  }
  if (!best) return
  // Centre the crease on a distinct narrow stem. On a square head
  // without a stem, stay just above the shoulder line.
  let top = best
  while (top.parent && width(top.parent) <= width(best) * 1.08 && best.i - top.i < rows * 0.1)
    top = top.parent
  if (top.parent && width(top.parent) > width(best) * 1.18) {
    for (let i = Math.floor((best.i - top.i) / 2); i > 0; i--) best = best.parent
  }
  return best
}

export function silhouette(d, kind) {
  if (
    d.paper.length !== 1 ||
    d.folds.some((f) => Math.abs(f.angle) > 1) ||
    d.layout?.[0]?.glue ||
    !['person', 'dog'].includes(kind)
  )
    return
  const poly = d.paper[0]
  const xs = poly[0].map((p) => p[0]),
    ys = poly[0].map((p) => p[1])
  const x = Math.min(...xs),
    y = Math.min(...ys)
  const w = Math.max(...xs) - x,
    h = Math.max(...ys) - y
  if (w < 38 || h < 60) return
  const forks = trace(poly[0], y, h)
  const limbs = forks.flatMap((p) => p.children).filter((s) => s.end - s.i >= rows * 0.1)
  const feet = limbs.filter(
    (s) => s.i > rows * 0.28 && s.end >= rows * 0.78 && width(section(s, 0.5)) < w * 0.46,
  )
  // The trunk continues through earlier splits at the armpits. Look
  // for two legs with a common origin. Paws can split at different levels.
  const upstream = new Set()
  for (const foot of feet) for (let s = foot.parent; s && !upstream.has(s); s = s.parent) upstream.add(s)
  let legs = feet.filter((s) => !upstream.has(s))
  if (kind === 'person') {
    const candidates = new Set(legs)
    const hips = forks.findLast((p) => p.children.filter((s) => candidates.has(s)).length === 2)
    if (!hips) return
    legs = hips.children.filter((s) => candidates.has(s))
  }
  if (
    legs.length < 2 ||
    legs.length > 4 ||
    !legs.some((s) => s.end >= rows * (kind === 'person' ? 0.83 : 0.92))
  )
    return
  const folds = [],
    tips = {}
  function add(axis, at, [a, b]) {
    if (b - a < 6) return
    const point = (u) => (axis ? [u, at] : [at, u])
    folds.push({ a: point(a + 0.5), b: point(b - 0.5), angle: 0, suggested: true })
  }
  function horizontal(s) {
    const band = bands(poly, 1, s.at).find(([a, b]) => a <= s.a + 0.01 && b >= s.b - 0.01)
    if (band) add(1, s.at, band)
  }
  // Inset the hip slightly from the split and put the knee halfway
  // between that hip and its own foot, even for uneven legs.
  for (const t of [0.1, 0.55]) for (const leg of legs) horizontal(section(leg, t))
  if (kind === 'person') {
    const locate = (name, s) => {
      const tip = section(s, 0.92)
      tips[name] = [middle(tip), tip.at]
    }
    locate('left foot', legs[0])
    locate('right foot', legs[1])
    const hips = legs[0].parent
    const trunk = []
    for (let s = hips; s; s = s.parent) trunk.push(s)
    const neck = neckline(trunk.reverse(), w)
    const center = (legs[0].b + legs[1].a) / 2
    for (const sign of [-1, 1]) {
      const name = sign < 0 ? 'left hand' : 'right hand'
      const arm = limbs.find(
        (s) =>
          s.i >= rows * 0.15 &&
          s.i < hips.i &&
          trunk.includes(s.parent) &&
          !trunk.includes(s) &&
          sign * (middle(s) - center) > width(hips) * 0.45 &&
          width(section(s, 0.5)) < w * 0.34,
      )
      if (arm) {
        horizontal(section(arm, 0.06))
        if (((arm.end - arm.i) * h) / rows > width(section(arm, 0.5)) * 2.35) horizontal(section(arm, 0.53))
        locate(name, arm)
        continue
      }
      // Outstretched arms run sideways. Measure each independently
      // from the outside edge to the first deep section of the torso.
      const edge = sign < 0 ? x : x + w
      const column = (t) => edge - sign * t * w
      const cross = (t) =>
        bands(poly, 0, column(t)).filter(
          ([a, b]) => a < (neck?.at ?? y + h * 0.35) + 0.14 * h && b > y + 0.14 * h && b - a < h * 0.24,
        )
      const tip = cross(0.02).at(-1)
      if (!tip) continue
      const armBands = [tip]
      for (let i = 3; i <= 44 && sign * (column(i / 100) - center) > w * 0.095; i++) {
        // Follow the same strip of material. A large head above the
        // shoulder can also intersect the column.
        const [lo, hi] = armBands.at(-1)
        const band = cross(i / 100).find(([a, b]) => a < hi && b > lo)
        if (!band) break
        armBands.push(band)
      }
      if (armBands.length < 9) continue
      const shoulder = armBands.length - 2
      add(0, column((shoulder + 2) / 100), armBands[shoulder])
      const elbow = Math.floor(shoulder / 2)
      if (((shoulder + 2) * w) / 100 > (tip[1] - tip[0]) * 1.65)
        add(0, column((elbow + 2) / 100), armBands[elbow])
      tips[name] = [column(0.02), (tip[0] + tip[1]) / 2]
    }
    if (neck) horizontal(neck)
  }
  return { folds, tips, w, h }
}
