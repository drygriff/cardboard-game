import { canvas, drawInk, inkPath, atlas } from './material.js'
import { inside } from './pattern.js'
import { $, icon, toast } from './icons.js'

const defaults = ['#342722', '#fff6dc', '#da4935', '#ff992c', '#ffcc30', '#258260', '#2c86cd', '#7150af']
const hex = (rgb) => '#' + rgb.map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')
export function fromHSV(h, s, v) {
  const channel = (n) => {
    const k = (n + h / 60) % 6
    return ((255 * v) / 100) * (1 - (s / 100) * Math.max(0, Math.min(k, 4 - k, 1)))
  }
  return hex([channel(5), channel(3), channel(1)])
}
export function toHSV(value) {
  const [r, g, b] = value
    .slice(1)
    .match(/../g)
    .map((n) => parseInt(n, 16) / 255)
  const v = Math.max(r, g, b),
    d = v - Math.min(r, g, b)
  const h = !d ? 0 : v === r ? (g - b) / d : v === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [(60 * h + 360) % 360, v ? (100 * d) / v : 0, 100 * v]
}
function swatches(colours, attr = 'color') {
  return colours
    .map(
      (c) =>
        '<button data-' +
        attr +
        '="' +
        c +
        '" style="background:' +
        c +
        '" title="' +
        c +
        '" aria-label="' +
        c +
        '"></button>',
    )
    .join('')
}
export const colourUI =
  () => `<div class="paintHead"><span id="currentInk"></span><b id="inkCode"></b><button class="plain" id="dropper" aria-label="Eyedropper" title="Eyedropper (I)">${icon('dropper')}</button><button class="plain" id="addInk">${icon('plus')} Add colour</button></div>
<div id="paintSets"></div>
<dialog id="colourDialog">
<div class="between"><h2>Add colour</h2><button class="plain" id="cancelInk" aria-label="Close picker">${icon('close')}</button></div>
<div id="colourSample"></div>
<label>Hex <input type="text" id="hex" maxlength="7" autocomplete="off" spellcheck="false"></label>
${['Hue', 'Saturation', 'Value'].map((name, i) => `<label class="hsv">${name}<input type="range" id="hsv${i}" min="0" step="0.01" max="${i ? 100 : 360}"><output></output></label>`).join('')}
<div class="swatches">${swatches(defaults, 'preset')}</div>
<button id="confirmInk" class="primary">Add colour</button>
</dialog>`
export class Colours {
  constructor(editor) {
    this.editor = editor
    this.ctx = canvas(1000, 760)
    const modal = $('#colourDialog'),
      code = $('#hex')
    const sliders = [0, 1, 2].map((i) => $('#hsv' + i))
    const refresh = (updateHex = true) => {
      const [h, s, v] = sliders.map((n) => +n.value)
      if (updateHex) code.value = fromHSV(h, s, v)
      $('#colourSample').style.background = code.value
      sliders[1].style.background =
        'linear-gradient(90deg,' + fromHSV(h, 0, v) + ',' + fromHSV(h, 100, v) + ')'
      sliders[2].style.background = 'linear-gradient(90deg,black,' + fromHSV(h, s, 100) + ')'
      sliders.forEach((el, i) => (el.nextElementSibling.value = Math.round(el.value) + (i ? '%' : '°')))
      $('#confirmInk').disabled = false
    }
    const load = (value) => {
      code.value = value
      toHSV(value).forEach((v, i) => (sliders[i].value = v))
      refresh(false)
    }
    $('#addInk').onclick = () => {
      load(editor.ink)
      modal.showModal()
      code.select()
    }
    $('#cancelInk').onclick = () => modal.close()
    for (const el of modal.querySelectorAll('[data-preset]')) el.onclick = () => load(el.dataset.preset)
    for (const el of sliders) el.oninput = () => refresh()
    code.oninput = () => {
      const value = code.value.trim().replace(/^#/, '')
      $('#confirmInk').disabled = true
      if (/^[a-f0-9]{6}$/i.test(value)) load('#' + value.toLowerCase())
    }
    modal.onkeydown = (e) => {
      e.stopPropagation()
      if (e.key === 'Enter') {
        e.preventDefault()
        $('#confirmInk').click()
      }
    }
    $('#confirmInk').onclick = () => {
      modal.close()
      this.choose(code.value)
    }
    $('#dropper').onclick = () => this.toggle()
  }
  toggle() {
    this.picking = !this.picking
    this.editor.options()
  }
  // The flat colour layer excludes lighting, cardboard grain, guides and crease labels.
  // Count only ink that is still visible after further cuts or overpainting.
  visible(d) {
    if (this.paper === d.paper && this.ink === d.ink) return this.used
    this.paper = d.paper
    this.ink = d.ink
    const c = this.ctx
    c.clearRect(0, 0, 1000, 760)
    c.save()
    const box = atlas(d.paper)
    c.scale(1000 / box.size, 760 / box.size)
    c.translate(-box.left, -box.top)
    const path = new Path2D()
    for (const poly of d.paper)
      for (const ring of poly) {
        for (const [i, p] of ring.entries()) i ? path.lineTo(...p) : path.moveTo(...p)
        path.closePath()
      }
    c.clip(path, 'evenodd')
    for (const s of d.ink) drawInk(c, s, d.paper, true)
    c.restore()
    const all = [...new Set(d.ink.filter((s) => !s.erase).map((s) => s.c.toLowerCase()))]
    const keys = new Set(all.map((col) => parseInt(col.slice(1), 16)))
    const seen = new Set()
    if (keys.size) {
      const data = c.getImageData(0, 0, 1000, 760).data
      for (let i = 0; i < data.length && seen.size < keys.size; i += 4) {
        if (data[i + 3] === 255) {
          const rgb = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2]
          if (keys.has(rgb)) seen.add(rgb)
        }
      }
    }
    return (this.used = all.filter((col) => seen.has(parseInt(col.slice(1), 16))))
  }
  open(d) {
    this.picking = false
    this.session = new Set(this.visible(d))
    this.starter = !this.session.size
    this.editor.ink = this.used[0] || defaults[0]
  }
  choose(col) {
    this.session.add(col)
    if (this.editor.brush === 'eraser') this.editor.brush = 'pen'
    this.editor.ink = col
    this.picking = false
    this.editor.options()
  }
  sample(p) {
    const d = this.editor.d
    if (!d.paper.some((poly) => inside(poly, p))) return toast('Pick a point on the cardboard.')
    // Hit-test in reverse paint order so even thin strokes return the stored hex value.
    const ctx = canvas(1, 1)
    for (let i = d.ink.length - 1; i >= 0; i--) {
      const s = d.ink[i]
      if (s.pieces && !s.pieces.some((i) => inside(d.paper[i], p))) continue
      inkPath(ctx, s)
      if (s.w ? ctx.isPointInStroke(...p) : ctx.isPointInPath(...p))
        return this.choose(s.erase ? '#d49c60' : s.c.toLowerCase())
    }
    this.choose('#d49c60')
  }
  render() {
    const e = this.editor
    if (e.tool !== 'ink') this.picking = false
    $('#pattern').classList.toggle('sampling', this.picking)
    if (e.tool !== 'ink') return
    const used = this.visible(e.d)
    for (const c of used) this.session.add(c)
    const added = [...this.session].filter((c) => !used.includes(c))
    $('#currentInk').style.background = e.ink
    $('#inkCode').textContent = e.ink.toUpperCase()
    $('#dropper').classList.toggle('active', this.picking)
    $('#dropper').setAttribute('aria-pressed', this.picking)
    const group = (name, values) =>
      '<div class="colourGroup"><b>' + name + '</b><div class="swatches">' + swatches(values) + '</div></div>'
    $('#paintSets').innerHTML =
      group('On this object', used) +
      (added.length ? group('This session', added) : '') +
      (this.starter
        ? group(
            'Quick colours',
            defaults.filter((c) => !this.session.has(c)),
          )
        : '')
  }
}
