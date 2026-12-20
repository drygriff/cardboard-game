import { prefs, sensitivity } from './settings.js'
import * as T from 'three'
import { lights, objectMesh, contact } from './material.js'
import { workshop } from './bench.js'
import { clamp } from './pattern.js'
import { rig } from './assembly.js'

export class View {
  constructor(el) {
    this.canvas = el
    this.scene = new T.Scene()
    this.renderer = new T.WebGLRenderer({
      canvas: el,
      antialias: true,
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
      [...this.entries.values()].flatMap((o) => o.parts.map((p) => p.mesh)),
      false,
    )[0]
    this.hitPart = hit?.object.userData.part ?? 0
    return hit?.object.userData.id
  }
  catalog(list) {
    const keep = new Set()
    for (const { id, d, model } of list) {
      keep.add(id)
      if (this.entries.has(id)) continue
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
      this.entries.set(id, { id, d, model: m, parts, powered: m.joints.some((j) => j.hinge.powered) })
    }
    for (const [id, e] of this.entries)
      if (!keep.has(id)) {
        for (const { mesh, spot } of e.parts) {
          this.scene.remove(mesh, spot)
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
      e.running = row[11]
      e.held = row[9]
      ;[e.pilot, e.clip, e.ragdoll, e.carrying, e.state, e.heading, e.behaviour, e.guide] = row.slice(12)
      for (const [index, entry] of e.parts.entries()) {
        const [x, y, z, a, b, c, w, pin] = index ? row[10][index - 1] : row.slice(1, 9)
        const p = new T.Vector3(x, y, z),
          q = new T.Quaternion(a, b, c, w).normalize()
        const { mesh } = entry
        if (!entry.p || !smooth) {
          if (!mesh.position.equals(p) || !mesh.quaternion.equals(q)) this.dirty = true
          mesh.position.copy(p)
          mesh.quaternion.copy(q)
        }
        Object.assign(entry, { pin, p, q })
      }
    }
  }
  draw(selected, hover, selectedPart) {
    for (const [id, design] of this.entries)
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
        const tint =
          selected === id && selectedPart === mesh.userData.part
            ? 0x48270b
            : hover === id && this.hitPart === mesh.userData.part
              ? 0x261a09
              : design.held
                ? 0x143a24
                : e.pin
                  ? 0x002435
                  : 0
        if (e.tint !== tint) {
          e.tint = tint
          mesh.material[0].emissive.setHex(tint)
          this.dirty = true
        }
        if (!this.dirty) continue
        const { x, y, z } = mesh.position
        spot.position.set(x, 0.003, z)
        spot.scale.set(Math.max(size.x, size.y * 0.6) * 1.66, Math.max(size.z, size.y * 0.5) * 1.58, 1)
        spot.material.opacity = clamp(1.2 - Math.max(0, y - size.y / 2) * 0.72, 0.02, 1)
        spot.rotation.z = new T.Euler().setFromQuaternion(mesh.quaternion, 'YXZ').y
      }
    if (this.dirty) {
      this.renderer.render(this.scene, this.camera)
      this.dirty = false
    }
  }
}
