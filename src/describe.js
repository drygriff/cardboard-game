import { hingeFor } from './hinges.js'
import { Matrix4 } from 'three'
import { rig } from './assembly.js'
import { compile, validate, pack, unpack, clamp, sheet, cut, minPanelArea } from './pattern.js'
import { tag, newLabel, pigmentOf, pigments, personalities } from './labels.js'
import { interpret } from './vocabulary.js'
import { pellet, defaultPayload, markProjectile, setPayload } from './payload.js'
import { graph, findPanel, pointLabel, toolPoints, targetPoint, suggestCreases } from './features.js'
import { anatomy, animateBody } from './anatomy.js'
import { atFullSize } from './examples.js'

export { pellet } from './payload.js'

export function assignLauncher(d, piece) {
  const weapon = tag(d, 'launcher')
  const m = compile(d)
  const points = toolPoints(graph(m, m.pieces[piece].panels[0]), rig(d, m), 'gun')
  const grip = tag(d, 'holdable')
  const next = {
    ...d,
    labels: d.labels.map((t) => (t === grip ? { ...t, ...points.holdable, generated: false } : t)),
  }
  return setPayload(next, weapon, points.launcher)
}
function upright(d) {
  // Rotate the entire assembly, including any user-positioned loose roots.
  // Glue poses live in local frames and must stay unchanged.
  const turn = new Matrix4().makeRotationX(Math.PI / 2)
  const layout = d.layout?.map((a) =>
    !a || a.glue
      ? a
      : { ...a, pose: pack(turn.clone().multiply(unpack(a.pose)).multiply(turn.clone().invert())) },
  )
  return { ...d, stand: true, layout }
}
// Colour is an editable undercoat. Existing strokes and filled artwork
// stay above it. Respect the ink budget even for a very intricate cut.
function tint(d, traits) {
  const colour = pigments[pigmentOf(traits)]
  if (!colour) return d.ink
  const ink = d.ink.filter((s) => !s.undercoat)
  const coats = d.paper.map(([ring], piece) => ({
    c: colour,
    w: 0,
    p: ring,
    pieces: [piece],
    undercoat: true,
  }))
  const next = [...coats, ...ink]
  return next.length <= 240 && next.reduce((sum, s) => sum + s.p.length, 0) <= 3600 ? next : d.ink
}

// A player's named save or linked cut always wins. For a recognized
// unsaved payload, apply the recipe once to a small ordinary cutout.
function makeShot(name) {
  if (!name) return pellet()
  const spec = interpret(name)
  if (spec.words.includes('launcher') || (!spec.words.length && !pigmentOf(spec.traits))) return pellet()
  const shape = ['person', 'dog'].includes(spec.kind) ? examplesForDescription(spec.kind) : pellet()
  const shot = describe({ ...shape, name: name.slice(0, 36), scale: Math.min(shape.scale, 0.46) }, name)
  if (!tag(shot, 'projectile')) shot.labels.push(newLabel('projectile', 0))
  return shot
}
function prepare(d, spec, options) {
  const traits = spec.traits
  const scale = traits.includes('tiny')
    ? Math.min(d.scale, 0.48)
    : traits.includes('huge')
      ? Math.max(d.scale, 1.6)
      : d.scale
  let next = {
    ...d,
    scale,
    ink: tint(d, traits),
    name:
      d.name === 'Untitled' || d.name === d.description?.text.slice(0, 36) ? spec.text.slice(0, 36) : d.name,
    labels: (d.labels ?? []).filter((t) => !t.generated),
    clips: (d.clips ?? []).filter(
      (c) => !c.generated && !(spec.words.includes('creature') && c.autoIdle && !traits.includes('still')),
    ),
    folds: d.folds.map((f, i) => {
      const manualRole = options.roles?.[i] ?? f.manualRole
      if (!f.autoJoint) return { ...f, manualRole }
      const custom = d.clips?.some(
        (c) => !c.generated && !c.autoIdle && c.frames.some((row) => row[i] != null),
      )
      const hinge = custom
        ? f.hinge
        : f.priorPower == null
          ? undefined
          : { ...f.hinge, powered: f.priorPower }
      return { ...f, hinge, role: undefined, autoJoint: undefined, priorPower: undefined, manualRole }
    }),
  }
  const model = compile(next)
  const before = next
  if (
    !next.stand &&
    !(spec.kind === 'creature' && (spec.words.includes('drivable') || spec.words.includes('flying'))) &&
    ['person', 'dog', 'gun', 'launcher', 'tool', 'creature'].includes(spec.kind)
  ) {
    const { size } = graph(model)
    if (size.y < 0.18 * Math.max(size.x, size.z)) next = upright(next)
  }
  if (options.suggest) next = suggestCreases(next, spec.kind)
  return { design: next, model: next === before ? model : compile(next) }
}
export function describe(d, text, saved = [], options = {}) {
  const spec = interpret(text)
  const { kind, traits, words } = spec
  let { design: next, model: m } = prepare(d, spec, options)
  const previous = tag(d, 'creature')
  const marks =
    options.parts ??
    Object.fromEntries(
      Object.entries(previous?.profile === kind ? (previous.parts ?? {}) : {}).filter(([, p]) => p.manual),
    )
  const launch = words.includes('launcher')
  const creature = words.includes('creature')
  let root = marks.torso && findPanel(m, marks.torso)
  if (launch && !creature) {
    // The first usable piece is the launcher, even when the bullet is larger.
    const piece =
      tag(next, 'launcher')?.piece ??
      m.pieces.findIndex(
        ({ panels }, i) =>
          panels.some((p) => p.area >= minPanelArea) &&
          !next.labels.some((t) => t.word === 'projectile' && t.piece === i),
      )
    root = m.pieces[piece]?.panels[0]
  }
  const g = graph(m, root)
  const rate = traits.includes('fast') ? 1.55 : traits.includes('slow') ? 0.6 : 1
  let plan,
    skipped = false
  if (creature) {
    plan = anatomy(g, next, kind, marks)
    plan.flying = words.includes('flying')
    plan.performance = traits.find((t) => ['dancing', 'waving', 'happy'].includes(t))
    if (plan.flying && kind === 'creature')
      for (const [i, role] of plan.roles) {
        if (!next.folds[i].manualRole && !['neck', 'tail', 'fixed'].includes(role)) plan.roles.set(i, 'wing')
      }
    if (!traits.includes('still')) {
      const animated = animateBody(next, plan, kind, rate)
      // A closed rigid shell can have valid creases that cannot become
      // independent physics joints. Keep the rest of the rig usable.
      try {
        rig(animated, m)
        next = animated
      } catch {
        const roles = new Map()
        for (const [i, role] of plan.roles) {
          roles.set(i, role)
          try {
            rig(animateBody(next, { ...plan, roles }, kind, rate), m)
          } catch {
            roles.delete(i)
            skipped = true
          }
        }
        next = animateBody(next, { ...plan, roles }, kind, rate)
      }
      skipped ||= [...plan.roles].some(([i, r]) => r !== 'fixed' && !next.folds[i].hinge?.powered)
    }
  } else if (spec.machine && !traits.includes('still')) {
    let slots = 24 - next.folds.filter((f) => f.hinge).length
    for (const i of g.bridges) {
      const f = next.folds[i]
      if (!f.hinge && !slots) continue
      const hinge = hingeFor(f, 65)
      const folds = next.folds.slice()
      folds[i] = { ...f, hinge: { ...hinge, powered: true }, autoJoint: true, priorPower: f.hinge?.powered }
      try {
        rig({ ...next, folds }, m)
        next = { ...next, folds }
        if (!f.hinge) slots--
      } catch {
        skipped = true
      }
    }
    const frames = ['min', 'max'].map((k) => next.folds.map((f) => (f.autoJoint ? f.hinge[k] : null)))
    if (
      frames[0].some((v) => v != null) &&
      !next.clips.some((c) => c.state === 'default') &&
      next.clips.length < 32
    )
      next.clips.push({
        name: 'Idle',
        state: 'default',
        duration: 2 / rate,
        loop: true,
        frames,
        ease: 'smooth',
        generated: true,
      })
  }
  const model = rig(next, m)
  const tools = words.some((w) => w === 'launcher' || w === 'holdable') ? toolPoints(g, model, kind) : {}
  if (words.includes('target')) tools.target = targetPoint(g, model)
  if (words.includes('ball') || words.includes('throwable'))
    tools.holdable = pointLabel(g, model, { p: g.panels[0], v: g.center }, g.panels[0].normal)
  for (const word of words) {
    if (launch && word === 'projectile') continue
    const existing = tag(next, word)
    const t = newLabel(word, g.panels[0].piece, spec)
    t.generated = true
    if (word === 'creature') {
      Object.assign(t, pointLabel(g, model, plan.head, plan.forward), {
        speed:
          (words.includes('drivable') ? 6 : words.includes('flying') ? 4.5 : kind === 'dog' ? 4 : t.speed) *
          rate,
        jump: traits.includes('jumping') ? 8 : t.jump,
        ik: true,
        parts: plan.parts,
        profile: kind,
      })
    }
    if (word === 'creature') {
      const mood = traits.find((v) => Object.hasOwn(personalities, v))
      if (mood) t.nature = personalities[mood]
    }
    if (word === 'spinner') t.speed = Math.round(t.speed * rate)
    if (word === 'flying') t.lift *= rate
    if (word === 'returning') t.speed *= rate
    if (tools[word]) Object.assign(t, tools[word])
    if (word === 'launcher') {
      Object.assign(
        t,
        options.ammo
          ? { ammo: options.ammo }
          : defaultPayload(next, t.piece, m, saved, spec.payload, makeShot),
      )
      if (traits.includes('automatic')) t.cooldown = 0.2
      t.speed = clamp(9 * rate, 1, 25)
    }
    if (existing) {
      // A hand-edited label keeps its points and settings.
      if (word === 'launcher' && !existing.ammo && existing.ammoPiece == null)
        next.labels[next.labels.indexOf(existing)] = {
          ...existing,
          ...defaultPayload(next, existing.piece, m, saved, spec.payload, makeShot),
        }
      if (word === 'creature')
        next.labels[next.labels.indexOf(existing)] = {
          ...existing,
          parts: t.parts,
          profile: kind,
          ...(options.parts?.head?.manual ? { piece: t.piece, point: t.point, anchor: t.anchor } : {}),
        }
      continue
    }
    next.labels.push(t)
  }
  next = markProjectile(next, tag(next, 'launcher')?.ammoPiece)
  next.description = { text: spec.text, kind, traits, unknown: spec.unknown, loose: g.loose, skipped }
  validate(next)
  return next
}
export function examplesForDescription(kind) {
  const d = sheet()
  const person = kind === 'person'
  const outline = person
    ? [
        [450, 105],
        [550, 105],
        [550, 200],
        [530, 200],
        [530, 220],
        [750, 220],
        [750, 282],
        [577, 282],
        [577, 427],
        [566, 427],
        [566, 651],
        [510, 651],
        [510, 427],
        [490, 427],
        [490, 651],
        [434, 651],
        [434, 427],
        [423, 427],
        [423, 282],
        [250, 282],
        [250, 220],
        [470, 220],
        [470, 200],
        [450, 200],
      ]
    : [
        [255, 220],
        [320, 302],
        [637, 302],
        [637, 166],
        [695, 208],
        [749, 208],
        [749, 255],
        [810, 255],
        [810, 315],
        [706, 335],
        [706, 559],
        [638, 559],
        [638, 423],
        [354, 423],
        [354, 559],
        [291, 559],
        [291, 346],
        [225, 260],
      ]
  const strokes = person
    ? [
        [445, 209, 550, 209],
        [419, 210, 419, 300],
        [318, 210, 318, 300],
        [581, 210, 581, 300],
        [682, 210, 682, 300],
        [420, 433, 497, 433],
        [420, 540, 497, 540],
        [504, 433, 580, 433],
        [504, 540, 580, 540],
      ]
    : [
        [292, 431, 360, 431],
        [279, 488, 360, 488],
        [633, 431, 720, 431],
        [633, 488, 720, 488],
        [634, 297, 765, 297],
        [285, 322, 320, 290],
      ]
  const pattern = {
    ...d,
    name: person ? 'Paper pal' : 'Patch',
    scale: 0.3,
    stand: true,
    paper: cut(
      [
        [
          [
            [100, 50],
            [900, 50],
            [900, 700],
            [100, 700],
            [100, 50],
          ],
        ],
      ],
      outline,
      'keep',
    ),
    folds: strokes.map(([x, y, u, v]) => ({ a: [x, y], b: [u, v], angle: 0 })),
    ink: (person
      ? [
          [478, 153],
          [522, 153],
        ]
      : [[720, 234]]
    ).map((p) => ({ p: [p, [p[0], p[1] + 4]], w: 14, c: '#382416' })),
  }
  return person ? atFullSize(pattern) : pattern
}
