import { Vector3, Euler } from 'three'
import { actionFor } from './play.js'
import { wrapYaw } from './steering.js'
import { tag } from './labels.js'
import { aimedMuzzle, locomotion, maxLookPitch, partFor, orientation } from './creatures.js'
import { clamp } from './pattern.js'
import { sensitivity } from './settings.js'
import { dragPath, reach } from './drag.js'
import { $ } from './icons.js'

const rad = Math.PI / 180
const walkKey = (button) => (button.dataset.walk === 'space' ? ' ' : button.dataset.walk)
export class Pilot {
  constructor(view, send) {
    this.view = view
    this.send = send
    this.keys = new Set()
    this.touch = matchMedia('(pointer: coarse)')
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement === view.canvas) {
        // The request can finish after a camera change or dismount.
        if (!this.mouseLook) document.exitPointerLock()
      } else if (this.mouseLook) {
        this.clear()
      }
    })
    document.addEventListener('mousemove', (e) => {
      if (this.mouseLook && document.pointerLockElement === view.canvas) this.mouseMove(e)
    })
    for (const button of document.querySelectorAll('[data-walk]')) {
      const key = walkKey(button)
      button.onpointerdown = (event) => {
        button.setPointerCapture(event.pointerId)
        this.key(key)
      }
      button.onlostpointercapture = () => {
        this.keys.delete(key)
        this.drive()
      }
    }
    for (const button of document.querySelectorAll('#pilot [data-key]')) {
      const key = button.dataset.key
      button.setAttribute('aria-keyshortcuts', key)
      if (button.dataset.walk) continue
      button.onclick = (e) => this.key(key === 'Space' ? ' ' : key.toLowerCase(), e.pointerType)
    }
  }
  key(key, pointerType, shift = false) {
    if (!this.item) return
    if (this.look?.grab && ['g', 'f', 'r', 'u'].includes(key)) this.release()
    const { id, carrying } = this.item
    if (key === 'escape' || key === 'i') {
      this.setMouseLook(false)
      this.send({ type: 'exit' })
    }
    if (key === 'v') {
      this.first = !this.first
      this.setMouseLook(this.first && pointerType !== 'touch' && !this.touch.matches)
    }
    if (key === 'tab' && this.first) this.setMouseLook(!this.mouseLook)
    if (key === 'u' && !this.item.held) this.send({ id, type: 'unstick' })
    if (key === 'r') this.send({ id, type: 'ragdoll' })
    if (key === ' ' && !this.mode && !$('#jump').disabled) this.drive(true)
    if (key === 'g' && (carrying || (!this.item.held && !this.item.ragdoll)))
      this.send({ id, type: 'pickup' })
    if (key === 'f' && !$('#fire').hidden) {
      if (this.changed) this.drive()
      if (shift && this.throwing) this.freeThrow(innerWidth / 2, innerHeight / 2)
      else this.send({ id, type: carrying ? 'use' : 'fire' })
    }
    if (
      ['w', 'a', 's', 'd'].includes(key) ||
      (this.mode && key === ' ') ||
      (this.mode === 'flying' && key === 'shift')
    ) {
      this.keys.add(key)
      this.drive()
    }
  }
  clear() {
    this.keys.clear()
    this.setMouseLook(false)
    this.drive()
  }
  setMouseLook(active) {
    this.release()
    this.pointer = null
    this.mouseLook = active
    const canvas = this.view.canvas
    if (!active) {
      if (document.pointerLockElement === canvas) document.exitPointerLock()
      return
    }
    // Without pointer lock the canvas still accepts button-free mouse
    // movement. Browsers can reject re-locking immediately after Escape.
    try {
      canvas.requestPointerLock?.()?.catch(() => {})
    } catch {}
  }
  reachable(x, y) {
    const { item, view } = this
    if (item.held || item.ragdoll || item.carrying) return
    const id = view.hit(x, y)
    const entry = view.entries.get(id)
    const part = view.hitPart
    if (!entry || entry === item || entry.held || entry.parts[part].pin) return
    if (view.hitPoint.distanceTo(item.parts[this.torso].mesh.position) > reach) return
    return { id, part, at: view.hitPoint.toArray() }
  }
  down(e) {
    if (this.look) return
    const mouse = this.first && e.pointerType === 'mouse'
    const x = mouse ? innerWidth / 2 : e.clientX
    const y = mouse ? innerHeight / 2 : e.clientY
    if (mouse) {
      if (e.button !== 0) return
      if (!this.mouseLook) return this.setMouseLook(true)
    }
    const grab = e.button === 0 && this.reachable(x, y)
    if (mouse && !grab) return this.primary(x, y, e.shiftKey)
    this.look = { pointerId: e.pointerId, button: e.button, x, y, grab, mouse, dx: 0, dy: 0 }
    if (!document.pointerLockElement) this.view.canvas.setPointerCapture(e.pointerId)
  }
  release() {
    const look = this.look
    this.flushDrag()
    this.look = null
    if (look?.path) this.send({ type: 'release', pilot: this.item.id })
    const { canvas } = this.view
    if (look && canvas.hasPointerCapture(look.pointerId)) canvas.releasePointerCapture(look.pointerId)
    canvas.style.cursor = ''
  }
  up(e) {
    const look = this.look
    if (look?.pointerId !== e.pointerId) return
    this.release()
    if (e.type === 'pointerup' && look.button === 0 && !look.dragged)
      this.primary(look.mouse ? look.x : e.clientX, look.mouse ? look.y : e.clientY, e.shiftKey)
  }
  freeThrow(x, y) {
    this.send({ id: this.item.id, type: 'use', aim: this.view.cast(x, y).direction.toArray() })
  }
  primary(x, y, shift) {
    const { id, carrying, held, ragdoll } = this.item
    if (held || ragdoll) return
    const hit = this.view.hit(x, y)
    const object = this.interactions.includes(hit) ? hit : undefined
    if (this.throwing) {
      if (!object || shift) this.freeThrow(x, y)
      else this.send({ id, type: 'use', object })
    } else if (!carrying && (object || (!hit && this.interactions.length))) {
      this.send({ id, type: 'pickup', object: object ?? this.interactions[0] })
    } else if (!$('#fire').hidden) this.key('f')
    else if (carrying) this.key('g')
  }
  drive(jump = false) {
    if (!this.item) return
    const down = (k) => Number(this.keys.has(k))
    const input = {
      type: 'drive',
      id: this.item.id,
      yaw: this.yaw,
      pitch: this.pitch,
      move: [down('d') - down('a'), down('s') - down('w')],
      jump,
    }
    if (this.mode === 'flying') input.climb = down(' ') - down('shift')
    if (this.mode === 'drivable') input.brake = this.keys.has(' ')
    this.send(input)
    this.last = performance.now()
    this.changed = false
  }
  move(e) {
    if (e.pointerType === 'mouse') this.pointer = { x: e.clientX, y: e.clientY }
    if (this.look?.grab && e.pointerType === 'mouse' && !(e.buttons & 1)) return this.up(e)
    if (this.first && e.pointerType === 'mouse') {
      if (this.mouseLook && !document.pointerLockElement) this.mouseMove(e)
      return
    }
    if (!this.look || this.look.pointerId !== e.pointerId) return
    const dx = e.clientX - this.look.x,
      dy = e.clientY - this.look.y
    if (!this.look.dragged && Math.hypot(dx, dy) < (e.pointerType === 'touch' ? 10 : 4)) return
    this.drag(dx, dy)
    if (!this.look) return
    this.look.x = e.clientX
    this.look.y = e.clientY
  }
  mouseMove(e) {
    const look = this.look
    if (!look?.mouse) return this.turn(e.movementX, e.movementY)
    look.dx += e.movementX
    look.dy += e.movementY
    if (!look.dragged && Math.hypot(look.dx, look.dy) < 4) return
    this.drag(look.dx, look.dy)
    look.dx = look.dy = 0
  }
  drag(dx, dy) {
    const look = this.look
    look.dragged = true
    if (!look.grab) return this.turn(dx, dy)
    const { id, part, at } = look.grab
    const pilot = this.item.id
    if (!look.path) {
      const entry = this.view.entries.get(id)
      if (!entry || entry.held || entry.parts[part].pin || this.item.carrying) return this.release()
      look.path = dragPath(
        entry,
        part,
        this.view.camera,
        innerHeight,
        this.item.parts[this.torso].mesh.position,
      )
      look.started = performance.now()
      this.send({ type: 'grab', id, part, at, pilot })
    }
    look.pending = { type: 'move', id, part, pilot, ...look.path(dx, dy) }
    if (!this.view.smooth || !look.sent || performance.now() - look.sent >= 24) this.flushDrag()
  }
  flushDrag() {
    const look = this.look
    if (!look?.pending) return
    this.send(look.pending)
    look.pending = null
    look.sent = performance.now()
  }
  turn(dx, dy) {
    const speed = 0.006 * sensitivity('orbit')
    this.yaw = wrapYaw(this.yaw - dx * speed)
    this.pitch = clamp(this.pitch - dy * speed, -maxLookPitch, maxLookPitch)
    this.changed = true
  }
  update(user, interactions) {
    const item = [...this.view.entries.values()].find((e) => e.pilot === user)
    const { camera } = this.view
    if (item !== this.item) {
      if (this.item) {
        for (const { mesh } of this.item.parts) mesh.visible = true
        this.keys.clear()
        this.setMouseLook(false)
        camera.fov = 34
        camera.updateProjectionMatrix()
        this.view.orbit()
      }
      $('#pilot').hidden = $('#pilotIdentity').hidden = !item
      $('.bottom').hidden = $('#gameTitle').hidden = !!item
      $('#home').hidden = !!item
      this.item = item
      if (item) {
        this.status = null
        this.t = tag(item.d, 'creature')
        this.mode = locomotion(item.d)?.word
        this.root = partFor(item.model, this.t)
        this.torso = this.t.parts?.torso ? partFor(item.model, this.t.parts.torso) : this.root
        this.first = false
        this.pitch = clamp(this.t.pitch * rad, -maxLookPitch, maxLookPitch)
        this.last = 0
        this.changed = false
        this.heading = this.yaw = wrapYaw(item.heading)
        this.distance = Math.max(3, item.model.size.length() * 1.55)
        camera.fov = 65
        camera.updateProjectionMatrix()
        $('#pilotName').textContent = item.d.name
        $('#pilotName').title = item.d.name
      }
    }
    if (!item) return
    this.interactions = interactions ?? []
    if (this.mode === 'drivable') {
      // Follow the turn of the chassis while keeping the player's look offset.
      this.yaw = wrapYaw(this.yaw + item.heading - this.heading)
      this.heading = item.heading
    }
    if (this.changed && performance.now() - this.last >= 40) this.drive()
    const root = item.parts[this.root].mesh
    const q = orientation(item.model, this.root, root.quaternion)
    const eye = new Vector3(...this.t.point).applyQuaternion(q).add(root.position)
    for (const { mesh } of item.parts) mesh.visible = !this.first
    // Keep first person at the picked head. Frame the body in third person.
    if (!this.first) eye.lerp(item.parts[this.torso].mesh.position, 0.88)
    camera.position.copy(eye)
    camera.quaternion.setFromEuler(new Euler(this.pitch - (this.first ? 0 : 0.25), this.yaw, 0, 'YXZ'))
    if (!this.first) {
      camera.translateZ(this.distance)
      if (camera.position.y < 0.12) {
        camera.position.y = 0.12
        camera.lookAt(eye)
      }
    }
    camera.position.y = Math.max(0.09, camera.position.y)
    camera.updateMatrixWorld()
    const look = this.look
    if (look?.grab) {
      const target = this.view.entries.get(look.grab.id)
      if (target?.held === user) look.owned = true
      const lost =
        target?.held !== user && (look.owned || target?.held || performance.now() - look.started > 1500)
      if (!target || item.held || item.ragdoll || item.carrying || lost) this.release()
      else if (look.pending && performance.now() - look.sent >= 24) this.flushDrag()
    }
    const pointer = this.first ? this.mouseLook && { x: innerWidth / 2, y: innerHeight / 2 } : this.pointer
    this.grip = this.look ? this.look.grab : pointer && this.reachable(pointer.x, pointer.y)
    this.view.canvas.style.cursor = this.look?.path ? 'grabbing' : this.grip ? 'grab' : ''
    this.view.dirty = true
    this.controls(item, interactions)
    if (!this.first && this.launcher) this.sight()
  }
  sight() {
    // Third person orbits the torso, so the screen centre doesn't indicate
    // the barrel direction. Project a short sight line from the muzzle.
    const { d } = this.launcher
    const reference = this.launcher === this.item ? this.t : tag(d, 'holdable')
    const { point, rotation } = aimedMuzzle(this.launcher, tag(d, 'launcher'), this, reference)
    const forward = new Vector3(0, 0, -1).applyQuaternion(rotation)
    const distance = forward.y < 0 ? Math.min(2.5, Math.max(0, -point.y / forward.y)) : 2.5
    point.addScaledVector(forward, distance).project(this.view.camera)
    const ring = $('#reticle')
    ring.hidden = Math.max(Math.abs(point.x), Math.abs(point.y), Math.abs(point.z)) > 1
    ring.style.left = (1 + point.x) * 50 + '%'
    ring.style.top = (1 - point.y) * 50 + '%'
  }
  controls(item, interactions) {
    const focus = this.view.entries.get(interactions?.[0])
    const state = item.ragdoll ? 'ragdoll' : item.held ? 'grabbed' : item.state || 'idle'
    const status = [
      state,
      item.held,
      item.carrying,
      focus?.id,
      this.first,
      this.mouseLook,
      !!this.grip,
      !!this.look?.path,
      this.touch.matches,
      ...this.keys,
    ].join('/')
    if (status === this.status) return
    this.status = status
    const set = (sel, s) => {
      const el = $(sel)
      if (el.textContent !== s) el.textContent = s
    }
    set('#cameraMode span', this.first ? 'Third person' : 'First person')
    set('#limp span', item.ragdoll ? 'Stand up' : 'Ragdoll')
    const flight = this.mode === 'flying'
    const car = this.mode === 'drivable'
    set('#moveState', state === 'fly' ? 'Flying' : car && state === 'walk' ? 'Driving' : state)
    set('#moveHint span', car ? 'Throttle & steer' : flight ? 'Fly' : 'Move')
    const carried = this.view.entries.get(item.carrying)
    const available = !item.ragdoll && !item.held
    const use = available && (carried ? actionFor(carried.d) : tag(item.d, 'launcher')?.ammo && 'Fire')
    this.launcher = use === 'Fire' ? (carried ?? item) : null
    const ring = $('#reticle')
    ring.style.left = ring.style.top = ''
    ring.hidden = !this.first || !(this.mouseLook || this.touch.matches)
    $('#zoomHint').hidden = this.first
    $('#cursorHint').hidden = !this.first
    let hint = this.launcher ? 'Drag to aim' : 'Drag to look'
    if (this.first) hint = this.mouseLook ? 'Mouse look' : 'Click scene to look'
    if (this.grip) hint = this.look?.path ? 'Release to let go' : 'Drag to grab'
    set('#lookHint span', hint)
    set('#cursorHint span', this.mouseLook ? 'Free cursor' : 'Resume look')
    for (const k of document.querySelectorAll('#moveHint kbd'))
      k.classList.toggle('pressed', this.keys.has(k.textContent.toLowerCase()))

    $('#jump').hidden = !!this.mode
    $('#jump').disabled = !available || !this.t.jump
    $('#ascend').hidden = $('#descend').hidden = !flight
    $('#brake').hidden = !car
    for (const button of document.querySelectorAll('#pilotBar [data-walk]')) {
      button.disabled = !available
      button.classList.toggle('pressed', this.keys.has(walkKey(button)))
    }
    $('#rescue').disabled = !!item.held
    this.throwing = use === 'Throw'
    $('#throwHint').hidden = !this.throwing
    // Older room hosts don't send candidates. Keep their pickup button usable.
    const pickup = carried || focus || (!interactions && available)
    $('#interaction').hidden = !pickup && !use
    $('#itemInfo').hidden = !carried && !focus && !use
    $('#pickup').hidden = !pickup
    $('#pickup').classList.toggle('primary', !carried)
    set('#pickup span', carried ? 'Drop' : 'Pick up')
    set('#itemName b', (carried || focus || item).d.name)
    $('#aimName').hidden = !carried || !focus
    set('#aimName b', carried && focus ? focus.d.name : '')
    $('#fire').hidden = !use
    if (use) set('#fire', use)
  }
}
