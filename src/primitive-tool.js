import { $, toast } from './icons.js'
import { clamp, dist } from './pattern.js'
import { primitive, solids, insertPrimitive, blankForPrimitive } from './primitives.js'

const field = (id, label, value, min, max) =>
  `<label>${label}<input type="number" id="solid${id}" min="${min}" max="${max}" value="${value}"></label>`
export const primitiveUI = `<div id="solidOptions" hidden>
<label>Shape<select class="propsSelect" id="solidKind">${solids.map((name) => `<option>${name}</option>`).join('')}</select></label>
${field('Size', '<span>Size</span>', 120, 20, 500)}
${field('Depth', 'Depth', 90, 20, 500)}
${field('Height', 'Height', 140, 20, 500)}
${field('Sides', 'Sides', 8, 3, 24)}
${field('Rotation', 'Rotation °', 0, -360, 360)}
<button id="stampSolid" class="primary">Add cube</button>
</div>`

export class PrimitiveTool {
  constructor(editor) {
    this.e = editor
    $('#solidKind').onchange = () => {
      $('#solidSides').value = { Cylinder: 12, Prism: 3, Cone: 12, Pyramid: 4, Sphere: 8 }[this.kind] ?? 8
      this.options()
      this.update()
    }
    for (const input of $('#solidOptions').querySelectorAll('input')) {
      input.oninput = () => this.update()
      input.onchange = () => {
        input.value = this.number(input)
        this.update()
      }
    }
    $('#stampSolid').onclick = () => this.add()
  }
  number(input) {
    return clamp(Math.round(+input.value), +input.min, +input.max)
  }
  get kind() {
    return $('#solidKind').value
  }
  options() {
    const k = this.kind
    $('#solidOptions').hidden = this.e.tool !== 'primitive'
    const width = $('#solidSize')
    width.min = k === 'Sphere' ? 40 : 24
    width.value = this.number(width)
    $('#solidSize').previousElementSibling.textContent = ['Cube', 'Box'].includes(k) ? 'Width' : 'Diameter'
    $('#solidDepth').parentElement.hidden = k !== 'Box'
    $('#solidHeight').parentElement.hidden = ['Cube', 'Sphere'].includes(k)
    $('#solidSides').parentElement.hidden = ['Cube', 'Box'].includes(k)
    $('#solidSides').max = k === 'Sphere' ? 16 : 24
    $('#solidSides').min = k === 'Sphere' ? 4 : 3
    $('#stampSolid').textContent = 'Add ' + k.toLowerCase()
  }
  reset() {
    this.anchor = this.plan = null
  }
  update() {
    const read = (name) => this.number($('#solid' + name))
    this.plan = primitive(this.kind, {
      size: read('Size'),
      height: read('Height'),
      depth: read('Depth'),
      sides: read('Sides'),
      rotation: read('Rotation'),
      center: this.anchor ?? [500, 380],
    })
    this.e.draw()
  }
  start(p) {
    this.anchor = p
    this.update()
  }
  move(p, shift) {
    if (!this.anchor) return
    const length = dist(p, this.anchor)
    if (length > 4) {
      const step = shift ? 15 : 1
      const angle = (Math.atan2(p[1] - this.anchor[1], p[0] - this.anchor[0]) * 180) / Math.PI
      $('#solidRotation').value = step * Math.round(angle / step)
      $('#solidSize').value = clamp(Math.round(length), +$('#solidSize').min, 500)
    }
    this.update()
  }
  add() {
    if (!this.plan) this.update()
    const d = this.e.d
    try {
      const next = insertPrimitive(d, this.plan, this.e.snap ? this.e.gridKind : null)
      this.reset()
      if (this.e.commit(next)) {
        this.e.mode = 'cut'
        this.e.active = d.folds.length
        this.e.options()
        this.e.fit()
        if (!blankForPrimitive(d) && next.layout?.at(-1)?.pose?.some((v, i) => i < 3 && v))
          toast('Placed beside the existing pieces.')
      }
    } catch (error) {
      this.reset()
      this.e.draw()
      toast(error.message)
    }
  }
  draw(c, z) {
    if (!this.plan) return
    c.save()
    c.lineWidth = 2 / z
    c.beginPath()
    for (const p of this.plan.paper[0][0]) c.lineTo(...p)
    c.fillStyle = '#ffd486a8'
    c.fill()
    c.strokeStyle = '#fff1bf'
    c.stroke()
    c.setLineDash([6 / z, 4 / z])
    c.strokeStyle = '#5a3922'
    c.beginPath()
    for (const f of this.plan.folds) {
      c.moveTo(...f.a)
      c.lineTo(...f.b)
    }
    c.stroke()
    c.restore()
  }
}
