import { Vector3, Triangle } from 'three'
import { clamp } from './pattern.js'
import { silhouette } from './silhouette.js'
import { anchorAt, findPanel, horizontal, range, worldPoint } from './features.js'

const up = new Vector3(0, 1, 0)
export const partNames = (kind) =>
  kind === 'person'
    ? ['torso', 'head', 'left hand', 'right hand', 'left foot', 'right foot']
    : kind === 'dog'
      ? ['torso', 'head', 'front left paw', 'front right paw', 'back left paw', 'back right paw', 'tail']
      : ['torso', 'head', 'left foot', 'right foot']
const jointsFor = (part) => {
  const side = part.split(' ').slice(0, -1).join(' ')
  if (part.endsWith('hand')) return ['shoulder', 'elbow', 'wrist'].map((s) => side + ' ' + s)
  if (part.endsWith('foot') || part.endsWith('paw'))
    return ['hip', 'knee', 'ankle'].map((s) => side + ' ' + s)
  return [part === 'head' ? 'neck' : part]
}
export const roleNames = (kind) => [
  ...partNames(kind).slice(1).flatMap(jointsFor),
  'spine',
  'limb',
  'wing',
  'fixed',
]

// Choose the face closest to an interior target, favouring large panels at
// junctions. The biggest panel alone can easily be a long leg or a wing.
function body(g) {
  const target = g.center.clone()
  target.y += g.size.y * 0.085
  const largest = Math.max(...g.panels.map((p) => p.area))
  let result,
    cost = Infinity
  for (const p of g.panels)
    for (let i = 0; i < p.tri.length; i += 3) {
      const tri = new Triangle(...p.tri.slice(i, i + 3).map((index) => p.xyz[index]))
      const v = tri.closestPointToPoint(target, new Vector3())
      const score =
        target.distanceTo(v) / g.span - (0.38 * p.area) / largest - 0.047 * Math.min(g.edges.get(p).length, 5)
      if (score < cost) {
        cost = score
        result = { v, p }
      }
    }
  return result
}
function facing(g, kind) {
  if (kind === 'person') {
    const axis = horizontal(g)
    if (axis.x < 0) axis.negate()
    return axis.cross(up).negate()
  }
  const axis = horizontal(g),
    u = range(g, axis),
    height = range(g, up)
  const end = (sign) => Math.max(...g.samples.filter((s) => sign * (u(s) - 0.5) > 0.26).map(height))
  if (end(1) < end(-1) - 0.05 || (Math.abs(end(1) - end(-1)) <= 0.05 && axis.z > 0)) axis.negate()
  return kind === 'dog' ? axis : new Vector3(0, 0, -1)
}
export function anatomy(g, d, kind, marks = {}) {
  const { m, panels } = g
  const forward = facing(g, kind),
    right = forward.clone().cross(up)
  const along = range(g, forward),
    across = range(g, right),
    height = range(g, up)
  const parts = {}
  function set(name, hit) {
    const mark = marks[name]
    const p = mark && findPanel(m, mark)
    if (p && panels.includes(p)) hit = { p, v: worldPoint(m, mark) }
    if (hit) parts[name] = { ...hit, mark: p && panels.includes(p) ? mark : anchorAt(m, hit.p, hit.v) }
  }
  set('torso', body(g))
  const paths = g.tree(parts.torso.p)
  const terminal = (p) => p !== parts.torso.p && g.edges.get(p).length === 1
  const leaf = (s) => (terminal(s.p) ? 0.09 : 0)
  const volume = g.size.y > g.span * 0.07
  const splitFeet = !g.samples.some((s) => height(s) < 0.12 && Math.abs(across(s) - 0.5) < 0.03)
  const head = g.best(
    (s) => height(s) + (kind === 'dog' ? along(s) * 0.5 : -Math.abs(across(s) - 0.5) * 0.48) + leaf(s) * 0.3,
    g.samples.filter((s) => height(s) > 0.84 || !volume),
  )
  set('head', head)
  if (kind === 'dog') {
    const width =
      Math.max(...g.samples.map((s) => s.v.dot(right))) - Math.min(...g.samples.map((s) => s.v.dot(right)))
    const flat = width < g.span * 0.06
    const feet = g.samples.filter((s) => height(s) < 0.36)
    for (const front of [true, false])
      for (const left of [true, false]) {
        const candidates = feet.filter(
          (s) => along(s) > 0.5 === front && (flat ? left : across(s) < 0.5 === left),
        )
        const found = g.best(
          (s) => -height(s) + leaf(s) - 0.3 * Math.abs(along(s) - (front ? 0.78 : 0.22)),
          candidates,
        )
        set((front ? 'front ' : 'back ') + (left ? 'left' : 'right') + ' paw', volume ? found : null)
      }
    const tail = g.best(
      (s) => -along(s) + leaf(s),
      g.samples.filter((s) => height(s) > 0.43 && along(s) < 0.18 && terminal(s.p)),
    )
    set('tail', tail)
  } else {
    // On an upright flat cutout a low hand can be level with the
    // feet. Use the end of each traced branch even before it has hinges.
    const tips = kind === 'person' && d.stand && !d.layout?.[0] && silhouette(d, kind)?.tips
    function tip(name) {
      if (!tips?.[name]) return
      const mark = { piece: 0, anchor: tips[name] }
      const p = findPanel(m, mark)
      if (p) return { p, v: worldPoint(m, mark) }
    }
    for (const side of ['left', 'right']) {
      const sign = side === 'left' ? -1 : 1
      const outer = (s) => sign * (across(s) - 0.5)
      const foot = g.best(
        (s) => outer(s) * 0.22 - height(s) + leaf(s),
        g.samples.filter((s) => outer(s) > 0.025 && height(s) < 0.3),
      )
      set(
        side + ' foot',
        tip(side + ' foot') ?? (volume && foot && (terminal(foot.p) || splitFeet) ? foot : null),
      )
      if (kind !== 'person') continue
      const hand = g.best(
        (s) => outer(s) + leaf(s) - Math.abs(height(s) - 0.52) * 0.27,
        g.samples.filter(
          (s) => outer(s) > 0.17 && height(s) > 0.25 && height(s) < 0.89 && s.p !== parts[side + ' foot']?.p,
        ),
      )
      set(
        side + ' hand',
        tip(side + ' hand') ?? (hand && (terminal(hand.p) || (splitFeet && outer(hand) > 0.4)) ? hand : null),
      )
    }
  }
  // On a low four-legged body a foot can be the highest visible point at
  // one end too. Give the limb priority over speculative neck/tail paths.
  const legs = Object.entries(parts)
    .filter(([k]) => /paw|foot|hand/.test(k))
    .map(([, s]) => s.p)
  if (legs.includes(parts.head.p) && terminal(parts.head.p) && !marks.head) {
    const best = g.best(
      (s) => height(s) + (kind === 'dog' ? along(s) * 0.6 : -Math.abs(across(s) - 0.5)),
      g.samples.filter((s) => !legs.includes(s.p)),
    )
    if (best) set('head', best)
  }
  if (parts.tail && legs.includes(parts.tail.p) && !marks.tail) delete parts.tail
  // Follow each terminal back to the torso. A short run of small facets
  // around an elbow can provide several axes for the same anatomical joint.
  const roles = new Map(),
    routes = new Map()
  const eligible = (e) => e.i != null && g.bridges.has(e.i)
  const candidates = new Map()
  for (const [p, path] of paths) for (const e of path) if (eligible(e)) candidates.set(e.i, e)
  const chains = []
  for (const [name, point] of Object.entries(parts)) {
    if (name === 'torso') continue
    const chain = paths.get(point.p).filter(eligible)
    if (chain.length) chains.push({ name, point, chain })
  }
  for (const { name, point, chain } of chains) {
    const labels = jointsFor(name)
    const groups = []
    // Exclude rigid folds used to build a shell unless explicitly articulated.
    for (const edge of chain) {
      const fold = d.folds[edge.i]
      if (!fold.hinge && Math.abs(fold.angle) >= 68 && !terminal(edge.to)) continue
      if (chains.some((c) => c.chain !== chain && c.chain.some((e) => e.i === edge.i))) continue
      const last = groups.at(-1)
      const close = Math.max(g.span * 0.026, point.v.distanceTo(chain[0].mid) * 0.15)
      if (last && edge.mid.distanceTo(last[0].mid) < close) last.push(edge)
      else groups.push([edge])
    }
    for (const [n, group] of groups.entries())
      for (const edge of group) {
        const role = labels[Math.min(n, labels.length - 1)]
        roles.set(edge.i, role)
        routes.set(edge.i, { edge, tip: point.v })
      }
  }
  for (const [i, e] of candidates) {
    const f = d.folds[i]
    const choice = f.manualRole
    if (choice) roles.set(i, choice)
    else if (
      !roles.has(i) &&
      (f.hinge || (terminal(e.to) && (kind === 'creature' || Math.abs(f.angle) < 30)))
    )
      roles.set(i, 'limb')
    if (roles.has(i) && !routes.has(i)) {
      const tip = g.best(
        (s) => s.v.distanceTo(e.mid),
        g.samples.filter((s) => s.p === e.to),
      )
      routes.set(i, { edge: e, tip: tip.v })
    }
  }
  const partsByName = Object.fromEntries(Object.entries(parts).map(([name, pt]) => [name, pt.mark]))
  return { parts: partsByName, roles, routes, forward, head: parts.head, candidates, volume }
}

export function animateBody(d, plan, kind, speed) {
  let count = d.folds.filter((f) => f.hinge).length
  const channels = new Map()
  const folds = d.folds.map((f, i) => {
    const role = plan.roles.get(i)
    if (!role || role === 'fixed') return f
    if (!f.hinge && count >= 24) return f
    const { edge, tip } = plan.routes.get(i)
    const tangent = edge.axis.clone().cross(tip.clone().sub(edge.mid))
    const projected = tangent.dot(plan.forward)
    const sign = Math.sign(Math.abs(projected) > 0.001 ? projected : tangent.y) || 1
    const same = [...plan.roles.values()].filter((r) => r === role).length
    const divide = ['limb', 'wing'].includes(role) ? 1 : same
    let phase = role.includes('right') ? -1 : 1
    if (role.includes('back') || role.includes('shoulder') || role.includes('elbow')) phase *= -1
    if (role === 'limb' || role === 'wing') phase = channels.size % 2 ? -1 : 1
    const amount =
      role === 'neck'
        ? 8
        : role === 'tail'
          ? 26
          : /wrist|ankle/.test(role)
            ? 12
            : /elbow|knee/.test(role)
              ? 28
              : 24
    const swing = (amount * sign) / divide
    channels.set(i, { phase, role, swing, lift: Math.sign(tangent.y) || sign })
    if (!f.hinge) count++
    const limit = Math.max(36, amount * 1.5)
    const hinge = f.hinge ?? { min: Math.max(-180, f.angle - limit), max: Math.min(180, f.angle + limit) }
    return { ...f, role, autoJoint: true, priorPower: f.hinge?.powered, hinge: { ...hinge, powered: true } }
  })
  const clips = d.clips?.slice() ?? []
  if (!channels.size) return { ...d, folds, clips }
  for (const [state, name, length, cycle] of [
    [
      'idle',
      { happy: 'Cheer', dancing: 'Dance', waving: 'Wave' }[plan.performance] ?? 'Breathe',
      plan.performance ? 1.35 : 2.3,
      plan.performance ? [0, 1, -0.35, 1, 0, -1, 0.35, -1] : [0, 1, 0, -1],
    ],
    ...(plan.flying ? [['fly', 'Flap', 0.64, [0, 1, 0, -0.8]]] : []),
    ['walk', kind === 'dog' ? 'Trot' : 'Walk', kind === 'dog' ? 0.62 : 0.86, [1, 0, -1, 0]],
    ['jump', 'Jump', 0.32, [-0.65, 1]],
    ['fall', 'Fall', 0.45, [0.7, -0.45]],
    ...(kind === 'person' ? [['swing', 'Swing', 0.82, [0, -1.25, -0.75, 1.5, 1.1, 0]]] : []),
  ]) {
    if (clips.length >= 32) break
    const existing = clips.filter((c) => c.state === state)
    const frames = cycle.map((value, n) =>
      folds.map((f, i) => {
        if (!channels.has(i) || existing.some((c) => c.frames.some((row) => row[i] != null))) return null
        const { role, swing, phase, lift } = channels.get(i)
        let delta = value * phase
        if (state === 'swing') {
          const side = plan.parts['right hand'] ? 'right' : 'left'
          if (!role.includes(side) || !/shoulder|elbow|wrist/.test(role)) return null
          // The shoulder leads the wrist through the downswing.
          delta = role.includes('shoulder') ? value : [0, -0.45, -1.25, 0.65, 1.45, 0][n]
        } else if (state === 'fly') {
          delta = /wing|limb|shoulder|elbow/.test(role) ? value * lift * Math.sign(swing) * 1.4 : 0.25 * value
        } else if (state === 'idle' && plan.performance) {
          const hand = /shoulder|elbow|wrist|wing|limb/.test(role)
          if (/hip|ankle|knee/.test(role)) delta = 0
          else if (plan.performance === 'waving') {
            delta =
              hand && !role.includes('left')
                ? role.includes('shoulder')
                  ? 0.95
                  : 0.85 * value
                : 0.13 * value
          } else if (plan.performance === 'dancing') {
            delta = hand ? 1.3 * phase * value : 0.65 * cycle[(n + 1) % cycle.length]
          } else delta = hand ? Math.abs(value) * 1.4 : 0.68 * value
        } else if (state === 'idle') {
          // Breathe above the hips. Keep weight-bearing joints at the authored rest angle.
          delta = /hip|knee|ankle/.test(role)
            ? 0
            : value * (role === 'tail' ? 0.75 : role === 'neck' ? 0.5 : 0.12)
        } else if (state === 'walk') {
          if (/knee|elbow/.test(role)) delta = -Math.max(0, cycle[(n + 1) % 4] * phase)
          if (role === 'neck') delta = n % 2 ? 0 : 0.6
        } else delta = value * (/hip|shoulder/.test(role) ? 1 : -1)
        const v = f.angle + delta * swing
        return +clamp(v, f.hinge.min, f.hinge.max).toFixed(3)
      }),
    )
    if (frames.some((row) => row.some((v) => v != null)))
      clips.push({
        name,
        state,
        duration: +(length / speed).toFixed(3),
        loop: ['idle', 'walk', 'fly'].includes(state),
        frames,
        ease: 'smooth',
        generated: true,
      })
  }
  return { ...d, folds, clips }
}
