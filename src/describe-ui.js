import { Vector3 } from 'three'
import { $, icon, toast } from './icons.js'
import { escapeText as esc } from './controls.js'
import { ideas, matches } from './ideas.js'
import { tag, labels, aiModes, pigments, defaultBehaviour } from './labels.js'
import { labelMark } from './labels-ui.js'
import { compile } from './pattern.js'
import { interior } from './assembly.js'
import { partFor, direction } from './creatures.js'
import { assignLauncher, describe } from './describe.js'
import { payloadButton, choosePayload } from './payload-ui.js'
import { loads, setPayload } from './payload.js'
import { predictions, detectionReport, summary } from './detection.js'
import { download } from './files.js'
import { partNames, roleNames } from './anatomy.js'
import { anchorAt, worldPoint, pointLabel, suggestCreases } from './features.js'

export const describeUI = `<section id="description" hidden>
<label for="answer">What is it?</label>
<input type="text" id="answer" maxlength="120" autocomplete="off" placeholder="A fast dog…">
<div id="wordHints" class="wordChips" hidden></div>
<button id="applyWords" class="primary">Bring to life ${icon('arrow')}</button>
<div id="answerResult"></div>
<details id="wordBook">
<summary>${icon('library')} Idea book ${icon('down')}</summary>
<div>
  <select aria-label="Browse ideas" id="ideaGroup" class="propsSelect">${Object.keys(ideas)
    .map((k) => '<option>' + esc(k) + '</option>')
    .join('')}</select>
  <div id="phrases" class="wordChips"></div>
  <strong>Add a detail</strong>
  <div class="wordChips">${['fast', 'tiny', 'huge', 'friendly', 'shy', 'waving', 'dancing', 'glowing', 'bouncy', 'flying'].map((word) => '<button class="plain" data-add="' + word + '">' + icon('plus') + word + '</button>').join('')}</div>
  <div id="paintWords">${Object.entries(pigments)
    .map(
      ([name, c]) =>
        `<button class="plain" data-add="${name}" style="background:${c}" title="${name}" aria-label="Add ${name}"></button>`,
    )
    .join('')}</div>
  <p>Try a phrase, then add details. Colour goes under your ink. Undo brings back the previous version.</p>
</div>
</details>
<button class="plain" id="testDetection">${icon('test')} Test detection</button>
</section>`
const tools = Object.keys(labels).filter((word) => word !== 'creature' && labels[word].pointName)
function resultChips(d, s) {
  const attached = [...new Set(d.labels?.map((t) => t.word))]
  const kind = attached.includes(s.kind) ? '' : '<b>' + esc(s.kind) + '</b>'
  const links = attached.map(
    (word) =>
      `<button class="plain labelLink" data-cmd="labels" data-label="${word}" aria-label="Edit ${word} label">${labelMark(word)}${word}${icon('edit')}</button>`,
  )
  return kind + links.join('') + s.traits.map((v) => '<b>' + esc(v) + '</b>').join('')
}
function resultMessage(d, joints, clips) {
  const powered = joints + ' powered ' + (joints === 1 ? 'joint' : 'joints')
  const specific = [
    'flying',
    'drivable',
    'portal',
    'spring',
    'magnet',
    'repulsor',
    'wind',
    'returning',
    'explosive',
    'musical',
  ].find((w) => tag(d, w))
  if (specific) return labels[specific].hint
  if (tag(d, 'creature'))
    return joints
      ? powered + ' · ' + clips + (clips === 1 ? ' clip' : ' clips')
      : 'Rigid creature · Can walk and jump'
  const word = ['launcher', 'swingable', 'ball', 'throwable', 'holdable', 'target', 'projectile'].find((w) =>
    tag(d, w),
  )
  return word
    ? labels[word].hint
    : joints
      ? powered
      : (labels[d.labels?.[0]?.word]?.hint ?? 'Ordinary cardboard')
}
const line = (key, txt) => `<button class="plain" data-mark="${key}">${esc(txt)}</button>`
const instructions = 'Drag to orbit · Scroll to zoom'

// Keep names close to their marks as the model turns. Measure the whole
// set before positioning any text, so each orbit needs only one layout.
function placeCaptions(svg, marks, occupied, w, h) {
  const captions = [...svg.querySelectorAll('.caption')]
  const widths = captions.map((el) => el.getComputedTextLength() / 2 + 4)
  captions.forEach((el, i) => {
    const mark = marks[i]
    const half = widths[i]
    const x = Math.max(half, Math.min(w - half, mark.x))
    for (const dy of [-18, 18, -38, 38]) {
      const y = mark.y + dy
      if (y < 10 || y > h - 10) continue
      if (occupied.some((b) => Math.abs(x - b.x) < half + b.half && Math.abs(y - b.y) < 10 + b.height))
        continue
      occupied.push({ x, y, half, height: 10 })
      el.setAttribute('x', x)
      el.setAttribute('y', y + 5)
      return
    }
    // A crowded view still has selectable pins and the full parts list.
    el.remove()
  })
}

export class Description {
  constructor(e) {
    this.e = e
    this.trials = new WeakMap()
    $('#testDetection').onclick = () => this.report()
    $('#closeReport').onclick = () => $('#detectionReport').close()
    $('#answer').onkeydown = (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault()
        ev.stopPropagation()
        this.apply()
      }
    }
    $('#answer').oninput = () => this.changed(true)
    $('#ideaGroup').onchange = () => this.showIdeas()
    this.showIdeas()
    $('#wordBook').onclick = (ev) => {
      const button = ev.target.closest('button')
      if (!button) return
      const input = $('#answer')
      const { phrase, add } = button.dataset
      if (phrase) input.value = phrase
      else {
        const words = input.value.trim().split(/\s+/).filter(Boolean)
        const keep = words.filter(
          (w) => w.toLowerCase() !== add && (!pigments[add] || !Object.hasOwn(pigments, w.toLowerCase())),
        )
        const text = [add, ...keep].join(' ')
        if (text.length > input.maxLength) return toast('Shorten the description first.')
        input.value = text
        if (!keep.length) {
          this.changed()
          input.focus()
          return
        }
      }
      if (this.apply()) $('.properties').scrollTop = 0
    }
    $('#applyWords').onclick = () => this.apply()
    $('#guideMap').onpointerdown = (ev) => {
      const target = ev.target.closest('[data-pin]')
      if (!target) return
      ev.preventDefault()
      this.setRole(+target.dataset.pin)
    }
  }
  report() {
    const current = this.e.d
    const answer = $('#answer').value.trim()
    if (!answer) {
      toast('Type what it is to test detection.')
      $('#answer').focus()
      return
    }
    this.pause()
    this.render()
    const trial = answer === current.description?.text && this.trials.get(current.description)
    const input = trial?.input ?? current
    const payload = tag(input, 'launcher')?.ammo
    const saved = trial ? (payload ? [payload] : []) : this.e.saved()
    const result = predictions(input, answer, saved, trial?.automatic)
    const source = trial
      ? 'From the start of this detection, before your corrections.'
      : 'A fresh test on the current sheet. No changes applied.'
    $('#trialSummary').textContent = [
      '“' + answer + '” · ' + source,
      summary(result.automatic),
      result.suggestions.length + ' suggested crease' + (result.suggestions.length === 1 ? '' : 's'),
      result.accepted && 'If accepted\n' + summary(result.accepted),
      result.error,
    ]
      .filter(Boolean)
      .join('\n\n')
    const notes = $('#trialNotes')
    notes.value = trial?.notes ?? ''
    notes.oninput = () => {
      if (trial) trial.notes = notes.value
    }
    $('#exportReport').onclick = () => {
      download(current.name + ' detection', detectionReport(input, answer, result, current, notes.value))
      $('#detectionReport').close()
    }
    $('#detectionReport').showModal()
  }
  showIdeas() {
    $('#phrases').innerHTML = ideas[$('#ideaGroup').value]
      .map((w) => '<button class="plain" data-phrase="' + esc(w) + '">' + esc(w) + '</button>')
      .join('')
  }
  changed(typing = false) {
    const input = $('#answer')
    const list = $('#wordHints')
    list.replaceChildren()
    if (typing) {
      const tail = input.value.match(/(?:^|\s)([a-z0-9]{2,})$/i)?.[1]
      if (tail) {
        const prefix = input.value.slice(0, -tail.length)
        const options = matches(tail, 5)
          .filter(
            (name) =>
              name.startsWith(tail.toLowerCase()) &&
              name !== tail.toLowerCase() &&
              prefix.length + name.length <= input.maxLength,
          )
          .slice(0, 3)
        for (const name of options) {
          const btn = document.createElement('button')
          btn.className = 'plain'
          btn.textContent = name
          btn.onclick = () => {
            input.value = prefix + name
            this.changed()
            input.focus()
          }
          list.append(btn)
        }
      }
    }
    list.hidden = !list.childElementCount
    const s = this.e.d.description
    const same = s && $('#answer').value.trim() === s.text
    $('#applyWords').innerHTML = (same ? 'Detect again' : 'Bring to life') + icon('arrow')
  }
  stop() {
    this.previewing = false
    this.picking = null
    this.tuning = false
    this.suggestion = null
    this.role = null
    $('#guideMap').replaceChildren()
  }
  pause() {
    this.e.animator.stop()
    this.previewing = false
  }
  cancel() {
    if (this.picking) {
      this.picking = null
      this.hint()
      this.render()
      return true
    }
    if (this.tuning) {
      this.toggleParts(false)
      return true
    }
    return false
  }
  flush() {
    const text = $('#answer').value.trim()
    return !text || text === this.e.d.description?.text || this.apply({}, false)
  }
  apply(opts = {}, play = true) {
    try {
      const e = this.e
      const input = e.d
      const next = describe(input, $('#answer').value, e.saved(), opts)
      const correcting = (opts.parts || opts.suggest) && next.description.text === input.description?.text
      const trial = correcting && this.trials.get(input.description)
      // A reopened save has no recorded run. Recompute its predictions
      // from the pre-edit sheet, keeping the manual fix out of the baseline.
      this.trials.set(next.description, trial || { input, automatic: correcting ? undefined : next })
      this.pause()
      this.picking = null
      if (!opts.parts && !opts.suggest) {
        this.tuning = false
        this.role = null
      }
      if (next.stand !== e.d.stand) {
        e.preview.reset()
        if (next.stand) e.preview.pitch = 0.22
      }
      if (!e.commit(next)) return false
      $('#answer').blur()
      if (play && !this.tuning && !this.suggestion && $('#testMotion')) this.play()
      return true
    } catch (err) {
      toast(err.message)
      return false
    }
  }
  refresh() {
    this.pause()
    this.picking = null
    const { d } = this.e,
      s = d.description,
      t = tag(d, 'creature')
    this.suggestion = null
    const hasTools = tools.some((w) => tag(d, w))
    if (!s || (!t && !hasTools) || this.profile !== t?.profile) {
      this.tuning = false
      this.role = null
    }
    this.profile = t?.profile
    $('#answer').value = s?.text ?? ''
    this.changed()
    this.hint()
    const result = $('#answerResult')
    $('#wordBook').open = !s
    if (!s) {
      result.innerHTML =
        '<p>Give it a name or combine words like “a fast jumping dog”. Draw creases where limbs should bend, or keep it rigid.</p>'
      return
    }
    if (t && !s.traits.includes('still') && !s.declined) {
      const next = suggestCreases(d, s.kind)
      if (next !== d) this.suggestion = compile(next).hinges.slice(d.folds.length)
    }
    const clips = (d.clips ?? [])
      .map((c, i) => ({ c, i }))
      .filter(({ c }) => c.frames.some((row) => row.some((v, i) => v != null && d.folds[i].hinge?.powered)))
    const weapon = tag(d, 'launcher')
    const mode = t && defaultBehaviour(t, d)
    const nJoints = d.folds.filter((f) => f.hinge?.powered).length
    const message = resultMessage(d, nJoints, clips.length)
    result.innerHTML = `
      ${
        this.suggestion
          ? `<article id="proposal"><h3>${this.suggestion.length} suggested ${this.suggestion.length === 1 ? 'crease' : 'creases'}</h3><p>The dashed lines show where it could bend.</p>
      <div class="row"><button id="suggest" class="primary">Add creases</button><button class="plain" id="decline">${d.folds.length ? 'Keep mine' : 'Keep rigid'}</button></div></article>`
          : ''
      }
      <div class="wordChips">${resultChips(d, s)}</div>
      <strong>${message}</strong>
      ${t ? '<p>' + (mode === 'off' ? 'AI off' : 'AI on · ' + aiModes[mode]) + ' · Select Creature to change the default.</p>' : ''}
      ${
        clips.length
          ? `<div class="row"><select id="motionChoice" class="propsSelect" aria-label="Preview animation">${clips.map(({ c, i }) => `<option value="${i}">${esc(c.name)}</option>`).join('')}</select>
      <button id="testMotion">${icon('play')} Preview</button></div>`
          : ''
      }
      ${weapon && d.paper.length > 1 ? `<label>Launcher<select class="propsSelect" id="launcherPiece">${d.paper.map((_, i) => `<option value="${i}" ${weapon.piece === i ? 'selected' : ''}>Piece ${i + 1}</option>`).join('')}</select></label>` : ''}
      ${weapon ? payloadButton(this.e, weapon) : ''}
      ${s.unknown.length ? `<p>Kept in the name only · ${esc(s.unknown.join(', '))}</p>` : ''}
      ${weapon?.ammoPiece != null ? '<p>Each shot makes a copy of the payload. Edit both pieces in Cut.</p>' : d.paper.length > this.e.model.links.length + 1 ? '<p>Loose pieces move separately. Use Arrange & glue in Fold to attach them.</p>' : ''}
      ${s.skipped ? '<p>Some creases are locked or exceed the hinge limit. Check them in Fold.</p>' : ''}
      ${t && !nJoints && !this.suggestion && !s.traits.includes('still') ? '<p>Keep it rigid or draw creases where the limbs should bend. Use Adjust parts to assign joints.</p><button class="plain" data-cmd="another">Draw creases</button>' : ''}
      ${
        t || hasTools
          ? `<button id="partsToggle" class="plain" aria-controls="partEditor" aria-expanded="${!!this.tuning}">${icon('settings')} Adjust parts ${icon('down')}</button>
      <article id="partEditor" hidden><p>Choose a part, then click its position on the model.</p>
      <div class="wordChips">${
        t
          ? partNames(t.profile ?? s.kind)
              .map((n) => line(n, (t.parts?.[n] ? '✓ ' : '+ ') + n))
              .join('')
          : ''
      }
      ${tools.map((k) => (tag(d, k) ? line(k, labels[k].pointName) : '')).join('')}
      ${weapon && loads(d, weapon.piece, this.e.model).length ? line('projectile', 'Projectile') : ''}</div>
      ${
        t && d.folds.length
          ? `<h3>Joint roles</h3><p>Choose a role, then click one or more numbered creases. Fixed excludes a crease from automatic movement.</p>
      <select id="jointRole" class="propsSelect" aria-label="Joint role">${roleNames(t.profile ?? s.kind)
        .map((n) => `<option>${esc(n)}</option>`)
        .join('')}</select>
      <div class="wordChips">${d.folds.map((f, i) => `<button class="plain" data-assign="${i}">${i + 1} · ${esc(f.manualRole ?? f.role ?? 'unassigned')}</button>`).join('')}</div>`
          : ''
      }</article>`
          : ''
      }
      <nav id="fineTune"><button class="plain" data-cmd="animate">${icon('animate')} Animate</button><button class="plain" data-cmd="labels">${icon('tags')} Labels</button></nav>`
    if ($('#suggest')) {
      $('#suggest').onclick = () => this.apply({ suggest: true, ammo: weapon?.ammo })
      $('#decline').onclick = () => {
        const description = { ...s, declined: true }
        if (this.trials.has(s)) this.trials.set(description, this.trials.get(s))
        this.e.commit({ ...d, description })
      }
    }
    if ($('#testMotion')) {
      const a = this.e.animator
      const selected = this.lastAnswer === s && clips.find(({ i }) => i === a.index)
      const preferred = tag(d, 'flying')
        ? 'fly'
        : s.traits.some((t) => ['waving', 'happy', 'dancing'].includes(t))
          ? 'idle'
          : 'walk'
      if (!selected) a.select(clips.find(({ c }) => c.state === preferred)?.i ?? clips[0].i)
      this.lastAnswer = s
      $('#motionChoice').value = a.index
      $('#motionChoice').onchange = (ev) => {
        a.select(+ev.target.value)
        this.play()
      }
      $('#testMotion').onclick = () => this.play()
      a.playButtons()
    }
    if (weapon) result.querySelector('[data-ammo]').onclick = () => choosePayload(this.e, weapon)
    if ($('#launcherPiece'))
      $('#launcherPiece').onchange = (ev) => {
        try {
          this.e.commit(assignLauncher(d, +ev.target.value))
        } catch (error) {
          toast(error.message)
        }
      }
    if ($('#partsToggle')) {
      $('#partsToggle').onclick = () => this.toggleParts(!this.tuning)
      $('#partEditor').hidden = !this.tuning
      $('#partsToggle').classList.toggle('active', !!this.tuning)
      for (const btn of result.querySelectorAll('[data-mark]'))
        btn.onclick = () => {
          this.picking = this.picking === btn.dataset.mark ? null : btn.dataset.mark
          this.hint()
          this.render()
        }
      for (const btn of result.querySelectorAll('[data-assign]'))
        btn.onclick = () => this.setRole(+btn.dataset.assign)
      if ($('#jointRole')) {
        if (this.role) $('#jointRole').value = this.role
        $('#jointRole').onchange = () => {
          this.role = $('#jointRole').value
          this.picking = null
          this.hint()
          this.render()
        }
      }
    }
  }
  toggleParts(on) {
    this.pause()
    this.tuning = on
    this.picking = null
    $('#partEditor').hidden = !on
    $('#partsToggle').classList.toggle('active', on)
    $('#partsToggle').setAttribute('aria-expanded', on)
    this.hint()
    this.render()
    if (on) $('#partEditor').scrollIntoView({ block: 'nearest' })
  }
  hint() {
    $('#previewHint').textContent = this.picking
      ? 'Click the ' + (labels[this.picking]?.pointName ?? this.picking) + ' · Esc to cancel'
      : instructions
    for (const btn of document.querySelectorAll('[data-mark]'))
      btn.classList.toggle('active', btn.dataset.mark === this.picking)
  }
  setRole(i) {
    const role = $('#jointRole')?.value
    if (!role) return
    this.role = role
    const t = tag(this.e.d, 'creature')
    this.apply({ parts: t.parts ?? {}, roles: { [i]: role }, ammo: tag(this.e.d, 'launcher')?.ammo }, false)
    if (!this.e.d.folds[i].role && role !== 'fixed')
      toast('This crease is locked, disconnected or the design is static.')
  }
  pick({ panel, point }) {
    const { d, model } = this.e,
      key = this.picking
    if (key === 'projectile') {
      const weapon = tag(d, 'launcher')
      if (!loads(d, weapon.piece, model).some((ids) => ids.has(panel.piece)))
        return toast('Choose a separate piece for the projectile.')
      return this.e.commit(setPayload(d, weapon, { ammo: null, ammoPiece: panel.piece }))
    }
    if (!tools.includes(key)) {
      const mark = { ...anchorAt(model, panel, point), manual: true }
      const t = tag(d, 'creature')
      this.apply({ parts: { ...t.parts, [key]: mark }, ammo: tag(d, 'launcher')?.ammo }, false)
      return
    }
    const sheet = key === 'launcher' && panel.piece !== tag(d, key).piece ? assignLauncher(d, panel.piece) : d
    const r = this.e.preview.labelRig(),
      label = tag(sheet, key)
    const dir = new Vector3(0, 0, -1).applyQuaternion(direction(label))
    if (key === 'launcher') {
      const grip = tag(sheet, 'holdable')
      const origin = grip
        ? new Vector3(...grip.point).add(r.groups[partFor(r, grip)].position)
        : r.groups[partFor(r, label)].position
      const delta = point.clone().sub(origin)
      if (Math.hypot(delta.x, delta.z) > 0.02) dir.set(delta.x, 0, delta.z).normalize()
    }
    const loc = pointLabel({ m: model }, r, { p: panel, v: point }, dir, key === 'launcher' ? 0.14 : 0)
    this.e.commit({
      ...sheet,
      labels: sheet.labels.map((t) => {
        if (t === label) return { ...t, ...loc, generated: false }
        if (key === 'launcher' && t.word === 'holdable' && t.generated)
          return { ...t, yaw: loc.yaw, pitch: loc.pitch }
        return t
      }),
    })
  }
  play() {
    if (this.tuning) this.toggleParts(false)
    this.previewing = true
    this.e.animator.play()
  }
  render() {
    if (this.suggestion && !this.e.animator.playing) this.previewing = false
    if (this.previewing) return this.e.animator.preview()
    const { d, model, preview } = this.e
    preview.show(d, model, -1, this.tuning)
  }
  overlay({ w, h, project, path }) {
    const svg = $('#guideMap'),
      { model, d } = this.e
    svg.replaceChildren()
    if (this.previewing || (!this.suggestion && !this.tuning)) return
    const occupied = []
    const marks = []
    const role = this.tuning && !this.picking && $('#jointRole')?.value
    let html = ''
    for (const [i, seams] of (this.tuning ? model.hinges : this.suggestion).entries()) {
      for (const { line } of seams) {
        html += `<path d="${path(line.map(project))}"/>`
        if (role) {
          const { x, y } = project(line[0].clone().lerp(line[1], 0.5))
          occupied.push({ x, y, half: 13, height: 13 })
          const on = d.folds[i]?.role === role
          html += `<g data-pin="${i}" transform="translate(${x} ${y})"><circle r="12" fill="${on ? '#84f5d7' : '#ffbf56'}"/><text y="4">${i + 1}</text></g>`
        }
      }
    }
    if (this.tuning) {
      const projectile = tag(d, 'launcher')?.ammoPiece
      const panel = model.pieces[projectile]?.panels[0]
      if (panel) {
        const point = worldPoint(model, { piece: projectile, anchor: interior(panel) })
        marks.push(project(point))
        html += `<text class="caption">Projectile · Piece ${projectile + 1}</text>`
      }
      for (const [name, mark] of Object.entries(tag(d, 'creature')?.parts ?? {})) {
        const p = worldPoint(model, mark)
        if (!p) continue
        const { x, y } = project(p)
        marks.push({ x, y })
        occupied.push({ x, y, half: 6, height: 6 })
        html += `<circle cx="${x}" cy="${y}" r="5" fill="#a6ffe3"/><text class="caption">${esc(name)}</text>`
      }
    }
    svg.innerHTML = html
    if (marks.length) placeCaptions(svg, marks, occupied, w, h)
  }
}
