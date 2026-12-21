// Clip slots refer to fold indices. A null channel leaves that hinge to another
// clip (or the starting pose), so imported machines can keep separate clocks.
import { sample, insertKey } from './keyframes.js'
export { sample }
export const behaviours = ['wander', 'chase', 'off']
export const enabledBehaviour = (t) => (t.profile === 'dog' ? 'chase' : 'wander')
export const defaultBehaviour = (t, d) =>
  t.behaviour ?? (d.description?.traits?.includes('still') ? 'off' : enabledBehaviour(t))
export const states = ['default', 'manual', 'idle', 'walk', 'jump', 'fall', 'swing']
export const labels = {
  creature: {
    aliases: ['character', 'animal', 'humanoid', 'player', 'critter', 'dog', 'person', 'human'],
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
  swingable: { aliases: ['sword', 'blade', 'bat', 'axe', 'hammer'], defaults: {} },
  throwable: { aliases: ['tossable', 'rock', 'frisbee'], defaults: { match: '' } },
  ball: { aliases: ['basketball', 'soccer ball', 'football'], defaults: { match: '' } },
  target: {
    aliases: ['hoop', 'goal', 'net', 'basketball hoop', 'soccer net'],
    defaults: { match: '', point: [0, 0, 0], yaw: 0, pitch: 0 },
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
  const optionalFlag = (b) => b == null || typeof b === 'boolean'
  const aPoint = (p) => list(p, 2) && p.length === 2 && p.every((v) => small(v, 5000))
  if (d.description != null) {
    const s = d.description
    check(
      typeof s.text === 'string' &&
        s.text.length <= 120 &&
        title(s.kind) &&
        [s.traits, s.unknown].every(
          (words) => list(words, 60) && words.every((w) => typeof w === 'string' && w.length <= 120),
        ) &&
        Number.isInteger(s.loose) &&
        s.loose >= 0 &&
        s.loose < 24 &&
        typeof s.skipped === 'boolean',
    )
  }
  for (const f of d.folds) {
    check([f.role, f.manualRole].every((s) => s == null || title(s)))
    check([f.priorPower, f.autoJoint, f.suggested].every(optionalFlag))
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
    check(optionalFlag(c.autoIdle) && optionalFlag(c.generated))
    check(c.ease == null || ['linear', 'smooth', 'hold'].includes(c.ease))
    if (c.times != null)
      check(
        list(c.times, 48) &&
          c.times.length === c.frames.length &&
          c.times.every(
            (t, i) => Number.isFinite(t) && t >= 0 && t <= 1 && (!i || t - c.times[i - 1] > 1e-7),
          ),
        'Invalid keyframe times.',
      )
    for (const frame of c.frames)
      check(
        list(frame, d.folds.length) && frame.every((v) => v === null || small(v)),
        'Invalid animation pose.',
      )
  }
  check(list(d.labels ?? [], 24), 'Use up to 24 labels.')
  for (const t of d.labels ?? []) {
    check(Object.hasOwn(labels, t.word) && typeof t.word === 'string' && index(t.piece))
    check(optionalFlag(t.generated))
    if (t.parts != null)
      check(
        typeof t.parts === 'object' &&
          Object.keys(t.parts).length <= 16 &&
          Object.entries(t.parts).every(([k, p]) => title(k) && p && index(p.piece) && aPoint(p.anchor)),
      )
    if (t.profile != null) check(['person', 'dog', 'creature'].includes(t.profile))
    if (t.anchor != null)
      check(list(t.anchor, 2) && t.anchor.length === 2 && t.anchor.every((n) => small(n, 5000)))
    if (t.match != null)
      check(typeof t.match === 'string' && t.match.length <= 32, 'Use a short pairing name.')
    if (labels[t.word].defaults.point || t.point != null)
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
        (t.behaviour == null || behaviours.includes(t.behaviour)) &&
          small(t.speed, 10) &&
          t.speed >= 0 &&
          small(t.jump, 12) &&
          t.jump >= 0 &&
          typeof t.ik === 'boolean',
        'Check creature settings.',
      )
    if (t.word === 'launcher') {
      check(
        t.ammoPiece == null || (index(t.ammoPiece) && t.ammoPiece !== t.piece && t.ammo == null),
        'Check the launcher payload.',
      )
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
// Only editor defaults and old saves need generated keys. All playback uses clips.
function seedIdle(c, folds, ids) {
  for (const i of ids) {
    const { angle, hinge: h } = folds[i]
    const peak = (h.max - angle) / (2 * (h.max - h.min))
    const keys = [
      [0, angle],
      [peak, h.max],
      [peak + 0.5, h.min],
    ]
    let next = c
    for (const [time, v] of keys) {
      if (time >= 1 - 1e-6) continue
      if (next.frames.length === 48 && !next.times?.some((t) => Math.abs(time - t) < 1e-6)) {
        // Keep existing timing when the clip has no room for additional columns.
        next = {
          ...c,
          frames: c.frames.map((row, n) => {
            const values = row.slice()
            while (values.length <= i) values.push(null)
            values[i] = n % 2 ? h.max : h.min
            return values
          }),
        }
        break
      }
      next = insertKey(next, time, [[i, v]])
    }
    c = next
  }
  return c
}
export function withIdle(d, previous) {
  const powered = d.folds.flatMap((f, i) => (f.hinge?.powered ? [i] : []))
  const clips = [...(d.clips ?? [])]
  const old = d.folds.some((f) => f.hinge?.speed != null)
  const creature = tag(d, 'creature')
  const idle = clips.findIndex((c) => c.state === 'default')
  const drives = (c, i) => c.frames.some((row) => row[i] != null)
  let changed = false
  if (powered.length && (!creature || (old && !clips.length))) {
    const rates = new Map()
    for (const i of powered) {
      const h = d.folds[i].hinge
      if (idle >= 0 && (!h.speed || clips.some((c) => c.state === 'default' && drives(c, i)))) continue
      const duration = h.speed ? Math.max(0.1, Math.min(60, (2 * (h.max - h.min)) / h.speed)) : 3
      if (!rates.has(duration)) rates.set(duration, [])
      rates.get(duration).push(i)
    }
    for (const [duration, ids] of rates) {
      if (clips.length >= 32) break
      const name = clips.some((c) => c.name === 'Idle') ? 'Idle ' + (clips.length + 1) : 'Idle'
      clips.push(
        seedIdle(
          {
            name,
            autoIdle: true,
            state: creature ? 'idle' : 'default',
            duration,
            loop: true,
            frames: [],
            times: [],
          },
          d.folds,
          ids,
        ),
      )
      changed = true
    }
    if (idle >= 0 && previous && d.folds.length === previous.folds.length) {
      const added = powered.filter(
        (i) => !previous.folds[i]?.hinge?.powered && !clips.some((c) => drives(c, i)),
      )
      if (added.length) {
        clips[idle] = seedIdle(clips[idle], d.folds, added)
        changed = true
      }
    }
  }
  if (!changed && !old) return d
  const folds = d.folds.map((f) => {
    if (f.hinge?.speed == null) return f
    const { speed, ...hinge } = f.hinge
    return { ...f, hinge }
  })
  return { ...d, folds, clips }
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
  // Layer transient actions over locomotion, leaving unkeyed legs alone.
  if (item.swing) for (const c of clips) if (c.state === 'swing') apply(c, item.swing.time)
  const mix = Math.min(1, item.age / 0.18)
  for (const m of item.motors) {
    const { half, i, mid } = m
    const nod = m.nod ? m.nod * item.creature.nod : 0
    const goal = (((target[i] ?? d.folds[i].angle) - mid) * Math.PI) / 180 + nod
    m.pos = m.from + (Math.max(-half, Math.min(half, goal)) - m.from) * mix
  }
  item.age += dt
  item.clock += dt
}
