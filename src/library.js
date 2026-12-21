import { $, icon, toast } from './icons.js'
import { escapeText as esc } from './controls.js'
import { combine } from './shapes.js'
import { withIdle } from './motion.js'
import { download } from './files.js'
import { Thumbnails } from './thumbnail.js'
import {
  readLibrary,
  writeLibrary,
  changeFolder,
  putDesign,
  importFiles,
  backup,
  builtins,
} from './catalog.js'

const closeButton = `<button class="plain libClose" type="button" aria-label="Close">${icon('close')}</button>`
export const libraryUI = `<dialog id="library" aria-labelledby="libTitle">
  <header><h2 id="libTitle">${icon('library')} Design library</h2>
    <div class="row">
      <input id="importFiles" type="file" accept=".json,application/json" multiple hidden>
      <button id="importDesign" title="Import designs or a library from JSON">${icon('upload')} Import</button>
      <button id="backup" title="Export all personal designs and folders">${icon('download')} Export all</button>
      ${closeButton}
    </div>
  </header>
  <div class="libBody">
    <aside>
      <div id="collections"></div>
      <div class="folderHead"><h3>Folders</h3><button class="plain" id="newFolder" title="New folder" aria-label="New folder">${icon('newFolder')}</button></div>
      <div id="folders"></div>
    </aside>
    <div class="libMain">
      <div class="libTools">
        <label>${icon('search')}<input id="findDesign" type="search" autocomplete="off" aria-label="Search designs" placeholder="Search designs"></label>
        <select id="sortDesigns" aria-label="Sort designs"><option value="recent">Recent first</option><option value="name">Name A–Z</option><option value="folds">Most folds</option></select>
      </div>
      <div id="libNotice" role="status" hidden></div>
      <section id="cards" aria-label="Designs"></section>
    </div>
  </div>
  <footer><span>Current sheet <strong id="libSheet"></strong></span>
    <button id="exportSheet" class="plain">${icon('download')} Export sheet</button>
    <button id="saveCopy" class="primary">${icon('copy')} Save a copy</button>
  </footer>
</dialog>
<dialog id="libraryAction" aria-labelledby="actionTitle"></dialog>`

const folderOptions = (folders, selected) =>
  ['', ...folders]
    .map(
      (folder) =>
        `<option value="${esc(folder)}" ${folder === selected ? 'selected' : ''}>${esc(folder || 'No folder')}</option>`,
    )
    .join('')

export function matching(entries, starters, scope, query) {
  return [...entries, ...starters].filter(({ design: d, folder, builtin }) => {
    if (
      (scope === 'builtins' && !builtin) ||
      (scope === 'mine' && builtin) ||
      (scope.startsWith('folder:') && folder !== scope.slice(7))
    )
      return false
    return [d.name, d.description?.text, folder, ...(d.labels ?? []).map((t) => t.word)]
      .join(' ')
      .toLowerCase()
      .includes(query)
  })
}

export class DesignLibrary {
  get starters() {
    return (this.templates ??= builtins())
  }
  constructor(editor) {
    this.editor = editor
    this.el = $('#library')
    this.action = $('#libraryAction')
    this.thumbs = new Thumbnails($('#cards'))
    this.el.querySelector('.libClose').onclick = () => this.close()
    this.el.onclose = () => {
      this.thumbs.clear()
      $('#cards').replaceChildren()
    }
    $('#findDesign').oninput = () => this.cards()
    $('#sortDesigns').onchange = () => this.cards()
    $('#newFolder').onclick = () => this.editFolder('')
    $('#importDesign').onclick = () => $('#importFiles').click()
    $('#importFiles').onchange = (ev) => {
      this.import([...ev.target.files])
      ev.target.value = ''
    }
    this.el.ondragover = (ev) => ev.preventDefault()
    this.el.ondrop = (ev) => {
      ev.preventDefault()
      if (ev.dataTransfer.files.length) this.import([...ev.dataTransfer.files])
    }
    $('#backup').onclick = () => download('BoardSlop library', backup(this.data))
    $('#exportSheet').onclick = () => download(editor.d.name, editor.d)
    $('#saveCopy').onclick = () => this.editEntry({ design: editor.d }, true)
  }
  close() {
    this.action.close()
    this.el.close()
  }
  saved() {
    try {
      return readLibrary(localStorage).entries.map((e) => e.design)
    } catch {
      return []
    }
  }
  save() {
    try {
      const e = this.editor
      if (e.describing && !e.description.flush()) return
      const library = readLibrary(localStorage)
      const entry = putDesign(library, e.d, e.file.id)
      writeLibrary(localStorage, library)
      e.file.id = entry.id
      toast('Saved “' + entry.design.name + '” to ' + (entry.folder || 'My designs') + '.')
    } catch (err) {
      toast(err.message)
    }
  }
  show() {
    try {
      this.data = readLibrary(localStorage)
      this.editor.description.pause()
      this.editor.animator.stop()
      this.scope = 'all'
      $('#libSheet').textContent = this.editor.d.name
      $('#findDesign').value = ''
      this.render()
      this.el.showModal()
    } catch (err) {
      toast(err.message)
    }
  }
  notice(text = '') {
    $('#libNotice').hidden = !text
    $('#libNotice').textContent = text
  }
  // Each operation edits a private snapshot. Never display an unsaved change
  // as successful, or overwrite changes made in another open tab.
  update(change, scope = this.scope) {
    const data = readLibrary(localStorage)
    if (JSON.stringify(data) !== JSON.stringify(this.data)) {
      this.data = data
      this.scope = 'all'
      this.action.close()
      this.render()
      this.notice('Library changed in another tab. Please try again.')
      return false
    }
    const message = change(data)
    writeLibrary(localStorage, data)
    this.data = data
    this.scope = scope
    this.action.close()
    $('#findDesign').value = ''
    this.render()
    this.notice(message)
    return true
  }
  async import(files) {
    try {
      const texts = await Promise.all(files.map((file) => file.text()))
      if (!this.el.open) return
      this.update((data) => {
        const entries = importFiles(data, texts, this.folder)
        return (
          'Imported ' +
          entries.length +
          ' ' +
          (entries.length === 1 ? 'design' : 'designs') +
          (entries.length === 1 ? ' as an independent copy.' : ' as independent copies.')
        )
      }, 'mine')
    } catch (err) {
      this.notice('Nothing imported. ' + err.message)
    }
  }
  get folder() {
    return this.scope.startsWith('folder:') ? this.scope.slice(7) : ''
  }
  render() {
    this.notice()
    const { entries, folders } = this.data
    $('#backup').disabled = !entries.length && !folders.length
    const row = (scope, label, ico, n) =>
      `<button class="plain ${this.scope === scope ? 'active' : ''}" data-scope="${esc(scope)}">${icon(ico)}<span>${esc(label)}</span><small>${n}</small></button>`
    $('#collections').innerHTML =
      row('all', 'All designs', 'grid', entries.length + this.starters.length) +
      row('mine', 'My designs', 'folder', entries.length) +
      row('builtins', 'Built-in', 'lock', this.starters.length)
    $('#folders').innerHTML =
      folders
        .map(
          (
            name,
            i,
          ) => `<div>${row('folder:' + name, name, 'closedFolder', entries.filter((e) => e.folder === name).length)}
        <button class="plain" data-folder="${i}" aria-label="Manage ${esc(name)}">${icon('more')}</button></div>`,
        )
        .join('') || '<p>Group designs with the folder button above.</p>'
    for (const b of this.el.querySelectorAll('[data-scope]'))
      b.onclick = () => {
        this.scope = b.dataset.scope
        $('#findDesign').value = ''
        this.render()
      }
    for (const b of this.el.querySelectorAll('[data-folder]'))
      b.onclick = () => this.editFolder(folders[b.dataset.folder])
    this.cards()
  }
  cards() {
    this.thumbs.clear()
    const list = $('#cards')
    list.replaceChildren()
    list.scrollTop = 0
    const query = $('#findDesign').value.trim().toLowerCase()
    const sort = $('#sortDesigns').value
    const entries = matching(this.data.entries, this.starters, this.scope, query)
    if (sort === 'name') entries.sort((a, b) => a.design.name.localeCompare(b.design.name))
    if (sort === 'folds') entries.sort((a, b) => b.design.folds.length - a.design.folds.length)
    if (!entries.length) {
      list.innerHTML = `<p>${query ? 'No matching designs.' : this.folder ? 'Save a copy here, import a file or move a design from My designs.' : 'Your saves will appear here. Try editing a built-in design.'}</p>`
    }
    for (const entry of entries) {
      const { design: d, example, builtin, folder } = entry
      const card = document.createElement('div')
      const name = esc(d.name)
      card.className = 'designCard'
      const count = d.folds.length
      card.innerHTML = `<button class="plain libOpen" aria-label="Open ${name}" title="Open ${name} in place of the current sheet">
        <span class="thumb"><img alt="">${builtin ? icon('lock') : ''}</span>
        <strong>${name}</strong>
        <small>${count} ${count === 1 ? 'fold' : 'folds'} · ${esc(builtin ? 'Built-in' : folder || 'My designs')}</small>
        </button>
        <button class="plain libAdd" aria-label="Add ${name} to sheet" title="Add an independent copy alongside your current design">${icon('plus')} Add</button>
        <button class="plain libManage" aria-label="Options for ${name}" title="Export, copy or manage design">${icon('more')}</button>`
      const open = card.firstChild
      if (example === 'skitter') open.id = 'walker'
      else if (example) open.dataset.example = example
      open.onclick = () => this.load(entry, false)
      card.querySelector('.libAdd').onclick = () => this.load(entry, true)
      card.querySelector('.libManage').onclick = () => this.editEntry(entry)
      list.append(card)
      this.thumbs.track(card.querySelector('img'), d)
    }
  }
  load(entry, add) {
    try {
      const e = this.editor
      const d = withIdle(structuredClone(entry.design))
      const next = add ? combine(e.d, d) : d
      e.cancel()
      e.animator.reset()
      if (!e.commit(next, true, add ? e.file : { id: entry.id })) {
        this.notice($('#toast').textContent)
        return
      }
      this.close()
      e.preview.reset()
      if (next.stand) e.preview.pitch = 0.2
      e.mode = 'cut'
      e.fit()
      if (!add && entry.example === 'skitter') {
        e.animator.index = 1
        e.tab(true, true)
      } else if (!add && entry.example) {
        e.tab(true, false, false, true)
        $('#answer').value = entry.example
        $('#answer').select()
      } else e.tab(false)
      if (add) toast('Added an independent copy. Arrange it in Fold.')
    } catch (err) {
      this.notice(err.message)
    }
  }
  form(title, html, submit, save, remove) {
    const dialog = this.action
    dialog.innerHTML = `<header><h2 id="actionTitle">${title}</h2>${closeButton}</header>
      <form>${html}<p role="alert" hidden></p>
        <div class="row">${remove ? `<button type="button" id="libDelete" class="plain">${icon('delete')} Delete</button>` : ''}
        <button class="primary" type="submit">${submit}</button></div>
      </form>`
    const run = (fn) => {
      try {
        fn()
      } catch (err) {
        const p = dialog.querySelector('[role=alert]')
        p.hidden = false
        p.textContent = err.message
      }
    }
    dialog.querySelector('.libClose').onclick = () => dialog.close()
    dialog.querySelector('form').onsubmit = (ev) => {
      ev.preventDefault()
      run(save)
    }
    if (remove)
      $('#libDelete').onclick = () => {
        $('#libDelete').textContent = 'Confirm delete'
        $('#libDelete').onclick = () => run(remove)
      }
    dialog.showModal()
    $('#libName').select()
    return run
  }
  editFolder(old) {
    this.form(
      old ? 'Edit folder' : 'New folder',
      `<label>Folder name<input id="libName" required maxlength="36" value="${esc(old)}"></label>
      ${old ? '<p>Deleting a folder keeps its contents in My designs.</p>' : ''}`,
      old ? 'Rename' : 'Create',
      () => {
        const name = $('#libName').value.trim()
        if (!name) throw Error('Enter a folder name.')
        this.update((data) => changeFolder(data, old, name), 'folder:' + name)
      },
      old ? () => this.update((data) => changeFolder(data, old, ''), 'mine') : null,
    )
  }
  editEntry(entry, sheet = false) {
    const { id, folder, design } = entry
    const fields = `<label>Name<input id="libName" required maxlength="36" value="${esc(design.name)}"></label>
      <label>Folder<select id="libFolder">${folderOptions(this.data.folders, folder ?? this.folder)}</select></label>
      ${!id && !sheet ? '<p>Built-in originals stay in the library. Save a separate copy to make it your own.</p>' : ''}
      ${
        sheet
          ? ''
          : `<div class="row"><button type="button" id="libExport" class="plain">${icon('download')} Export JSON</button>
      ${id ? `<button type="button" id="libDuplicate" class="plain">${icon('copy')} Duplicate</button>` : ''}</div>`
      }`
    const submit = (copy) => {
      let name = $('#libName').value.trim()
      const folder = $('#libFolder').value
      if (!name) throw Error('Enter a design name.')
      if (copy && id && name === design.name) name = name.slice(0, 31) + ' copy'
      let saved
      if (
        this.update(
          (data) => {
            if (copy) saved = putDesign(data, { ...design, name }, null, folder)
            else {
              saved = data.entries.find((e) => e.id === id)
              saved.design = { ...design, name }
              saved.folder = folder
            }
            return 'Saved “' + name + '”.'
          },
          folder ? 'folder:' + folder : 'mine',
        )
      ) {
        const e = this.editor
        if (sheet || (!copy && e.file.id === id)) {
          if (sheet) e.file.id = saved.id
          e.d = { ...e.d, name }
          $('#title').value = $('#libSheet').textContent = name
        }
      }
    }
    const run = this.form(
      sheet ? 'Save a copy' : id ? 'Manage design' : 'Built-in design',
      fields,
      id ? 'Save changes' : 'Save a copy',
      () => submit(!id),
      id
        ? () =>
            this.update((data) => {
              data.entries = data.entries.filter((e) => e.id !== id)
            })
        : null,
    )
    if (!sheet) $('#libExport').onclick = () => download(design.name, design)
    if (id)
      $('#libDuplicate').onclick = () => {
        const field = $('#libName')
        if (!field.value.trim()) field.value = ''
        if (field.reportValidity()) run(() => submit(true))
      }
  }
}
