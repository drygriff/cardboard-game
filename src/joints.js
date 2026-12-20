import { Vector3 } from 'three'
import { clamp } from './pattern.js'
import { sample } from './motion.js'
import { snapAngle } from './snapping.js'
import { $, icon } from './icons.js'
const rad = Math.PI / 180
const field = (key, name, min, max) =>
  `<label><span>${name}</span><input type="number" step="any" aria-label="Selected ${name}" data-dial="${key}" min="${min}" max="${max}"><em>°</em></label>`
export const jointUI = `<svg id="jointMap" aria-label="Joint handles"></svg>
<section class="sceneTools" hidden>
<button class="plain" id="showJoints" title="Show or hide joints">${icon('eye')} Joints</button>
<button class="plain" id="multiSelect" title="Toggle multi-select (Shift + click)">${icon('multi')} Multi</button>
<button class="plain" id="allJoints" title="Select all joints">All</button>
<button class="plain" id="oneJoint" title="Keep only the active joint">Solo</button></section>
<section id="dial" hidden><strong></strong>
${field('min', 'Min', -180, 179)}${field('angle', 'Angle', -180, 180)}${field('max', 'Max', -179, 180)}
<button id="enableJoint" class="plain">${icon('joint')} Hinge</button><button id="powerJoint" class="plain">${icon('powered')} Power</button></section>`

function checked(e, key) {
  return [...e.joints].every((i) => (key === 'enabled' ? e.d.folds[i].hinge : e.d.folds[i].hinge?.powered))
}
export function toggleSelection(e, key, on = !checked(e, key)) {
  const folds = e.d.folds.map((f, i) => {
    if (!e.joints.has(i)) return f
    const hinge = f.hinge ?? { min: Math.min(f.angle, -90), max: Math.max(90, f.angle), powered: false }
    return {
      ...f,
      autoJoint: undefined,
      hinge: key === 'enabled' ? (on ? hinge : null) : { ...hinge, powered: on },
    }
  })
  if (!e.commit({ ...e.d, folds })) e.refresh()
}
export function wireScene(e) {
  $('#showJoints').onclick = () => {
    e.showJoints = !e.showJoints
    e.render()
  }
  $('#multiSelect').onclick = () => {
    e.multi = !e.multi
    e.render()
  }
  $('#allJoints').onclick = () => {
    e.joints = new Set(e.available())
    e.chooseJoint(e.active, false, true)
  }
  $('#oneJoint').onclick = () => e.chooseJoint(e.active)
  $('#enableJoint').onclick = () => toggleSelection(e, 'enabled')
  $('#powerJoint').onclick = () => toggleSelection(e, 'powered')
  for (const input of document.querySelectorAll('[data-dial]')) {
    input.oninput = () => {
      if (!Number.isFinite(input.valueAsNumber)) return
      if (input.dataset.dial === 'angle') e.changeAngle(e.active, +input.value, false)
      else changeLimit(e, input.dataset.dial, +input.value)
    }
    input.onchange = input.onblur = () => {
      e.endAdjust()
      if (e.d.folds[e.active]) input.value = +jointValue(e, input.dataset.dial).toFixed(2)
    }
  }
  $('#jointMap').oncontextmenu = (ev) => ev.preventDefault()
  $('#jointMap').onwheel = (ev) => e.preview.el.onwheel(ev)
  $('#jointMap').onpointerdown = (event) => {
    if (event.button === 2) return e.preview.begin(event)
    if (document.activeElement.matches('input')) document.activeElement.blur()
    const target = event.target.closest('[data-joint]')
    if (!target || event.button !== 0) return
    event.preventDefault()
    const i = +target.dataset.joint
    const add = e.multi || event.shiftKey || event.metaKey || event.ctrlKey
    const key = target.dataset.handle
    if (!key && add) {
      e.chooseJoint(i, true)
      return
    }
    e.chooseJoint(i, false, !!key || e.joints.has(i))
    e.preview.el.setPointerCapture(event.pointerId)
    e.preview.gesture = {
      mode: 'handle',
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      key: key || 'angle',
      i,
      start: jointValue(e, key || 'angle'),
      arc: key ? e.preview.arc : null,
    }
  }
}
function jointValue(e, key) {
  if (key === 'angle') return e.animating ? e.animator.value(e.active) : e.d.folds[e.active].angle
  return e.d.folds[e.active]?.hinge?.[key] ?? 0
}
export function changeLimit(e, key, v) {
  const d = e.adjusting ?? e.d
  const folds = d.folds.map((f, i) => {
    if (!e.joints.has(i) || !f.hinge) return f
    const h = { ...f.hinge }
    h[key] = key === 'min' ? clamp(v, -180, h.max - 1) : clamp(v, h.min + 1, 180)
    return { ...f, autoJoint: undefined, hinge: h, angle: clamp(f.angle, h.min, h.max) }
  })
  e.adjust({ ...e.d, folds })
}
export function changeAngle(e, i, value, snap) {
  const d = e.adjusting ?? e.d
  const c = e.animating ? d.clips?.[e.animator.index] : null
  if (e.animating && !c) return
  const pose = c ? sample(c, e.animator.time, d.folds) : null
  const angle = (j) => pose?.[j] ?? d.folds[j].angle
  const delta = snapAngle(value, snap && e.foldSnap) - angle(i)
  const targets = new Map()
  for (const j of e.joints.has(i) ? e.joints : [i]) {
    const h = d.folds[j].hinge
    targets.set(j, clamp(angle(j) + delta, h?.min ?? -180, h?.max ?? 180))
  }
  if (c) e.animator.setAngles([...targets])
  else
    e.adjust({ ...d, folds: d.folds.map((f, j) => (targets.has(j) ? { ...f, angle: targets.get(j) } : f)) })
}
export function dragHandle(e, g, ev) {
  const dx = ev.clientX - g.x,
    dy = ev.clientY - g.y
  if (!g.started && Math.hypot(dx, dy) < 3) return
  g.started = true
  let v = g.start + dx - dy
  if (g.arc) {
    const origin = g.arc(g.start)
    let best = Infinity
    for (let i = -180; i <= 180; i++) {
      const p = g.arc(i)
      const score =
        Math.hypot(origin.x + dx - p.x, origin.y + dy - p.y) + 0.05 * Math.abs(i - (g.previous ?? g.start))
      if (score < best) {
        best = score
        v = i
      }
    }
    g.previous = v
  }
  if (g.key === 'angle') e.changeAngle(g.i, v, true)
  else changeLimit(e, g.key, snapAngle(Math.round(v), e.foldSnap))
}
export function drawJoints(preview, w, h) {
  const e = preview.editor,
    svg = $('#jointMap')
  const enabled =
    e.folded &&
    !e.labelling &&
    !e.describing &&
    !e.arranging &&
    (!e.animating || !!e.animator.clip) &&
    e.available().length > 0
  const show = enabled && e.showJoints && !e.animator.playing
  svg.replaceChildren()
  $('.sceneTools').hidden = !enabled
  $('#dial').hidden = !show || !e.joints.size
  if (!enabled) return
  $('#oneJoint').disabled = e.joints.size < 2
  for (const [id, on] of [
    ['showJoints', e.showJoints],
    ['multiSelect', e.multi],
  ]) {
    $('#' + id).classList.toggle('active', on)
    $('#' + id).setAttribute('aria-pressed', on)
  }
  if (!show) return
  const f = e.d.folds[e.active]
  $('#dial strong').textContent = e.joints.size > 1 ? e.joints.size + ' selected' : 'Fold ' + (e.active + 1)
  for (const [id, key] of [
    ['enableJoint', 'enabled'],
    ['powerJoint', 'powered'],
  ]) {
    const el = $('#' + id),
      on = checked(e, key)
    el.hidden = e.animating
    el.classList.toggle('active', on)
    el.setAttribute('aria-pressed', on)
  }
  for (const input of document.querySelectorAll('[data-dial]')) {
    const k = input.dataset.dial
    input.parentElement.hidden = k !== 'angle' && !f.hinge
    if (input !== document.activeElement) input.value = +jointValue(e, k).toFixed(2)
  }
  const offset = preview.mesh.position.clone()
  const project = (v) => {
    const a = v.clone().add(offset).project(preview.camera)
    return { x: ((1 + a.x) * w) / 2, y: ((1 - a.y) * h) / 2 }
  }
  const path = (points) =>
    points.map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(2) + ' ' + p.y.toFixed(2)).join(' ')
  let lines = '',
    dots = '',
    range = ''
  preview.arc = null
  for (const i of e.available()) {
    const group = preview.model.hinges[i]
    if (!group?.length) continue
    const chosen = e.joints.has(i),
      active = chosen && i === e.active
    const tone = active ? 'lead' : chosen ? 'selected' : ''
    for (const { line } of group)
      lines += `<path class="seam ${tone}" data-joint="${i}" d="${path(line.map(project))}"/>`
    const {
      line: [a, b],
      p,
      q,
    } = group[0]
    const center = a.clone().lerp(b, 0.5)
    const pos = project(center)
    dots += `<g class="pin ${tone}" data-joint="${i}" transform="translate(${pos.x} ${pos.y})"><title>Fold ${i + 1} · Shift-click to add · Drag to bend</title><circle r="${active ? 13 : 11}"/><text y="4">${i + 1}</text></g>`
    if (!active || !f.hinge) continue
    const child = p.parent?.i === i ? p : q
    if (child.parent?.i !== i) continue
    const axis = b.clone().sub(a).normalize().multiplyScalar(-child.parent.side)
    const radial = child.normal.clone().cross(axis).normalize()
    const angle = jointValue(e, 'angle')
    const radius = clamp(Math.min(w, h) * (h < 380 ? 0.14 : 0.18), 36, 100)
    const depth = -center.clone().add(offset).applyMatrix4(preview.camera.matrixWorldInverse).z
    radial.multiplyScalar((2 * radius * depth * Math.tan((preview.camera.fov * rad) / 2)) / h)
    // Project the physical arc about the crease. Edge-on views get a
    // screen-facing dial so both stops remain reachable.
    const physical = (v) =>
      project(
        radial
          .clone()
          .applyAxisAngle(axis, (v - angle) * rad)
          .add(center),
      )
    const flat = (v) => ({ x: pos.x + radius * Math.sin(v * rad), y: pos.y - radius * Math.cos(v * rad) })
    const facing = Math.abs(axis.dot(preview.camera.getWorldDirection(new Vector3())))
    const arc = (preview.arc = facing < 0.33 ? flat : physical)
    const { min, max } = f.hinge
    const pts = Array.from({ length: 73 }, (_, k) => arc(min + ((max - min) * k) / 72))
    range = `<path class="sweep" d="${path([pos, ...pts])} Z"/><path class="travel" d="${path(pts)}"/><path class="spoke" d="${path([pos, arc(angle)])}"/>`
    for (const [key, v] of [
      ['angle', angle],
      ['min', min],
      ['max', max],
    ]) {
      const t = arc(v),
        shift = key === 'min' ? -15 : 15
      const x = clamp(t.x, 25, w - 25),
        y = clamp(t.y + (key === 'angle' ? 0 : shift), 16, h - 16)
      range += `<g class="grip ${key}" data-joint="${i}" data-handle="${key}"><title>Drag ${key} · ${+v.toFixed(1)}°</title>
      <line x1="${t.x}" y1="${t.y}" x2="${x}" y2="${y}"/>
      <circle cx="${t.x}" cy="${t.y}" r="${key === 'angle' ? 8 : 4}"/>
      ${key === 'angle' ? '' : `<rect x="${x - 24}" y="${y - 10}" width="48" height="20" rx="8"/><text x="${x}" y="${y + 4}">${Math.round(v)}°</text>`}</g>`
    }
  }
  svg.innerHTML = lines + dots + range
}
