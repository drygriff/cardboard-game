import { interpret } from './vocabulary.js'
import { Vector3 } from 'three'
import { direction, partFor } from './creatures.js'
import { rig, interior } from './assembly.js'
import { clamp, poseFrame } from './pattern.js'
import { wordFor, labels, tag, sample, states, defaultBehaviour, enabledBehaviour } from './motion.js'
import { atTime, fraction, timesOf, insertKey, deleteKeys } from './keyframes.js'
import { Timeline } from './timeline.js'
import { escapeText as esc } from './controls.js'
import { $, icon, toast } from './icons.js'
import { payloadButton, choosePayload } from './payload-ui.js'
import { defaultPayload, markProjectile, setPayload } from './payload.js'

const triggers = ['Default', 'Manual', 'Idle', 'Walking', 'Jumping', 'Falling', 'Swing']
const selected = (on) => (on ? ' selected' : '')
const option = (i, label, on) => `<option value="${i}"${selected(on)}>${esc(label)}</option>`
const pointName = { creature: 'Viewpoint', holdable: 'Grip', launcher: 'Muzzle', target: 'Aim point' }
const numeric = (key, label, value, min, max, step = 0.05) =>
  `<label>${label}<input type="number" data-field="${key}" aria-label="${label}" value="${value}" min="${min}" max="${max}" step="any" data-step="${step}"></label>`
const panel = () => $('#motion')
export class Animator {
  constructor(e) {
    this.e = e
    this.timeline = new Timeline(this)
    this.reset()
  }
  reset() {
    this.stop()
    this.open = null
    this.index = this.time = 0
    this.timeline.zoom = 1
    this.timeline.whole = false
    this.picking = null
  }
  stop() {
    cancelAnimationFrame(this.raf)
    if (this.playing) $('#playClip').innerHTML = icon('play')
    this.playing = false
    $('#playClip').title = 'Play preview (Space)'
    $('#playClip').setAttribute('aria-label', 'Play preview')
    $('#playClip').setAttribute('aria-pressed', 'false')
  }
  get clip() {
    return this.e.d.clips?.[this.index]
  }
  get channels() {
    return this.e.d.folds.flatMap((f, i) => (f.hinge?.powered ? [i] : []))
  }
  value(i) {
    return this.pose?.[i] ?? this.e.d.folds[i].angle
  }
  saveClip(c, adjust = false) {
    const e = this.e
    c = { ...c, generated: undefined, autoIdle: undefined }
    const clips = e.d.clips.map((v, i) => (i === this.index ? c : v))
    if (adjust) e.adjust({ ...e.d, clips })
    else e.commit({ ...e.d, clips })
  }
  newClip(copy = false) {
    const d = this.e.d
    const clips = d.clips ?? []
    if (clips.length >= 32) return toast('Use up to 32 animations.')
    const start = d.folds.map((f) => (f.hinge?.powered ? f.angle : null))
    const end = d.folds.map((f, i) =>
      start[i] == null ? null : f.angle < (f.hinge.min + f.hinge.max) / 2 ? f.hinge.max : f.hinge.min,
    )
    const c = copy
      ? {
          ...structuredClone(this.clip),
          generated: undefined,
          autoIdle: undefined,
          name: this.clip.name.slice(0, 30) + ' copy',
          state: 'manual',
        }
      : {
          name: 'Animation ' + (clips.length + 1),
          state: clips.length ? 'manual' : 'default',
          duration: 2,
          loop: true,
          frames: [start, end],
          times: [0, 0.5],
        }
    this.timeline.whole = false
    this.index = clips.length
    this.time = 0
    this.e.commit({ ...d, clips: [...clips, c] })
  }
  setAngles(values, adjust = true) {
    this.stop()
    const c = this.clip
    if (!c) return
    try {
      const t = fraction(c, this.time)
      const n = atTime(timesOf(c), t)
      const result = insertKey(c, t, values)
      this.timeline.whole = false
      this.saveClip(result, adjust)
      if (adjust && (n < 0 || values.some(([i]) => c.frames[n][i] == null))) this.timeline.build()
    } catch (err) {
      toast(err.message)
    }
  }
  refresh() {
    this.stop()
    this.picking = null
    const e = this.e,
      d = e.d
    if (e.labelling) {
      panel().innerHTML = `<section class="tags"><h3>Labels</h3>
      <div class="row"><input id="word" list="words" maxlength="36" placeholder="Creature, tool…" aria-label="Label">
      <datalist id="words">${Object.entries(labels)
        .map(([word, v]) => `<option value="${word}">${v.aliases.join(', ')}</option>`)
        .join('')}</datalist>
      <button id="addLabel">Add</button></div>
      <div id="quickTags">${Object.keys(labels)
        .map((word) => `<button class="plain" data-word="${word}">+ ${word}</button>`)
        .join('')}</div>
      ${!d.labels?.length ? '<p>Inhabit a Creature, set a grip on a Holdable, or use a Launcher to fire a saved design.</p>' : ''}
      ${(d.labels ?? []).map((t, i) => this.labelHTML(t, i)).join('')}</section>`
      this.wireLabels()
      for (const btn of panel().querySelectorAll('[data-word]'))
        btn.onclick = () => {
          $('#word').value = btn.dataset.word
          $('#addLabel').click()
        }
      return
    }
    this.index = clamp(this.index, 0, Math.max(0, (d.clips?.length ?? 0) - 1))
    const c = this.clip,
      channels = this.channels
    this.time = c ? clamp(this.time, 0, c.duration) : 0
    const creature = tag(d, 'creature')
    const onlyIdle =
      !creature && c?.state === 'default' && d.clips.filter((x) => x.state === 'default').length === 1
    panel().innerHTML = `<section class="clipSettings">
      <div class="between"><h3>Animations</h3><button id="newClip" class="plain" ${channels.length ? '' : 'disabled'}>${icon('plus')} New</button></div>
      ${
        !channels.length
          ? '<p>Power a hinge in Fold to start animating.</p><button class="primary" data-cmd="folds">Set up joints</button>'
          : !c
            ? '<p>Use New to animate powered hinges with timed poses.</p>'
            : `<div class="row"><select class="propsSelect" aria-label="Animation" id="clipList">${d.clips.map((v, i) => option(i, v.name, this.index === i)).join('')}</select>
      <button class="plain" id="copyClip" aria-label="Duplicate animation" title="Duplicate animation">${icon('copy')}</button>
      <button class="plain" id="deleteClip" aria-label="Delete animation" title="${onlyIdle ? 'Powered joints need one automatic clip' : 'Delete animation'}" ${onlyIdle ? 'disabled' : ''}>${icon('delete')}</button></div>
      <label>Name <input id="clipName" aria-label="Animation name" maxlength="36" value="${esc(c.name)}"></label>
      <label>Trigger <select class="propsSelect" id="trigger">${states.map((s, i) => (i < 2 || creature || s === c.state ? option(s, !creature && s === 'default' ? 'Idle' : triggers[i], c.state === s) : '')).join('')}</select></label>
      <div class="between">${numeric('duration', 'Seconds', c.duration, 0.1, 60, 0.1)}
      <select class="propsSelect" aria-label="Interpolation" title="Interpolation" id="ease">${['linear', 'smooth', 'hold'].map((s) => option(s, s[0].toUpperCase() + s.slice(1), (c.ease ?? 'linear') === s)).join('')}</select></div>`
      }</section>
      ${
        channels.length && c
          ? `<section id="channels"><div class="between"><h3>Joints</h3><small>Auto-key on edit</small></div>
      ${channels
        .map(
          (i) => `<div class="channel" data-channel="${i}">
      <button class="plain channelName" data-select="${i}"><b>${i + 1}</b> ${esc(d.folds[i].role || d.folds[i].group || 'Fold ' + (i + 1))}</button>
      <input aria-label="Pose angle ${i + 1}" type="number" min="${d.folds[i].hinge.min}" max="${d.folds[i].hinge.max}" step="any">°
      <button class="plain toggleKey" title="Add or remove key" aria-label="Key fold ${i + 1}">${icon('key')}</button></div>`,
        )
        .join('')}
      <p>Drag a flap or number to key the current time. Shift-click to select more joints.</p></section>`
          : ''
      }`
    this.timeline.build()
    $('#newClip').onclick = () => this.newClip()
    if (!c || !channels.length) return
    $('#clipList').onchange = (ev) => {
      this.index = +ev.target.value
      this.time = 0
      this.timeline.whole = false
      this.e.refresh()
    }
    $('#copyClip').onclick = () => this.newClip(true)
    $('#deleteClip').onclick = () => {
      this.time = 0
      e.commit({ ...e.d, clips: e.d.clips.filter((_, i) => i !== this.index) })
    }
    $('#clipName').onchange = (ev) => {
      const name = ev.target.value.trim() || this.clip.name
      if (name !== this.clip.name) {
        this.saveClip({ ...this.clip, name }, true)
        this.e.endAdjust()
        $('#clipList').selectedOptions[0].textContent = name
      }
      ev.target.value = name
    }
    $('#trigger').onchange = (ev) => this.saveClip({ ...this.clip, state: ev.target.value })
    $('#ease').onchange = (ev) => this.saveClip({ ...this.clip, ease: ev.target.value })
    $('[data-field=duration]').onchange = (ev) => {
      const duration = clamp(+ev.target.value, 0.1, 60)
      this.time *= duration / this.clip.duration
      this.saveClip({ ...this.clip, duration }, true)
      this.e.endAdjust()
      ev.target.value = duration
    }
    for (const row of panel().querySelectorAll('[data-channel]')) {
      const i = +row.dataset.channel
      const num = row.querySelector('input')
      row.querySelector('[data-select]').onclick = (ev) =>
        e.chooseJoint(i, ev.shiftKey || ev.metaKey || ev.ctrlKey || e.multi)
      row.querySelector('.toggleKey').onclick = () => {
        const n = atTime(timesOf(this.clip), fraction(this.clip, this.time))
        if (this.clip.frames[n]?.[i] != null) this.saveClip(deleteKeys(this.clip, n, [i]))
        else this.setAngles([[i, this.value(i)]], false)
      }
      num.onfocus = () => {
        this.stop()
        e.chooseJoint(i, false, true)
      }
      num.oninput = () => {
        if (!Number.isFinite(num.valueAsNumber)) return
        e.changeAngle(i, +num.value, false)
      }
      num.onchange = num.onblur = () => {
        e.endAdjust()
        num.value = +this.value(i).toFixed(2)
      }
    }
  }
  play() {
    if (!this.clip) return
    if (this.playing) {
      this.stop()
      this.e.render()
      return
    }
    if (this.time >= this.clip.duration) this.time = 0
    this.playing = true
    $('#playClip').innerHTML = icon('pause')
    $('#playClip').title = 'Pause preview (Space)'
    $('#playClip').setAttribute('aria-label', 'Pause preview')
    $('#playClip').setAttribute('aria-pressed', 'true')
    // Frame timestamps and performance.now() can straddle the first tick.
    let last
    const tick = (now) => {
      if (!this.playing) return
      this.time += (Math.max(0, now - (last ?? now)) * parseFloat($('#rate').value)) / 1000
      last = now
      if (this.clip.loop) this.time %= this.clip.duration
      else if (this.time >= this.clip.duration) {
        this.time = this.clip.duration
        this.stop()
      }
      this.e.render()
      if (this.playing) this.raf = requestAnimationFrame(tick)
    }
    this.raf = requestAnimationFrame(tick)
  }
  preview() {
    const { d, model, preview, active } = this.e
    let m = model
    if (this.e.animating) {
      this.pose = this.clip ? sample(this.clip, this.time, d.folds) : null
      if (this.pose) {
        try {
          m = poseFrame(
            {
              ...d,
              folds: d.folds.map((f, i) =>
                f.hinge?.powered && this.pose[i] != null ? { ...f, angle: this.pose[i] } : f,
              ),
            },
            model,
          )
        } catch (error) {
          this.stop()
          toast(error.message)
        }
        const n = atTime(timesOf(this.clip), fraction(this.clip, this.time))
        for (const row of panel().querySelectorAll('[data-channel]')) {
          const i = +row.dataset.channel,
            num = row.querySelector('input')
          row.classList.toggle('chosen', this.e.joints.has(i))
          if (num !== document.activeElement || this.playing) num.value = +this.value(i).toFixed(2)
          const h = d.folds[i].hinge
          num.min = h.min
          num.max = h.max
          row.querySelector('.toggleKey').classList.toggle('keyed', this.clip.frames[n]?.[i] != null)
        }
        this.timeline.paint()
      }
      preview.show(d, m, -1)
      return
    }
    preview.show(d, m, -1)
    if (!this.playing && !this.picking) {
      for (const t of d.labels ?? []) {
        if (!t.point) continue
        try {
          if (this.baseModel !== model) {
            this.rig = rig(d)
            this.baseModel = model
          }
          const group = this.rig.groups[partFor(this.rig, t)]
          const index = group.panels[0].panelIndex
          const delta = m.panels[index].m.clone().multiply(model.panels[index].m.clone().invert())
          const point = new Vector3(...t.point)
            .add(group.position)
            .add(model.center)
            .divideScalar(m.scale)
            .applyMatrix4(delta)
            .multiplyScalar(m.scale)
            .sub(m.center)
          const dir = new Vector3(0, 0, -1).applyQuaternion(direction(t)).transformDirection(delta)
          preview.marker(point, dir, t.word)
        } catch {
          break
        }
      }
      preview.draw()
    }
  }
  labelHTML(t, i) {
    const field = (k, label, min, max, step) => numeric(k, label, t[k], min, max, step)
    return `<details class="labelCard" data-tag="${i}" ${this.open === i ? 'open' : ''}>
      <summary>${t.word} · Piece ${t.piece + 1}</summary>
      <div><label>Attach to<select class="propsSelect" data-piece>${this.e.d.paper.map((_, j) => option(j, 'Piece ' + (j + 1), j === t.piece)).join('')}</select></label>
      ${
        t.word === 'creature'
          ? `<div class="between">${field('speed', 'Speed', 0, 10, 0.1)}${field('jump', 'Jump', 0, 12, 0.1)}</div>
        <label><input type="checkbox" data-behaviour ${defaultBehaviour(t, this.e.d) !== 'off' ? 'checked' : ''}> AI</label>
        <label><input type="checkbox" data-ik ${t.ik ? 'checked' : ''}> Walking ground IK</label>`
          : ''
      }
      ${
        t.word === 'launcher'
          ? `${payloadButton(this.e, t)}
        <div class="between">${field('speed', 'Speed', 1, 25, 0.1)}${field('cooldown', 'Delay', 0.2, 10, 0.1)}</div>`
          : ''
      }
      ${
        t.point
          ? `<button class="plain" data-point>Pick ${(pointName[t.word] ?? 'Point').toLowerCase()} on model</button>
      <div class="triple">${t.point.map((v, j) => numeric(j, 'XYZ'[j], v, -12, 12)).join('')}</div>
      <div class="between">${field('yaw', 'Yaw', -360, 360, 1)}${field('pitch', 'Pitch', -85, 85, 1)}</div>`
          : ''
      }
      ${['target', 'throwable', 'ball'].includes(t.word) ? `<label>Preferred match<input data-match type="text" maxlength="32" value="${esc(t.match ?? '')}" placeholder="Any"></label><p>Use the same word on an object and target to make that pairing more likely.</p>` : ''}
      ${tag(this.e.d, t.word) !== t ? '<button class="plain" data-first>Make active</button>' : ''}
      <button class="plain" data-remove>Remove label</button></div></details>`
  }
  wireLabels() {
    const e = this.e
    $('#addLabel').onclick = () => {
      const word = wordFor($('#word').value)
      if (!word) return toast('Choose a label from the list.')
      const defaults = structuredClone(labels[word].defaults)
      if (word === 'launcher') Object.assign(defaults, defaultPayload(e.d, e.model.panels[0].piece, e.model))
      const recipe = interpret($('#word').value)
      if ('match' in defaults) defaults.match = recipe.match ?? ''
      if (word === 'creature' && ['dog', 'person'].includes(recipe.kind)) defaults.profile = recipe.kind
      const list = e.d.labels ?? []
      this.open = list.length
      e.commit(
        markProjectile(
          {
            ...e.d,
            labels: [...list, { word, piece: e.model.panels[0].piece, ...defaults }],
          },
          defaults.ammoPiece,
        ),
      )
    }
    $('#word').onkeydown = (ev) => {
      if (ev.key === 'Enter') {
        ev.stopPropagation()
        $('#addLabel').click()
      }
    }
    for (const card of panel().querySelectorAll('.labelCard')) {
      const i = +card.dataset.tag
      const get = (sel) => card.querySelector(sel)
      const update = (change) => {
        this.open = i
        const label = e.d.labels[i]
        if (label.word === 'launcher' && change.piece != null) return e.commit(setPayload(e.d, label, change))
        e.commit({
          ...e.d,
          labels: e.d.labels.map((t, j) => (i === j ? { ...t, generated: undefined, ...change } : t)),
        })
      }
      if (get('[data-first]'))
        get('[data-first]').onclick = () => {
          const list = e.d.labels.slice()
          list.unshift(...list.splice(i, 1))
          this.open = 0
          e.commit({ ...e.d, labels: list })
        }
      get('[data-remove]').onclick = () => e.commit({ ...e.d, labels: e.d.labels.filter((_, j) => j !== i) })
      get('[data-piece]').onchange = (ev) => update({ piece: +ev.target.value, anchor: undefined })
      if (get('[data-behaviour]'))
        get('[data-behaviour]').onchange = (ev) =>
          update({ behaviour: ev.target.checked ? enabledBehaviour(e.d.labels[i]) : 'off' })
      if (get('[data-match]'))
        get('[data-match]').onchange = (ev) => update({ match: ev.target.value.trim().toLowerCase() })
      if (get('[data-ik]')) get('[data-ik]').onchange = (ev) => update({ ik: ev.target.checked })
      if (get('[data-ammo]'))
        get('[data-ammo]').onclick = () => {
          this.open = i
          choosePayload(e, e.d.labels[i])
        }
      if (get('[data-point]'))
        get('[data-point]').onclick = () => {
          this.stop()
          this.picking = { update }
          $('#previewHint').textContent = 'Click a face to set the point · Esc to cancel'
          e.render()
        }
      for (const input of card.querySelectorAll('[data-field]'))
        input.onchange = () => {
          const key = input.dataset.field,
            v = clamp(+input.value, +input.min, +input.max)
          if (Number.isInteger(+key))
            update({ point: e.d.labels[i].point.map((x, j) => (j === +key ? v : x)) })
          else update({ [key]: v })
        }
    }
  }
  pick({ panel, point }) {
    if (!this.picking) return
    try {
      const r = rig(this.e.d)
      const anchor = interior(panel)
      const g = r.groups[partFor(r, { piece: panel.piece, anchor })]
      const offset = new Vector3().subVectors(point, g.position)
      this.picking.update({ piece: panel.piece, anchor, point: offset.toArray().map((n) => +n.toFixed(3)) })
    } catch (err) {
      toast(err.message)
    }
  }
}
