// Times are normalized to clip length. Imported v1 clips omit the time array.
export const timesOf = (c) =>
  c.times ?? c.frames.map((_, i) => i / Math.max(1, c.frames.length - (c.loop ? 0 : 1)))
export const atTime = (times, t) => times.findIndex((v) => Math.abs(v - t) < 1e-6)
export const fraction = (c, time) => Math.max(0, Math.min(1, time / c.duration))
export function insertKey(c, t, values) {
  const times = timesOf(c).slice(),
    frames = c.frames.slice()
  let index = atTime(times, t)
  if (index < 0) {
    if (times.length >= 48) throw Error('Use up to 48 distinct key times.')
    index = times.filter((v) => v < t).length
    times.splice(index, 0, t)
    frames.splice(index, 0, [])
  }
  const row = frames[index].slice()
  for (const [i, value] of values) {
    while (row.length <= i) row.push(null)
    row[i] = value
  }
  frames[index] = row
  return { ...c, times, frames }
}
export function deleteKeys(c, index, ids) {
  if (index < 0) return c
  const times = timesOf(c).slice(),
    frames = c.frames.slice()
  frames[index] = frames[index].map((v, i) => (!ids || ids.includes(i) ? null : v))
  if (!frames[index].some((v) => v != null) && frames.length > 1) {
    times.splice(index, 1)
    frames.splice(index, 1)
  }
  return { ...c, times, frames }
}
export function moveKey(c, index, t, ids) {
  const times = timesOf(c).slice(),
    frames = c.frames.slice()
  if (atTime(times, t) === index) return c
  const changes = frames[index].flatMap((v, i) => (v != null && (!ids || ids.includes(i)) ? [[i, v]] : []))
  if (!changes.length) return c
  if (frames.length === 1 && (!ids || frames[0].every((v, i) => v == null || ids.includes(i)))) {
    return { ...c, times: [t] }
  }
  return insertKey(deleteKeys(c, index, ids), t, changes)
}
export function sample(c, time, folds) {
  const times = timesOf(c)
  const progress = Math.max(0, time) / c.duration
  // At the right edge the editor must be able to display and edit the last key.
  const t = c.loop && !(progress === 1 && times.at(-1) === 1) ? progress % 1 : Math.min(1, progress)
  return folds.map((f, i) => {
    // Sparse tracks interpolate across keys belonging to other joints.
    let prev = -1,
      next = -1,
      first = -1,
      last = -1
    for (let j = 0; j < times.length; j++) {
      if (c.times && c.frames[j][i] == null) continue
      if (first === -1) first = j
      last = j
      if (times[j] <= t) prev = j
      else if (next === -1) next = j
    }
    if (first === -1) return null
    const a = prev < 0 ? (c.loop ? last : first) : prev
    const b = next < 0 ? (c.loop ? first : last) : next
    const x = c.frames[a][i],
      y = c.frames[b][i]
    if (x == null && y == null) return null
    const begin = times[a] - (prev < 0 && c.loop ? 1 : 0)
    const end = times[b] + (next < 0 && c.loop ? 1 : 0)
    let u = a === b || end <= begin ? 0 : (t - begin) / (end - begin)
    if (c.ease === 'smooth') u = u * u * (3 - 2 * u)
    if (c.ease === 'hold') u = 0
    const v = (x ?? f.angle) * (1 - u) + (y ?? f.angle) * u
    return Math.min(f.hinge?.max ?? 180, Math.max(f.hinge?.min ?? -180, v))
  })
}
