import { readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { replay, summary } from './src/detection.js'

const files = process.argv.slice(2)
if (!files.length) throw Error('Pass one or more exported detection JSON files.')
for (const file of files) {
  const report = JSON.parse(readFileSync(file, 'utf8'))
  const result = replay(report)
  console.log(file, report.answer, report.notes)
  console.log('Current detection', summary(result.automatic))
  console.log(result.suggestions.length, 'suggestions', result.suggestions)
  if (result.accepted) console.log('With suggested creases', summary(result.accepted))
  console.log('Sheet at export', summary(report.current))
  if (result.error) console.log('Detection error', result.error)
  const serialized = JSON.parse(JSON.stringify(result))
  const changed = Object.keys({ ...report.result, ...serialized }).filter(
    (k) => !isDeepStrictEqual(serialized[k], report.result[k]),
  )
  console.log(
    changed.length ? 'Changed since export — ' + changed.join(', ') : 'Matches the exported predictions',
  )
}
