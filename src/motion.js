// Clip slots refer to fold indices. A null channel leaves that hinge to another
// clip (or to its original sweep), so imported machines can keep separate clocks.
export const states = ['default', 'manual', 'idle', 'walk', 'jump', 'fall']
export const labels = {
  creature: {
    aliases: ['character', 'animal', 'humanoid', 'player', 'critter'],
    defaults: { speed: 3, jump: 5, ik: false, point: [0, 0.45, 0], yaw: 0, pitch: 0 },
  },
  holdable: {
    aliases: ['item', 'tool', 'grabbable', 'handheld'],
    defaults: { point: [0, 0, 0], yaw: 0, pitch: 0 },
  },
  launcher: {
    aliases: ['gun', 'shooter', 'cannon'],
    defaults: { point: [0, 0, -0.5], yaw: 0, pitch: 0, speed: 8, cooldown: 0.6, ammo: null },
  },
  projectile: { aliases: ['bullet', 'ammo', 'missile'], defaults: {} },
}
export function wordFor(name) {
  const value = name.trim().toLowerCase()
  return Object.keys(labels).find((k) => k === value || labels[k].aliases.includes(value))
}
export const tag = (d, word) => d.labels?.find((t) => t.word === word)
export function validateMotion(d, check, validateAmmo) {
  const small = (n, max = 180) => Number.isFinite(n) && Math.abs(n) <= max
  const list = (a, n) => Array.isArray(a) && a.length <= n
  const title = (s) => typeof s === 'string' && s.length <= 36
  const index = (i) => Number.isInteger(i) && i >= 0 && i < d.paper.length
  for (const f of d.folds) {
    check(f.group == null || title(f.group))
    check(f.pieces == null || (list(f.pieces, 24) && f.pieces.every(index)))
  }
  check(list(d.clips ?? [], 32), 'Use up to 32 animations.')
  for (const c of d.clips ?? []) {
    check(
      title(c.name) &&
        states.includes(c.state) &&
        small(c.duration, 60) &&
        c.duration >= 0.1 &&
        typeof c.loop === 'boolean',
      'Check animation settings.',
    )
    check(list(c.frames, 48) && c.frames.length > 0, 'Use 1–48 poses per animation.')
    for (const frame of c.frames)
      check(
        list(frame, d.folds.length) && frame.every((v) => v === null || small(v)),
        'Invalid animation pose.',
      )
  }
  check(list(d.labels ?? [], 24), 'Use up to 24 labels.')
  for (const t of d.labels ?? []) {
    check(Object.hasOwn(labels, t.word) && typeof t.word === 'string' && index(t.piece))
    if (t.anchor != null)
      check(list(t.anchor, 2) && t.anchor.length === 2 && t.anchor.every((n) => small(n, 5000)))
    if (t.word !== 'projectile')
      check(
        list(t.point, 3) &&
          t.point.length === 3 &&
          t.point.every((n) => small(n, 12)) &&
          small(t.yaw, 360) &&
          small(t.pitch, 85),
        'Check point and direction.',
      )
    if (t.word === 'creature')
      check(
        small(t.speed, 10) && t.speed >= 0 && small(t.jump, 12) && t.jump >= 0 && typeof t.ik === 'boolean',
        'Check creature settings.',
      )
    if (t.word === 'launcher') {
      check(
        small(t.speed, 25) && t.speed >= 1 && small(t.cooldown, 10) && t.cooldown >= 0.2,
        'Check launcher settings.',
      )
      if (t.ammo != null) {
        check(
          !t.ammo.labels?.some((t) => t.word === 'launcher'),
          'Choose ammunition without another launcher.',
        )
        validateAmmo(t.ammo)
      }
    }
  }
}
export function filterFolds(d, keep) {
  const ids = d.folds.map((f, i) => i).filter((i) => keep(d.folds[i], i))
  const next = { ...d, folds: ids.map((i) => d.folds[i]) }
  if (d.clips)
    next.clips = d.clips.map((c) => ({
      ...c,
      frames: c.frames.map((frame) => ids.map((i) => frame[i] ?? null)),
    }))
  return next
}
export function sample(c, time, folds) {
  const n = c.frames.length
  const u = c.loop ? ((time / c.duration) % 1) * n : Math.min(time / c.duration, 1) * (n - 1)
  const a = Math.min(n - 1, Math.floor(u)),
    b = (a + 1) % n
  const t = u - a
  return folds.map((f, i) => {
    const x = c.frames[a][i],
      y = c.frames[b][i]
    if (x == null && y == null) return null
    const h = f.hinge
    const v = (x ?? f.angle) * (1 - t) + (y ?? f.angle) * t
    return Math.min(h?.max ?? 180, Math.max(h?.min ?? -180, v))
  })
}
export function startMotion(item) {
  item.clock = 0
  item.clip = -1
  item.state = ''
  item.age = 0
}
export function driveMotors(item, state, dt) {
  const { d, clip } = item
  if (state !== item.state && (clip === -1 || item.state === 'change')) {
    item.age = 0
    for (const m of item.motors) m.from = m.pos
  }
  item.state = state
  const clips = d.clips ?? []
  const target = []
  const apply = (c, time) => {
    sample(c, time, d.folds).forEach((v, i) => {
      if (v != null) target[i] = v
    })
  }
  for (const c of clips) if (c.state === 'default') apply(c, item.clock)
  if (clips[clip]) apply(clips[clip], item.age)
  else if (state) {
    for (const c of clips) if (c.state === 'idle') apply(c, item.clock)
    for (const c of clips) if (c.state === state && state !== 'idle') apply(c, item.age)
  }
  const mix = Math.min(1, item.age / 0.18)
  for (const m of item.motors) {
    const { half, speed, i, mid } = m
    if (target[i] != null) m.goal = ((target[i] - mid) * Math.PI) / 180
    else if (tag(d, 'creature') && clips.length) m.goal = ((d.folds[i].angle - mid) * Math.PI) / 180
    else {
      m.goal += m.sign * speed * dt
      if (Math.abs(m.goal) >= half) {
        m.goal = Math.sign(m.goal) * half
        m.sign = -Math.sign(m.goal)
      }
    }
    m.pos = m.from + (Math.max(-half, Math.min(half, m.goal)) - m.from) * mix
  }
  item.age += dt
  item.clock += dt
}
