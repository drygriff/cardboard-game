import { $, icon, toast } from './icons.js'
import { readLibrary } from './catalog.js'
import { matching } from './library.js'
import { Thumbnails } from './thumbnail.js'
import { escapeText as esc } from './controls.js'
import { describe } from './describe.js'
import { withIdle } from './motion.js'
import { clamp, compile } from './pattern.js'

// Look for a clear spot near the middle of the visible mat. Exact drops
// skip this search. Physics and placement limits still belong to the host.
function autoSpot(view, shelf, d) {
  const bounds = shelf.getBoundingClientRect()
  const side = bounds.left > innerWidth / 3
  const width = side ? bounds.left : innerWidth
  const top = side ? 0 : bounds.bottom
  const mid = (top + innerHeight - (side ? 0 : 110)) / 2
  const size = compile(d).size
  const radius = Math.hypot(size.x, size.z) / 2 + 0.18
  const parts = Array.from(view.entries.values()).flatMap((item) => item.parts)
  const center = view.point(width / 2, mid)
  for (let i = 0; i < 90; i++) {
    const r = Math.sqrt(i) * 0.04
    const x = width * (0.5 + r * Math.cos(i * 2.4))
    const y = mid + (mid - top) * r * 1.4 * Math.sin(i * 2.4)
    const p = view.point(x, y)
    if (Math.abs(p.x) > 9 || Math.abs(p.z) > 9) continue
    if (parts.every((part) => Math.hypot(p.x - part.p.x, p.z - part.p.z) > radius + part.size.length() / 2))
      return p
  }
  return center
}

export class Shelf {
  constructor(editor, view, place) {
    this.editor = editor
    this.view = view
    this.place = place
    this.el = $('#shelf')
    this.el.innerHTML = `<div class="between">
      <h2>${icon('library')} Library</h2>
      <button class="plain" id="manageLibrary" title="Open the full library in the editor">Manage</button>
      <button class="plain" id="closeShelf" aria-label="Close library">${icon('close')}</button>
    </div>
    <div class="shelfFilters">
      <label>${icon('search')}<input type="search" id="shelfQuery" placeholder="Search" aria-label="Search designs" autocomplete="off"></label>
      <select id="shelfScope" aria-label="Filter designs"></select>
    </div>
    <p>Click to place or drag onto the table</p>
    <div id="shelfCards"></div>`
    this.list = $('#shelfCards')
    this.thumbs = new Thumbnails(this.list)
    $('#closeShelf').onclick = () => this.close()
    $('#manageLibrary').onclick = () => this.edit()
    $('#shelfQuery').oninput = () => this.render()
    $('#shelfScope').onchange = () => {
      $('#shelfScope').blur()
      this.render()
    }
    view.canvas.ondragover = (e) => {
      if (!this.dragging) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'copy'
    }
    view.canvas.ondrop = (e) => {
      if (!this.dragging) return
      e.preventDefault()
      this.add(this.dragging, view.point(e.clientX, e.clientY))
      this.dragging = null
    }
    window.addEventListener('storage', (ev) => {
      if (this.open && (!ev.key || ev.key === 'cardboard.designs')) this.show()
    })
  }
  get open() {
    return !this.el.hidden
  }
  show() {
    try {
      this.data = readLibrary(localStorage)
      const scope = $('#shelfScope')
      const previous = scope.value
      scope.replaceChildren(
        new Option('All designs', 'all'),
        new Option('My designs', 'mine'),
        new Option('Built-in', 'builtins'),
      )
      for (const folder of this.data.folders) scope.add(new Option(folder, 'folder:' + folder))
      scope.value = previous
      if (!scope.value) scope.value = 'all'
      this.el.hidden = false
      $('#browse').setAttribute('aria-expanded', 'true')
      this.render()
    } catch (e) {
      this.close()
      toast(e.message)
    }
  }
  close() {
    if (!this.open) return
    this.dragging = null
    $('#shelfQuery').value = ''
    this.el.hidden = true
    $('#browse').setAttribute('aria-expanded', 'false')
    this.thumbs.clear()
    this.list.replaceChildren()
    this.data = null
  }
  edit(entry) {
    this.close()
    this.editor.show()
    if (entry) this.editor.library.load(entry, false)
    else this.editor.library.show()
  }
  add(entry, point) {
    try {
      let d = withIdle(structuredClone(entry.design))
      // Only these two built-in templates need their introductory answer.
      // Never re-run detection on a saved design, including a static one.
      if (entry.builtin && ['person', 'dog'].includes(entry.example)) d = describe(d, entry.example)
      const p = point ?? autoSpot(this.view, this.el, d)
      this.place(d, [clamp(p.x, -9, 9), clamp(p.z, -9, 9)])
    } catch (e) {
      toast(e.message)
    }
  }
  render() {
    const query = $('#shelfQuery').value.trim().toLowerCase()
    const entries = matching(this.data.entries, this.editor.library.starters, $('#shelfScope').value, query)
    this.thumbs.clear()
    this.list.replaceChildren()
    this.list.scrollTop = this.list.scrollLeft = 0
    if (!entries.length)
      this.list.innerHTML = query ? '<p>No matching designs.</p>' : '<p>No designs here yet.</p>'
    for (const entry of entries) {
      const d = entry.design
      const name = esc(d.name)
      const from = esc(entry.builtin ? 'Built-in' : entry.folder || 'My designs')
      const card = document.createElement('div')
      card.className = 'shelfCard'
      card.innerHTML = `<button type="button" draggable="true" class="plain shelfPlace" aria-label="Place ${name}" title="Place ${name} · ${from}">
        <span class="thumb"><img draggable="false" alt="">${icon('plus')}</span><strong>${name}</strong>
      </button><button class="plain shelfEdit" aria-label="Edit ${name}" title="Edit ${name}">${icon('edit')}</button>`
      const button = card.firstChild
      button.onclick = () => this.add(entry)
      button.ondragstart = (e) => {
        this.dragging = entry
        e.dataTransfer.effectAllowed = 'copy'
        e.dataTransfer.setData('application/x-boardslop-design', 'place')
        const thumb = card.querySelector('.thumb')
        e.dataTransfer.setDragImage(thumb, thumb.offsetWidth / 2, thumb.offsetHeight / 2)
      }
      button.ondragend = () => {
        this.dragging = null
      }
      card.lastChild.onclick = () => this.edit(entry)
      this.list.append(card)
      this.thumbs.track(card.querySelector('img'), d)
    }
  }
}
