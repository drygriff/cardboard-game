import { TableEffects, setupVisuals } from './visuals.js'
import { switchable } from './labels.js'
import { readState } from './snapshot.js'
import { prefs, sensitivity } from './settings.js'
import * as T from 'three'
import { lights, objectMesh, contact } from './material.js'
import { workshop } from './bench.js'
import { clamp } from './pattern.js'
import { rig } from './assembly.js'
import { GuideMarker } from './guide-marker.js'
import { tableDesign } from './payload.js'

// Stamp the visible silhouette in the stencil, then draw offset copies in
// one instanced draw. This keeps a constant-width rim even on flat cutouts.
const mask = new T.MeshBasicMaterial({
  side: T.DoubleSide,
  colorWrite: false,
  depthWrite: false,
  stencilWrite: true,
  stencilRef: 1,
  stencilZPass: T.ReplaceStencilOp,
})
function rimMaterial(color, width) {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    depthWrite: false,
    stencilWrite: true,
    stencilRef: 1,
    stencilFunc: T.NotEqualStencilFunc,
    uniforms: { color: { value: new T.Color(color) }, offset: { value: new T.Vector2() } },
    vertexShader: `
      uniform vec2 offset;
      void main() {
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        float angle = float(gl_InstanceID) * 6.2831853 / 12.;
        gl_Position.xy += vec2(cos(angle), sin(angle)) * offset * gl_Position.w;
      }`,
    fragmentShader: `
      uniform vec3 color;
      void main() {
        gl_FragColor = vec4(color, 1.);
        #include <colorspace_fragment>
      }`,
    userData: { width },
  })
}
function highlight(part, material) {
  if (!part.outline && material) {
    const { mesh } = part
    const stamp = new T.Mesh(mesh.geometry, mask)
    const outline = new T.InstancedMesh(mesh.geometry, material, 12)
    stamp.renderOrder = 1
    outline.renderOrder = 2
    mesh.add(stamp)
    stamp.add(outline)
    part.outline = outline
  }
  if (part.outline) {
    part.outline.parent.visible = !!material
    if (material) part.outline.material = material
  }
}

export class View {
  constructor(el) {
    this.canvas = el
    this.scene = new T.Scene()
    this.effects = new TableEffects(this.scene)
    this.renderer = new T.WebGLRenderer({
      canvas: el,
      antialias: true,
      stencil: true,
      alpha: false,
      powerPreference: 'high-performance',
    })
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = T.PCFSoftShadowMap
    this.renderer.setClearColor(0x216a59)
    this.camera = new T.PerspectiveCamera(34, 1, 0.08, 100)
    this.ray = new T.Raycaster()
    this.center = new T.Vector3()
    this.entries = new Map()
    this.spot = contact()
    this.focus = rimMaterial(0xffce42, 4)
    this.available = rimMaterial(0xcaffec, 2)
    this.grabbable = rimMaterial(0x8bdeff, 2.5)
    this.home()
    lights(this.scene, 13)
    workshop(this.scene)
  }
  home() {
    this.center.set(0, 0.65, 0)
    this.yaw = 0
    this.pitch = 0.77
    this.zoom = 1
    this.resize()
  }
  resize() {
    this.renderer.setPixelRatio(
      prefs.quality === 'light' ? 1 : prefs.quality === 'high' ? 2 : Math.min(2, devicePixelRatio),
    )
    this.renderer.shadowMap.enabled = prefs.quality !== 'light'
    this.renderer.setSize(innerWidth, innerHeight, false)
    for (const material of [this.focus, this.available, this.grabbable])
      material.uniforms.offset.value
        .set(2 / innerWidth, 2 / innerHeight)
        .multiplyScalar(material.userData.width)
    this.camera.aspect = innerWidth / innerHeight
    this.camera.updateProjectionMatrix()
    this.orbit()
  }
  orbit(dx = 0, dy = 0, dz = 1) {
    this.yaw -= dx * 0.006 * sensitivity('orbit')
    this.pitch = clamp(this.pitch + dy * 0.006 * sensitivity('orbit'), 0.28, 1.55)
    this.zoom = clamp(this.zoom * dz, 0.41, 2.05)
    const r = Math.max(16.45, 21.7 / this.camera.aspect) * (innerHeight < 700 ? 1.065 : 1) * this.zoom
    this.camera.position.setFromSphericalCoords(r, Math.PI / 2 - this.pitch, this.yaw).add(this.center)
    this.camera.lookAt(this.center)
    this.camera.updateMatrixWorld()
    this.dirty = true
  }
  cast(x, y) {
    this.ray.setFromCamera({ x: (x / innerWidth) * 2 - 1, y: 1 - (y / innerHeight) * 2 }, this.camera)
    return this.ray.ray
  }
  point(x, y, h = 0) {
    return (
      this.cast(x, y).intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -h), new T.Vector3()) ||
      this.center.clone()
    )
  }
  hit(x, y) {
    this.cast(x, y)
    const hit = this.ray.intersectObjects(
      [...this.entries.values()].flatMap((o) => o.parts.map((p) => p.mesh)).filter((m) => m.visible),
      false,
    )[0]
    this.hitPart = hit?.object.userData.part ?? 0
    this.hitPoint = hit?.point
    return hit?.object.userData.id
  }
  catalog(list) {
    const keep = new Set()
    for (const entry of list) {
      const { id, model } = entry
      keep.add(id)
      if (this.entries.has(id)) continue
      const d = model ? entry.d : tableDesign(entry.d)
      const source = entry.source ?? (d !== entry.d ? entry.d : undefined)
      const m = model || rig(d)
      let paper
      const parts = m.groups.map((g, part) => {
        const mesh = objectMesh(d, g, paper?.clone()),
          spot = this.spot.clone()
        paper = mesh.material[0]
        mesh.userData = { id, part }
        spot.material = spot.material.clone()
        this.scene.add(mesh, spot)
        return { mesh, spot, size: g.size }
      })
      const hasMotor = m.joints.some((j) => j.hinge.powered)
      const design = { id, d, source, model: m, parts, hasMotor, powered: hasMotor || switchable(d) }
      setupVisuals(design, this.scene)
      this.entries.set(id, design)
    }
    for (const [id, e] of this.entries)
      if (!keep.has(id)) {
        for (const { sprite } of e.effects)
          if (sprite) {
            this.scene.remove(sprite)
            sprite.material.dispose()
          }
        if (e.marker) {
          this.scene.remove(e.marker)
          e.marker.dots.dispose()
        }
        for (const { mesh, spot, outline } of e.parts) {
          this.scene.remove(mesh, spot)
          outline?.dispose()
          mesh.geometry.dispose()
          mesh.material[0].dispose()
          spot.material.dispose()
        }
        const paper = e.parts[0].mesh.material[0]
        paper.map.dispose()

        this.entries.delete(id)
      }
    this.dirty = true
  }
  update(rows, smooth = false) {
    this.smooth = smooth
    for (const row of rows) {
      const e = this.entries.get(row[0])
      if (!e) continue
      const previous = e.running
      const extra = readState(row, e)
      if (previous !== e.running) this.dirty = true
      for (const [index, entry] of e.parts.entries()) {
        const pose = index ? extra[index - 1] : row
        const start = index ? 0 : 1
        const first = !entry.p
        const p = (entry.p ??= new T.Vector3()).fromArray(pose, start)
        const q = (entry.q ??= new T.Quaternion()).fromArray(pose, start + 3).normalize()
        entry.pin = pose[start + 7]
        const { mesh } = entry
        if (first || !smooth) {
          if (!mesh.position.equals(p) || !mesh.quaternion.equals(q)) this.dirty = true
          mesh.position.copy(p)
          mesh.quaternion.copy(q)
        }
      }
    }
  }
  draw(selected, hover, selectedPart, interactions = [], pointer, grip) {
    const ray = pointer && this.cast(pointer.x, pointer.y)
    for (const [id, design] of this.entries) {
      const rank = interactions.indexOf(id)
      let rim = rank === 0 ? this.focus : rank > 0 ? this.available : null
      if (ray && rim) {
        const near = design.parts.some(
          ({ mesh, size }) => ray.distanceToPoint(mesh.position) < size.length() / 2 + 1.15,
        )
        rim = near ? (hover === id ? this.focus : this.available) : null
      }
      for (const e of design.parts) {
        if (!e.p) continue
        const { mesh, spot, size, p, q } = e
        if (
          this.smooth &&
          (mesh.position.distanceToSquared(p) > 1e-7 || Math.abs(mesh.quaternion.dot(q)) < 0.999999)
        ) {
          mesh.position.lerp(p, 0.42)
          mesh.quaternion.slerp(q, 0.42)
          this.dirty = true
        }
        let tint = design.held ? 0x143a24 : e.pin ? 0x002435 : 0
        const edge = rim || (grip?.id === id && grip.part === mesh.userData.part ? this.grabbable : null)
        if (edge === this.grabbable) tint = 0x082638
        else if (rim) tint = rim === this.focus ? 0x673b00 : 0x094635
        else if (selected === id && selectedPart === mesh.userData.part) tint = 0x48270b
        else if (hover === id && this.hitPart === mesh.userData.part) tint = 0x261a09
        const lit = !!(design.running && e.glow)
        if (e.tint !== tint || e.lit !== lit) {
          e.lit = lit
          e.tint = tint
          highlight(e, edge)
          mesh.material[0].emissive.setHex(tint)
          if (lit) mesh.material[0].emissive.add(e.glow)
          this.dirty = true
        }
        if (!this.dirty) continue
        const { x, y, z } = mesh.position
        spot.position.set(x, 0.003, z)
        spot.scale.set(Math.max(size.x, size.y * 0.6) * 1.66, Math.max(size.z, size.y * 0.5) * 1.58, 1)
        spot.material.opacity = clamp(1.2 - Math.max(0, y - size.y / 2) * 0.72, 0.02, 1)
        spot.rotation.z = new T.Euler().setFromQuaternion(mesh.quaternion, 'YXZ').y
      }
      if (design.target) {
        if (!design.marker) this.scene.add((design.marker = new GuideMarker(design)))
        design.marker.place(design.target, design.guide)
        this.dirty = true
      } else if (design.marker?.visible) {
        design.marker.visible = false
        this.dirty = true
      }
    }
    if (this.effects.draw(this.entries.values())) this.dirty = true
    if (this.dirty) {
      this.renderer.render(this.scene, this.camera)
      this.dirty = false
    }
  }
}
