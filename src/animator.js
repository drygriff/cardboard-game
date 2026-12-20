import { Vector3 } from 'three'
import { direction, partFor } from './creatures.js'
import { rig, interior } from './assembly.js'
import { clamp, poseFrame } from './pattern.js'
import { wordFor, labels, tag, sample, states } from './motion.js'
import { escapeText as esc } from './controls.js'
import { $, icon, toast } from './icons.js'

const triggers = ['Default', 'Manual', 'Idle', 'Walking', 'Jumping', 'Falling']
const selected = (on) => (on ? ' selected' : '')
const option = (i, label, on) => `<option value="${i}"${selected(on)}>${esc(label)}</option>`
const pointName = { creature: 'Viewpoint', holdable: 'Grip', launcher: 'Muzzle' }
const numeric = (key, label, value, min, max, step = 0.05) =>
  `<label>${label}<input type="number" data-field="${key}" aria-label="${label}" value="${value}" min="${min}" max="${max}" step="any" data-step="${step}"></label>`
const powers = (d) => d.folds.map((f, i) => i).filter((i) => d.folds[i].hinge?.powered)
const panel = () => $('#motion')
export class Animator {
  constructor(e) {
    this.e = e
    this.reset()
  }
  reset() {
    this.stop()
    this.open = null
    this.index = this.frame = this.time = 0
    this.picking = null
  }
  stop() {
    cancelAnimationFrame(this.raf)
    this.playing = false
  }
  get clip() {
    return this.e.d.clips?.[this.index]
  }
  saveClip(c, adjust = false) {
    const e = this.e
    const clips = e.d.clips.map((v, i) => (i === this.index ? c : v))
    if (adjust) e.adjust({ ...e.d, clips })
    else e.commit({ ...e.d, clips })
  }
  newClip() {
    const d = this.e.d
    const clips = d.clips ?? []
    const start = d.folds.map((f) => (f.hinge?.powered ? f.angle : null))
    const end = d.folds.map((f, i) =>
      start[i] == null ? null : f.angle < (f.hinge.min + f.hinge.max) / 2 ? f.hinge.max : f.hinge.min,
    )
    this.index = clips.length
    this.frame = this.time = 0
    const state = clips.length ? 'manual' : 'default'
    const c = {
      name: 'Animation ' + (clips.length + 1),
      state,
      duration: 2,
      loop: true,
      frames: [start, end],
    }
    this.e.commit({ ...d, clips: [...clips, c] })
  }
  refresh() {
    this.stop()
    this.picking = null
    const d = this.e.d
    this.index = clamp(this.index, 0, Math.max(0, (d.clips?.length ?? 0) - 1))
    const c = this.clip,
      channels = powers(d)
    this.frame = clamp(this.frame, 0, (c?.frames.length ?? 1) - 1)
    this.time = c ? (this.frame * c.duration) / Math.max(1, c.frames.length - (c.loop ? 0 : 1)) : 0
    const creature = tag(d, 'creature')
    panel().innerHTML = `
    <section class="tags"><h3>Labels</h3>
    <div class="row"><input id="word" list="words" maxlength="36" placeholder="Creature, tool…" aria-label="Label">
    <datalist id="words">${Object.entries(labels)
      .map(([word, v]) => `<option value="${word}">${v.aliases.join(', ')}</option>`)
      .join('')}</datalist>
    <button id="addLabel">Add</button></div>
    ${!d.labels?.length ? '<p>Try Creature to play as this design, Holdable for a grip, or Launcher to fire a saved design.</p>' : ''}
    ${(d.labels ?? []).map((t, i) => this.labelHTML(t, i)).join('')}</section>
    <section><div class="between"><h3>Animations</h3><button id="newClip" class="plain" ${channels.length ? '' : 'disabled'}>${icon('plus')} New</button></div>
    ${
      !channels.length
        ? '<p>Choose Hinge and Powered on a crease in Fold to animate it.</p><button class="plain" data-cmd="folds">Set up hinges</button>'
        : !c
          ? '<p>Powered hinges sweep automatically. Make a clip to control the motion with poses.</p>'
          : `<div class="row"><select class="propsSelect" aria-label="Animation" id="clipList">${d.clips.map((v, i) => option(i, v.name, this.index === i)).join('')}</select>
    <button class="plain" id="deleteClip" aria-label="Delete animation">${icon('delete')}</button></div>
    <input id="clipName" aria-label="Animation name" maxlength="36" value="${esc(c.name)}">
    <label>Play <select class="propsSelect" id="trigger">${states.map((s, i) => (i < 2 || creature || s === c.state ? option(s, triggers[i], c.state === s) : '')).join('')}</select></label>
    <div class="between">${numeric('duration', 'Seconds', c.duration, 0.1, 60, 0.1)}
    <label><input type="checkbox" id="loop" ${c.loop ? 'checked' : ''}> Loop</label></div>
    <div class="transport"><button id="playClip" class="primary" aria-label="Play preview">${icon('play')}</button>
    <input type="range" aria-label="Playhead" id="playhead" min="0" max="${c.duration}" step="0.001" value="${this.time}"></div>
    <div class="between"><b>Poses</b>
    <button class="plain" id="addPose">+ Copy</button><button class="plain" id="deletePose" ${c.frames.length === 1 ? 'disabled' : ''}>Remove</button></div>
    <div id="poseList">${c.frames.map((_, i) => `<button class="plain ${i === this.frame ? 'active' : ''}" data-frame="${i}">${i + 1}</button>`).join('')}</div>
    <p>Set each pose in order. Playback blends evenly between them.</p>
    ${channels
      .map((i) => {
        const f = d.folds[i],
          h = f.hinge
        const val = clamp(c.frames[this.frame][i] ?? f.angle, h.min, h.max)
        return `<div class="channel" data-channel="${i}"><div class="between">
      <label><input aria-label="Animate fold ${i + 1}" type="checkbox" ${c.frames[this.frame][i] != null ? 'checked' : ''}>Fold ${i + 1}</label>
      <input aria-label="Pose angle ${i + 1}" type="number" min="${h.min}" max="${h.max}" step="any" value="${val}"></div>
      <input aria-label="Pose slider ${i + 1}" type="range" min="${h.min}" max="${h.max}" step="0.1" value="${val}"></div>`
      })
      .join('')}`
    }</section>`
    this.wireLabels()
    $('#newClip').onclick = () => this.newClip()
    if (!c || !channels.length) return
    $('#clipList').onchange = (ev) => {
      this.index = +ev.target.value
      this.frame = 0
      this.e.refresh()
    }
    $('#deleteClip').onclick = () =>
      this.e.commit({ ...this.e.d, clips: this.e.d.clips.filter((_, i) => i !== this.index) })
    $('#clipName').onchange = (ev) => this.saveClip({ ...this.clip, name: ev.target.value.trim() || c.name })
    $('#trigger').onchange = (ev) => this.saveClip({ ...this.clip, state: ev.target.value })
    $('#loop').onchange = (ev) => this.saveClip({ ...this.clip, loop: ev.target.checked })
    $('[data-field=duration]').onchange = (ev) =>
      this.saveClip({ ...this.clip, duration: clamp(+ev.target.value, 0.1, 60) })
    $('#playClip').onclick = () => this.play()
    $('#playhead').oninput = (ev) => {
      this.stop()
      $('#playClip').innerHTML = icon('play')
      this.time = +ev.target.value
      this.e.render()
    }
    for (const btn of panel().querySelectorAll('[data-frame]'))
      btn.onclick = () => {
        this.frame = +btn.dataset.frame
        this.e.refresh()
      }
    $('#addPose').onclick = () => {
      if (this.clip.frames.length >= 48) return toast('Use up to 48 poses.')
      const frames = this.clip.frames.slice()
      frames.splice(this.frame + 1, 0, frames[this.frame].slice())
      this.frame++
      this.saveClip({ ...this.clip, frames })
    }
    $('#deletePose').onclick = () =>
      this.saveClip({ ...this.clip, frames: this.clip.frames.filter((_, j) => this.frame !== j) })
    for (const row of panel().querySelectorAll('[data-channel]')) {
      const i = +row.dataset.channel,
        f = d.folds[i]
      const [enabled, num, slider] = row.querySelectorAll('input')
      const change = (v, adjust) => {
        this.stop()
        this.time =
          (this.frame * this.clip.duration) / Math.max(1, this.clip.frames.length - (this.clip.loop ? 0 : 1))
        $('#playhead').value = this.time
        $('#playClip').innerHTML = icon('play')
        const frames = this.clip.frames.slice()
        frames[this.frame] = d.folds.map((_, j) => (i === j ? v : (frames[this.frame][j] ?? null)))
        this.e.active = i
        this.saveClip({ ...this.clip, frames }, adjust)
      }
      enabled.onchange = () => change(enabled.checked ? +num.value : null)
      for (const input of [num, slider]) {
        input.oninput = () => {
          if (!Number.isFinite(input.valueAsNumber)) return
          const v = clamp(+input.value, f.hinge.min, f.hinge.max)
          enabled.checked = true
          if (input === slider) num.value = v
          else slider.value = v
          change(v, true)
        }
        input.onchange = input.onblur = () => {
          this.e.endAdjust()
          num.value = this.clip?.frames[this.frame]?.[i] ?? f.angle
        }
      }
    }
  }
  play() {
    if (this.playing) {
      this.stop()
      $('#playClip').innerHTML = icon('play')
      return
    }
    if (this.time >= this.clip.duration) this.time = 0
    this.playing = true
    this.picking = null
    $('#playClip').innerHTML = icon('pause')
    const start = performance.now() - this.time * 1000
    const tick = (now) => {
      if (!this.playing) return
      this.time = (now - start) / 1000
      if (this.clip.loop) this.time %= this.clip.duration
      else if (this.time >= this.clip.duration) {
        this.time = this.clip.duration
        this.stop()
        $('#playClip').innerHTML = icon('play')
      }
      $('#playhead').value = this.time
      this.e.render()
      if (this.playing) this.raf = requestAnimationFrame(tick)
    }
    this.raf = requestAnimationFrame(tick)
  }
  preview() {
    const { d, model, preview, active } = this.e
    let m = model
    if (this.clip && !this.picking) {
      const values = sample(this.clip, this.time, d.folds)
      try {
        m = poseFrame(
          {
            ...d,
            folds: d.folds.map((f, i) =>
              f.hinge?.powered && values[i] != null ? { ...f, angle: values[i] } : f,
            ),
          },
          model,
        )
      } catch (error) {
        this.stop()
        toast(error.message)
      }
    }
    preview.show(d, m, this.playing || this.picking ? -1 : active)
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
    const saved = this.e.saved()
    return `<details class="labelCard" data-tag="${i}" ${this.open === i ? 'open' : ''}>
      <summary>${t.word} · Piece ${t.piece + 1}</summary>
      <div><label>Attach to<select class="propsSelect" data-piece>${this.e.d.paper.map((_, j) => option(j, 'Piece ' + (j + 1), j === t.piece)).join('')}</select></label>
      ${
        t.word === 'creature'
          ? `<div class="between">${field('speed', 'Speed', 0, 10, 0.1)}${field('jump', 'Jump', 0, 12, 0.1)}</div>
        <label><input type="checkbox" data-ik ${t.ik ? 'checked' : ''}> Walking ground IK</label>`
          : ''
      }
      ${
        t.word === 'launcher'
          ? `<label>Payload<select class="propsSelect" data-ammo><option value="">${t.ammo ? esc(t.ammo.name) + ' · embedded' : 'Choose a save'}</option>
        ${saved.map((d, i) => (!tag(d, 'launcher') ? option(i, d.name, false) : '')).join('')}</select></label>
        <div class="between">${field('speed', 'Speed', 1, 25, 0.1)}${field('cooldown', 'Delay', 0.2, 10, 0.1)}</div>`
          : ''
      }
      ${
        t.point
          ? `<button class="plain" data-point>Pick ${pointName[t.word].toLowerCase()} on model</button>
      <div class="triple">${t.point.map((v, j) => numeric(j, 'XYZ'[j], v, -12, 12)).join('')}</div>
      <div class="between">${field('yaw', 'Yaw', -360, 360, 1)}${field('pitch', 'Pitch', -85, 85, 1)}</div>`
          : ''
      }
      ${tag(this.e.d, t.word) !== t ? '<button class="plain" data-first>Make active</button>' : ''}
      <button class="plain" data-remove>Remove label</button></div></details>`
  }
  wireLabels() {
    const e = this.e
    $('#addLabel').onclick = () => {
      const word = wordFor($('#word').value)
      if (!word) return toast('Choose Creature, Holdable, Launcher or Projectile.')
      const list = e.d.labels ?? []
      this.open = list.length
      e.commit({
        ...e.d,
        labels: [
          ...list,
          { word, piece: e.model.panels[0].piece, ...structuredClone(labels[word].defaults) },
        ],
      })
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
        e.commit({ ...e.d, labels: e.d.labels.map((t, j) => (i === j ? { ...t, ...change } : t)) })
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
      if (get('[data-ik]')) get('[data-ik]').onchange = (ev) => update({ ik: ev.target.checked })
      if (get('[data-ammo]'))
        get('[data-ammo]').onchange = (ev) => {
          if (ev.target.value !== '') update({ ammo: e.saved()[+ev.target.value] })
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
