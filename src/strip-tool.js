import { nearestEdge, strip, wrapEdge } from './shapes.js'
import { clamp, dist, maxFolds } from './pattern.js'
import { $, toast } from './icons.js'

export const stripUI = `<div id="stripOptions" hidden>
<label>Edges <input id="edges" type="number" min="1" value="4" max="65"></label>
<label>Width <input id="stripWidth" type="number" min="4" max="600" value="80"></label>
<label>Rotation ° <input id="stripTurn" type="number" min="-360" max="360" value="0"></label>
<label><input type="checkbox" checked id="stripGlue"> Fit & glue in 3D</label>
<button class="primary" id="addStrip">Add strip</button><button class="plain" id="repick">Pick another edge</button>
</div>`
export class StripTool {
  constructor(editor) {
    this.e = editor
    // Moving into the sidebar should not carry the strip away from its edge.
    editor.el.onpointerleave = () => {
      if (this.edge && !this.anchor) {
        this.origin = this.edge.path[0]
        this.snap = true
        this.update()
      }
    }
    $('#addStrip').onclick = () => this.add()
    $('#repick').onclick = () => this.reset()
    for (const el of document.querySelectorAll('#stripOptions input[type=number]')) {
      el.oninput = () => {
        if (el.id === 'stripTurn') this.snap = false
        this.update()
      }
      el.onchange = () => {
        el.value = clamp(Math.round(+el.value), +el.min, +el.max)
        this.update()
      }
    }
  }
  reset() {
    this.edge = this.hover = this.plan = this.anchor = null
    $('#stripOptions').hidden = true
    this.e.draw()
  }
  start(p) {
    if (this.edge) {
      this.anchor = p
      this.origin = p
      this.snap = true
      this.update()
      return
    }
    const edge = nearestEdge(this.e.d, p, 14 / this.e.z)
    if (!edge) return toast('Click an outline edge to start the strip.')
    this.edge = edge
    this.hover = null
    this.origin = edge.path[0]
    this.snap = true
    $('#stripOptions').hidden = false
    $('#edges').max = Math.min(edge.path.length - 1, maxFolds + 1 - this.e.d.folds.length)
    $('#edges').value = $('#edges').max
    $('#stripTurn').value = 0
    this.update()
  }
  move(p) {
    if (!this.edge) {
      this.hover = nearestEdge(this.e.d, p, 14 / this.e.z)
      this.e.draw()
    } else if (this.anchor) {
      if (dist(p, this.anchor) > 4) {
        const t = this.plan.at(0),
          u = this.plan.at(1)
        const w = Math.abs((p[1] - t[1]) * (u[0] - t[0]) - (p[0] - t[0]) * (u[1] - t[1]))
        $('#stripWidth').value = clamp(Math.round(w), 4, 600)
      }
      this.update()
    } else {
      this.origin = p
      this.snap = true
      this.update()
    }
  }
  update() {
    if (!this.edge) return
    const val = (id) => {
      const el = $(id)
      return clamp(Math.round(+el.value), +el.min, +el.max)
    }
    this.plan = strip(
      this.edge,
      val('#edges'),
      this.origin,
      val('#stripTurn'),
      val('#stripWidth'),
      this.snap && this.e.cutSnap ? 16 / this.e.z : 0,
    )
    $('#addStrip').textContent = 'Add strip · ' + Math.round(this.plan.length) + ' long'
    this.e.draw()
  }
  add() {
    if (!this.plan) return
    this.anchor = null
    try {
      const start = this.e.d.folds.length
      const next = wrapEdge(this.e.d, this.edge, this.plan, $('#stripGlue').checked)
      if (this.e.commit(next)) {
        this.e.active = start
        this.reset()
        this.e.fit()
        this.e.render()
      }
    } catch (error) {
      toast(error.message)
    }
  }
  draw(c, z) {
    const edge = this.edge || this.hover
    if (!edge) return
    const path = (ps) => {
      c.beginPath()
      for (const p of ps) c.lineTo(...p)
      c.stroke()
    }
    c.save()
    c.strokeStyle = '#ffca42'
    c.lineWidth = 5 / z
    path(edge.path.slice(0, 2))
    if (this.plan) {
      c.strokeStyle = this.plan.snapped ? '#90ffcb' : '#fff4d5'
      c.lineWidth = 2 / z
      path([...this.plan.outline, this.plan.outline[0]])
      c.fillStyle = c.strokeStyle + '62'
      c.fill()
      c.setLineDash([6 / z, 4 / z])
      for (const f of this.plan.folds) path([f.a, f.b])
    }
    c.restore()
  }
}
