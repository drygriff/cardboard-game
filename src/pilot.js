import { Vector3, Euler } from 'three'
import { actionFor } from './play.js'
import { tag } from './motion.js'
import { partFor, orientation } from './creatures.js'
import { clamp } from './pattern.js'
import { sensitivity } from './settings.js'
import { $ } from './icons.js'

const rad = Math.PI / 180
export class Pilot {
  constructor(view, send) {
    this.view = view
    this.send = send
    this.keys = new Set()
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
    for (const [id, key] of Object.entries({
      cameraMode: 'v',
      limp: 'r',
      rescue: 'u',
      jump: ' ',
      dismount: 'escape',
      pickup: 'g',
      fire: 'f',
    }))
      $('#' + id).onclick = () => this.key(key)
  }
  key(key) {
    if (!this.item) return
    const { id, carrying } = this.item
    if (key === 'escape' || key === 'i') this.send({ type: 'exit' })
    if (key === 'v') this.first = !this.first
    if (key === 'u') this.send({ id, type: 'unstick' })
    if (key === 'r') this.send({ id, type: 'ragdoll' })
    if (key === ' ') this.drive(true)
    if (key === 'g') this.send({ id, type: 'pickup' })
    if (key === 'f') this.send({ id, type: carrying ? 'use' : 'fire' })
    if (['w', 'a', 's', 'd'].includes(key)) {
      this.keys.add(key)
      this.drive()
    }
  }
  clear() {
    this.keys.clear()
    this.look = null
    this.drive()
  }
  drive(jump = false) {
    if (!this.item) return
    const down = (k) => Number(this.keys.has(k))
    this.send({
      type: 'drive',
      id: this.item.id,
      yaw: this.yaw,
      move: [down('d') - down('a'), down('s') - down('w')],
      jump,
    })
    this.last = performance.now()
    this.changed = false
  }
  move(e) {
    if (!this.look || this.look.pointerId !== e.pointerId) return
    const speed = 0.006 * sensitivity('orbit')
    const a = this.yaw - (e.clientX - this.look.clientX) * speed
    this.yaw = Math.atan2(Math.sin(a), Math.cos(a))
    this.pitch = clamp(this.pitch - (e.clientY - this.look.clientY) * speed, -1.36, 1.36)
    this.look = e
    this.changed = true
  }
  update(user) {
    const item = [...this.view.entries.values()].find((e) => e.pilot === user)
    const { camera } = this.view
    if (item !== this.item) {
      if (this.item) {
        for (const { mesh } of this.item.parts) mesh.visible = true
        this.keys.clear()
        this.look = null
        camera.fov = 34
        camera.updateProjectionMatrix()
        this.view.orbit()
      }
      $('#pilot').hidden = !item
      $('.bottom').hidden = !!item
      $('#home').hidden = !!item
      this.item = item
      if (item) {
        this.t = tag(item.d, 'creature')
        this.root = partFor(item.model, this.t)
        this.first = false
        this.pitch = this.t.pitch * rad
        this.last = 0
        this.changed = false
        this.yaw = item.heading
        this.distance = Math.max(3, item.model.size.length() * 1.55)
        camera.fov = 65
        camera.updateProjectionMatrix()
        $('#pilotName').textContent = item.d.name
      }
    }
    if (!item) return
    if (this.changed && performance.now() - this.last >= 40) this.drive()
    const root = item.parts[this.root].mesh
    const q = orientation(item.model, this.root, root.quaternion)
    const eye = new Vector3(...this.t.point).applyQuaternion(q).add(root.position)
    for (const { mesh } of item.parts) mesh.visible = !this.first
    // Keep first person at the picked head. Frame the body in third person.
    if (!this.first && this.t.parts?.torso)
      eye.lerp(item.parts[partFor(item.model, this.t.parts.torso)].mesh.position, 0.88)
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
    const set = (sel, s) => {
      if ($(sel).textContent !== s) $(sel).textContent = s
    }
    set('#cameraMode', this.first ? 'Third person' : 'First person')
    set('#limp', item.ragdoll ? 'Stand up' : 'Ragdoll')
    set('#pickup', item.carrying ? 'Drop' : 'Pick up')
    set('#moveState', item.ragdoll ? 'ragdoll' : item.held ? 'grabbed' : item.state || 'idle')
    const weapon = this.view.entries.get(item.carrying) || item
    const use = item.carrying ? actionFor(weapon.d) : tag(weapon.d, 'launcher') ? 'Fire' : null
    $('#fire').hidden = !use
    if (use) set('#fire', use)
  }
}
