import * as T from 'three'
import { canvas, texture } from './material.js'
import { partFor } from './creatures.js'
import { padRadius } from './effects.js'
import { pigments, tag } from './labels.js'

const tau = Math.PI * 2
let haze
function halo(color, strength, radius) {
  if (!haze) {
    const c = canvas(128)
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
    g.addColorStop(0, '#ffffffff')
    g.addColorStop(0.37, '#ffffff57')
    g.addColorStop(1, '#ffffff00')
    c.fillStyle = g
    c.fillRect(0, 0, 128, 128)
    haze = texture(c)
  }
  const sprite = new T.Sprite(
    new T.SpriteMaterial({
      map: haze,
      color,
      blending: T.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      opacity: Math.min(1, 0.7 * strength),
    }),
  )
  sprite.scale.setScalar(radius * (3 + Math.sqrt(strength) * 2))
  return sprite
}

export function setupVisuals(entry, scene) {
  const { d, model, parts } = entry
  const ink = d.ink.find((s) => !s.erase)?.c ?? '#ffbf47'
  entry.effects = []
  for (const word of ['glowing', 'trail', 'magnet', 'repulsor', 'spring', 'portal', 'wind']) {
    const t = tag(d, word)
    if (!t) continue
    const part = parts[partFor(model, t)]
    const radius = padRadius(part.size)
    const color = new T.Color(word === 'portal' && Object.hasOwn(pigments, t.match) ? pigments[t.match] : ink)
    const fx = { part, word, radius, color, t }
    if (word === 'glowing') {
      part.glow = color.clone().multiplyScalar(t.brightness * 0.6)
      fx.sprite = halo(color, t.brightness, radius)
      scene.add(fx.sprite)
    }
    if (word === 'trail') {
      fx.samples = []
      fx.driving = !!tag(d, 'drivable') && !tag(d, 'flying')
    }
    entry.effects.push(fx)
  }
}

// One batch of small paper diamonds for the whole table, independent of
// the physics step rate. These never participate in picking or collisions.
export class TableEffects {
  constructor(scene) {
    this.scene = scene
    this.transform = new T.Object3D()
    this.tint = new T.Color()
    this.count = 0
  }
  dot(x, y, z, size, color) {
    if (!this.mesh) {
      this.mesh = new T.InstancedMesh(new T.OctahedronGeometry(1), new T.MeshBasicMaterial(), 8192)
      this.mesh.frustumCulled = false
      this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      this.scene.add(this.mesh)
    }
    if (this.count >= this.mesh.instanceMatrix.count) return
    const m = this.transform
    m.position.set(x, y, z)
    m.scale.setScalar(size)
    m.updateMatrix()
    this.mesh.setMatrixAt(this.count, m.matrix)
    this.mesh.setColorAt(this.count++, this.tint.set(color))
  }
  draw(entries) {
    const time = performance.now() / 1000
    const before = this.count
    this.count = 0
    for (const entry of entries) {
      for (const fx of entry.effects) {
        const visible = entry.running && fx.part.mesh.visible
        if (fx.sprite) {
          fx.sprite.visible = visible
          fx.sprite.position.copy(fx.part.mesh.position)
        } else if (visible) this.mark(fx, time)
        else if (fx.samples) fx.samples.length = 0
      }
      if (entry.flash) this.flash(...entry.flash)
    }
    if (!this.mesh) return false
    this.mesh.count = this.count
    if (this.count) {
      for (const attr of [this.mesh.instanceMatrix, this.mesh.instanceColor]) {
        attr.clearUpdateRanges()
        attr.addUpdateRange(0, this.count * attr.itemSize)
        attr.needsUpdate = true
      }
    }
    return before > 0 || this.count > 0
  }
  mark({ part, word, radius, t, color, samples, driving }, time) {
    const p = part.mesh.position
    if (samples) {
      const last = samples.at(-1)
      // Begin a car’s tracks after its initial drop onto the table.
      if (driving && p.y > part.size.y / 2 + 0.15) {
        samples.length = 0
        return
      }
      if (last && p.distanceToSquared(last.p) > 4) samples.length = 0
      if (!last || (time - last.time > 0.012 && p.distanceToSquared(last.p) > 0.0025))
        samples.push({ p: p.clone(), time })
      while (samples.length > 90 || samples[0]?.time < time - t.duration) samples.shift()
      if (samples.length < 2) return
      for (const pt of samples) {
        const size = (1 - (time - pt.time) / t.duration) * 0.085
        this.dot(pt.p.x, pt.p.y, pt.p.z, size, color)
      }
      return
    }
    const level = p.y + part.size.y / 2 + 0.045
    if (word === 'wind') {
      for (let i = 0; i < 24; i++) {
        const f = (time * 0.75 + i / 24) % 1,
          a = i * 2.4 + time
        const r = t.range * (0.64 - 0.25 * f)
        this.dot(p.x + Math.cos(a) * r, level + f * 2.3, p.z + Math.sin(a) * r, 0.05 * (1 - f), 0x99ffe3)
      }
      return
    }
    const gate = word === 'portal',
      pad = word === 'spring',
      pull = word === 'magnet'
    const cycle = (time * 0.83) % 1
    const r = gate || pad ? radius : t.range * (0.15 + 0.75 * (pull ? 1 - cycle : cycle))
    const shade = gate ? color : pad ? 0xffcf52 : pull ? 0x6df9fd : 0xff9179
    const size = gate ? 0.065 : pad ? 0.036 : 0.018 + Math.sin(cycle * Math.PI) * 0.042
    const n = gate ? 32 : 18
    for (let i = 0; i < n; i++) {
      const a = (i * tau) / n + time * (gate ? 1.5 : 0.35)
      this.dot(
        p.x + Math.cos(a) * r,
        level + (gate ? Math.sin(a * 3 - time * 6) * 0.055 : 0),
        p.z + Math.sin(a) * r,
        size,
        gate && i % 4 === 0 ? 0xfffada : shade,
      )
    }
  }
  flash(kind, x, y, z, age) {
    const f = age / 0.5,
      pop = kind === 'pop'
    const r = (1 - (1 - f) ** 3) * (pop ? 2 : 0.8)
    const colors = pop ? [0xff6031, 0xffee8e, 0xffbb32] : [0x62fff0, 0xffffff, 0x8cc8ff]
    for (let i = 0; i < 32; i++) {
      const a = i * 2.4
      this.dot(
        x + Math.cos(a) * r,
        y + f * (1 + (i % 5)) * (pop ? 0.6 : 0.45) - f * f,
        z + Math.sin(a) * r,
        0.135 * (1 - f),
        colors[i % 3],
      )
    }
  }
}
