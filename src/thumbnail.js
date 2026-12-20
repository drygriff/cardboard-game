import { Scene, WebGLRenderer, OrthographicCamera, Vector3, Box3 } from 'three'
import { compile } from './pattern.js'
import { lights, objectMesh, disposeMesh } from './material.js'

// One offscreen renderer, with the same cardboard and ink as the playing table.
let renderer, scene
const width = 320,
  height = 204
function thumbnail(d) {
  if (!renderer) {
    renderer = new WebGLRenderer({ alpha: true, antialias: true })
    renderer.setSize(width, height)
    scene = new Scene()
    lights(scene)
  }
  const model = compile(d)
  const mesh = objectMesh(d, model)
  scene.add(mesh)
  try {
    const { x, y, z } = model.size
    const camera = new OrthographicCamera(-1, 1, 1, -1, 0.01, 1000)
    camera.position
      .set(
        ...(y < 0.18 * Math.max(x, z) ? [0.14, 1, 0.33] : z < 0.15 * x ? [0.22, 0.18, 1] : [0.62, 0.55, 1]),
      )
      .setLength(1 + model.size.length())
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
    const bounds = new Box3()
    const pos = mesh.geometry.attributes.position
    const v = new Vector3()
    for (let i = 0; i < pos.count; i++)
      bounds.expandByPoint(v.fromBufferAttribute(pos, i).applyMatrix4(camera.matrixWorldInverse))
    const center = bounds.getCenter(new Vector3())
    const half = Math.max(((bounds.max.x - center.x) * height) / width, bounds.max.y - center.y) * 1.19
    camera.left = center.x - (half * width) / height
    camera.right = center.x + (half * width) / height
    camera.top = center.y + half
    camera.bottom = center.y - half
    camera.updateProjectionMatrix()
    renderer.render(scene, camera)
    return renderer.domElement.toDataURL('image/webp', 0.88)
  } finally {
    scene.remove(mesh)
    disposeMesh(mesh)
  }
}

// Do not store image data in the user's save quota. Generate just the visible
// cards, one per frame, and skip cards that scrolled out or were filtered.
export class Thumbnails {
  constructor(root) {
    this.pending = new Set()
    this.cache = new WeakMap()
    this.observer = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) {
          if (isIntersecting && target.isConnected) this.pending.add(target)
          else this.pending.delete(target)
        }
        this.schedule()
      },
      { root },
    )
  }
  track(img, design) {
    img.design = design
    this.observer.observe(img)
  }
  schedule() {
    if (this.frame || !this.pending.size) return
    this.frame = requestAnimationFrame(() => {
      this.frame = null
      const img = this.pending.values().next().value
      if (!img) return
      this.pending.delete(img)
      this.observer.unobserve(img)
      try {
        if (!this.cache.has(img.design)) this.cache.set(img.design, thumbnail(img.design))
        img.src = this.cache.get(img.design)
      } catch {
        img.alt = 'Preview unavailable'
      }
      this.schedule()
    })
  }
  clear() {
    this.pending.clear()
    this.observer.disconnect()
  }
}
