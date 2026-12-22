import * as T from 'three'
import { canvas, texture } from './material.js'
import { partFor } from './creatures.js'
import { tag } from './labels.js'

// Paint the marker on the mat. It never participates in picking or physics.
function markerMaterial(color, live) {
  const c = canvas(192)
  c.translate(96, 96)
  c.lineCap = 'round'
  const circle = (r, fill, stroke, width) => {
    c.beginPath()
    c.arc(0, 0, r, 0, Math.PI * 2)
    c.fillStyle = fill
    c.fill()
    c.lineWidth = width
    c.strokeStyle = stroke
    c.stroke()
  }
  if (live) c.setLineDash([83, 24])
  circle(68, 'transparent', '#302419', 26)
  circle(68, 'transparent', color, 14)
  c.setLineDash([])
  circle(21, color, '#302419', 8)
  circle(8, '#fffced', '#fffced', 1)
  return new T.MeshBasicMaterial({ map: texture(c), transparent: true, depthWrite: false })
}
const ring = new T.PlaneGeometry(0.96, 0.96).rotateX(-Math.PI / 2)
const dot = new T.CircleGeometry(0.045, 12).rotateX(-Math.PI / 2)
const trail = new T.MeshBasicMaterial({ color: 0xfff6cd })
let live, fixed
const transform = new T.Matrix4()

export class GuideMarker extends T.Mesh {
  constructor(design) {
    live ??= markerMaterial('#9fffe3', true)
    fixed ??= markerMaterial('#ffcb36', false)
    super(ring, live)
    const label = tag(design.d, 'creature')
    this.origin = design.parts[partFor(design.model, label.parts?.torso ?? label)].mesh.position
    this.dots = new T.InstancedMesh(dot, trail, 128)
    this.dots.frustumCulled = false
    this.add(this.dots)
  }
  place([x, z], guiding) {
    this.visible = true
    this.position.set(x, 0.012, z)
    this.material = guiding ? live : fixed
    const dx = this.origin.x - x,
      dz = this.origin.z - z
    const distance = Math.hypot(dx, dz)
    const count = Math.min(128, Math.max(0, Math.floor((distance - 0.65) / 0.26)))
    this.dots.count = count
    for (let i = 0; i < count; i++) {
      const t = (0.56 + i * 0.26) / distance
      this.dots.setMatrixAt(i, transform.makeTranslation(dx * t, 0, dz * t))
    }
    this.dots.instanceMatrix.needsUpdate = true
  }
}
