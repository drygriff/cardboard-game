import { escapeText as esc } from './controls.js'
import { $, icon, toast } from './icons.js'
import { timesOf, fraction, atTime, moveKey, insertKey, deleteKeys } from './keyframes.js'
import { clamp } from './pattern.js'

const button = (id, title, ico, text = '') =>
  `<button id="${id}" class="plain" title="${title}" aria-label="${title}">${icon(ico)}${text}</button>`
export const timelineUI = `<section id="timeline" hidden aria-label="Animation timeline">
  <div class="transport">
    ${button('rewind', 'Go to start', 'rewind')}${button('previousKey', 'Previous keyframe', 'prev')}
    ${button('playClip', 'Play preview', 'play')}${button('nextKey', 'Next keyframe', 'next')}${button('loop', 'Loop playback', 'loop')}
    <div class="clock"><input type="number" id="playhead" aria-label="Playhead" min="0" step="any" data-step="0.01"><span></span></div>
    <select id="rate" aria-label="Preview speed" title="Preview speed"><option>0.25×</option><option>0.5×</option><option selected>1×</option><option>1.5×</option><option>2×</option></select>
    <i></i>${button('keyPose', 'Key selected joints (K)', 'addKey', '<span>Key</span>')}${button('addPose', 'Duplicate pose', 'copy', '<span>Copy pose</span>')}${button('deletePose', 'Remove selected keys (Delete)', 'delete')}
    <i></i>${button('lessTime', 'Zoom out timeline', 'minus')}${button('moreTime', 'Zoom in timeline', 'plus')}
  </div>
  <div id="tracks"><div id="lanes"></div></div>
</section>`

const mark = (t) => 100 * t + '%'
export class Timeline {
  constructor(a) {
    this.a = a
    this.e = a.e
    this.zoom = 1
    $('#playClip').onclick = () => a.play()
    $('#rewind').onclick = () => this.seek(0)
    $('#previousKey').onclick = () => this.step(-1)
    $('#nextKey').onclick = () => this.step(1)
    $('#loop').onclick = () => {
      const c = a.clip
      const times = timesOf(c)
      // Leave room for the return segment when turning a one-shot into a loop.
      const k = !c.loop && times.at(-1) === 1 ? (c.frames.length - 1) / c.frames.length : 1
      a.time *= k
      a.saveClip({ ...c, loop: !c.loop, times: times.map((t) => t * k) })
    }
    $('#playhead').oninput = (ev) => {
      if (Number.isFinite(ev.target.valueAsNumber)) this.seek(fraction(a.clip, +ev.target.value))
    }
    $('#playhead').onblur = () => this.paint()
    $('#keyPose').onclick = () => this.key()
    $('#addPose').onclick = () => this.duplicate()
    $('#deletePose').onclick = () => this.remove()
    for (const [sel, scale] of [
      ['#lessTime', 0.5],
      ['#moreTime', 2],
    ])
      $(sel).onclick = () => {
        this.zoom = clamp(this.zoom * scale, 1, 8)
        this.build()
        this.reveal()
      }
    new ResizeObserver(() => {
      if (!$('#timeline').hidden && this.width !== $('#tracks').clientWidth) this.build()
    }).observe($('#tracks'))
    const lanes = $('#lanes')
    lanes.onpointerdown = (ev) => this.begin(ev)
    lanes.onpointermove = (ev) => this.move(ev)
    lanes.onpointerup = lanes.onpointercancel = (ev) => this.end(ev)
    lanes.ondblclick = (ev) => {
      if (ev.target.closest('.laneBar') && !ev.target.closest('[data-frame]')) this.key()
    }
    lanes.onclick = (ev) => {
      const btn = ev.target.closest('[data-track]')
      if (btn) this.e.chooseJoint(+btn.dataset.track, ev.shiftKey || ev.ctrlKey || ev.metaKey || this.e.multi)
      if (ev.detail === 0 && ev.target.closest('[data-frame]')) this.begin(ev)
    }
  }
  build() {
    const c = this.a.clip
    $('#timeline').hidden = !this.e.animating || !c || !this.a.channels.length
    if ($('#timeline').hidden) return
    $('#playhead').max = c.duration
    $('#loop').classList.toggle('active', c.loop)
    $('#loop').setAttribute('aria-pressed', c.loop)
    $('.clock span').textContent = '/ ' + c.duration.toFixed(2) + ' s'
    this.width = $('#tracks').clientWidth
    const pixels = Math.max(100, this.width * this.zoom - 165)
    const step = c.duration / Math.max(2, Math.min(120, pixels / 68))
    const unit = 10 ** Math.floor(Math.log10(step))
    const spacing = unit * [1, 2, 5, 10].find((x) => unit * x >= step)
    const ticks = [0]
    for (let n = 1; n * spacing < c.duration - spacing * 0.6; n++) ticks.push(n * spacing)
    ticks.push(c.duration)
    const times = timesOf(c)
    const lanes = $('#lanes')
    lanes.style.width = this.zoom * 100 + '%'
    const keys = (i) =>
      times
        .map((t, n) => {
          const v = i == null ? null : c.frames[n][i]
          if (i == null ? !c.frames[n].some((value) => value != null) : v == null) return ''
          const title =
            (t * c.duration).toFixed(3) +
            ' s' +
            (v == null ? ' · Whole pose' : ' · Fold ' + (i + 1) + ' · ' + +v.toFixed(1) + '°')
          return `<button class="keyDot" data-frame="${n}" style="left:${mark(t)}" title="${title}" aria-label="${title}"></button>`
        })
        .join('')
    const ticksHTML = ticks
      .map((time) => `<span style="left:${mark(time / c.duration)}">${+time.toFixed(3)}</span>`)
      .join('')
    lanes.innerHTML =
      `<div class="timeRow ruler"><strong>Seconds</strong><div class="laneBar">${ticksHTML}</div></div>
     <div class="timeRow master"><strong>${icon('key')} All poses</strong><div class="laneBar">${keys(null)}</div></div>` +
      this.a.channels
        .map(
          (i) =>
            `<div class="timeRow" data-lane="${i}"><button data-track="${i}"><b>${i + 1}</b> <span>${esc(this.e.d.folds[i].role || 'Fold ' + (i + 1))}</span></button><div class="laneBar">${keys(i)}</div></div>`,
        )
        .join('') +
      '<div class="needleBox"><div class="needle"></div></div>'
    this.paint()
  }
  seek(t) {
    this.a.stop()
    this.a.time = clamp(t, 0, 1) * this.a.clip.duration
    this.e.render()
  }
  step(dir) {
    const c = this.a.clip,
      t = fraction(c, this.a.time),
      times = timesOf(c)
    this.seek(
      dir > 0
        ? (times.find((v) => v > t + 1e-6) ?? times[0])
        : (times.findLast((v) => v < t - 1e-6) ?? times.at(-1)),
    )
    this.reveal()
  }
  reveal() {
    const wrap = $('#tracks')
    const needle = $('.needle')
    if (!needle) return
    const x = needle.getBoundingClientRect().left - wrap.getBoundingClientRect().left
    if (x > wrap.clientWidth - 8 || x < 100) wrap.scrollLeft += x - wrap.clientWidth / 2
  }
  paint() {
    const { clip: c, time, playing } = this.a
    if (!c || $('#timeline').hidden) return
    const t = fraction(c, time),
      index = atTime(timesOf(c), t)
    const input = $('#playhead')
    if (playing || input !== document.activeElement) input.value = time.toFixed(3)
    const needle = $('.needle')
    if (!needle) return
    needle.style.left = mark(t)
    for (const row of document.querySelectorAll('[data-lane]'))
      row.classList.toggle('picked', this.e.joints.has(+row.dataset.lane))
    for (const key of document.querySelectorAll('.keyDot'))
      key.classList.toggle('current', +key.dataset.frame === index)
    const whole = this.whole && index >= 0
    $('.master').classList.toggle('picked', whole)
    $('#deletePose').title = whole ? 'Delete whole pose (Delete)' : 'Delete keys on selected joints (Delete)'
    $('#deletePose').disabled =
      index < 0 || (!whole && !this.e.selectedJoints().some((i) => c.frames[index][i] != null))
    if (playing && this.zoom > 1) this.reveal()
  }
  key() {
    const ids = this.e.selectedJoints()
    if (!ids.length) return
    this.a.setAngles(
      ids.map((i) => [i, this.a.value(i)]),
      false,
    )
  }
  duplicate() {
    const a = this.a,
      c = a.clip
    const t = fraction(c, a.time),
      times = timesOf(c)
    const next = times.find((v) => v > t + 1e-5) ?? 1
    const target = t < 0.99999 ? (next + t) / 2 : ((times.findLast((v) => v < t - 1e-5) ?? 0) + t) / 2
    const values = a.channels.map((i) => [i, a.value(i)])
    try {
      const result = insertKey(c, target, values)
      this.whole = true
      a.time = target * c.duration
      a.saveClip(result)
      this.reveal()
    } catch (err) {
      toast(err.message)
    }
  }
  remove() {
    const a = this.a,
      c = a.clip
    const idx = atTime(timesOf(c), fraction(c, a.time))
    if (idx < 0) return
    a.saveClip(deleteKeys(c, idx, this.whole ? null : this.e.selectedJoints()))
  }
  begin(ev) {
    const bar = ev.target.closest('.laneBar')
    if (!bar || ev.button !== 0) return
    const b = bar.getBoundingClientRect()
    if (document.activeElement.matches('input')) document.activeElement.blur()
    ev.preventDefault()
    const c = this.a.clip,
      key = ev.target.closest('[data-frame]')
    const row = bar.closest('[data-lane]')
    this.whole = !!bar.closest('.master')
    if (row) {
      const i = +row.dataset.lane
      const add = ev.ctrlKey || ev.metaKey || ev.shiftKey || this.e.multi
      this.e.chooseJoint(i, add, !add)
      if (add) return
    }
    const index = key ? +key.dataset.frame : -1
    this.seek(key ? timesOf(c)[index] : clamp((ev.clientX - b.left) / b.width, 0, 1))
    if (ev.pointerId == null || ev.type === 'click') return
    $('#lanes').setPointerCapture(ev.pointerId)
    this.drag = {
      id: ev.pointerId,
      index,
      c,
      b,
      x: ev.clientX,
      ids: this.whole ? null : this.e.selectedJoints(),
    }
  }
  move(ev) {
    const g = this.drag
    if (!g || ev.pointerId !== g.id) return
    const t = clamp((ev.clientX - g.b.left) / g.b.width, 0, 1)
    if (g.index === -1) return this.seek(t)
    if (!g.moved && Math.abs(ev.clientX - g.x) < 3) return
    g.moved = true
    let target = Math.round(t * 10000) / 10000
    if (!ev.altKey) {
      const hit = timesOf(g.c).find((v, i) => i !== g.index && Math.abs(v - t) * g.b.width < 6)
      target = hit ?? target
    }
    try {
      const clip = moveKey(g.c, g.index, target, g.ids)
      this.a.time = target * clip.duration
      this.a.saveClip(clip, true)
      this.build()
    } catch (err) {
      toast(err.message)
    }
  }
  end(ev) {
    if (!this.drag || ev.pointerId !== this.drag.id) return
    this.drag = null
    this.e.endAdjust()
  }
}
