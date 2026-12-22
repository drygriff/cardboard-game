import { prefs, saveSettings, settingsUI, wireSettings, sensitivity } from './settings.js'
import { Pilot } from './pilot.js'
import { tag, behaviours, enabledBehaviour } from './motion.js'
import { View } from './view.js'
import { Table, init, coords, limit } from './world.js'
import { Room, valid } from './net.js'
import { $, icons, icon, toast } from './icons.js'
import { Shelf } from './shelf.js'
import { Editor } from './editor.js'
import { clamp } from './pattern.js'

const canvas = $('#world'),
  dialog = $('dialog'),
  selection = $('#selection')
icons(document)
let pilot,
  user = 'host',
  table,
  view,
  editor,
  shelf,
  room,
  guest = false
let requested,
  selected,
  selectedPart = 0,
  hover,
  drag,
  tool = 'grab',
  revision = -1,
  waiting = false
const touches = new Map()
let pinch, audio
function sound(n = 350) {
  if (prefs.muted || !prefs.volume || !window.AudioContext) return
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') audio.resume()
    const osc = audio.createOscillator(),
      gain = audio.createGain(),
      t = audio.currentTime
    osc.type = 'sine'
    osc.frequency.setValueAtTime(n, t)
    osc.frequency.exponentialRampToValueAtTime(n * 0.48, t + 0.105)
    gain.gain.setValueAtTime(0.097 * sensitivity('volume'), t)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14)
    osc.connect(gain).connect(audio.destination)
    osc.start()
    osc.stop(t + 0.15)
  } catch {}
}
const status = (item, part) =>
  [item.parts[part]?.pin, item.running, item.pilot, item.ragdoll, item.clip, item.behaviour, item.guide].join(
    '/',
  )
let guiding,
  guidePointer,
  lastSuggestion = -Infinity,
  sentAt = 0
function stopGuide(action = { type: 'stopGuide' }) {
  if (!guiding) return
  if (action.type !== 'interact') $('#toast').hidden = true
  send(action)
  guiding = guidePointer = null
  updateTips()
}
function guideAt(x, y) {
  const point = view.point(x, y)
  guidePointer = { x, y, at: [clamp(point.x, -11.2, 11.2), clamp(point.z, -11.2, 11.2)], pending: true }
}
function select(id, part = 0) {
  if (guiding && id !== guiding) stopGuide()
  selectedPart = part
  selected = id
  const item = view.entries.get(id)
  selection.hidden = !item
  if (!item) return
  selection.dataset.status = status(item, part)
  $('#selection b').textContent = (item.parts[part]?.pin ? 'Pinned · ' : '') + item.d.name
  const creature = tag(item.d, 'creature')
  $('#inhabit').hidden =
    $('#ragdoll').hidden =
    $('#guide').hidden =
    $('#unstick').hidden =
    $('#behaviour').hidden =
      !creature
  const mode = $('#behaviour')
  const ai = item.behaviour !== 'off'
  mode.textContent = ai ? 'AI on' : 'AI off'
  mode.setAttribute('aria-pressed', ai)
  mode.disabled = $('#unstick').disabled = !!item.pilot
  mode.onclick = () => send({ type: 'behaviour', mode: ai ? 'off' : enabledBehaviour(creature), id })
  const guide = $('#guide')
  const mine = item.guide === user
  guide.disabled = !!item.pilot || (!!item.guide && !mine)
  guide.textContent = mine ? 'Cancel guide' : item.guide ? 'Guided' : 'Guide'
  guide.setAttribute('aria-pressed', mine)
  guide.onclick = () => {
    if (mine) return stopGuide()
    guiding = id
    send({ type: 'guide', id })
    updateTips()
    toast('Point to lead. Click a spot or an object to finish.')
  }
  $('#inhabit').disabled = !!item.pilot
  $('#inhabit').textContent = item.pilot ? 'Occupied' : 'Inhabit'
  $('#ragdoll').textContent = item.ragdoll ? 'Stand up' : 'Ragdoll'
  $('#shoot').hidden = !tag(item.d, 'launcher')
  const clips = $('#currentClip')
  clips.hidden = !item.d.clips?.length || !item.powered
  clips.replaceChildren(
    new Option('Automatic', '-1'),
    ...(item.d.clips ?? []).map((c, i) => new Option(c.name, i)),
  )
  clips.value = item.clip
  clips.onchange = () => {
    send({ type: 'clip', id, clip: +clips.value })
    clips.blur()
  }
  $('#power').hidden = !item.powered
  $('#power').textContent = item.running ? 'Stop motor' : 'Start motor'
}
function setTool(t) {
  tool = t
  for (const b of document.querySelectorAll('[data-tool]')) {
    b.classList.toggle('picked', b.dataset.tool === t)
    b.setAttribute('aria-pressed', b.dataset.tool === t)
  }
  if (tool !== 'grab') select()
  updateTips()
}
function updateTips() {
  $('#tips').innerHTML = {
    grab: guiding
      ? 'Click to set a destination <em>•</em> Click an object to interact <em>•</em> Esc to cancel'
      : 'Drag to grab <em>•</em> Right drag to orbit <em>•</em> Scroll to zoom',
    pin: 'Click an object to pin or unpin it',
    copy: 'Click an object to duplicate it',
    edit: 'Click an object to open its pattern',
    delete: 'Click an object to remove it',
  }[tool]
}
function message(title, html) {
  if (pilot.item) pilot.clear()
  release()
  dialog.innerHTML =
    '<div class="between"><h2>' +
    title +
    '</h2><button class="plain" id="dismiss" aria-label="Close">' +
    icon('close') +
    '</button></div>' +
    html
  $('#dismiss').onclick = () => dialog.close()
  if (!dialog.open) dialog.showModal()
}
function loaded(id) {
  if (drag?.id) select(drag.id, drag.part)
  else if (view.entries.has(id)) select(id)
  else if (guest) requested = id
  if (waiting === 'editor') editor.close(true)
  waiting = false
  $('#place').disabled = false
  setTool('grab')
  sound(645)
}
function report(msg) {
  waiting = false
  $('#place').disabled = false
  toast(msg)
}
function send(action) {
  if (guest) {
    room.input(action)
    return
  }
  try {
    const id = table.act('host', action)
    if (id) {
      syncTable()
      loaded(id)
    }
  } catch (e) {
    report(e.message)
  }
}
function act(type, id = selected, part = selectedPart) {
  const o = view.entries.get(id)
  if (!o) return
  if (type === 'close') {
    select()
    return
  }
  if (['inhabit', 'edit', 'delete'].includes(type)) stopGuide()
  if (type === 'inhabit' || type === 'edit') shelf.close()
  if (type === 'inhabit') release()
  if (type === 'edit') {
    release()
    editor.show(o)
    return
  }
  if (drag?.id === id && (type === 'delete' || type === 'pin')) release()
  send({ type, id, part })
  if (type === 'delete') select()
  if (!guest) syncTable()
  sound(type === 'delete' ? 198 : 460)
}
function syncTable() {
  if (revision !== table.revision) {
    $('#restore').hidden = !table.deleted.has('host')
    view.catalog(table.items.values())
    revision = table.revision
  }
  view.update(table.frame())
}
function release() {
  if (drag?.id && drag.moving) {
    flushMove()
    send({ type: 'release' })
    setTool('grab')
  }
  if (drag && canvas.hasPointerCapture(drag.pointer)) canvas.releasePointerCapture(drag.pointer)
  drag = null
  canvas.style.cursor = ''
}
function down(e) {
  if (pilot.item) return pilot.down(e)
  if (e.pointerType === 'touch') {
    touches.set(e.pointerId, [e.clientX, e.clientY])
    if (touches.size === 2) {
      release()
      pinch = fingers()
      return
    }
  }
  if (drag || touches.size > 1) return
  const x = e.clientX,
    y = e.clientY,
    id = view.hit(x, y)
  if (e.button === 0 && tool !== 'grab' && id) {
    act(tool, id, view.hitPart)
    return
  }
  canvas.setPointerCapture(e.pointerId)
  if (e.button === 0 && id) {
    const part = view.hitPart
    const o = view.entries.get(id).parts[part]
    // Keep the creature selected until we know this is a drag rather than a tap.
    const suggest = guiding && id !== guiding
    if (!suggest) select(id, part)
    if (o.pin && !suggest) {
      toast('Pinned. Use Pin to release it.')
      return
    }
    const y0 = o.mesh.position.y
    drag = {
      id,
      part,
      suggest,
      x,
      y,
      p: o.mesh.position.clone(),
      base: y0,
      axis: [0, 0, 0],
      pointer: e.pointerId,
    }
  } else {
    if (!e.button && guiding) {
      guideAt(x, y)
      drag = { waypoint: true, pointer: e.pointerId }
      return
    }
    if (!e.button) select()
    drag = { x, y, pan: e.button === 1 || e.shiftKey, point: view.point(x, y), pointer: e.pointerId }
  }
}
function fingers() {
  const [[x, y], [u, v]] = touches.values()
  return [(x + u) / 2, (y + v) / 2, Math.hypot(u - x, v - y) || 1]
}
function pan(delta) {
  view.center.add(delta)
  view.center.x = clamp(view.center.x, -9, 9)
  view.center.z = clamp(view.center.z, -9, 9)
  view.orbit()
}
function flushMove() {
  if (!drag?.pending) return
  const m = { type: 'move', id: drag.id, part: drag.part, p: drag.p.toArray() }
  if (drag.axis.some((n) => n !== 0)) m.axis = drag.axis
  send(m)
  drag.axis = [0, 0, 0]
  drag.pending = false
  drag.last = performance.now()
}
function queueMove() {
  drag.pending = true
  if (!guest || performance.now() - (drag.last || 0) >= 24) flushMove()
}
function manipulate(dx, dy, vertical, rotating) {
  // Increment the same target in each mode. Switching modes never reprojects
  // the object onto a new plane through the current cursor position.
  const { camera, yaw } = view
  const p = drag.p
  if (rotating) {
    const axes = camera.matrixWorld.elements
    for (let i = 0; i < 3; i++)
      drag.axis[i] +=
        ((vertical ? -axes[i + 8] : axes[i + 4]) * dx + axes[i] * dy) * 0.01 * sensitivity('rotate')
  } else if (vertical) {
    const pixel =
      (2 *
        Math.max(1, -p.clone().applyMatrix4(camera.matrixWorldInverse).z) *
        Math.tan((camera.fov * Math.PI) / 360)) /
      innerHeight
    p.x += Math.cos(yaw) * dx * pixel
    p.z -= Math.sin(yaw) * dx * pixel
    p.y = clamp(p.y - dy * pixel * sensitivity('lift'), 0.06, 10)
  } else {
    const before = view.point(drag.x, drag.y, drag.base)
    const after = view.point(drag.x + dx, drag.y + dy, drag.base)
    p.x += after.x - before.x
    p.z += after.z - before.z
  }
  p.x = clamp(p.x, -10, 10)
  p.z = clamp(p.z, -10, 10)
  queueMove()
}
function move(e) {
  if (pilot.item) return pilot.move(e)
  const x = e.clientX,
    y = e.clientY
  if (touches.has(e.pointerId)) {
    touches.set(e.pointerId, [x, y])
    if (touches.size === 2 && pinch) {
      const f = fingers()
      pan(view.point(...pinch.slice(0, 2)).sub(view.point(...f.slice(0, 2))))
      view.orbit(0, 0, pinch[2] / f[2])
      pinch = f
      return
    }
  }
  if (!drag) {
    if (guiding) guideAt(x, y)
    hover = view.hit(x, y)
    canvas.style.cursor = hover
      ? tool === 'grab' && !guiding
        ? 'grab'
        : 'pointer'
      : guiding
        ? 'crosshair'
        : 'default'
    return
  }
  if (drag.pointer !== e.pointerId) return
  if (drag.waypoint) {
    if (guiding) guideAt(x, y)
    return
  }
  // Chorded buttons produce pointermove, not a second pointerdown / pointerup.
  if (drag.id && e.pointerType === 'mouse' && !(e.buttons & 1)) return up(e)
  const dx = x - drag.x,
    dy = y - drag.y
  const threshold = drag.suggest && e.pointerType === 'touch' ? 10 : 4
  if (!drag.moving && Math.hypot(dx, dy) < threshold) return
  if (!drag.moving) {
    if (drag.suggest) {
      const part = view.entries.get(drag.id)?.parts[drag.part]
      if (!part || part.pin) return release()
      select(drag.id, drag.part)
    }
    drag.moving = true
    if (drag.id) {
      send({ type: 'grab', id: drag.id, part: drag.part })
      drag.lift = 0.2
      drag.liftTime = performance.now()
      $('#tips').innerHTML = 'Right-click to rotate <em>•</em> Shift to lift or roll <em>•</em> 2–5 tools'
      sound(355)
    }
  }
  canvas.style.cursor = 'grabbing'
  if (drag.id) manipulate(dx, dy, e.shiftKey, e.buttons & 2)
  else if (drag.pan) pan(drag.point.clone().sub(view.point(x, y)))
  else view.orbit(dx, dy)
  drag.x = x
  drag.y = y
}
function up(e) {
  if (pilot.item) pilot.up(e)
  touches.delete(e.pointerId)
  pinch = null
  if (drag?.pointer !== e.pointerId) return
  if (guiding && e.type === 'pointerup') {
    if (drag.waypoint) {
      guideAt(e.clientX, e.clientY)
      stopGuide({ id: guiding, type: 'target', at: guidePointer.at, commit: true })
    } else if (drag.suggest && !drag.moving) {
      lastSuggestion = performance.now()
      const creature = view.entries.get(guiding)
      const item = view.entries.get(drag.id)
      if (creature && item) toast(creature.d.name + ' → ' + item.d.name)
      stopGuide({ type: 'interact', id: guiding, object: drag.id })
    } else if (drag.id === guiding && !drag.moving) stopGuide()
  }
  if (drag.id && drag.moving) sound(224)
  release()
}
function bind() {
  dialog.oncancel = () => {
    if (room && !room.ready) leave('Connection cancelled.')
  }
  canvas.onpointerdown = down
  canvas.onpointermove = move
  canvas.onpointerup = canvas.onpointercancel = up
  canvas.onlostpointercapture = (e) => pilot.up(e)
  canvas.oncontextmenu = (e) => e.preventDefault()
  canvas.ondblclick = (e) => {
    if (pilot.item || guiding || performance.now() - lastSuggestion < 500) return
    const id = view.hit(e.clientX, e.clientY)
    if (id && tool === 'grab') act('edit', id)
  }
  canvas.onwheel = (e) => {
    e.preventDefault()
    if (pilot.item) {
      if (!pilot.first) pilot.distance = clamp(pilot.distance * Math.exp(e.deltaY * 0.001), 1, 24)
      return
    }
    view.orbit(0, 0, Math.exp(e.deltaY * 0.001 * sensitivity('zoom')))
  }
  window.addEventListener('blur', () => {
    stopGuide()
    pilot.clear()
    touches.clear()
    release()
  })
  window.addEventListener('resize', () => view.resize())
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button')
    if (!b) return
    if (b.dataset.tool) setTool(b.dataset.tool)
    if (b.dataset.act) act(b.dataset.act)
    if (b.id !== 'sound') sound(480)
  })
  $('#restore').onclick = () => send({ type: 'restore' })
  document.addEventListener('keyup', (e) => {
    if (pilot.keys.delete(e.key.toLowerCase())) pilot.drive()
  })
  document.addEventListener('keydown', (e) => {
    if (dialog.open) return
    if (editor.open) {
      editor.key(e)
      return
    }
    const key = e.key.toLowerCase()
    if (shelf.open && key === 'escape') {
      e.preventDefault()
      shelf.close()
      $('#browse').focus()
      return
    }
    if (e.target.closest('#shelf input, #shelf select')) return
    if (pilot.item) {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      e.preventDefault()
      if (!e.repeat) pilot.key(key, undefined, e.shiftKey)
      return
    }
    if ((e.ctrlKey || e.metaKey) && key === 'z' && !e.shiftKey) {
      e.preventDefault()
      if (!e.repeat) send({ type: 'restore' })
      return
    }
    if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return
    if (key === 'escape') {
      release()
      setTool('grab')
      select()
    }
    if (/^Digit[1-5]$/.test(e.code) || /^[1-5]$/.test(key)) {
      const n = Number(e.code.startsWith('Digit') ? e.code.slice(-1) : key)
      const action = ['grab', 'pin', 'copy', 'edit', 'delete'][n - 1]
      if (drag?.id && n > 1) act(action, drag.id)
      else setTool(action)
    }
    if (key === 'c') $('#create').click()
    if (key === 'l') $('#browse').click()
    if (key === 'h') view.home()
    if (key === '?') help()
    if (key === 'e') act('edit')
    if (key === 'delete' || key === 'backspace') act('delete')
    if (key === 'f') act('pin')
    if (key === 'p') act('power')
    if (key === 'i') act('inhabit')
    if (key === 'u') {
      if (tag(view.entries.get(selected)?.d ?? {}, 'creature')) act('unstick')
      else rescueList()
    }
    if (key === 'r') act('ragdoll')
    if (key === 'x') act('fire')
  })
  $('#browse').onclick = () => {
    release()
    if (shelf.open) shelf.close()
    else shelf.show()
  }
  $('#create').onclick = () => {
    shelf.close()
    release()
    editor.show()
  }
  $('#home').onclick = () => view.home()
  $('#help').onclick = help
  $('#settings').onclick = settings
  $('#multi').onclick = () => lobby()
  updateSettings()
  $('#sound').onclick = () => {
    prefs.muted = !prefs.muted
    updateSettings()
    sound(755)
  }
}
let lastSample = 0
function updateSettings(graphics = false, sample = false) {
  saveSettings()
  const b = $('#sound')
  b.innerHTML = icon(prefs.muted ? 'mute' : 'sound')
  b.title = prefs.muted ? 'Enable sounds' : 'Mute sounds'
  b.setAttribute('aria-label', b.title)
  if (graphics) view.resize()
  if (sample && performance.now() - lastSample > 120) {
    lastSample = performance.now()
    sound(620)
  }
}
function help() {
  message(
    'Playing BoardSlop',
    `<p>Drag a piece to lift it. Flick and release to throw. Keep the left button down and hold right-click to rotate. Add Shift to roll. Hold Shift to move left, right, up or down facing the camera. Scroll to zoom, even while grabbing.</p>
 <p>Drag empty space or right drag to orbit. Scroll to zoom. Shift + drag empty space to pan. On touchscreens, pinch and slide with two fingers.</p>
 <p>Press L to open Library. Click a design to place a copy or drag it to a spot on the table. The pencil opens the pattern for editing.</p>
 <p>Click to select. Double-click an object to edit its pattern. In the editor, start with <b>Keep inside</b> to cut out a silhouette. Use <b>Cut away</b> for holes. In <b>Fold</b>, Shift-click joints to select several. Drag the flap or the coloured hinge stops. Toggle Hinge or Power directly below the model.</p>
 <p>In <b>Describe</b>, try “a fast dog”, “static person” or “handheld cannon”. Creases are optional. Adjust parts to correct the guesses. The Advanced menu opens Animate and Labels.</p>
 <p>With AI on, hold a small item beside a creature to get its attention. Drop it there and the creature may pick it up. People try tools and aim throws at targets. Dogs chase thrown items.</p>
 <p>Choose <b>Guide</b> to lead a creature, even with AI off. Click the table to leave a gold marker until it arrives, or click an object to let the creature try it on its own. Either click ends guiding. Esc cancels. Unstick (U) moves a creature to a clear spot. If you can’t reach it, open Settings → Unstick a creature.</p>
 <p>Press <b>I</b> to inhabit a creature or leave it. Move with WASD, jump with Space, and toggle ragdoll with R. Right-drag or drag empty space to look in third person. Press <b>V</b> for first person and move the mouse freely. Tab frees the cursor. Click the scene to resume. On touchscreens, drag empty space to look in either view.</p>
 <p>With an empty hand, <b>drag a nearby piece</b> to move it. Point with the cursor or first-person ring. Blue outlines mark parts you can drag, like the cottage door. Pull down and left from outside to open it, then reverse to close. Let go anywhere along the swing.</p>
 <p>Gold marks the main choice and mint shows other options. While inhabiting, left-click an outlined item to pick it up. Click to swing or fire. With a ball, click an outlined target to aim or click elsewhere for a free throw. <b>G</b> picks up or drops, <b>F</b> uses the item with automatic aim, and <b>Shift + F</b> throws freely. On the table, X fires a selected Launcher.</p>
 <dl><dt>1 – 5</dt><dd>Choose a tool</dd><dt>C / E / L</dt><dd>Create / edit selected / library</dd><dt>2–5 on grab</dt><dd>Pin, copy, edit or delete the grabbed piece</dd><dt>Ctrl/Cmd Z</dt><dd>Undo your last deletion</dd><dt>P</dt><dd>Toggle motors on the selected design</dd><dt>F / Del</dt><dd>Pin / delete</dd><dt>H</dt><dd>Reset camera</dd><dt>Esc</dt><dd>Cancel or close</dd></dl>`,
  )
}
function rescueList() {
  message(
    'Unstick a creature',
    '<p>Choose a creature to move it onto a clear spot on the table.</p><div id="rescueList"></div>',
  )
  const list = $('#rescueList')
  for (const item of view.entries.values()) {
    if (!tag(item.d, 'creature')) continue
    const b = document.createElement('button')
    b.textContent = item.d.name + ' #' + item.id + (item.pilot ? ' · Occupied' : item.held ? ' · Held' : '')
    b.disabled = !!(item.pilot || item.held)
    b.onclick = () => {
      dialog.close()
      setTool('grab')
      select(item.id)
      act('unstick')
    }
    list.append(b)
  }
  if (!list.childElementCount) list.textContent = 'There are no creatures on the table.'
}
function settings() {
  message(
    'Settings',
    `${settingsUI()}<p id="count">${view.entries.size} / ${limit} objects</p>
 <button id="focus">Reset camera</button><button id="rescueMenu">Unstick a creature</button>` +
      (guest
        ? '<p>The host controls the table.</p>'
        : '<button id="reset">Restore starter scene</button><button id="empty">Clear table</button>') +
      '<p>Tables last for this session. Save a pattern in the editor to keep it in this browser.</p>',
  )
  wireSettings(updateSettings)
  $('#rescueMenu').onclick = rescueList
  $('#focus').onclick = () => {
    view.home()
    dialog.close()
  }
  if (!guest)
    for (const id of ['empty', 'reset'])
      $('#' + id).onclick = () => {
        message(
          id === 'reset' ? 'Restore starter scene?' : 'Clear table?',
          `<p>This will remove all objects on the table for everyone. Saved designs will stay in your library.</p><button class="primary" id="confirm">Continue</button>`,
        )
        $('#confirm').onclick = () => {
          table.reset(id === 'empty')
          view.home()
          select()
          dialog.close()
        }
      }
}
let profile = 'Maker',
  players = [],
  remoteInteractions = [],
  remote = new Map()
function roster() {
  const active = !!room?.ready
  $('#multi span').textContent = active ? room.code : 'Multiplayer'
  $('#people').hidden = !active
  if (active) $('#people').textContent = players.length + '/4  ·  ' + players.join('  ·  ')
}
function leave(reason) {
  stopGuide()
  release()
  user = 'host'
  for (const item of table.items.values()) {
    if (item.pilot) table.exit(item.pilot)
    if (item.creature?.guide) table.stopGuide(item.creature.guide)
  }
  for (const id of table.hands.keys()) table.release(id)
  for (const id of table.deleted.keys()) if (id !== 'host') table.deleted.delete(id)
  requested = null
  room?.close()
  room = null
  guest = false
  players = []
  remote.clear()
  view.catalog([])
  revision = -1
  syncTable()
  if (editor.open) {
    editor.id = null
    editor.refresh()
  }
  select()
  roster()
  report(reason || 'Back in solo play.')
  dialog.close()
  if (location.hash) history.replaceState(null, '', location.href.split('#')[0])
}
function lobby(code = '') {
  if (room?.ready) {
    message(
      guest ? 'Shared table' : 'Your table',
      `<p>Invite friends with this room code.</p><strong id="code">${room.code}</strong>
 <button class="primary" id="invite">${icon('copy')} Copy invite link</button>
 <p id="members"></p><p>${guest ? 'Leaving returns you to your solo table.' : 'Keep this tab active. Ending the room disconnects everyone and keeps the table in solo play.'}</p>
 <button id="leave">${guest ? 'Leave room' : 'End room'}</button>`,
    )
    $('#members').textContent = players.join(' · ')
    $('#leave').onclick = () => leave()
    $('#invite').onclick = async () => {
      const base =
        location.protocol === 'file:'
          ? 'https://drygriff.github.io/cardboard-game/'
          : location.href.split('#')[0]
      try {
        await navigator.clipboard.writeText(base + '#join=' + room.code)
        $('#invite').textContent = 'Link copied!'
      } catch {
        $('#invite').textContent = 'Share the code above'
      }
    }
    return
  }
  if (room) {
    message('Connecting…', '<button id="cancel">Cancel</button>')
    $('#dismiss').onclick = $('#cancel').onclick = () => leave('Connection cancelled.')
    return
  }
  message(
    'Multiplayer',
    `<p>Up to four players can build together. Anyone in the room can edit or delete objects. Share the code with friends you trust.</p>
 <label>Your name <input maxlength="16" id="name"></label>
 <button id="host" class="primary">${icon('users')} Host this table</button>
 <div class="row"><input id="joinCode" placeholder="Room code" maxlength="6" aria-label="Room code" autocomplete="off"><button id="join">Join</button></div><p id="status">Solo play continues when you close this window.</p>`,
  )
  $('#name').value = profile
  $('#joinCode').value = code
  $('#joinCode').onkeydown = (e) => {
    if (e.key === 'Enter') $('#join').click()
  }
  $('#join').onclick = () => {
    const s = $('#joinCode').value.trim().toUpperCase()
    if (valid(s)) connect(s)
    else $('#status').textContent = 'Enter a six-character room code.'
  }
  $('#host').onclick = () => connect()
  if (code) $('#join').focus()
}
const clean = (s) => (typeof s === 'string' && s.trim() ? s.trim().slice(0, 16) : 'Maker')
function connect(code) {
  profile = clean($('#name').value)
  players = [profile]
  const names = new Map(),
    lastBuild = new Map()
  room = new Room(code, profile, {
    host() {
      roster()
      lobby()
    },
    join(id) {
      release()
      table.exit('host')
      user = id
      guest = true
      dialog.close()
      view.catalog([])
      view.home()
      select()
      revision = -1
      if (editor.open) {
        editor.id = null
        editor.refresh()
      }
      toast('Connected to the shared table.')
    },
    add(id, name) {
      names.set(id, clean(name))
      players = [profile, ...names.values()]
      roster()
      if ($('#members')) $('#members').textContent = players.join(' · ')
      toast(clean(name) + ' joined the table.')
    },
    leave(id) {
      table.forget(id)
      names.delete(id)
      lastBuild.delete(id)
      players = [profile, ...names.values()]
      roster()
      if ($('#members')) $('#members').textContent = players.join(' · ')
      toast('A player left the table.')
    },
    input(id, m) {
      try {
        if (m?.type === 'place' || m?.type === 'copy') {
          const now = performance.now()
          if (now - (lastBuild.get(id) || -1000) < 400)
            throw Error('Wait a moment before adding another object.')
          lastBuild.set(id, now)
          if (m.type === 'place' && JSON.stringify(m).length > 135000)
            throw Error('Design too large. Simplify the pattern.')
        }
        const added = table.act(id, m)
        if (added) room.reply(id, { accepted: added })
      } catch (e) {
        room.reply(id, { error: e.message.slice(0, 120) })
      }
    },
    sync(m) {
      if (typeof m.error === 'string') {
        report(m.error.slice(0, 120))
        return
      }
      if (Number.isSafeInteger(m.accepted)) {
        loaded(m.accepted)
        return
      }
      if (
        !Array.isArray(m.frame) ||
        m.frame.length > limit ||
        !Array.isArray(m.added) ||
        m.added.length > limit ||
        !Array.isArray(m.players) ||
        m.players.length > 4
      )
        throw Error()
      const keep = new Set()
      for (const row of m.frame) {
        if (
          !Array.isArray(row) ||
          row.length !== 21 ||
          (row[20] !== null && !coords(row[20], 2)) ||
          !behaviours.includes(row[18]) ||
          typeof row[19] !== 'string' ||
          typeof row[12] !== 'string' ||
          !Number.isInteger(row[13]) ||
          typeof row[14] !== 'boolean' ||
          !Number.isSafeInteger(row[15]) ||
          typeof row[16] !== 'string' ||
          !Number.isFinite(row[17]) ||
          !Array.isArray(row[10]) ||
          row[10].length > 79 ||
          !row[10].every(
            (p) =>
              Array.isArray(p) && p.length === 8 && coords(p.slice(0, 7), 7) && typeof p[7] === 'boolean',
          ) ||
          typeof row[11] !== 'boolean' ||
          typeof row[8] !== 'boolean' ||
          typeof row[9] !== 'string' ||
          !Number.isSafeInteger(row[0]) ||
          !coords(row.slice(1, 8), 7)
        )
          throw Error()
        keep.add(row[0])
      }
      let changed = false
      for (const id of remote.keys())
        if (!keep.has(id)) {
          remote.delete(id)
          changed = true
        }
      for (const o of m.added) {
        if (!keep.has(o.id) || remote.has(o.id)) throw Error()
        remote.set(o.id, { id: o.id, d: o.d })
        changed = true
      }
      if (changed) view.catalog(remote.values())
      for (const row of m.frame) {
        const entry = view.entries.get(row[0])
        if (entry?.parts.length !== row[10].length + 1 || (row[20] && !tag(entry.d, 'creature')))
          throw Error()
      }
      view.update(m.frame, true)
      const ids = m.interactions
      if (
        ids !== undefined &&
        (!Array.isArray(ids) || ids.length > limit || !ids.every((id) => keep.has(id)))
      )
        throw Error()
      remoteInteractions = ids
      $('#restore').hidden = !m.canRestore
      if (requested && keep.has(requested)) {
        select(requested)
        requested = null
      }
      if (players.join() !== m.players.join() || $('#people').hidden) {
        players = m.players.map(clean)
        roster()
        if ($('#members')) $('#members').textContent = players.join(' · ')
      }
    },
    warn: toast,
    fail: leave,
  })
  lobby()
}
function tick() {
  if (guest) return
  const now = performance.now()
  const steps = Math.min(6, Math.floor((now - tick.last) * 0.06))
  for (let n = 0; n < steps; n++) table.step()
  tick.last = steps === 6 ? now : tick.last + (steps * 1000) / 60
  if (room?.ready && room.peers.size && now - (tick.sent || 0) >= 48) {
    room.send(table, players, table.frame())
    tick.sent = now
  }
}
function frame() {
  if (drag?.lift) {
    const amount = Math.min(drag.lift, Math.max(0, performance.now() - drag.liftTime) * 0.00065)
    drag.liftTime = performance.now()
    drag.lift -= amount
    drag.p.y = Math.min(10, drag.p.y + amount)
    queueMove()
  }
  if (drag?.pending && performance.now() - drag.last >= 24) flushMove()
  if (!guest) syncTable()
  const interactions = guest ? remoteInteractions : table.interactions(user)
  pilot.update(user, interactions)
  if (pilot.item && shelf.open) shelf.close()
  if (guiding) {
    const entry = view.entries.get(guiding)
    if (editor.open || dialog.open || !entry || entry.pilot || (entry.guide && entry.guide !== user))
      stopGuide()
    else if (guidePointer) {
      // Keep the local preview responsive between host snapshots.
      entry.target = guidePointer.at
      if (guidePointer.pending && performance.now() - sentAt >= 45) {
        send({ id: guiding, type: 'target', at: guidePointer.at })
        guidePointer.pending = false
        sentAt = performance.now()
      }
    }
  }
  if (!editor.open) {
    if (pilot.item) view.draw(null, null, 0, interactions, null, pilot.grip)
    else if (guiding && guidePointer) view.draw(selected, hover, selectedPart, interactions, guidePointer)
    else view.draw(selected, hover, selectedPart)
  }
  if (selected) {
    const entry = view.entries.get(selected)
    if (!entry) select()
    else if (selection.dataset.status !== status(entry, selectedPart)) select(selected, selectedPart)
  }
  requestAnimationFrame(frame)
}
async function boot() {
  await init()
  table = new Table()
  view = new View(canvas)
  pilot = new Pilot(view, send)
  const place = (d, id, at) => {
    if (waiting) return toast('Waiting for the host to place the previous object.')
    if (guest && JSON.stringify(d).length > 134800) return toast('Design too large. Simplify the pattern.')
    waiting = at ? 'shelf' : 'editor'
    $('#place').disabled = true
    send({ type: 'place', d, id, at: at ?? [view.center.x, view.center.z + 0.65] })
  }
  editor = new Editor(place, () => {
    view.dirty = true
  })
  shelf = new Shelf(editor, view, (d, at) => {
    release()
    stopGuide()
    place(d, undefined, at)
  })
  bind()
  tick.last = performance.now()
  setInterval(tick, 1000 / 60)
  frame()
  $('#loading').hidden = true
  const code = location.hash.slice(6).toUpperCase()
  if (location.hash.startsWith('#join=') && valid(code)) lobby(code)
}
boot().catch((e) => {
  console.error(e)
  $('#loading').textContent = 'Could not start 3D graphics. Enable WebGL 2 and reload.'
})
