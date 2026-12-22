import { noteName, voices } from './notes.js'
import { sound } from './audio.js'
import { $, icon, toast } from './icons.js'
import { escapeText as esc, option, numeric } from './controls.js'
import { clamp } from './pattern.js'
import { labelGroups, matches } from './ideas.js'
import { interpret, labelFor, normalize } from './vocabulary.js'
import {
  labels,
  aiModes,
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
  const gate = t.word === 'portal'
  const point = (def.pointName ?? 'Point').toLowerCase()
  return `<details class="labelCard" name="settings" data-tag="${i}" ${open ? 'open' : ''}>
    <summary>${labelMark(t.word)}${t.word}<small>${active ? '' : 'Inactive · '}Piece ${t.piece + 1}</small>${icon('down')}</summary>
    <div>
    ${active ? '' : '<button class="primary" data-first>Make active</button>'}
    ${def.requires && !tag(e.d, def.requires) ? '<button class="plain" data-requires>Add Creature to enable this label</button>' : ''}
    ${t.word === 'creature' ? '' : '<p>' + def.hint + '</p>'}
    <label>Attach to<select class="propsSelect" data-piece>${e.d.paper.map((_, j) => option(j, 'Piece ' + (j + 1), j === t.piece)).join('')}</select></label>
    ${t.word === 'launcher' ? payloadButton(e, t) : ''}
    ${
      t.word === 'musical'
        ? `<label>Instrument<select data-voice class="propsSelect">${Object.entries(voices)
            .map(([v, name]) => option(v, name, v === t.voice))
            .join('')}</select></label>`
        : ''
    }
    ${def.fields ? fields(t, def.fields) : ''}
    ${t.word === 'musical' ? '<button data-listen class="plain">' + icon('sound') + ' Play <span>' + noteName(t.pitch) + '</span></button>' : ''}
    ${
      t.word === 'creature'
        ? `<div class="row"><label><input type="checkbox" data-behaviour ${defaultBehaviour(t, e.d) !== 'off' ? 'checked' : ''}> AI</label>
      <label><input type="checkbox" data-ik ${t.ik ? 'checked' : ''}> Walking ground IK</label></div>
      <label>AI behaviour<select data-nature class="propsSelect">${Object.entries(aiModes)
        .map(([value, name]) => option(value, name, enabledBehaviour(t) === value))
        .join('')}</select></label>`
        : ''
    }
    ${
      t.point
        ? `<button class="plain" data-point aria-pressed="false">${icon('target')} Pick ${point} on model</button>
      <div class="triple">${t.point.map((v, j) => numeric(j, 'XYZ'[j], v, -pointLimit, pointLimit)).join('')}</div>
      ${fields(t, directionFields)}`
        : ''
    }
    ${'match' in def.defaults ? `<label>${gate ? 'Portal link' : 'Preferred match'}<input data-match type="text" maxlength="${matchLength}" value="${esc(t.match ?? '')}" placeholder="${gate ? 'Default' : 'Any'}"></label>${gate ? '' : '<p>Use the same word on an object and target to make that pairing more likely.</p>'}` : ''}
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
      <div class="wordChips" id="labelGroups" aria-label="Label groups">${Object.keys(labelGroups)
        .map((key) => '<button class="plain" data-group-name="' + key + '">' + key + '</button>')
        .join('')}</div>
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
    for (const btn of $('#labelGroups').children)
      btn.onclick = () => {
        this.group = btn.dataset.groupName
        this.suggest('')
      }
    this.suggest('')
    for (const card of panel.querySelectorAll('.labelCard')) this.wireCard(card)
  }
  suggest(value) {
    const query = normalize(value)
    const word = labelFor(query)
    const group = this.group ?? 'Play'
    const choices = query ? matches(query) : labelGroups[group]
    $('#labelGroups').hidden = !!query
    for (const btn of $('#labelGroups').children)
      btn.setAttribute('aria-pressed', btn.dataset.groupName === group)
    const list = $('#quickTags')
    list.innerHTML = choices
      .map(
        (name) =>
          `<button class="plain" data-word="${esc(name)}" title="${esc(labels[labelFor(name)].hint)}">${icon('plus')}${esc(name)}</button>`,
      )
      .join('')
    for (const btn of list.children) btn.onclick = () => this.add(btn.dataset.word)
    list.hidden = !choices.length
    const hint = $('#labelHint')
    hint.hidden = !query && !!this.e.d.labels?.length
    hint.textContent = word
      ? 'Adds ' +
        word +
        (labels[word].requires && !tag(this.e.d, labels[word].requires) ? ' and Creature' : '') +
        '. ' +
        labels[word].hint
      : query
        ? choices.length
          ? 'Choose a noun or type its full name.'
          : 'No match. Try a noun like dog or hoop.'
        : 'Search by name or choose a label above.'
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
    const list = [...(e.d.labels ?? [])]
    const needed = labels[word].requires
    if (needed && !tag(e.d, needed)) list.push(newLabel(needed, t.piece, interpret(name)))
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
    on('[data-requires]', 'click', () => this.add('creature'))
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
    on('[data-voice]', 'change', (ev) => this.edit(i, { voice: ev.target.value }))
    on('[data-listen]', 'click', () => sound(0, e.d.labels[i]))
    on('[data-nature]', 'change', (ev) => {
      const nature = ev.target.value
      this.edit(i, { nature, behaviour: get('[data-behaviour]').checked ? nature : 'off' })
    })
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
        const value = clamp(
          key === 'pitch' && e.d.labels[i].word === 'musical' ? Math.round(+input.value) : +input.value,
          +input.min,
          +input.max,
        )
        if (current() === value) return
        const change = axis
          ? { point: e.d.labels[i].point.map((x, j) => (j === +key ? value : x)) }
          : { [key]: value }
        this.edit(i, change, true)
        if (e.d.labels[i].word === 'musical') get('[data-listen] span').textContent = noteName(value)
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
