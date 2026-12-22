import { clamp, poseFrame } from './pattern.js'
import { tag } from './labels.js'
import { sample, states, triggers } from './motion.js'
import { atTime, fraction, timesOf, insertKey, deleteKeys } from './keyframes.js'
import { Timeline } from './timeline.js'
import { escapeText as esc, option, numeric } from './controls.js'
import { $, icon, toast } from './icons.js'

const panel = () => $('#motion')
export class Animator {
  constructor(e) {
    this.e = e
    this.timeline = new Timeline(this)
    this.reset()
  }
  reset() {
    this.stop()
    this.index = this.time = 0
    this.timeline.zoom = 1
    this.timeline.whole = false
  }
  stop() {
    cancelAnimationFrame(this.raf)
    this.playing = false
    this.playButtons()
  }
  playButtons() {
    const image = icon(this.playing ? 'pause' : 'play')
    const name = this.playing ? 'Pause' : 'Play'
    const transport = $('#playClip')
    transport.innerHTML = image
    transport.title = name + ' preview (Space)'
    transport.setAttribute('aria-label', name + ' preview')
    transport.setAttribute('aria-pressed', this.playing)
    const quick = $('#testMotion')
    if (quick) {
      quick.innerHTML =
        image +
        (this.playing ? ' Pause' : this.time > 0 && this.time < this.clip?.duration ? ' Resume' : ' Preview')
      quick.setAttribute('aria-pressed', this.playing)
    }
  }
  select(index) {
    this.stop()
    this.index = index
    this.time = 0
    this.timeline.whole = false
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
    const e = this.e,
      d = e.d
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
      <label>Trigger <select class="propsSelect" id="trigger">${states.map((s) => (['default', 'manual'].includes(s) || creature || s === c.state ? option(s, !creature && s === 'default' ? 'Idle' : triggers[s], c.state === s) : '')).join('')}</select></label>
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
      this.select(+ev.target.value)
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
    this.playButtons()
    // Frame timestamps and performance.now() can straddle the first tick.
    let last
    const tick = (now) => {
      if (!this.playing) return
      const rate = this.e.animating ? parseFloat($('#rate').value) : 1
      this.time += (Math.max(0, now - (last ?? now)) * rate) / 1000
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
    const { d, model, preview } = this.e
    let m = model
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
    }
    if (this.e.animating && this.pose) {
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
  }
}
