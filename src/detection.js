import { describe } from './describe.js'
import { suggestCreases } from './features.js'
import { tag } from './labels.js'

// Keep the input separate from predictions and subsequent hand corrections.
// Replays run locally with only the payload chosen for this particular object.
export function predictions(input, answer, saved = [], detected) {
  try {
    const automatic = detected ?? describe(input, answer, saved)
    const { kind, traits } = automatic.description
    const candidate =
      tag(automatic, 'creature') && !traits.includes('still') ? suggestCreases(automatic, kind) : automatic
    const suggestions = candidate.folds.slice(automatic.folds.length)
    const result = { automatic, suggestions }
    if (suggestions.length) {
      try {
        result.accepted = describe(automatic, answer, [], {
          suggest: true,
          ammo: tag(automatic, 'launcher')?.ammo,
        })
      } catch (err) {
        result.error = err.message
      }
    }
    return result
  } catch (err) {
    return { error: err.message, suggestions: [] }
  }
}
export function detectionReport(input, answer, result, current, notes = '') {
  return { format: 'BoardSlop detection', version: 1, answer, notes, input, result, current }
}
export function replay(report) {
  if (report?.format !== 'BoardSlop detection' || report.version !== 1)
    throw Error('Expected a BoardSlop detection report.')
  const ammo = report.result.automatic && tag(report.result.automatic, 'launcher')?.ammo
  return predictions(report.input, report.answer, ammo ? [ammo] : [])
}
const count = (n, word) => n + ' ' + word + (n === 1 ? '' : 's')
export function summary(d) {
  if (!d) return ''
  const creature = tag(d, 'creature')
  const launcher = tag(d, 'launcher')
  const parts = Object.keys(creature?.parts ?? {})
  const roles = d.folds.map((f, i) => i + 1 + ' ' + (f.manualRole ?? f.role ?? 'unassigned'))
  return [
    d.description?.kind,
    [
      count(d.paper.length, 'piece'),
      count(d.folds.length, 'crease'),
      count(d.clips?.length ?? 0, 'clip'),
    ].join(' · '),
    parts.length && parts.join(', '),
    launcher && 'Launcher · Piece ' + (launcher.piece + 1),
    launcher &&
      'Payload · ' +
        (launcher.ammoPiece != null
          ? 'Piece ' + (launcher.ammoPiece + 1)
          : (launcher.ammo?.name ?? 'Automatic')),
    roles.length && roles.join(' · '),
  ]
    .filter(Boolean)
    .join('\n')
}
