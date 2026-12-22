import { dragHandle, drawJoints } from './joints.js'
import { configureMode, glueTo } from './folding.js'
import { snapPiece } from './snapping.js'
import { transformPiece } from './assembly.js'
import { sensitivity } from './settings.js'
import * as T from 'three'
import { objectMesh, disposeMesh, lights, updatePose } from './material.js'
import { toast } from './icons.js'
import { labels } from './labels.js'
import { rig } from './assembly.js'
import { partFor, direction } from './creatures.js'
import { clamp } from './pattern.js'

export class Preview {
  constructor(canvas, editor) {
    this.el = canvas
    this.scene = new T.Scene()
    lights(this.scene)
    this.renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true })
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio))
    this.camera = new T.PerspectiveCamera(35, 1, 0.01, 100)
    this.reset()
    this.editor = editor
    canvas.oncontextmenu = (e) => e.preventDefault()
    canvas.onpointerdown = (e) => this.begin(e)
    canvas.onpointermove = (e) => this.move(e)
    canvas.onpointerup = canvas.onpointercancel = (e) => {
      const gesture = this.gesture
      if (!gesture || gesture.id !== e.pointerId) return
      this.gesture = null
      if (gesture.mode === 'mini' && Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) < 4) {
        const hit = this.hit(e)
        if (hit) {
          editor.active = hit.panel.parent?.i ?? hit.panel.edges[0]?.i ?? 0
          editor.tab('folds')
        }
      }
      editor.endAdjust()
    }
    canvas.onwheel = (e) => {
      e.preventDefault()
      this.zoom = clamp(this.zoom * Math.exp(e.deltaY * 0.001 * sensitivity('zoom')), 0.25, 3.5)
      this.draw()
    }
  }
  ray(e) {
    const b = this.el.getBoundingClientRect(),
      ray = new T.Raycaster()
    ray.setFromCamera(
      { x: ((e.clientX - b.left) * 2) / b.width - 1, y: 1 - ((e.clientY - b.top) * 2) / b.height },
      this.camera,
    )
    return ray
  }
  hit(e) {
    const hit = this.ray(e).intersectObject(this.mesh)[0]
    if (!hit) return
    let index = hit.faceIndex * 3
    for (const side of [false, true])
      for (const panel of this.model.panels) {
        index -= side ? panel.points.length * 6 : panel.tri.length * 2
        if (index < 0) return { panel, point: hit.point.sub(this.mesh.position) }
      }
  }
  begin(e) {
    if (this.gesture) return
    const editor = this.editor
    this.el.setPointerCapture(e.pointerId)
    const g = (this.gesture = {
      x: e.clientX,
      y: e.clientY,
      yaw: this.yaw,
      pitch: this.pitch,
      id: e.pointerId,
      mode: editor.folded ? 'orbit' : 'mini',
    })
    if (!editor.folded || e.button !== 0) return
    const hit = this.hit(e)
    if (!hit) return
    const { panel, point } = hit
    if (editor.describing || editor.labelling) {
      const tool = editor.describing ? editor.description : editor.labelEditor
      if (tool.picking != null) {
        g.mode = 'ignore'
        try {
          tool.pick(hit)
        } catch (error) {
          toast(error.message)
        }
      }
      return
    }
    if (editor.arranging) {
      if (editor.glueMode) {
        g.mode = 'ignore'
        glueTo(editor, panel, point)
        return
      }
      editor.piece = panel.piece
      const part = this.model.pieces[panel.piece]
      editor.source = part.panels.indexOf(panel)
      configureMode(editor)
      this.show(editor.d, this.model, -1)
      if (editor.d.layout?.[panel.piece]?.glue) {
        g.mode = 'ignore'
        return
      }
      const clicked = point.clone().add(this.mesh.position)
      Object.assign(g, {
        mode: 'move',
        model: this.model,
        part,
        d: editor.d,
        clicked,
        delta: new T.Vector3(),
        last: { clientX: e.clientX, clientY: e.clientY },
      })
      return
    }
    if (!panel.parent) return
    const { i, side } = panel.parent
    if (!editor.available().includes(i) || (editor.animating && !editor.animator.clip)) return
    if (e.shiftKey || e.ctrlKey || e.metaKey || editor.multi) {
      g.mode = 'ignore'
      editor.chooseJoint(i, true)
      return
    }
    editor.animator.stop()
    const f = editor.d.folds[i]
    const axis = new T.Vector3(f.b[0] - f.a[0], 0, f.b[1] - f.a[1])
      .transformDirection(panel.m)
      .multiplyScalar(-side)
    const pivot = new T.Vector3(f.a[0], 0, f.a[1])
      .applyMatrix4(panel.m)
      .multiplyScalar(this.model.scale)
      .sub(this.model.center)
    const tangent = axis.cross(point.clone().sub(pivot)).normalize()
    const direction = new T.Vector2(
      tangent.dot(new T.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0)),
      -tangent.dot(new T.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1)),
    )
    if (direction.length() < 0.12) direction.set(0, -1)
    Object.assign(g, {
      mode: 'fold',
      i,
      angle: editor.animating ? editor.animator.value(i) : f.angle,
      direction: direction.normalize(),
    })
    editor.chooseJoint(i, false, true)
  }
  move(e) {
    const g = this.gesture,
      editor = this.editor
    if (!g || g.id !== e.pointerId) return
    if (g.mode === 'handle') return dragHandle(editor, g, e)
    const dx = e.clientX - g.x,
      dy = e.clientY - g.y
    if (g.mode === 'ignore' || (Math.hypot(dx, dy) < 2 && !g.started)) return
    g.started = true
    if (g.mode === 'fold') {
      const angle = g.angle + (dx * g.direction.x + dy * g.direction.y) * 0.72 * sensitivity('fold')
      editor.changeAngle(g.i, Math.round(angle * 10) / 10, true)
    } else if (g.mode === 'move') {
      // Project both ends of each increment onto the current plane. Changing
      // modifiers mid-drag never reinterprets motion already applied.
      const upright = e.shiftKey || Math.abs(this.pitch) < 0.16 || (editor.d.stand && !e.altKey)
      const normal = upright
        ? new T.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw))
        : new T.Vector3(0, 1, 0)
      const plane = new T.Plane().setFromNormalAndCoplanarPoint(normal, g.clicked.clone().add(g.delta))
      const at = (event) => this.ray(event).ray.intersectPlane(plane, new T.Vector3())
      const prev = at(g.last),
        now = at(e)
      g.last = { clientX: e.clientX, clientY: e.clientY }
      if (!prev || !now) return
      let delta = g.delta.add(now.sub(prev)).clone()
      if (editor.foldSnap)
        delta = snapPiece(
          g.model,
          editor.piece,
          g.d,
          delta,
          (this.camera.position.distanceTo(g.clicked) * 7) / this.el.clientHeight,
        )
      const m = new T.Matrix4().makeTranslation(delta.divideScalar(g.model.scale)).multiply(g.part.matrix)
      editor.adjust(transformPiece(g.d, editor.piece, m))
    } else {
      const speed = 0.01 * sensitivity('preview')
      this.yaw = g.yaw - dx * speed
      this.pitch = clamp(g.pitch + dy * speed, -1.565, 1.565)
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
    this.clearLines()
    this.rigModel = this.rig = null
  }
  clearLines() {
    for (const item of this.lines || []) {
      this.scene.remove(item)
      item.geometry.dispose()
      item.material.dispose()
    }
    this.lines = []
  }
  labelRig() {
    const { d, model } = this.editor
    if (this.rigModel !== model) {
      this.rig = rig(d, model)
      this.rigModel = model
    }
    return this.rig
  }
  show(d, model, active, markers = false) {
    const printed = this.mesh && this.paper === d.paper && this.ink === d.ink
    if (printed && updatePose(this.mesh.geometry, this.model, model)) this.clearLines()
    else {
      let mat
      if (printed) {
        mat = this.mesh.material[0]
        this.scene.remove(this.mesh)
        this.mesh.geometry.dispose()
        this.mesh = null
      }
      this.clear()
      this.mesh = objectMesh(d, model, mat)
      this.scene.add(this.mesh)
    }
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
    if (this.editor.folded && this.editor.arranging) {
      const part = model.pieces[this.editor.piece]
      const points = []
      for (const p of part.panels) {
        let start = 0
        for (const ring of p.poly) {
          for (let j = 0; j < ring.length - 1; j++)
            points.push(p.xyz[start + j], p.xyz[start + ((j + 1) % (ring.length - 1))])
          start += ring.length - 1
        }
      }
      const outline = new T.LineSegments(
        new T.BufferGeometry().setFromPoints(points),
        new T.LineBasicMaterial({ color: 0xffe25d, depthTest: false }),
      )
      outline.renderOrder = 6
      outline.userData.midpoint = new T.Vector3()
      this.scene.add(outline)
      this.lines.push(outline)
    }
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
    if (markers) {
      try {
        for (const t of d.labels ?? []) {
          if (!t.point) continue
          const r = this.labelRig()
          const origin = new T.Vector3(...t.point).add(r.groups[partFor(r, t)].position)
          this.marker(origin, new T.Vector3(0, 0, -1).applyQuaternion(direction(t)), t.word)
        }
      } catch (error) {
        toast(error.message)
      }
    }
    this.draw()
  }
  marker(point, dir, word) {
    const color = labels[word].color ?? '#fff6de'
    const length = clamp(this.model.size.length() * 0.17, 0.15, 0.9)
    const material = () => new T.MeshBasicMaterial({ color, depthTest: false })
    const origin = new T.Mesh(new T.SphereGeometry(length * 0.095, 12, 8), material())
    const stem = new T.Mesh(
      new T.CylinderGeometry(length * 0.025, length * 0.025, length * 0.8, 8),
      material(),
    )
    const head = new T.Mesh(new T.ConeGeometry(length * 0.105, length * 0.25, 12), material())
    for (const [mesh, t] of [
      [origin, 0],
      [stem, 0.4],
      [head, 0.9],
    ]) {
      mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir)
      mesh.userData.midpoint = point.clone().addScaledVector(dir, t * length)
      mesh.renderOrder = 8
      this.lines.push(mesh)
      this.scene.add(mesh)
    }
  }
  draw() {
    if (!this.mesh) return
    const w = this.el.clientWidth,
      h = this.el.clientHeight
    if (!w || !h) return
    const s = this.renderer.getSize(new T.Vector2())
    if (s.x !== w || s.y !== h) this.renderer.setSize(w, h, false)
    this.el.parentElement.classList.toggle('compactView', h < 420)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.reference ??= { center: this.model.center, size: this.model.size }
    this.mesh.position.subVectors(this.model.center, this.reference.center)
    for (const bar of this.lines) bar.position.copy(this.mesh.position).add(bar.userData.midpoint)
    const size = this.reference.size
    const r =
      Math.max(size.length() * 0.94, size.y * 1.45, size.x / this.camera.aspect) *
      1.95 *
      this.zoom *
      (this.editor.animating
        ? h < 380
          ? 1.35
          : 1.22
        : this.editor.describing &&
            this.editor.description.tuning &&
            this.editor.d.labels?.some((t) => t.word === 'launcher')
          ? 1.3
          : 1)
    this.camera.position.setFromSphericalCoords(r, Math.PI / 2 - this.pitch, this.yaw)
    this.camera.lookAt(0, 0, 0)
    this.renderer.render(this.scene, this.camera)
    const project = (v) => {
      const a = v.clone().add(this.mesh.position).project(this.camera)
      return { x: ((1 + a.x) * w) / 2, y: ((1 - a.y) * h) / 2 }
    }
    const path = (points) =>
      points.map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(2) + ' ' + p.y.toFixed(2)).join(' ')
    const overlay = { w, h, project, path }
    drawJoints(this, overlay)
    if (this.editor.describing) this.editor.description.overlay(overlay)
  }
}
