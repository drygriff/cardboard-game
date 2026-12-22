import { editHinge, hingeFor, limitAngle } from './hinges.js'
import { clamp } from './pattern.js'
import { toast } from './icons.js'

export function scrubNumbers(stage, editor) {
  let drag
  stage.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return
    const el = ev.target.closest('input[type=number],output,[data-cmd=fit]')
    if (!el) return
    const zoom = el.dataset.cmd === 'fit'
    const input = el.matches('output') ? el.closest('label')?.querySelector('input[type=range]') : el
    if (!input) return
    const start = zoom ? editor.zoom : input.valueAsNumber
    if (!Number.isFinite(start)) return
    const step = zoom || input.id === 'size' ? 0.01 : input.dataset.step ? +input.dataset.step : 1
    drag = { el, input, zoom, start, step, x: ev.clientX, id: ev.pointerId }
    el.setPointerCapture(ev.pointerId)
  })
  stage.addEventListener('pointermove', (ev) => {
    if (!drag || ev.pointerId !== drag.id) return
    const { input, el, x, step, start, zoom } = drag
    const delta = ev.clientX - x
    if (Math.abs(delta) < 4 && !drag.moved) return
    drag.moved = true
    el.classList.add('scrubbing')
    const value = start + Math.round(delta / (ev.shiftKey ? 12 : 3)) * step
    if (zoom) return editor.magnify(clamp(value, 0.07, 8) / editor.zoom)
    input.value = +clamp(
      value,
      input.min === '' ? -Infinity : +input.min,
      input.max === '' ? Infinity : +input.max,
    ).toFixed(4)
    input.dispatchEvent(new Event('input', { bubbles: true }))
    window.getSelection()?.removeAllRanges()
  })
  function end(ev) {
    if (!drag || ev.pointerId !== drag.id) return
    const { el, input, moved, zoom } = drag
    drag = null
    if (!moved) return
    el.classList.remove('scrubbing')
    const stop = (e) => {
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    stage.addEventListener('click', stop, { capture: true, once: true })
    setTimeout(() => stage.removeEventListener('click', stop, true), 0)
    if (!zoom) input.dispatchEvent(new Event('change', { bubbles: true }))
    editor.endAdjust()
  }
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) stage.addEventListener(event, end)
}
export const escapeText = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
const selected = (on) => (on ? ' selected' : '')
export const option = (i, label, on) => `<option value="${i}"${selected(on)}>${escapeText(label)}</option>`
export const numeric = (key, label, value, min, max, step = 0.05) =>
  `<label>${label}<input type="number" data-field="${key}" aria-label="${label}" value="${value}" min="${min}" max="${max}" step="any" data-step="${step}"></label>`
export function foldList(editor, rows) {
  const d = editor.d
  const groups = new Map()
  for (const [i, f] of d.folds.entries()) {
    if (!groups.has(f.group)) groups.set(f.group, [])
    groups.get(f.group).push(i)
  }
  const list = document.querySelector('#angles')
  let html = ''
  if (rows.length)
    html = `<div class="groupTools">
    <input list="groupNames" id="groupName" maxlength="36" placeholder="Group name" aria-label="Group name">
    <datalist id="groupNames">${[...groups.keys()]
      .filter(Boolean)
      .map((g) => '<option value="' + escapeText(g) + '">')
      .join('')}</datalist>
    <button id="groupFolds">Group</button><button class="plain" id="ungroupFolds">Ungroup</button></div>`
  const fields = {
    angle: ['Angle', -180, 180],
    offset: ['Bend by', -360, 360],
    min: ['Min', -180, 179],
    max: ['Max', -179, 180],
  }
  const names = []
  for (const [name, ids] of groups) {
    const members = ids.map((i) => rows[i]).join('')
    if (!name) {
      html += members
      continue
    }
    names.push(name)
    html += `<details open class="foldGroup"><summary>${escapeText(name)} · ${ids.length}</summary>
    <div class="groupEdit"><select class="propsSelect" aria-label="Group property">${Object.entries(fields)
      .map(([key, [name]]) => '<option value="' + key + '">' + name + '</option>')
      .join('')}</select>
    <input type="number" aria-label="Group value" step="any"><button>Apply</button></div>
    <div class="groupActions"><button class="plain">Select all</button><button class="plain">Power all</button><button class="plain">Passive</button></div>
    ${members}</details>`
  }
  list.innerHTML =
    html || '<p>Draw a crease across the cardboard, then drag the flap or enter an angle here.</p>'
  if (!rows.length) return
  function apply(ids, fn) {
    const scroll = list.parentElement.parentElement.scrollTop
    const folds = editor.d.folds.map((f, i) => (ids.includes(i) ? fn(f) : f))
    editor.commit({ ...editor.d, folds })
    list.parentElement.parentElement.scrollTop = scroll
  }
  const group = (remove) => {
    const ids = [...list.querySelectorAll('[data-member]:checked')].map((el) => +el.dataset.member)
    if (!ids.length) return toast('Tick the folds to group or ungroup.')
    const name = document.querySelector('#groupName').value.trim()
    if (!remove && !name) return toast('Enter a group name or choose an existing one.')
    apply(ids, (f) => ({ ...f, group: remove ? undefined : name }))
  }
  document.querySelector('#groupFolds').onclick = () => group(false)
  document.querySelector('#ungroupFolds').onclick = () => group(true)
  list.querySelectorAll('details').forEach((section, k) => {
    const ids = groups.get(names[k]),
      field = section.querySelector('select'),
      input = section.querySelector('input')
    const [all, on, off] = section.querySelectorAll('.groupActions button')
    all.onclick = () => {
      editor.joints = new Set(ids)
      editor.chooseJoint(ids[0], false, true)
    }
    function update() {
      const key = field.value
      const [, min, max] = fields[key]
      input.min = min
      input.max = max
      const first = editor.d.folds[ids[0]]
      input.value = key === 'angle' ? +first.angle.toFixed(2) : key === 'offset' ? 0 : hingeFor(first)[key]
    }
    field.onchange = update
    update()
    function change(key, v) {
      apply(ids, (f) => {
        if (key === 'angle' || key === 'offset')
          return { ...f, angle: limitAngle(f, key === 'angle' ? v : f.angle + v) }
        return editHinge(f, key, v)
      })
    }
    on.onclick = () => change('powered', true)
    off.onclick = () => change('powered', false)
    section.querySelector('.groupEdit button').onclick = () => {
      if (Number.isFinite(input.valueAsNumber))
        change(field.value, clamp(+input.value, +input.min, +input.max))
    }
  })
}
