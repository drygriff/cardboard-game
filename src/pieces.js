import { inside } from './pattern.js'
import { remapPieces } from './assembly.js'
import { filterFolds } from './motion.js'

export const idsOf = (d) => d.paper.map((_, i) => i)
function box(points, margin = 0) {
  return [0, 1].map((axis) => {
    const values = points.map((p) => p[axis])
    return [Math.min(...values) - margin, Math.max(...values) + margin]
  })
}
// A single marker stroke can cross several islands. Keep its original
// centreline and clip it to the islands that travel together.
export function scopedInk(d) {
  const boxes = d.paper.map((poly) => box(poly[0]))
  return d.ink.map((s) => {
    const bounds = box(s.p, s.w / 2)
    const pieces = (s.pieces ?? idsOf(d)).filter((i) =>
      boxes[i].every(([lo, hi], j) => hi >= bounds[j][0] && lo <= bounds[j][1]),
    )
    return { ...s, pieces }
  })
}
export const owners = (group) => [...new Set(group.map((h) => h.p.piece))]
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
