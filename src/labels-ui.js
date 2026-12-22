import { $, icon, toast } from './icons.js'
import { escapeText as esc, option, numeric } from './controls.js'
import { clamp } from './pattern.js'
import { interpret, labelFor, labelNames, normalize } from './vocabulary.js'
import {
  labels,
  newLabel,
  tag,
  defaultBehaviour,
  enabledBehaviour,
  directionFields,
  matchLength,
  pointLimit,
} from './labels.js'
import { bindPoint } from './features.js'
import { payloadButton, choosePayload } from './payload-ui.js'
import { defaultPayload, markProjectile, setPayload } from './payload.js'

export function labelMark(word) {
  const { color } = labels[word]
  return color ? `<i class="pointDot" style="background:${color}" aria-hidden="true"></i>` : icon('tags')
}
const fields = (t, definitions) =>
  `<div class="between">${Object.entries(definitions)
    .map(([key, { label, min, max, step }]) => numeric(key, label, t[key], min, max, step))
    .join('')}</div>`

function cardHTML(e, t, i, open) {
  const def = labels[t.word]
  const active = tag(e.d, t.word) === t
  const point = (def.pointName ?? 'Point').toLowerCase()
  return `<details class="labelCard" name="settings" data-tag="${i}" ${open ? 'open' : ''}>
    <summary>${labelMark(t.word)}${t.word}<small>${active ? '' : 'Inactive · '}Piece ${t.piece + 1}</small>${icon('down')}</summary>
    <div>
    ${active ? '' : '<button class="primary" data-first>Make active</button>'}
    <label>Attach to<select class="propsSelect" data-piece>${e.d.paper.map((_, j) => option(j, 'Piece ' + (j + 1), j === t.piece)).join('')}</select></label>
    ${t.word === 'launcher' ? payloadButton(e, t) : ''}
    ${def.fields ? fields(t, def.fields) : ''}
    ${
      t.word === 'creature'
        ? `<div class="row"><label><input type="checkbox" data-behaviour ${defaultBehaviour(t, e.d) !== 'off' ? 'checked' : ''}> AI</label>
      <label><input type="checkbox" data-ik ${t.ik ? 'checked' : ''}> Walking ground IK</label></div>`
        : ''
    }
    ${
      t.point
        ? `<button class="plain" data-point aria-pressed="false">${icon('target')} Pick ${point} on model</button>
      <div class="triple">${t.point.map((v, j) => numeric(j, 'XYZ'[j], v, -pointLimit, pointLimit)).join('')}</div>
      ${fields(t, directionFields)}`
        : ''
    }
    ${'match' in def.defaults ? `<label>Preferred match<input data-match type="text" maxlength="${matchLength}" value="${esc(t.match ?? '')}" placeholder="Any"></label><p>Use the same word on an object and target to make that pairing more likely.</p>` : ''}
    <button class="plain" data-remove>${icon('delete')} Remove label</button></div></details>`
}

export class LabelEditor {
  constructor(e) {
    this.e = e
  }
  refresh() {
    const { d } = this.e
    this.picking = null
    $('#previewHint').textContent = 'Drag to orbit · Scroll to zoom'
    const panel = $('#motion')
    panel.innerHTML = `<section class="tags">
      <div class="between"><h3>Labels</h3><small>${d.labels?.length || 0} attached</small></div>
      <div class="row"><input type="search" id="word" maxlength="120" autocomplete="off" placeholder="Find a label or noun…" aria-label="Label" aria-controls="quickTags" aria-describedby="labelHint">
        <button id="addLabel" class="primary">Add</button></div>
      <div id="quickTags" class="wordChips"></div>
      <p id="labelHint" role="status"></p>
      ${(d.labels ?? []).map((t, i) => cardHTML(this.e, t, i, this.open === i)).join('')}</section>`
    const input = $('#word')
    input.oninput = () => this.suggest(input.value)
    input.onkeydown = (ev) => {
      if (ev.key !== 'Enter' || ev.isComposing) return
      ev.preventDefault()
      ev.stopPropagation()
      this.add(input.value)
    }
    $('#addLabel').onclick = () => this.add(input.value)
    this.suggest('')
    for (const card of panel.querySelectorAll('.labelCard')) this.wireCard(card)
  }
  suggest(value) {
    const query = normalize(value)
    const word = labelFor(query)
    const choices = query
      ? labelNames.filter((name) => name.includes(query)).slice(0, 8)
      : Object.keys(labels)
    const list = $('#quickTags')
    list.innerHTML = choices
      .map((name) => `<button class="plain" data-word="${esc(name)}">${icon('plus')}${esc(name)}</button>`)
      .join('')
    for (const btn of list.children) btn.onclick = () => this.add(btn.dataset.word)
    list.hidden = !choices.length
    const hint = $('#labelHint')
    hint.textContent = word
      ? 'Adds ' + word + '. ' + labels[word].hint
      : query
        ? choices.length
          ? 'Choose a noun or type its full name.'
          : 'No match. Try a noun like dog or hoop.'
        : 'Use Describe to combine several labels.'
  }
  add(name) {
    const e = this.e
    const word = labelFor(name)
    if (!word) {
      toast('Choose a label from the list.')
      $('#word').focus()
      $('#word').select()
      return
    }
    const t = newLabel(word, e.model.panels[0].piece, interpret(name))
    if (word === 'launcher') Object.assign(t, defaultPayload(e.d, t.piece, e.model))
    const list = e.d.labels ?? []
    this.open = list.length
    if (e.commit(markProjectile({ ...e.d, labels: [...list, t] }, t.ammoPiece))) this.reveal()
  }
  reveal() {
    const card = $('#motion .labelCard[open]')
    if (!card) return
    card.querySelector('summary').focus({ preventScroll: true })
    card.scrollIntoView({ block: 'nearest' })
  }
  wireCard(card) {
    const i = +card.dataset.tag
    const e = this.e
    const get = (sel) => card.querySelector(sel)
    const on = (sel, event, fn) => get(sel)?.addEventListener(event, fn)
    card.ontoggle = () => {
      if (!card.isConnected) return
      if (card.open) this.open = i
      else if (this.open === i) this.open = null
      if (!card.open && this.picking === i) this.cancel()
    }
    on('[data-first]', 'click', () => {
      const list = e.d.labels.slice()
      list.unshift(...list.splice(i, 1))
      this.open = 0
      e.commit({ ...e.d, labels: list })
      this.reveal()
    })
    on('[data-remove]', 'click', () => {
      this.open = null
      e.commit({ ...e.d, labels: e.d.labels.filter((_, j) => j !== i) })
    })
    on('[data-piece]', 'change', (ev) => this.update(i, { piece: +ev.target.value, anchor: undefined }))
    on('[data-behaviour]', 'change', (ev) =>
      this.edit(i, { behaviour: ev.target.checked ? enabledBehaviour(e.d.labels[i]) : 'off' }),
    )
    on('[data-ik]', 'change', (ev) => this.edit(i, { ik: ev.target.checked }))
    on('[data-match]', 'change', (ev) => {
      const match = ev.target.value.trim().toLowerCase()
      ev.target.value = match
      this.edit(i, { match })
    })
    on('[data-ammo]', 'click', () => choosePayload(e, e.d.labels[i]))
    on('[data-point]', 'click', () => {
      if (this.picking === i) return this.cancel()
      this.picking = i
      get('[data-point]').setAttribute('aria-pressed', 'true')
      $('#previewHint').textContent = 'Click a face to set the point · Esc to cancel'
      e.render()
    })
    for (const input of card.querySelectorAll('[data-field]')) {
      const key = input.dataset.field
      const axis = Number.isInteger(+key)
      const current = () => (axis ? e.d.labels[i].point[key] : e.d.labels[i][key])
      input.oninput = () => {
        if (!Number.isFinite(input.valueAsNumber)) return
        const value = clamp(+input.value, +input.min, +input.max)
        if (current() === value) return
        const change = axis
          ? { point: e.d.labels[i].point.map((x, j) => (j === +key ? value : x)) }
          : { [key]: value }
        this.edit(i, change, true)
      }
      input.onchange = input.onblur = () => {
        e.endAdjust()
        input.value = current()
      }
    }
  }
  // Keep the controls mounted during value edits so blur doesn't swallow
  // the next click. Structural changes rebuild the affected card.
  edit(i, change, continuous = false) {
    this.e.adjust(this.changed(i, change))
    if (!continuous) this.e.endAdjust()
  }
  changed(i, change) {
    const d = this.e.d
    return { ...d, labels: d.labels.map((t, j) => (i === j ? { ...t, generated: undefined, ...change } : t)) }
  }
  update(i, change) {
    this.open = i
    const { d } = this.e
    const label = d.labels[i]
    this.e.commit(label.word === 'launcher' ? setPayload(d, label, change) : this.changed(i, change))
  }
  cancel() {
    if (this.picking == null) return false
    this.picking = null
    $('#motion [data-point][aria-pressed=true]')?.setAttribute('aria-pressed', 'false')
    $('#previewHint').textContent = 'Drag to orbit · Scroll to zoom'
    this.e.render()
    return true
  }
  pick({ panel, point }) {
    const { model, preview } = this.e
    this.update(this.picking, bindPoint(model, preview.labelRig(), { p: panel, v: point }))
  }
}
