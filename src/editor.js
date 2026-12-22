import { limitAngle } from './hinges.js'
import { smartButton, foldTools, hingeUI, wireHinge, configureMode, positionValues } from './folding.js'
import { CutSelection, selectionUI } from './selection.js'
import { snapCut } from './snapping.js'
import { recut } from './assembly.js'
import { sensitivity } from './settings.js'
import { $, icon, toast } from './icons.js'
import { Colours, colourUI } from './colours.js'
import { Preview } from './preview.js'
import {
  validate,
  sheet,
  rect,
  oval,
  clamp,
  simplify,
  round,
  dist,
  cut,
  slit,
  inside,
  compile,
} from './pattern.js'
import { DesignLibrary, libraryUI } from './library.js'
import { timelineUI } from './timeline.js'
import { jointUI, wireScene, changeAngle } from './joints.js'
import { Description, describeUI } from './describe-ui.js'
import { LabelEditor } from './labels-ui.js'
import { Animator } from './animator.js'
import { regular } from './shapes.js'
import { filterFolds, withIdle } from './motion.js'
import { foldList, scrubNumbers } from './controls.js'
import { PrimitiveTool, primitiveUI } from './primitive-tool.js'
import { StripTool, stripUI } from './strip-tool.js'
import { atlas, kraftFill, drawInk } from './material.js'

import { drawGrid, gridRect, nearest, touchesCrease } from './grid.js'
const tools = {
  select: [
    'Select',
    'Drag a piece to move it. Shift-click or drag a box from empty space to select several. Use arrow keys to nudge, Shift for fine moves, and Ctrl/Cmd+C or V to copy or paste.',
  ],
  free: ['Freehand', 'Drag a loop to cut a custom shape. Release to close it.'],
  line: ['Line cut', 'Drag to cut a straight slit. Go past both edges to split a piece.'],
  poly: ['Polygon', 'Click each corner, then click the first point or press Enter.'],
  regular: ['Regular polygon', 'Drag from the centre to a corner. The direction sets the rotation.'],
  wrap: [
    'Edge strip',
    'Click an edge, then drag to set strip width. Start near that edge to snap. R rotates. Esc picks another edge.',
  ],
  rect: ['Rectangle', 'Drag between opposite corners. Hold Shift for a square.'],
  oval: ['Ellipse', 'Drag to draw an oval. Hold Shift for a circle.'],
  fold: [
    'Crease',
    'Drag across a flap. The crease extends to its edges. Drag an end to adjust it, then open Fold.',
  ],
  erase: ['Erase folds', 'Click a crease or swipe through several. Undo restores the whole stroke.'],
  ink: ['Draw', 'Draw, fill a panel, or erase ink to reveal the cardboard.'],
  base: ['Base', 'Click a panel to keep it still when folding.'],
  primitive: [
    'Primitives',
    'Click to place or drag to set size and rotation. Shift locks 15° steps. On a fresh sheet the net replaces the blank. Overlapping nets go beside your work.',
  ],
}
const button = (id, label, ico, cls = 'plain') =>
  '<button class="' +
  cls +
  '" data-cmd="' +
  id +
  '" title="' +
  label +
  '" aria-label="' +
  label +
  '">' +
  icon(ico) +
  '</button>'
const pick = (name, values) =>
  '<div class="choices">' +
  values
    .map(([value, label]) => '<button class="plain" data-' + name + '="' + value + '">' + label + '</button>')
    .join('') +
  '</div>'
const stage = $('#studio')
const $s = (s) => stage.querySelector(s)
const colors = { keep: '#157862', cut: '#bf3928', add: '#1763af' }
const groups = {
  Shapes: ['rect', 'oval', 'poly', 'regular', 'primitive'],
  More: ['line', 'wrap', 'erase', 'base'],
}
const toolButton = (name) =>
  `<button class="plain" data-draw="${name}" title="${tools[name][0]}">${icon(name)}<span>${tools[name][0]}</span></button>`
function menus(open) {
  for (const name of Object.keys(groups)) {
    const menu = $('#cut' + name)
    const trigger = $s('[data-tools="' + name + '"]')
    menu.hidden = name !== open
    trigger.setAttribute('aria-expanded', !menu.hidden)
    if (!menu.hidden) {
      const top = trigger.getBoundingClientRect().top - $s('.flat').getBoundingClientRect().top
      menu.style.top = Math.max(6, Math.min(top, $s('.flat').clientHeight - menu.offsetHeight - 6)) + 'px'
    }
  }
}
const html = `
<div class="editorTop between">
 <div class="row">${button('exit', 'Close editor', 'close')}<input id="title" maxlength="36" aria-label="Design name" autocapitalize="sentences">
 ${button('undo', 'Undo (Ctrl Z)', 'undo')}${button('redo', 'Redo (Ctrl Y)', 'redo')}</div>
 <div class="steps row"><button class="plain active" data-cmd="pattern">${icon('cut')} Cut</button><button class="plain" data-cmd="folds">${icon('box')} Fold <small></small></button><button class="plain" data-cmd="describe">${icon('tags')} Describe</button>
 <details id="advanced"><summary>Advanced ${icon('down')}</summary><nav><button class="plain" data-cmd="animate">${icon('animate')} Animate</button><button class="plain" data-cmd="labels">${icon('tags')} Labels</button></nav></details></div>
 <div class="row">${button('new', 'New sheet', 'new')}${button('load', 'Design library', 'folder')}${button('save', 'Save to this browser', 'save')}<button class="primary" id="place" data-cmd="place">Place object</button></div>
</div>
<div class="work">
 <aside class="tools">
 ${['select', 'free', 'ink', 'fold'].map(toolButton).join('')}
 <hr>
 ${Object.keys(groups)
   .map(
     (name) =>
       `<button class="plain" data-tools="${name}" aria-label="${name}" aria-controls="cut${name}" aria-expanded="false">${icon(name === 'Shapes' ? 'shapes' : 'more')}<span>${name}</span>${icon('arrow')}</button>`,
   )
   .join('')}
 </aside>
 <div class="flat"><canvas id="pattern" aria-label="Cutting area"></canvas>
 ${Object.entries(groups)
   .map(
     ([name, ids]) =>
       `<div class="cutMenu paper" id="cut${name}" hidden>${ids.map(toolButton).join('')}</div>`,
   )
   .join('')}
 <div class="zoom row">${button('minus', 'Zoom out', 'minus')}<button data-cmd="fit" class="plain" title="Fit sheet">100%</button>${button('plus', 'Zoom in', 'plus')}<button class="plain" data-cmd="grid">${icon('grid')} Snap</button><select id="gridKind" aria-label="Grid shape" title="Grid shape"><option value="square">Square</option><option value="triangle">Triangular</option><option value="hex">Hexagonal</option></select></div>
 <div class="hint"></div>${smartButton('Cut')}</div>
 ${foldTools()}
 <div class="preview"><svg id="guideMap"></svg><section id="arrangeBar" hidden></section><canvas id="preview" aria-label="Fold preview"></canvas>${jointUI}<div id="previewHint">Drag to orbit</div>${button('reset', 'Reset view', 'home')}</div>
 ${timelineUI}
 <aside class="properties">
 <section id="cutOptions">
 <h3 id="toolTitle"></h3>${selectionUI}
 <div id="cutMode">${pick('mode', [
   ['keep', 'Keep inside'],
   ['cut', 'Cut away'],
   ['add', 'Add'],
 ])}</div>
 <label id="regularOptions" hidden>Sides <input id="sides" type="number" value="6" min="3" max="64"></label>
 ${primitiveUI}
 ${stripUI}
 <div id="inkOptions">${pick('brush', [
   ['pen', 'Marker'],
   ['fill', 'Fill panel'],
   ['eraser', 'Eraser'],
 ])}</div>
 <label id="detail" hidden>Detail <input type="range" min="0" max="100" value="25"><output>25</output></label>
 <label id="weight">Width <input type="range" min="2" max="100" value="14"><output></output></label>
 <div id="paints">${colourUI()}</div>
 <p id="details"></p>
 <button class="plain" data-cmd="eraseAll">Clear all creases</button>
 <button class="primary" data-cmd="finish" hidden>Close polygon</button>
 <button class="plain" data-cmd="folds">Adjust folds ${icon('arrow')}</button>
 </section>
 ${describeUI}<div id="assembly" hidden></div><section id="angleOptions">
 <div class="between"><h3>Joints</h3><button class="plain" data-cmd="flatten">Flatten</button></div>
 <div id="angles"></div>
 <button data-cmd="another" class="plain">${icon('plus')} Draw crease</button>
 </section>
 <div id="motion" hidden></div>
 <section class="objectOptions">
 <h3>Object</h3>
 <label>Size <input id="size" type="range" min=".3" max="2.5" step=".01"><output></output></label>
 <label><input type="checkbox" id="stand"> Stand upright</label>
 <button class="plain" data-cmd="copy">${icon('copy')} Place as copy</button>
 </section>
 </aside>
</div>
${libraryUI}
<dialog id="detectionReport" aria-labelledby="trialTitle">
<header><h2 id="trialTitle">Detection test</h2><button class="plain" id="closeReport" aria-label="Close">${icon('close')}</button></header>
<p id="trialSummary"></p>
<label>What should happen?<textarea id="trialNotes" rows="3" maxlength="3000" placeholder="The two short creases should both bend the left knee…"></textarea></label>
<p>Includes the input, predictions, current sheet and embedded payloads. Share the JSON file for debugging. Nothing is uploaded.</p>
<button id="exportReport" class="primary">${icon('download')} Export detection report</button>
</dialog>
`
function trace(c, points, close = false) {
  c.beginPath()
  for (const [x, y] of points) c.lineTo(x, y)
  if (close) c.closePath()
}
function outline(type, points) {
  if (type === 'regular')
    return regular(points[0], points.at(-1), clamp(Math.round(+$('#sides').value), 3, 64))
  const [[x, y]] = points,
    [u, v] = points.at(-1)
  if (type === 'rect') return rect(x, y, u - x, v - y)
  if (type === 'oval') return oval((x + u) / 2, (y + v) / 2, (u - x) / 2, (v - y) / 2, 56).map(round)
  return points
}

export class Editor {
  constructor(place, closed) {
    this.place = place
    this.closed = closed
    stage.innerHTML = html
    this.el = $('#pattern')
    this.selection = new CutSelection(this)
    this.colours = new Colours(this)
    this.brush = 'pen'
    this.width = 14
    this.detail = 25
    $s('#detail input').oninput = (e) => {
      this.detail = +e.target.value
      $s('#detail output').value = this.detail
    }
    this.slit = 5
    this.mode = 'keep'
    this.cutSnap = false
    this.foldSnap = true
    this.snap = false
    this.joints = new Set()
    this.multi = false
    this.showJoints = true
    wireScene(this)
    this.labelEditor = new LabelEditor(this)
    this.animator = new Animator(this)
    this.description = new Description(this)
    this.library = new DesignLibrary(this)
    stage.addEventListener('pointerdown', (ev) => {
      if (!ev.target.closest('[data-tools],.cutMenu')) menus()
      if (!ev.target.closest('#advanced')) $('#advanced').open = false
    })
    $('#foldDetails').onclick = () => {
      const on = stage.classList.toggle('inspecting')
      $('#foldDetails').classList.toggle('active', on)
      $('#foldDetails').setAttribute('aria-pressed', on)
    }
    $('#standQuick').onclick = () => this.commit({ ...this.d, stand: !this.d.stand })
    this.solid = new PrimitiveTool(this)
    this.strip = new StripTool(this)
    scrubNumbers(stage, this)
    $('#sides').onchange = (e) => (e.target.value = clamp(Math.round(+e.target.value), 3, 64))
    this.gridKind = 'square'
    $('#gridKind').onchange = (e) => {
      this.gridKind = e.target.value
      this.snap = true
      this.options()
      this.draw()
    }
    this.zoom = 1
    this.pan = [0, 0]
    const el = this.el
    el.oncontextmenu = (e) => e.preventDefault()
    el.onpointerdown = (e) => this.start(e)
    el.onpointermove = (e) => this.move(e)
    el.onpointerup = (e) => this.finish(e)
    el.onpointercancel = () => this.cancel()
    el.addEventListener('pointerleave', () => {
      if (this.brushTip) {
        this.brushTip = null
        this.draw()
      }
    })
    el.onwheel = (e) => {
      e.preventDefault()
      this.magnify(Math.exp(-e.deltaY * 0.001 * sensitivity('zoom')), e)
    }
    el.ondblclick = () => this.finishPoly()
    stage.onclick = (e) => this.click(e.target.closest('button'), e)
    $s('#weight input').oninput = (e) => {
      this[this.tool === 'line' ? 'slit' : 'width'] = +e.target.value
      this.options()
    }
    $('#title').oninput = (e) => {
      this.d = { ...this.d, name: e.target.value.trim() || 'Untitled' }
    }
    $('#stand').onchange = (e) => this.commit({ ...this.d, stand: e.target.checked })
    $('#size').oninput = (e) => this.adjust({ ...this.d, scale: +e.target.value })
    $('#size').onchange = () => this.endAdjust()
    new ResizeObserver(() => {
      if (this.open) {
        this.draw()
        this.preview?.draw()
      }
    }).observe(this.el)
    new ResizeObserver(() => {
      if (this.open) this.preview?.draw()
    }).observe($('#preview'))
  }
  show(item) {
    this.animator.reset()
    this.open = true
    stage.classList.remove('inspecting')
    $('#foldDetails').classList.remove('active')
    $('#foldDetails').setAttribute('aria-pressed', false)
    this.id = item?.id
    this.file = (!item && this.draft && this.draftFile) || {}
    this.d = withIdle(structuredClone(item?.source || item?.d || this.draft || sheet()))
    this.strip.reset()
    this.colours.open(this.d)
    this.history = []
    this.future = []
    this.adjusting = null
    this.model = compile(this.d)
    this.active = 0
    this.joints.clear()
    this.multi = false
    this.tool = 'free'
    this.brush = 'pen'
    this.mode = item || this.draft ? 'cut' : 'keep'
    stage.hidden = false
    $('#hud').hidden = true
    this.piece = 0
    this.arranging = false
    this.source = null
    this.glueMode = null
    if (!this.preview) this.preview = new Preview($('#preview'), this)
    this.preview.reset()
    if (this.d.stand) this.preview.pitch = 0.37
    this.fit()
    this.tab('pattern')
  }
  close(placed = false) {
    if (!this.id) {
      this.draft = placed ? null : this.d
      this.draftFile = placed ? null : this.file
    }
    this.animator.reset()
    this.description.stop()
    this.open = false
    stage.hidden = true
    $('#hud').hidden = false
    this.library.close()
    $('#payloadPicker')?.close()
    $('#detectionReport').close()
    this.preview.gesture = null
    this.preview.clear()
    this.closed()
  }
  available() {
    return this.animating ? this.animator.channels : this.d.folds.map((_, i) => i)
  }
  selectedJoints() {
    return [...this.joints]
  }
  chooseJoint(i, add = false, keep = false) {
    if (!this.available().includes(i)) return
    this.animator.timeline.whole = false
    if (add && this.joints.has(i)) {
      this.joints.delete(i)
      this.active = [...this.joints].at(-1) ?? i
    } else {
      if (!add && (!keep || !this.joints.has(i))) this.joints.clear()
      this.joints.add(i)
      this.active = i
    }
    this.values()
    this.render()
    if (this.joints.has(i) && this.folded) {
      const row = document.querySelector(this.animating ? '[data-channel="' + i + '"]' : '.foldRow.highlight')
      if (row) {
        const group = row.closest('details')
        if (group) group.open = true
        row.scrollIntoView({ block: 'nearest' })
      }
      if (this.animating) {
        const track = $('[data-lane="' + i + '"]')
        if (track) {
          const area = $('#tracks').getBoundingClientRect(),
            r = track.getBoundingClientRect()
          const top = area.top + $('.ruler').offsetHeight
          if (r.top < top) $('#tracks').scrollTop += r.top - top
          else if (r.bottom > area.bottom) $('#tracks').scrollTop += r.bottom - area.bottom
        }
      }
    }
  }
  changeAngle(i, value, snap) {
    changeAngle(this, i, value, snap)
  }
  get folded() {
    return this.page !== 'pattern'
  }
  get animating() {
    return this.page === 'animate'
  }
  get describing() {
    return this.page === 'describe'
  }
  get labelling() {
    return this.page === 'labels'
  }
  tab(page, word) {
    this.animator.stop()
    this.description.stop()
    this.labelEditor.picking = null
    this.glueMode = null
    this.cancel()
    if (page === 'folds' && !this.folded) this.arranging = this.d.paper.length > 1 && !this.d.folds.length
    if (page !== 'folds') this.arranging = false
    this.page = page
    const advanced = this.labelling || this.animating
    $('#advanced').open = false
    $('#advanced summary').classList.toggle('active', advanced)
    $('#advanced summary').firstChild.textContent = this.labelling
      ? 'Labels '
      : this.animating
        ? 'Animate '
        : 'Advanced '
    for (const btn of stage.querySelectorAll('.steps [data-cmd]')) {
      const active = btn.dataset.cmd === page
      btn.classList.toggle('active', active)
      btn.setAttribute('aria-pressed', active)
    }
    stage.classList.toggle('folded', this.folded)
    stage.classList.toggle('bending', page === 'folds')
    stage.classList.toggle('describing', this.describing)
    stage.classList.toggle('labelling', this.labelling)
    stage.classList.toggle('animating', this.animating)
    $('#description').hidden = !this.describing
    $('#timeline').hidden = true
    $('#motion').hidden = !advanced
    $s('.properties').scrollTop = 0
    if (this.labelling) this.labelEditor.open = this.d.labels?.findIndex((t) => t.word === word)
    this.refresh()
    if (this.labelling && word) this.labelEditor.reveal()
  }
  options() {
    configureMode(this)
    $s('[data-cmd=copy]').hidden = !this.id
    if (this.folded) return
    this.selection.render()
    this.colours.render()
    for (const [key, value] of Object.entries({
      draw: this.tool,
      mode: this.mode,
      color: this.ink,
      brush: this.brush,
    })) {
      stage
        .querySelectorAll('[data-' + key + ']')
        .forEach((b) => b.classList.toggle('active', b.dataset[key] === value))
    }
    $('#cutMode').hidden = !['free', 'poly', 'oval', 'rect', 'regular'].includes(this.tool)
    this.solid.options()
    for (const [name, items] of Object.entries(groups)) {
      const trigger = $s('[data-tools="' + name + '"]')
      const current = items.includes(this.tool)
      trigger.classList.toggle('active', current)
      trigger.querySelector('span').textContent = current ? tools[this.tool][0] : name
      trigger.querySelector('svg').outerHTML = icon(
        current ? this.tool : name === 'Shapes' ? 'shapes' : 'more',
      )
    }
    $('#regularOptions').hidden = this.tool !== 'regular'
    $('#toolTitle').textContent = tools[this.tool][0]
    $('#details').textContent = this.colours.picking
      ? 'Click the cardboard to sample a colour.'
      : tools[this.tool][1] +
        (!$('#cutMode').hidden && this.mode === 'add' ? ' Leave a gap to make a separate piece.' : '')
    $('#inkOptions').hidden = this.tool !== 'ink'
    const drawing = this.tool === 'ink' && this.brush !== 'fill'
    $('#paints').hidden = this.tool !== 'ink' || this.brush === 'eraser'
    $('#detail').hidden = this.snap || (!drawing && this.tool !== 'free')
    $('#weight').hidden = !(this.tool === 'line' || drawing)
    const v = this.tool === 'line' ? this.slit : this.width
    $s('#weight input').value = v
    $s('#weight output').value = v
    $s('[data-cmd=grid]').classList.toggle('active', this.snap)
    $s('[data-cmd=grid]').setAttribute('aria-pressed', this.snap)
    $s('[data-cmd=eraseAll]').hidden = !['erase', 'fold'].includes(this.tool) || !this.d.folds.length
    $s('[data-cmd=finish]').hidden = this.tool !== 'poly'
    $s('#cutOptions [data-cmd=folds]').hidden = !this.d.folds.length
    $s('.hint').textContent =
      this.d.paper.length > this.model.links.length + 1
        ? 'Loose cuts move independently. Arrange & glue them in Fold.'
        : this.tool === 'poly'
          ? tools.poly[1]
          : 'Scroll to zoom  ·  Right drag to pan'
  }
  values() {
    positionValues(this)
    $('#size').value = this.d.scale
    $s('.objectOptions output').value = Math.round(this.d.scale * 100) + '%'
    $('#stand').checked = this.d.stand
    $s('[data-cmd=undo]').disabled = !this.history.length
    $s('[data-cmd=redo]').disabled = !this.future.length
    if (this.page !== 'folds' || this.arranging) return
    for (const [i, f] of this.d.folds.entries()) {
      const row = $s('[data-fold="' + i + '"]')
      if (!row) continue
      for (const input of row.querySelectorAll('input[data-angle]'))
        if (input !== document.activeElement) input.value = +f.angle.toFixed(2)
      row.classList.toggle('highlight', this.active === i && this.joints.has(i))
      row.classList.toggle('chosen', this.joints.has(i))
      row.querySelector('[data-member]').checked = this.joints.has(i)
      const num = row.querySelector('[data-angle]')
      num.min = f.hinge?.min ?? -180
      num.max = f.hinge?.max ?? 180
      for (const el of row.querySelectorAll('[data-h][type=number]'))
        if (el !== document.activeElement && f.hinge) el.value = f.hinge[el.dataset.h]
    }
  }
  refresh() {
    $('#title').value = this.d.name
    $('#place').textContent = this.id ? 'Update object' : 'Place object'
    $s('.steps small').textContent = this.d.folds.length || ''
    this.active = clamp(this.active, 0, Math.max(this.d.folds.length - 1, 0))
    const allowed = this.available()
    this.joints = new Set([...this.joints].filter((i) => allowed.includes(i)))
    if (allowed.length) {
      if (!allowed.includes(this.active)) this.active = [...this.joints][0] ?? allowed[0]
      if (!this.joints.has(this.active)) this.joints = new Set([this.active])
    }
    this.options()
    if (this.describing) this.description.refresh()
    else if (this.labelling) this.labelEditor.refresh()
    else if (this.animating) {
      $('#previewHint').textContent = 'Drag a flap to key · Shift-click to select · Right drag to orbit'
      this.animator.refresh()
    } else if (this.page === 'folds' && !this.arranging) this.foldRows()
    this.values()
    this.render()
  }
  foldRows() {
    foldList(
      this,
      this.d.folds.map(
        (f, i) => `<div data-fold="${i}" class="foldRow">
 <div class="between"><input type="checkbox" data-member="${i}" aria-label="Group fold ${i + 1}"><button class="plain" data-cmd="select"><b>${i + 1}</b> Fold ${i + 1} ${f.hinge?.powered ? icon('powered') : f.hinge ? icon('joint') : ''}</button>
 <div class="row"><input data-angle type="number" min="${f.hinge?.min ?? -180}" max="${f.hinge?.max ?? 180}" step="any" aria-label="Angle ${i + 1}">°
 ${button('flip', 'Reverse fold', 'flip')}${button('remove', 'Remove fold', 'delete')}</div></div>
 ${hingeUI(f, i)}
 </div>`,
      ),
    )
    for (const row of stage.querySelectorAll('.foldRow')) {
      const i = +row.dataset.fold
      wireHinge(this, row, i)
      row.querySelector('[data-member]').onchange = (ev) => {
        if (ev.target.checked !== this.joints.has(i)) this.chooseJoint(i, true)
        ev.target.checked = this.joints.has(i)
      }
      for (const input of row.querySelectorAll('input[data-angle]')) {
        const apply = () => {
          if (!input.value) return
          this.active = i
          this.changeAngle(i, +input.value, false)
        }
        input.onfocus = () => {
          this.chooseJoint(i, false, true)
        }
        input.oninput = apply
        input.onchange = () => {
          apply()
          this.endAdjust()
          input.value = +this.d.folds[i].angle.toFixed(2)
        }
        input.onblur = () => {
          this.endAdjust()
          input.value = +this.d.folds[i].angle.toFixed(2)
        }
      }
    }
  }
  angle(i, angle) {
    angle = limitAngle(this.d.folds[i], angle)
    return { ...this.d, folds: this.d.folds.map((f, j) => (i === j ? { ...f, angle } : f)) }
  }
  render() {
    if (this.describing) return this.description.render()
    if (this.animating) return this.animator.preview()
    if (this.labelling) return this.preview.show(this.d, this.model, -1, this.labelEditor.picking == null)
    if (!this.folded) this.draw()
    this.preview.show(this.d, this.model, this.folded ? -1 : this.tool === 'fold' ? this.active : -1)
  }
  record(d) {
    this.history.push({ d, file: this.file })
    if (this.history.length > 65) this.history.shift()
    this.future = []
  }
  adjust(next) {
    try {
      // A clip or label edit cannot change the mesh. Still check the saved values.
      let model = this.model
      if (next.folds === this.d.folds && (next.clips !== this.d.clips || next.labels !== this.d.labels))
        validate(next)
      else model = compile(next)
      this.adjusting ??= this.d
      this.d = next
      this.model = model
      this.render()
    } catch (e) {
      toast(e.message)
    }
    this.values()
  }
  endAdjust() {
    if (this.adjusting) {
      this.record(this.adjusting)
      this.adjusting = null
      if (this.animating) this.animator.timeline.build()
      this.values()
    }
  }
  commit(next, record = true, file = this.file) {
    try {
      next = withIdle(next, file === this.file ? this.d : undefined)
      let model = compile(next)
      if (model.hinges.some((g) => !g.length)) {
        next = filterFolds(next, (f, i) => model.hinges[i].length)
        model = compile(next)
        toast('A crease missed the cardboard and was removed.')
      }
      if (record) this.record(this.d)
      if (this.d.paper !== next.paper) this.selection.clear()
      this.solid.reset()
      this.file = file
      if (this.d.folds.length !== next.folds.length || this.d.paper !== next.paper) this.joints.clear()
      this.d = next
      this.model = model
      this.strip.reset()
      this.refresh()
      return true
    } catch (e) {
      toast(e.message)
      return false
    }
  }
  undo(redo = false) {
    this.cancel()
    const a = redo ? this.future : this.history,
      b = redo ? this.history : this.future
    if (a.length) {
      b.push({ d: this.d, file: this.file })
      const entry = a.pop()
      this.commit(entry.d, false, entry.file)
    }
  }
  fit() {
    const pts = this.d.paper.flat(2)
    const xs = pts.map((p) => p[0]),
      ys = pts.map((p) => p[1])
    const left = Math.min(0, ...xs),
      top = Math.min(0, ...ys),
      right = Math.max(1000, ...xs),
      bottom = Math.max(760, ...ys)
    const extended = left < 0 || top < 0 || right > 1000 || bottom > 760
    this.zoom = extended ? Math.min(860 / (right - left), 540 / (bottom - top)) : 1
    const w = this.el.clientWidth,
      h = this.el.clientHeight
    const scale = Math.min(w / 950, h / 690) * this.zoom
    this.pan = [(500 - (left + right) / 2) * scale, (380 - (top + bottom) / 2) * scale]
    this.draw()
  }
  magnify(f, e) {
    const r = this.el.getBoundingClientRect(),
      old = this.zoom
    this.zoom = clamp(this.zoom * f, 0.07, 8)
    const ratio = this.zoom / old
    this.pan = this.pan.map(
      (p, i) =>
        p * ratio +
        (1 - ratio) * (e ? (i ? e.clientY - r.top - r.height / 2 : e.clientX - r.left - r.width / 2) : 0),
    )
    this.draw()
  }
  draw() {
    const el = this.el,
      w = el.clientWidth,
      h = el.clientHeight
    if (!w || !h || !this.model) return
    const r = Math.min(2, devicePixelRatio),
      c = el.getContext('2d')
    if (el.width !== Math.round(w * r) || el.height !== Math.round(h * r)) {
      el.width = Math.round(w * r)
      el.height = Math.round(h * r)
    }
    const z = (this.z = Math.min(w / 950, h / 690) * this.zoom)
    const x = (this.x = w / 2 + this.pan[0] - 500 * z),
      y = (this.y = h / 2 + this.pan[1] - 380 * z)
    c.setTransform(r, 0, 0, r, 0, 0)
    c.clearRect(0, 0, w, h)
    c.save()
    c.translate(x, y)
    c.scale(z, z)
    drawGrid(c, this.gridKind, z)
    const path = new Path2D()
    for (const poly of this.d.paper)
      for (const ring of poly) {
        for (const [i, [a, b]] of ring.entries()) i ? path.lineTo(a, b) : path.moveTo(a, b)
        path.closePath()
      }
    c.save()
    c.shadowColor = '#0b241c99'
    c.shadowOffsetY = 6 * r
    c.shadowBlur = 10 * r
    c.fillStyle = '#794723'
    c.fill(path, 'evenodd')
    c.restore()
    c.strokeStyle = '#ffe0a0'
    c.lineWidth = 3 / z
    c.stroke(path)
    c.save()
    c.clip(path, 'evenodd')
    kraftFill(c, atlas(this.d.paper))
    c.globalAlpha = 0.96
    for (const s of this.d.ink) drawInk(c, s, this.d.paper)
    if (this.tool === 'ink' && this.stroke) drawInk(c, this.mark(this.points()))
    if (this.snap) drawGrid(c, this.gridKind, z, true)
    c.restore()
    for (const [i, group] of this.model.hinges.entries()) {
      if (this.erasing?.ids.has(i)) continue
      for (const seg of group) {
        c.lineWidth = 2.2 / z
        c.strokeStyle = i === this.active ? '#903725' : '#382319'
        const dash = Math.min(8 / z, dist(seg.start, seg.stop) / 4)
        c.setLineDash([dash, dash * 0.625])
        trace(c, [seg.start, seg.stop])
        c.stroke()
        c.setLineDash([])
      }
      if (!group.length) continue
      const { start: a, stop: b } = group[0]
      // On small patterns the numbered circles can cover entire limbs.
      // Keep the dashed creases visible until there's room for legible numbers.
      const radius = Math.min(11, (dist(a, b) * z) / 3)
      if (radius < 8) continue
      const u = (a[0] + b[0]) / 2,
        v = (a[1] + b[1]) / 2
      c.beginPath()
      c.arc(u, v, radius / z, 0, 7)
      c.fillStyle = i === this.active ? '#ffca4a' : '#fff6de'
      c.fill()
      c.stroke()
      c.fillStyle = '#382319'
      c.font = '900 ' + (radius + 2) / z + 'px Nunito'
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.fillText(i + 1, u, v)
    }
    if (this.brushTip && this.tool === 'ink' && this.brush !== 'fill' && !this.colours.picking) {
      c.beginPath()
      c.arc(...this.brushTip, this.width / 2, 0, Math.PI * 2)
      c.lineWidth = 2 / z
      c.strokeStyle = '#fff6de'
      c.stroke()
      c.lineWidth = 1 / z
      c.strokeStyle = '#492c1c'
      c.stroke()
    }
    if (this.tool === 'select') this.selection.draw(c, z)
    if (this.tool === 'primitive') this.solid.draw(c, z)
    if (this.tool === 'wrap') this.strip.draw(c, z)
    if (this.guide) {
      c.beginPath()
      c.arc(...this.guide, 5 / z, 0, 7)
      c.fillStyle = '#ffcb42'
      c.fill()
      c.lineWidth = 2 / z
      c.strokeStyle = '#433224'
      c.stroke()
    }
    if (this.erasing) {
      c.beginPath()
      c.arc(...this.erasing.point, 12 / z, 0, Math.PI * 2)
      c.fillStyle = '#fff6dea8'
      c.fill()
      c.lineWidth = 1.5 / z
      c.strokeStyle = '#823723'
      c.stroke()
    }
    if (this.tool === 'fold' && !this.stroke) {
      for (const { a, b } of this.d.folds)
        for (const p of [a, b]) {
          c.beginPath()
          c.arc(...p, 5.5 / z, 0, 7)
          c.fillStyle = '#fff1c6'
          c.fill()
          c.lineWidth = 2 / z
          c.strokeStyle = '#543622'
          c.stroke()
        }
    }
    if (this.tool === 'base' && this.d.base) {
      c.beginPath()
      c.arc(...this.d.base, 7 / z, 0, 7)
      c.fillStyle = '#ffce4a'
      c.fill()
      c.stroke()
    }
    if (this.stroke && this.tool !== 'ink') {
      const points = outline(
        this.tool,
        this.tool === 'poly' && this.cursor ? [...this.stroke, this.cursor] : this.points(),
      )
      const closed = ['free', 'rect', 'oval', 'regular', 'poly'].includes(this.tool)
      c.lineWidth = this.tool === 'line' ? this.slit : 2 / z
      c.strokeStyle = this.tool === 'fold' ? '#fff4b3' : closed ? colors[this.mode] : '#ce3f30'
      if (this.tool === 'fold') c.setLineDash([8 / z, 5 / z])
      trace(c, points, closed)
      c.stroke()
      if (closed) {
        c.fillStyle = c.strokeStyle + '38'
        c.fill()
      }
      if (this.tool === 'poly')
        for (const p of this.stroke) {
          c.beginPath()
          c.arc(...p, 5 / z, 0, 7)
          c.fillStyle = '#fff4d7'
          c.fill()
          c.stroke()
        }
    }
    c.restore()
    $s('[data-cmd=fit]').textContent = Math.round(this.zoom * 100) + '%'
  }

  point(e) {
    const b = this.el.getBoundingClientRect()
    let x = (e.clientX - b.left - this.x) / this.z,
      y = (e.clientY - b.top - this.y) / this.z
    if (this.tool === 'wrap' || this.tool === 'select' || (this.tool === 'rect' && this.snap))
      return round([x, y])
    if (this.snap && !this.colours.picking && !['erase', 'base'].includes(this.tool)) {
      ;[x, y] = nearest(this.gridKind, x, y)
    }
    this.guide = null
    if (
      this.cutSnap &&
      !this.snap &&
      ['fold', 'line', 'rect', 'oval', 'regular', 'poly'].includes(this.tool)
    ) {
      const origin = this.stroke?.[this.tool === 'poly' ? this.stroke.length - 1 : 0]
      this.guide = snapCut([x, y], this.model, origin, 9 / this.z)
      if (this.guide) [x, y] = this.guide
    }
    if (this.stroke?.length && e.shiftKey) {
      const [a, b] = this.stroke[0],
        w = x - a,
        h = y - b
      if (['rect', 'oval'].includes(this.tool)) {
        const s = Math.max(Math.abs(w), Math.abs(h))
        x = a + s * Math.sign(w || 1)
        y = b + s * Math.sign(h || 1)
      } else if (['fold', 'line'].includes(this.tool) && !(this.snap && this.gridKind !== 'square')) {
        const t = (Math.round((Math.atan2(h, w) * 4) / Math.PI) * Math.PI) / 4
        x = a + Math.hypot(w, h) * Math.cos(t)
        y = b + Math.hypot(w, h) * Math.sin(t)
      }
    }
    return round([clamp(x, -5000, 5000), clamp(y, -5000, 5000)])
  }
  start(e) {
    this.el.setPointerCapture(e.pointerId)
    if (e.button !== 0 || e.altKey) {
      this.panning = [e.clientX, e.clientY, ...this.pan]
      return
    }
    const p = this.point(e)
    if (this.tool === 'select') return this.selection.start(p, e.shiftKey)
    if (this.tool === 'primitive') return this.solid.start(p)
    if (this.tool === 'wrap') return this.strip.start(p)
    if (this.colours.picking) return this.colours.sample(p)
    if (this.tool === 'rect' && this.snap) {
      this.rectStart = p
      this.stroke = gridRect(this.gridKind, p, p, e.shiftKey).map(round)
      this.draw()
      return
    }
    if (this.tool === 'erase') {
      this.erasing = { ids: new Set(), point: p }
      this.eraseTo(p)
      return
    }
    if (this.tool === 'ink' && this.brush === 'fill') {
      const panel = this.model.panels.find((face) => inside(face.poly, p))
      if (panel) this.commit({ ...this.d, ink: [...this.d.ink, { p: panel.poly[0], c: this.ink, w: 0 }] })
      return
    }
    if (this.tool === 'fold' && !e.shiftKey) {
      const rect = this.el.getBoundingClientRect()
      const raw = [(e.clientX - rect.left - this.x) / this.z, (e.clientY - rect.top - this.y) / this.z]
      for (const [i, f] of this.d.folds.entries()) {
        for (const key of ['a', 'b'])
          if (Math.min(dist(raw, f[key]), dist(p, f[key])) * this.z < 10) {
            this.active = this.dragFold = i
            this.stroke = [key === 'a' ? f.b : f.a, p]
            this.draw()
            return
          }
      }
    }
    if (this.tool === 'base') {
      if (this.d.paper.some((poly) => inside(poly, p))) this.commit({ ...this.d, base: p })
      return
    }
    if (this.tool === 'poly' && this.stroke) {
      if (this.stroke.length > 2 && dist(p, this.stroke[0]) * this.z < 11) return this.finishPoly()
      if (dist(p, this.stroke.at(-1)) > 1 && this.stroke.length < 400) this.stroke.push(p)
    } else this.stroke = [p]
    this.draw()
  }
  eraseTo(p) {
    const { ids, point } = this.erasing
    this.model.hinges.forEach((group, i) => {
      if (group.some(({ start, stop }) => touchesCrease(point, p, start, stop, 12 / this.z))) ids.add(i)
    })
    this.erasing.point = p
    this.draw()
  }
  move(e) {
    if (this.panning) {
      const [x, y, a, b] = this.panning
      this.pan = [a + e.clientX - x, b + e.clientY - y]
      this.draw()
      return
    }
    if (this.tool === 'select') return this.selection.move(this.point(e))
    if (this.tool === 'primitive') return this.solid.move(this.point(e), e.shiftKey)
    if (this.tool === 'wrap') return this.strip.move(this.point(e))
    if (this.tool === 'ink' && this.brush !== 'fill' && !this.colours.picking) {
      this.brushTip = this.point(e)
      if (!this.stroke) return this.draw()
    }
    if (this.erasing) return this.eraseTo(this.point(e))
    if (!this.stroke) {
      if (
        this.cutSnap &&
        !this.snap &&
        ['fold', 'line', 'rect', 'oval', 'regular', 'poly'].includes(this.tool)
      ) {
        this.point(e)
        this.draw()
      }
      return
    }
    const p = this.point(e)
    if (this.rectStart) this.stroke = gridRect(this.gridKind, this.rectStart, p, e.shiftKey).map(round)
    else if (this.tool === 'poly') this.cursor = p
    else if (['free', 'ink'].includes(this.tool)) {
      if (dist(this.stroke.at(-1), p) > 0.8 && this.stroke.length < 2000) this.stroke.push(p)
    } else this.stroke[1] = p
    this.draw()
  }
  cancel() {
    menus()
    this.solid.reset()
    this.selection.clear()
    this.selection.render()
    this.strip.reset()
    this.guide = null
    this.brushTip = null
    this.rectStart = null
    this.erasing = null
    this.stroke = null
    this.dragFold = null
    this.cursor = null
    this.panning = null
    this.draw()
  }
  finish(e) {
    if (this.panning) {
      this.panning = null
      return
    }
    if (this.tool === 'select') return this.selection.finish(this.point(e))
    if (this.tool === 'primitive' && this.solid.anchor) {
      this.solid.move(this.point(e), e.shiftKey)
      return this.solid.add()
    }
    if (this.tool === 'wrap' && this.strip.anchor) return this.strip.add()
    if (this.erasing) {
      this.eraseTo(this.point(e))
      const ids = this.erasing.ids
      this.cancel()
      if (ids.size) this.commit(filterFolds(this.d, (_, i) => !ids.has(i)))
      return
    }
    if (!this.stroke || this.tool === 'poly') return
    this.move(e)
    this.applyStroke()
  }
  finishPoly() {
    if (this.tool === 'poly' && this.stroke?.length >= 3) this.applyStroke()
  }
  changePaper(paper) {
    try {
      return this.commit(recut(this.d, paper, this.model))
    } catch (err) {
      toast(err.message)
      return false
    }
  }
  points() {
    const base = this.tool === 'ink' ? 1 : 1.45
    const factor = !this.snap && ['free', 'ink'].includes(this.tool) ? 10 ** (1 - this.detail / 100) : 1
    return simplify(this.stroke, base * factor)
  }
  mark(p) {
    return { p, c: this.ink, w: this.width, erase: this.brush === 'eraser' || undefined }
  }
  applyStroke() {
    const p = this.points(),
      a = p[0],
      b = p.at(-1),
      d = this.d,
      moved = this.dragFold
    this.cancel()
    try {
      if (this.tool === 'ink') this.commit({ ...d, ink: [...d.ink, this.mark(p)] })
      else if (this.tool === 'fold') {
        if (dist(a, b) < 4) return
        const folds = d.folds.slice()
        this.active = moved ?? folds.length
        folds[this.active] = { ...folds[this.active], a, b, angle: folds[this.active]?.angle || 0 }
        this.commit({ ...d, folds })
      } else if (this.tool === 'line') this.changePaper(slit(d.paper, a, b, this.slit))
      else {
        const shape = outline(this.tool, p)
        if (shape.length < 3 || p.length < 2) return
        const paper = cut(d.paper, shape, this.mode)
        if (this.changePaper(paper) && this.mode === 'keep') {
          this.mode = 'cut'
          this.options()
        }
      }
    } catch (err) {
      toast(err.message)
    }
  }
  key(e) {
    const save = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's'
    if (save) e.preventDefault()
    if (stage.querySelector('dialog[open]')) return
    if (save) {
      if (e.target.matches('input')) e.target.blur()
      if (!e.repeat) this.library.save()
      return
    }
    if (e.key === 'Escape' && $('#advanced').open) {
      $('#advanced').open = false
      $('#advanced summary').focus()
      return
    }
    if (e.key === 'Escape' && $s('.cutMenu:not([hidden])')) return menus()
    if (e.target.matches('input') && e.key === 'Escape') {
      e.target.blur()
      return
    }
    if (e.target.matches('input') && e.key !== 'Enter') return
    if (
      this.animating &&
      !$('#timeline').hidden &&
      !e.target.matches('input,select') &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey
    ) {
      const t = this.animator.timeline
      const action = {
        Space: () => this.animator.play(),
        ArrowRight: () => t.step(1),
        ArrowLeft: () => t.step(-1),
        KeyK: () => t.key(),
        Delete: () => t.remove(),
        Home: () => t.seek(0),
      }[e.code]
      if (action) {
        e.preventDefault()
        if (!e.repeat) action()
        return
      }
    }
    if (!this.folded && !e.target.matches('input,select')) {
      if (
        this.tool !== 'select' &&
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === 'a' || (e.key.toLowerCase() === 'v' && this.selection.clipboard))
      ) {
        this.click($s('[data-draw=select]'), e)
      }
      if (this.tool === 'select' && this.selection.key(e)) return
    }
    if (this.strip.edge && e.key.toLowerCase() === 'r') {
      $('#stripTurn').value = (+$('#stripTurn').value + 15) % 360
      this.strip.snap = false
      this.strip.update()
      return
    }
    if (e.key.toLowerCase() === 'i' && !this.folded && !e.ctrlKey && !e.metaKey) {
      this.cancel()
      this.tool = 'ink'
      this.colours.toggle()
      return
    }
    if (e.key === 'Escape') {
      if (this.describing && this.description.cancel()) return
      if (this.labelling && this.labelEditor.cancel()) return
      if (this.glueMode) {
        this.glueMode = null
        configureMode(this)
        return
      }
      if (this.colours.picking) return this.colours.toggle()
      if (this.stroke || this.erasing || this.strip.edge || this.solid.plan) this.cancel()
      else this.close()
    }
    if (e.key === 'Enter') {
      if (e.target.matches('input')) e.target.blur()
      else this.finishPoly()
    }
    if (e.ctrlKey || e.metaKey) {
      const k = e.key.toLowerCase()
      if (['z', 'y'].includes(k)) {
        e.preventDefault()
        this.undo(k === 'y' || e.shiftKey)
      }
    }
  }
  click(btn, event) {
    if (!btn) return
    if (btn.dataset.tools) {
      const name = btn.dataset.tools
      return menus($('#cut' + name).hidden ? name : null)
    }
    if (btn.dataset.pieceAction) return this.selection.action(btn.dataset.pieceAction)
    const { cmd, draw, mode, color, brush } = btn.dataset
    if (draw || mode || color || brush) {
      this.cancel()
      if (draw) {
        this.tool = draw
        if (draw === 'primitive') this.solid.update()
        $s('.properties').scrollTop = 0
      }
      if (mode) this.mode = mode
      if (color) this.colours.choose(color)
      if (brush || draw) this.colours.picking = false
      if (brush) this.brush = brush
      this.options()
      this.render()
      return
    }
    const i = Number(btn.closest('.foldRow')?.dataset.fold)
    if (this.describing && ['place', 'copy', 'animate', 'labels'].includes(cmd) && !this.description.flush())
      return
    switch (cmd) {
      case 'describe':
        this.tab('describe')
        $('#answer').focus()
        $('#answer').select()
        break
      case 'smart':
        if (this.folded) this.foldSnap = !this.foldSnap
        else this.cutSnap = !this.cutSnap
        this.guide = null
        this.strip.update()
        configureMode(this)
        this.draw()
        break
      case 'bend':
      case 'arrange':
        this.arranging = cmd === 'arrange'
        this.glueMode = null
        this.refresh()
        break
      case 'exit':
        this.close()
        break
      case 'labels':
      case 'animate':
      case 'folds':
      case 'pattern':
        this.tab(cmd, btn.dataset.label)
        break
      case 'another':
        this.tool = 'fold'
        this.tab('pattern')
        break
      case 'finish':
        this.finishPoly()
        break
      case 'undo':
      case 'redo':
        this.undo(cmd === 'redo')
        break
      case 'new':
        this.cancel()
        this.mode = 'keep'
        this.animator.reset()
        this.commit(sheet(), true, {})
        this.fit()
        this.tab('pattern')
        break
      case 'fit':
        this.fit()
        break
      case 'minus':
      case 'plus':
        this.magnify(cmd === 'plus' ? 1.25 : 0.8)
        break
      case 'grid':
        this.snap = !this.snap
        this.options()
        this.draw()
        break
      case 'eraseAll':
        this.cancel()
        this.commit(filterFolds(this.d, () => false))
        break
      case 'reset':
        this.preview.reset()
        this.preview.draw()
        break
      case 'flatten':
        this.commit({
          ...this.d,
          folds: this.d.folds.map((f) => ({
            ...f,
            angle: limitAngle(f, 0),
          })),
        })
        break
      case 'flip':
        this.commit(this.angle(i, -this.d.folds[i].angle))
        break
      case 'select':
        this.chooseJoint(i, this.multi || event.shiftKey || event.ctrlKey || event.metaKey)
        break
      case 'remove':
        this.commit(filterFolds(this.d, (_, j) => j !== i))
        break
      case 'load':
        this.library.show()
        break
      case 'save':
        this.library.save()
        break
      case 'place':
      case 'copy':
        if (this.stroke || this.strip.edge) {
          toast('Finish the outline or press Esc to cancel it.')
          break
        }
        this.place(this.d, cmd === 'copy' ? undefined : this.id)
    }
  }
  saved() {
    return this.library.saved()
  }
}
