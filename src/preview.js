import * as T from 'three'
import { objectMesh, disposeMesh, lights } from './material.js'
import { clamp } from './pattern.js'

export class Preview {
  constructor(canvas, select) {
    this.el = canvas
    this.scene = new T.Scene()
    lights(this.scene)
    this.renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true })
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio))
    this.camera = new T.PerspectiveCamera(35, 1, 0.01, 100)
    this.reset()
    canvas.onpointerdown = (e) => {
      canvas.setPointerCapture(e.pointerId)
      this.start = [e.clientX, e.clientY, this.yaw, this.pitch]
    }
    canvas.onpointermove = (e) => {
      if (!this.start) return
      const [x, y, yaw, pitch] = this.start
      this.yaw = yaw - (e.clientX - x) * 0.01
      this.pitch = clamp(pitch + (e.clientY - y) * 0.01, -1.565, 1.565)
      this.draw()
    }
    canvas.onpointerup = (e) => {
      if (!this.start) return
      const [x, y] = this.start
      this.start = null
      if (Math.hypot(x - e.clientX, y - e.clientY) > 4) return
      const b = canvas.getBoundingClientRect(),
        ray = new T.Raycaster()
      ray.setFromCamera(
        { x: ((x - b.left) * 2) / b.width - 1, y: 1 - ((y - b.top) * 2) / b.height },
        this.camera,
      )
      const hit = ray.intersectObject(this.mesh)[0]
      if (!hit) return
      let index = hit.faceIndex * 3
      for (const p of this.model.panels) {
        index -= p.tri.length * 2
        if (index < 0) {
          if (p.edges.length) select(p.edges[0].i)
          break
        }
      }
    }
    canvas.onpointercancel = () => (this.start = null)
    canvas.onwheel = (e) => {
      e.preventDefault()
      this.zoom = clamp(this.zoom * Math.exp(e.deltaY * 0.001), 0.3, 2.5)
      this.draw()
    }
  }
  reset() {
    this.pitch = 0.85
    this.yaw = 0.27
    this.zoom = 1
    this.reference = null
  }
  clear() {
    if (this.mesh) {
      this.scene.remove(this.mesh)
      disposeMesh(this.mesh)
      this.mesh = null
    }
    for (const item of this.lines || []) {
      this.scene.remove(item)
      item.geometry.dispose()
      item.material.dispose()
    }
    this.lines = []
  }
  show(d, model, active) {
    // Reuse the printed texture while only a crease or angle changes.
    let mat
    if (this.mesh && this.paper === d.paper && this.ink === d.ink) {
      mat = this.mesh.material[0]
      this.scene.remove(this.mesh)
      this.mesh.geometry.dispose()
      this.mesh = null
    }
    this.clear()
    // The physics mesh is centered on its changing bounds. Restore sheet coordinates
    // relative to one fixed frame so the base stays put as the flap swings.
    if (
      this.paper !== d.paper ||
      this.stand !== d.stand ||
      this.model?.scale !== model.scale ||
      this.base !== d.base
    )
      this.reference = null
    this.base = d.base
    this.stand = d.stand
    this.model = model
    this.paper = d.paper
    this.ink = d.ink
    this.mesh = objectMesh(d, model, mat)
    this.scene.add(this.mesh)
    for (const { line } of model.hinges[active] || []) {
      const [a, b] = line
      const bar = new T.Mesh(
        new T.CylinderGeometry(0.023, 0.023, a.distanceTo(b), 8),
        new T.MeshBasicMaterial({ color: 0xffb329, depthTest: false }),
      )
      bar.userData.midpoint = a.clone().lerp(b, 0.5)
      bar.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), b.clone().sub(a).normalize())
      bar.renderOrder = 4
      this.lines.push(bar)
      this.scene.add(bar)
    }
    this.draw()
  }
  draw() {
    if (!this.mesh) return
    const w = this.el.clientWidth,
      h = this.el.clientHeight
    if (!w || !h) return
    const s = this.renderer.getSize(new T.Vector2())
    if (s.x !== w || s.y !== h) this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.reference ??= { center: this.model.center, size: this.model.size }
    this.mesh.position.subVectors(this.model.center, this.reference.center)
    for (const bar of this.lines) bar.position.copy(this.mesh.position).add(bar.userData.midpoint)
    const size = this.reference.size
    const r = Math.max(size.length() * 0.94, size.y * 1.45, size.x / this.camera.aspect) * 1.95 * this.zoom
    this.camera.position.setFromSphericalCoords(r, Math.PI / 2 - this.pitch, this.yaw)
    this.camera.lookAt(0, 0, 0)
    this.renderer.render(this.scene, this.camera)
  }
}
