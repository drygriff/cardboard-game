import { Vector3, Euler } from 'three'
import { actionFor } from './play.js'
import { tag } from './motion.js'
import { aimedMuzzle, maxLookPitch, partFor, orientation } from './creatures.js'
import { clamp } from './pattern.js'
import { sensitivity } from './settings.js'
import { $ } from './icons.js'

const rad = Math.PI / 180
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
      if (this.mouseLook && document.pointerLockElement === view.canvas) this.turn(e.movementX, e.movementY)
    })
    for (const button of document.querySelectorAll('[data-walk]')) {
      button.onpointerdown = (event) => {
        button.setPointerCapture(event.pointerId)
        this.key(button.dataset.walk)
      }
      button.onlostpointercapture = () => {
        this.keys.delete(button.dataset.walk)
        this.drive()
      }
    }
    for (const button of document.querySelectorAll('#pilot [data-key]')) {
      const key = button.dataset.key
      button.setAttribute('aria-keyshortcuts', key)
      button.onclick = (e) => this.key(key === 'Space' ? ' ' : key.toLowerCase(), e.pointerType)
    }
  }
  key(key, pointerType, shift = false) {
    if (!this.item) return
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
    if (key === ' ' && !$('#jump').disabled) this.drive(true)
    if (key === 'g' && (carrying || (!this.item.held && !this.item.ragdoll)))
      this.send({ id, type: 'pickup' })
    if (key === 'f' && !$('#fire').hidden) {
      if (this.changed) this.drive()
      if (shift && this.throwing) this.freeThrow(innerWidth / 2, innerHeight / 2)
      else this.send({ id, type: carrying ? 'use' : 'fire' })
    }
    if (['w', 'a', 's', 'd'].includes(key)) {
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
    this.look = null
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
  down(e) {
    if (this.first && e.pointerType === 'mouse') {
      if (e.button !== 0) return
      if (!this.mouseLook) this.setMouseLook(true)
      else this.primary(innerWidth / 2, innerHeight / 2, e.shiftKey)
      return
    }
    this.look = { pointerId: e.pointerId, button: e.button, x: e.clientX, y: e.clientY }
    this.view.canvas.setPointerCapture(e.pointerId)
  }
  up(e) {
    const look = this.look
    if (look?.pointerId !== e.pointerId) return
    this.look = null
    if (e.type === 'pointerup' && look.button === 0 && !look.dragged)
      this.primary(e.clientX, e.clientY, e.shiftKey)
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
    this.send({
      type: 'drive',
      id: this.item.id,
      yaw: this.yaw,
      pitch: this.pitch,
      move: [down('d') - down('a'), down('s') - down('w')],
      jump,
    })
    this.last = performance.now()
    this.changed = false
  }
  move(e) {
    if (this.first && e.pointerType === 'mouse') {
      if (this.mouseLook && !document.pointerLockElement) this.turn(e.movementX, e.movementY)
      return
    }
    if (!this.look || this.look.pointerId !== e.pointerId) return
    const dx = e.clientX - this.look.x,
      dy = e.clientY - this.look.y
    if (!this.look.dragged && Math.hypot(dx, dy) < (e.pointerType === 'touch' ? 10 : 4)) return
    this.look.dragged = true
    this.turn(dx, dy)
    this.look.x = e.clientX
    this.look.y = e.clientY
  }
  turn(dx, dy) {
    const speed = 0.006 * sensitivity('orbit')
    const a = this.yaw - dx * speed
    this.yaw = Math.atan2(Math.sin(a), Math.cos(a))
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
        this.root = partFor(item.model, this.t)
        this.torso = this.t.parts?.torso ? partFor(item.model, this.t.parts.torso) : this.root
        this.first = false
        this.pitch = clamp(this.t.pitch * rad, -maxLookPitch, maxLookPitch)
        this.last = 0
        this.changed = false
        this.yaw = item.heading
        this.distance = Math.max(3, item.model.size.length() * 1.55)
        camera.fov = 65
        camera.updateProjectionMatrix()
        $('#pilotName').textContent = item.d.name
        $('#pilotName').title = item.d.name
      }
    }
    if (!item) return
    this.interactions = interactions ?? []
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
    set('#moveState', state)
    const carried = this.view.entries.get(item.carrying)
    const available = !item.ragdoll && !item.held
    const use = available && (carried ? actionFor(carried.d) : tag(item.d, 'launcher')?.ammo && 'Fire')
    this.launcher = use === 'Fire' ? (carried ?? item) : null
    const ring = $('#reticle')
    ring.style.left = ring.style.top = ''
    ring.hidden = !this.first || !(this.mouseLook || this.touch.matches)
    $('#zoomHint').hidden = this.first
    $('#cursorHint').hidden = !this.first
    set(
      '#lookHint span',
      !this.first
        ? this.launcher
          ? 'Drag to aim'
          : 'Drag to look'
        : this.mouseLook
          ? 'Mouse look'
          : 'Click scene to look',
    )
    set('#cursorHint span', this.mouseLook ? 'Free cursor' : 'Resume look')
    for (const k of document.querySelectorAll('#moveHint kbd'))
      k.classList.toggle('pressed', this.keys.has(k.textContent.toLowerCase()))

    $('#jump').disabled = !available || !this.t.jump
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
