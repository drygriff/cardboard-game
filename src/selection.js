import clip from 'polygon-clipping'
import { Matrix4 } from 'three'
import { inside, pack, unpack, rect, round } from './pattern.js'
import { remapPieces } from './assembly.js'
import { filterFolds } from './motion.js'
import { combine } from './shapes.js'
import { gridOffset } from './grid.js'
import { $, toast } from './icons.js'

export const selectionUI = `<div id="cutSelection" hidden>
<b id="selectionCount"></b>
<div class="choices"><button class="plain" data-piece-action="all">Select all</button><button class="plain" data-piece-action="none">Deselect</button></div>
<div class="choices"><button class="plain" data-piece-action="copy">Copy</button><button class="plain" data-piece-action="paste">Paste</button></div>
<div class="choices"><button class="plain" data-piece-action="duplicate">Duplicate</button><button class="plain" data-piece-action="delete">Delete</button></div>
</div>`

const idsOf = (d) => d.paper.map((_, i) => i)
function box(points, margin = 0) {
  return [0, 1].map((axis) => {
    const values = points.map((p) => p[axis])
    return [Math.min(...values) - margin, Math.max(...values) + margin]
  })
}
// A single marker stroke can cross several islands. Keep its original
// centreline and clip it to the islands that travel together.
function scopedInk(d) {
  const boxes = d.paper.map((poly) => box(poly[0]))
  return d.ink.map((s) => {
    const bounds = box(s.p, s.w / 2)
    const pieces = (s.pieces ?? idsOf(d)).filter((i) =>
      boxes[i].every(([lo, hi], j) => hi >= bounds[j][0] && lo <= bounds[j][1]),
    )
    return { ...s, pieces }
  })
}
const owners = (group) => [...new Set(group.map((h) => h.p.piece))]
export function extractPieces(d, model, ids) {
  const keep = idsOf(d).filter((i) => ids.has(i))
  if (!keep.length) throw Error('Keep one piece of cardboard.')
  const paper = keep.map((i) => d.paper[i])
  const next = remapPieces({ ...d, ink: scopedInk(d) }, paper, model, keep)
  if (d.base && !paper.some((p) => inside(p, d.base))) delete next.base
  const result = filterFolds(next, (_, i) => owners(model.hinges[i]).some((j) => ids.has(j)))
  if (result.clips) result.clips = result.clips.filter((c) => c.frames.some((f) => f.some((v) => v != null)))
  return result
}
export function movePieces(d, model, ids, [dx, dy]) {
  const shift = ([x, y]) => [x + dx, y + dy]
  const at = (i, p) => (ids.has(i) && p ? shift(p) : p)
  const paper = d.paper.map((poly, i) => (ids.has(i) ? poly.map((r) => r.map(shift)) : poly))
  const others = paper.filter((_, i) => !ids.has(i))
  if (
    others.length &&
    clip.intersection(
      others,
      paper.filter((_, i) => ids.has(i)),
    ).length
  )
    throw Error('Leave space between pieces.')
  const base =
    d.base && d.paper.some((poly, i) => ids.has(i) && inside(poly, d.base)) ? shift(d.base) : d.base
  const labels = d.labels?.map((t) => ({
    ...t,
    anchor: at(t.piece, t.anchor),
    parts:
      t.parts &&
      Object.fromEntries(
        Object.entries(t.parts).map(([key, p]) => [key, { ...p, anchor: at(p.piece, p.anchor) }]),
      ),
  }))
  // Glue poses map the source panel's sheet coordinates into the target's.
  const layout = d.layout?.map((entry, i) => {
    if (!entry) return entry
    const { glue: g } = entry
    const pose = unpack(entry.pose)
    if (g) {
      if (ids.has(i)) pose.multiply(new Matrix4().makeTranslation(-dx, 0, -dy))
      if (ids.has(g.target)) pose.premultiply(new Matrix4().makeTranslation(dx, 0, dy))
    } else if (ids.has(i)) {
      const m = new Matrix4().makeTranslation(dx, d.stand ? -dy : 0, d.stand ? 0 : dy)
      pose.premultiply(m).multiply(m.invert())
    }
    return {
      pose: pack(pose),
      base: at(i, entry.base),
      glue: g && { ...g, src: at(i, g.src), dst: at(g.target, g.dst) },
    }
  })
  const ink = scopedInk(d).flatMap((s) => {
    const stay = s.pieces.filter((i) => !ids.has(i)),
      go = s.pieces.filter((i) => ids.has(i))
    return [
      ...(stay.length ? [{ ...s, pieces: stay }] : []),
      ...(go.length ? [{ ...s, pieces: go, p: s.p.map(shift) }] : []),
    ]
  })
  // Split a crease shared by moving and stationary pieces. Duplicate its
  // animation channel without shifting any existing channel indices.
  const added = []
  const folds = d.folds.map((f, i) => {
    const pieces = owners(model.hinges[i])
    const stay = pieces.filter((j) => !ids.has(j)),
      go = pieces.filter((j) => ids.has(j))
    if (!go.length) return { ...f, pieces: stay }
    const moved = { ...f, pieces: go, a: shift(f.a), b: shift(f.b) }
    if (!stay.length) return moved
    added.push([i, moved])
    return { ...f, pieces: stay }
  })
  const channels = [...folds.map((_, i) => i), ...added.map(([i]) => i)]
  const clips = added.length
    ? d.clips?.map((c) => ({
        ...c,
        frames: c.frames.map((frame) => channels.map((i) => frame[i] ?? null)),
      }))
    : d.clips
  return { ...d, paper, base, labels, layout, ink, folds: [...folds, ...added.map(([, f]) => f)], clips }
}

export class CutSelection {
  constructor(editor) {
    this.e = editor
    this.clear()
  }
  clear() {
    this.ids = new Set()
    this.drag = null
  }
  render() {
    const active = this.e.tool === 'select'
    $('#cutSelection').hidden = !active
    if (!active) {
      this.e.el.style.cursor = ''
      return
    }
    $('#selectionCount').textContent = this.ids.size + ' selected'
    for (const b of $('#cutSelection').querySelectorAll('button')) {
      const cmd = b.dataset.pieceAction
      b.disabled = cmd === 'paste' ? !this.clipboard : cmd !== 'all' && !this.ids.size
    }
  }
  update() {
    this.render()
    this.e.draw()
  }
  start(p, extend) {
    const i = this.e.d.paper.findIndex((poly) => inside(poly, p))
    if (i < 0) {
      if (!extend) this.clear()
      this.drag = { start: p, prior: new Set(this.ids) }
    } else if (extend && this.ids.has(i)) this.ids.delete(i)
    else {
      if (!extend && !this.ids.has(i)) this.clear()
      this.ids.add(i)
      this.drag = { start: p }
    }
    this.update()
  }
  move(p) {
    if (!this.drag) {
      this.e.el.style.cursor = this.e.d.paper.some((poly) => inside(poly, p)) ? 'move' : 'crosshair'
      return
    }
    const { start, prior } = this.drag
    const delta = p.map((v, i) => v - start[i])
    if (prior) {
      this.ids = new Set(prior)
      this.drag.box = rect(...start, ...delta)
      if (delta.every((v) => Math.abs(v) > 1))
        this.e.d.paper.forEach((poly, i) => {
          if (clip.intersection(poly, [this.drag.box]).length) this.ids.add(i)
        })
    } else {
      this.drag.delta = round(this.e.snap ? gridOffset(this.e.gridKind, ...delta) : delta)
    }
    this.update()
  }
  finish(p) {
    this.move(p)
    const offset = this.drag?.delta
    this.drag = null
    if (offset?.some(Boolean)) this.action('move', offset)
    this.update()
  }
  draw(c, z) {
    c.save()
    c.lineWidth = 2.5 / z
    c.strokeStyle = '#0bd5ac'
    c.fillStyle = '#00b49338'
    const area = (rings) => {
      c.beginPath()
      for (const r of rings) {
        c.moveTo(...r[0])
        for (const p of r) c.lineTo(...p)
        c.closePath()
      }
      c.fill('evenodd')
      c.stroke()
    }
    if (this.drag?.delta) c.translate(...this.drag.delta)
    for (const i of this.ids) area(this.e.d.paper[i])
    c.setLineDash([6 / z, 4 / z])
    if (this.drag?.box) area([this.drag.box])
    c.restore()
  }
  action(cmd, offset) {
    const e = this.e,
      { d, model } = e
    try {
      if (cmd === 'all') this.ids = new Set(idsOf(d))
      if (cmd === 'none') this.clear()
      if (cmd === 'paste' || cmd === 'duplicate') {
        const src = cmd === 'paste' ? this.clipboard : extractPieces(d, model, this.ids)
        if (src && e.commit(combine(d, src, e.snap ? e.gridKind : null))) {
          this.ids = new Set(idsOf(e.d).slice(d.paper.length))
          e.fit()
        }
      } else if (this.ids.size) {
        if (cmd === 'copy' || cmd === 'cut') {
          this.clipboard = extractPieces(d, model, this.ids)
          toast('Copied ' + this.ids.size + (this.ids.size === 1 ? ' piece.' : ' pieces.'))
        }
        if (cmd === 'delete' || cmd === 'cut')
          e.commit(extractPieces(d, model, new Set(idsOf(d).filter((i) => !this.ids.has(i)))))
        if (cmd === 'move') {
          const ids = this.ids
          if (e.commit(movePieces(d, model, ids, offset))) this.ids = ids
        }
      }
    } catch (err) {
      toast(err.message)
    }
    this.update()
  }
  key(e) {
    const k = e.key.toLowerCase()
    const mod = e.ctrlKey || e.metaKey
    const cmd = mod
      ? { a: 'all', c: 'copy', x: 'cut', v: 'paste', d: 'duplicate' }[k]
      : { delete: 'delete', backspace: 'delete', escape: 'none' }[k]
    const direction = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k]
    if (e.altKey || (!cmd && !direction) || (cmd === 'none' && !this.ids.size && !this.drag)) return false
    e.preventDefault()
    if (direction) {
      const kind = this.e.gridKind
      const repeat = direction[0] ? (kind === 'hex' ? 60 : 20) : kind === 'square' ? 20 : 20 * Math.sqrt(3)
      this.action('move', round(direction.map((v) => v * (e.shiftKey ? 1 : this.e.snap ? repeat : 5))))
    } else if (!e.repeat) this.action(cmd)
    return true
  }
}
