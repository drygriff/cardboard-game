import { Vector3 } from 'three'
import { $, icon, toast } from './icons.js'
import { escapeText as esc } from './controls.js'
import { tag, sample, defaultBehaviour } from './motion.js'
import { compile, poseFrame } from './pattern.js'
import { interior, rig } from './assembly.js'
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
<button id="applyWords" class="primary">Bring to life ${icon('arrow')}</button>
<div id="answerResult"></div>
<button class="plain" id="testDetection">${icon('test')} Test detection</button>
</section>`
const names = {
  person: 'Person',
  dog: 'Dog',
  creature: 'Creature',
  launcher: 'Launcher',
  gun: 'Gun',
  machine: 'Machine',
  holdable: 'Holdable',
  tool: 'Tool',
  projectile: 'Projectile',
  ball: 'Ball',
  throwable: 'Throwable',
  target: 'Target',
  object: 'Object',
}
const exampleWords = ['Person', 'Fast dog', 'Bug', 'Handheld cannon', 'Tiny projectile', 'Moving fan']
const tools = { holdable: 'Grip', launcher: 'Muzzle', target: 'Aim point' }
const line = (key, txt) => `<button class="plain" data-mark="${key}">${esc(txt)}</button>`
const instructions = 'Drag to orbit · Scroll to zoom'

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
    $('#answer').oninput = () => this.changed()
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
  changed() {
    const s = this.e.d.description
    const same = s && $('#answer').value.trim() === s.text
    $('#applyWords').innerHTML = (same ? 'Detect again' : 'Bring to life') + icon('arrow')
  }
  stop() {
    this.pause()
    this.picking = null
    this.tuning = false
    this.suggestion = null
    this.role = null
    $('#guideMap').replaceChildren()
  }
  pause() {
    cancelAnimationFrame(this.raf)
    this.playing = false
    if ($('#testMotion')) $('#testMotion').innerHTML = icon('play') + ' Preview'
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
    $('#answer').value = s?.text ?? ''
    this.changed()
    this.hint()
    const result = $('#answerResult')
    if (!s) {
      result.innerHTML = `<p>Give it a name. Combine traits in one answer, like “a fast jumping dog”.</p>
        <h3>Try a description</h3><div class="wordChips">${exampleWords.map((w) => '<button class="plain" data-phrase="' + w + '">' + w + '</button>').join('')}</div>
        <p>Draw creases where limbs should bend. A person or dog can also stay rigid.</p>`
      for (const btn of result.querySelectorAll('[data-phrase]'))
        btn.onclick = () => {
          $('#answer').value = btn.dataset.phrase
          this.apply()
        }
      return
    }
    if (t && !s.traits.includes('still') && !s.declined) {
      const next = suggestCreases(d, s.kind)
      if (next !== d) this.suggestion = compile(next).hinges.slice(d.folds.length)
    }
    const labels = [...new Set(d.labels?.map((t) => t.word) ?? [])]
    const clips = (d.clips ?? [])
      .map((c, i) => ({ c, i }))
      .filter(({ c }) => c.frames.some((row) => row.some((v, i) => v != null && d.folds[i].hinge?.powered)))
    const weapon = tag(d, 'launcher')
    const hasTools = weapon || tag(d, 'holdable') || tag(d, 'target')
    const tags = [
      Object.hasOwn(names, s.kind) ? names[s.kind] : 'Object',
      ...labels.filter((w) => w !== s.kind),
      ...s.traits,
    ]
    const nJoints = d.folds.filter((f) => f.hinge?.powered).length
    const message = t
      ? nJoints
        ? nJoints + ' powered ' + (nJoints === 1 ? 'joint' : 'joints') + ' · ' + clips.length + ' clips'
        : 'Rigid creature · Can walk and jump'
      : weapon
        ? 'Press X on the table to fire.'
        : tag(d, 'swingable')
          ? 'Pick up with G and swing with F.'
          : tag(d, 'ball') || tag(d, 'throwable')
            ? 'Pick up with G and throw with F.'
            : tag(d, 'holdable')
              ? 'Pick it up with G as a creature.'
              : tag(d, 'target')
                ? 'Throwables can aim here. Adjust parts to move the aim point.'
                : tag(d, 'projectile')
                  ? 'Save to use as a payload.'
                  : nJoints
                    ? nJoints + ' powered joints'
                    : 'Ordinary cardboard'
    result.innerHTML = `
      ${
        this.suggestion
          ? `<article id="proposal"><h3>${this.suggestion.length} suggested ${this.suggestion.length === 1 ? 'crease' : 'creases'}</h3><p>The dashed lines show where it could bend.</p>
      <div class="row"><button id="suggest" class="primary">Add creases</button><button class="plain" id="decline">${d.folds.length ? 'Keep mine' : 'Keep rigid'}</button></div></article>`
          : ''
      }
      <div class="wordChips">${tags.map((w) => '<b>' + esc(w) + '</b>').join('')}</div>
      <strong>${message}</strong>
      ${t ? '<p>' + (defaultBehaviour(t, d) === 'off' ? 'AI off' : 'AI on') + ' · Change on the table or in Labels.</p>' : ''}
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
          ? `<button id="partsToggle" class="plain">${icon('settings')} Adjust parts ${icon('down')}</button>
      <article id="partEditor" hidden><p>Choose a part, then click its position on the model.</p>
      <div class="wordChips">${
        t
          ? partNames(t.profile ?? s.kind)
              .map((n) => line(n, (t.parts?.[n] ? '✓ ' : '+ ') + n))
              .join('')
          : ''
      }
      ${Object.entries(tools)
        .map(([k, v]) => (tag(d, k) ? line(k, v) : ''))
        .join('')}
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
      $('#motionChoice').value = clips.find((x) => x.c.state === 'walk')?.i ?? clips[0].i
      $('#motionChoice').onchange = () => this.play()
      $('#testMotion').onclick = () => {
        if (this.playing) {
          this.pause()
          this.render()
        } else this.play()
      }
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
    this.hint()
    this.render()
    if (on) $('#partEditor').scrollIntoView({ block: 'nearest' })
  }
  hint() {
    $('#previewHint').textContent = this.picking
      ? 'Click the ' + (tools[this.picking] ?? this.picking) + ' · Esc to cancel'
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
    const mark = { ...anchorAt(model, panel, point), manual: true }
    if (!tools[key]) {
      const t = tag(d, 'creature')
      this.apply({ parts: { ...t.parts, [key]: mark }, ammo: tag(d, 'launcher')?.ammo }, false)
      return
    }
    const sheet = key === 'launcher' && panel.piece !== tag(d, key).piece ? assignLauncher(d, panel.piece) : d
    const r = rig(sheet),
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
    this.pause()
    if (this.tuning) this.toggleParts(false)
    const { d, model, preview } = this.e
    const clip = d.clips[+$('#motionChoice').value]
    this.playing = true
    $('#testMotion').innerHTML = icon('pause') + ' Pause'
    let start
    const tick = (now) => {
      if (!this.playing) return
      start ??= now
      const time = (now - start) / 1000
      const angles = sample(clip, time, d.folds)
      try {
        const m = poseFrame(
          {
            ...d,
            folds: d.folds.map((f, i) =>
              angles[i] != null && f.hinge?.powered ? { ...f, angle: angles[i] } : f,
            ),
          },
          model,
        )
        preview.show(d, m, -1)
      } catch (error) {
        this.pause()
        toast(error.message)
        return
      }
      if (!clip.loop && time >= clip.duration) this.pause()
      else this.raf = requestAnimationFrame(tick)
    }
    this.raf = requestAnimationFrame(tick)
  }
  render() {
    const { d, model, preview } = this.e
    preview.show(d, model, -1)
    if (this.tuning && d.labels) {
      let r
      try {
        r = rig(d)
      } catch (err) {
        toast(err.message)
        return
      }
      for (const t of d.labels) {
        if (!t.point) continue
        const origin = new Vector3(...t.point).add(r.groups[partFor(r, t)].position)
        preview.marker(origin, new Vector3(0, 0, -1).applyQuaternion(direction(t)), t.word)
      }
      preview.draw()
    }
  }
  overlay(w, h) {
    const svg = $('#guideMap'),
      { preview, model, d } = this.e
    svg.replaceChildren()
    if (this.playing || (!this.suggestion && !this.tuning)) return
    const project = (v) => {
      const a = v.clone().add(preview.mesh.position).project(preview.camera)
      return [((1 + a.x) * w) / 2, ((1 - a.y) * h) / 2]
    }
    let html = ''
    for (const [i, seams] of (this.tuning ? model.hinges : this.suggestion).entries()) {
      for (const {
        line: [a, b],
      } of seams) {
        const [x, y] = project(a.clone().lerp(b, 0.5))
        const on = this.tuning && d.folds[i]?.role === $('#jointRole')?.value
        html += `<path d="M${project(a)} L${project(b)}"/>`
        if (this.tuning && !this.picking && $('#jointRole'))
          html += `<g data-pin="${i}" transform="translate(${x} ${y})"><circle r="12" fill="${on ? '#84f5d7' : '#ffbf56'}"/><text y="4">${i + 1}</text></g>`
      }
    }
    if (this.tuning) {
      const projectile = tag(d, 'launcher')?.ammoPiece
      const panel = model.pieces[projectile]?.panels[0]
      if (panel) {
        const point = worldPoint(model, { piece: projectile, anchor: interior(panel) })
        const [x, y] = project(point)
        html += `<text class="caption" x="${x}" y="${y - 20}">Projectile · Piece ${projectile + 1}</text>`
      }
      for (const [name, mark] of Object.entries(tag(d, 'creature')?.parts ?? {})) {
        const p = worldPoint(model, mark)
        if (!p) continue
        const [x, y] = project(p)
        html += `<g transform="translate(${x} ${y})"><circle r="5" fill="#a6ffe3"/><text class="caption" y="-11">${esc(name)}</text></g>`
      }
    }
    svg.innerHTML = html
  }
}
