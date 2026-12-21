import { compile } from './pattern.js'
import { examples, walker } from './examples.js'
import { sword, basketball, hoop, soccerGoal } from './playthings.js'
import { examplesForDescription } from './describe.js'
import { withIdle } from './motion.js'

// Local identities and folder membership never travel with an object to the table.
const key = 'cardboard.designs'
const newId = () => crypto.getRandomValues(new Uint32Array(4)).join('-')
const format = 'BoardSlop library'
export function readLibrary(storage) {
  const data = JSON.parse(storage.getItem(key) ?? '[]')
  // Upgrade lazily. Reading the library never overwrites old saves.
  if (Array.isArray(data))
    return {
      version: 2,
      folders: [],
      entries: data.map((design, i) => ({ id: 'legacy-' + i, folder: '', design })),
    }
  if (data?.version !== 2 || !Array.isArray(data.folders) || !Array.isArray(data.entries))
    throw Error('Could not read this library. Your saves have not been changed.')
  return data
}
export function writeLibrary(storage, library) {
  try {
    storage.setItem(key, JSON.stringify(library))
  } catch {
    throw Error('Could not write to browser storage. Export your sheet or free up space and retry.')
  }
}
export function putDesign(library, design, id, folder = '') {
  const index = library.entries.findIndex((entry) => entry.id === id)
  const prev = index < 0 ? null : library.entries.splice(index, 1)[0]
  const entry = { id: prev?.id ?? newId(), folder: prev?.folder ?? folder, design }
  library.entries.unshift(entry)
  return entry
}
export function changeFolder(library, oldName, name) {
  if (name && library.folders.some((s) => s !== oldName && s.toLowerCase() === name.toLowerCase()))
    throw Error('A folder with that name already exists.')
  if (oldName) {
    library.folders = library.folders.filter((s) => s !== oldName)
    for (const e of library.entries) if (e.folder === oldName) e.folder = name
  }
  if (name) library.folders.push(name)
}
export function backup(library) {
  return {
    format,
    version: 1,
    folders: library.folders,
    entries: library.entries.map(({ folder, design }) => ({ folder, design })),
  }
}
export function importFiles(library, texts, destination = '') {
  // Validate the complete selection before appending anything. Re-imports
  // are independent copies even when a file came from the same browser.
  const entries = [],
    folders = new Set(library.folders)
  function folderName(s) {
    if (typeof s !== 'string' || s.length > 36 || (s && !s.trim())) throw Error('Invalid folder name.')
    if (s) folders.add(s)
    return s
  }
  function add(d, folder) {
    compile(d)
    for (const t of d.labels ?? []) if (t.word === 'launcher' && t.ammo) compile(t.ammo)
    entries.push({ id: newId(), folder: folderName(folder), design: withIdle(d) })
  }
  for (const text of texts) {
    let obj
    try {
      obj = JSON.parse(text.replace(/^\uFEFF/, ''))
    } catch {
      throw Error('Choose a BoardSlop JSON design, library or detection report.')
    }
    if (
      obj?.format === format &&
      obj.version === 1 &&
      Array.isArray(obj.entries) &&
      Array.isArray(obj.folders)
    ) {
      for (const name of obj.folders) folderName(name)
      for (const entry of obj.entries) add(entry.design, entry.folder)
    } else if (obj?.format === 'BoardSlop detection' && obj.version === 1) {
      add(obj.input, destination)
    } else {
      for (const d of Array.isArray(obj) ? obj : [obj]) add(d, destination)
    }
  }
  library.folders = [...folders]
  library.entries = [...entries, ...library.entries]
  return entries
}

export function builtins() {
  const table = examples().map(([design]) => ({ design }))
  return [
    ...table.slice(0, 1),
    ...['person', 'dog'].map((example) => ({ example, design: examplesForDescription(example) })),
    { example: 'skitter', design: walker() },
    ...[sword, basketball, hoop, () => basketball(true), soccerGoal].map((make) => ({ design: make() })),
    ...table.slice(1),
  ].map((entry) => ({ ...entry, builtin: true }))
}
