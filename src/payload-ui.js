import { $, icon, toast } from './icons.js'
import { escapeText as esc } from './controls.js'
import { tag } from './motion.js'
import { readLibrary } from './catalog.js'
import { Thumbnails } from './thumbnail.js'
import { currentPayload, loads, pellet, piecePayload, setPayload } from './payload.js'
import { describe } from './describe.js'
import { matching } from './library.js'

export function payloadButton({ d, model }, t) {
  const { ammo, ammoPiece } = currentPayload(d, t, model)
  const name = ammoPiece != null ? 'Piece ' + (ammoPiece + 1) : ammo.name
  return `<button type="button" class="plain payloadButton" data-ammo aria-haspopup="dialog">
    ${icon('library')}<span>Payload<strong>${esc(name)}</strong></span>${icon('arrow')}</button>`
}

export function choosePayload(editor, weapon) {
  const { d, model } = editor
  const active = currentPayload(d, weapon, model)
  const snapshot = JSON.stringify(active.ammo)
  const dialog = document.createElement('dialog')
  dialog.id = 'payloadPicker'
  dialog.setAttribute('aria-labelledby', 'payloadTitle')
  dialog.innerHTML = `<header class="between"><h2 id="payloadTitle">Choose payload</h2>
    <button type="button" class="plain" aria-label="Close">${icon('close')}</button></header>
    <div class="payloadTabs">
      <button class="plain" data-source="sheet">This build</button>
      <button class="plain" data-source="mine">My designs</button>
      <button class="plain" data-source="builtins">Built-in</button>
    </div>
    <input type="search" placeholder="Search by name, folder or label" aria-label="Search payloads">
    <div id="payloadCards"></div>
    <p></p>`
  $('#studio').append(dialog)
  const cards = $('#payloadCards')
  const thumbs = new Thumbnails(cards)
  const search = dialog.querySelector('input')
  const note = dialog.querySelector('p')
  let scope = 'sheet'
  let saved = []
  try {
    saved = readLibrary(localStorage).entries
  } catch (error) {
    toast(error.message)
  }
  const parts = []
  for (const ids of loads(d, weapon.piece, model)) {
    const piece = ids.has(active.ammoPiece) ? active.ammoPiece : ids.values().next().value
    try {
      parts.push({
        design: piecePayload(d, model, ids, piece),
        piece,
        folder: ids.size > 1 ? 'Glued group' : 'Current piece',
      })
    } catch {
      // Very small offcuts may not be valid standalone designs.
    }
  }
  parts.push({ design: pellet(), folder: 'Default' })
  const render = () => {
    thumbs.clear()
    cards.replaceChildren()
    for (const b of dialog.querySelectorAll('[data-source]'))
      b.setAttribute('aria-pressed', b.dataset.source === scope)
    const list = scope === 'sheet' ? parts : scope === 'mine' ? saved : editor.library.starters
    note.textContent =
      scope === 'sheet'
        ? 'A selected piece stays editable here. It appears on the table when you fire.'
        : 'The launcher keeps a copy. Designs with launchers cannot be used as ammunition.'
    const query = search.value.trim().toLowerCase()
    for (const { design, folder, piece, example } of matching(list, [], 'all', query)) {
      if (tag(design, 'launcher')) continue
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'plain'
      b.setAttribute('aria-label', 'Use ' + design.name)
      const selected =
        piece != null
          ? piece === active.ammoPiece
          : active.ammo?.name === design.name && snapshot === JSON.stringify(design)
      b.setAttribute('aria-pressed', selected)
      b.innerHTML = `<span class="thumb"><img alt=""></span><strong>${esc(design.name)}</strong><small>${esc(folder || (scope === 'mine' ? 'My designs' : 'Built-in'))}</small>`
      b.onclick = () => {
        try {
          const ammo =
            piece != null
              ? null
              : ['person', 'dog'].includes(example)
                ? describe(design, example)
                : structuredClone(design)
          if (editor.commit(setPayload(d, weapon, { ammo, ammoPiece: piece }))) dialog.close()
        } catch (error) {
          note.textContent = error.message
        }
      }
      cards.append(b)
      thumbs.track(b.querySelector('img'), design)
    }
    if (!cards.children.length)
      cards.textContent = query ? 'No matching payloads.' : 'No saved designs available.'
    cards.scrollTop = 0
  }
  for (const b of dialog.querySelectorAll('[data-source]'))
    b.onclick = () => {
      scope = b.dataset.source
      search.value = ''
      render()
    }
  search.oninput = render
  dialog.querySelector('header button').onclick = () => dialog.close()
  dialog.onclose = () => {
    thumbs.clear()
    dialog.remove()
  }
  render()
  dialog.showModal()
}
