import * as T from 'three'
export function canvas(w, h = w) {
  const el = document.createElement('canvas')
  el.width = w
  el.height = h
  return el.getContext('2d', { willReadFrequently: true })
}
export function texture(c, repeat = false) {
  const tex = new T.CanvasTexture(c.canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  if (repeat) tex.wrapS = tex.wrapT = T.RepeatWrapping
  return tex
}
let seed = 961
const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
export function grain(c, amount) {
  const img = c.getImageData(0, 0, c.canvas.width, c.canvas.height),
    p = img.data
  for (let i = 0; i < p.length; i += 4) {
    const v = (rand() + rand() - 1) * amount
    p[i] += v
    p[i + 1] += v
    p[i + 2] += v
  }
  c.putImageData(img, 0, 0)
}
let kraft
export function paperCanvas() {
  if (kraft) return kraft
  const c = canvas(1024)
  c.fillStyle = '#d49c60'
  c.fillRect(0, 0, 1024, 1024)
  for (let i = 0; i < 1024; i++) {
    c.fillStyle = 'rgba(93,40,12,' + (0.017 + 0.017 * Math.cos(i * 0.236) + rand() * 0.035) + ')'
    c.fillRect(i, 0, 1, 1024)
  }
  grain(c, 25)
  for (let i = 0; i < 26000; i++) {
    c.strokeStyle = rand() < 0.55 ? '#72390d36' : '#ffeec348'
    c.lineWidth = 0.5 + rand() * 1.5
    c.beginPath()
    const x = rand() * 1024,
      y = rand() * 1024
    c.moveTo(x, y)
    c.lineTo(x + rand() * 8 - 4, y + rand() * 6 - 3)
    c.stroke()
  }
  kraft = c.canvas
  return kraft
}
export function drawInk(c, s, paper, transparent = false) {
  const scoped = paper && s.pieces
  if (scoped || s.erase) c.save()
  if (scoped) {
    c.beginPath()
    for (const i of s.pieces)
      for (const ring of paper[i]) {
        c.moveTo(...ring[0])
        for (const p of ring) c.lineTo(...p)
        c.closePath()
      }
    c.clip('evenodd')
  }
  if (s.erase) {
    c.globalAlpha = 1
    if (transparent) c.globalCompositeOperation = 'destination-out'
  }
  c.fillStyle = c.strokeStyle = s.erase && !transparent ? c.createPattern(paperCanvas(), 'repeat') : s.c
  inkPath(c, s)
  if (s.w) c.stroke()
  else c.fill()
  if (scoped || s.erase) c.restore()
}
export function inkPath(c, s) {
  c.lineCap = c.lineJoin = 'round'
  c.lineWidth = s.w || 1
  c.beginPath()
  for (const [x, y] of s.p) c.lineTo(x, y)
  if (s.p.length === 1) c.lineTo(s.p[0][0] + 0.01, s.p[0][1])
}
// Large nets and imported pieces share the same fixed-size print atlas.
export function atlas(paper) {
  const points = paper.flat(2)
  const x = points.map((p) => p[0]),
    y = points.map((p) => p[1])
  const left = Math.min(0, ...x),
    top = Math.min(0, ...y)
  const size = Math.max(1024, Math.max(...x) - left, Math.max(...y) - top)
  return { left, top, size }
}
export function kraftFill(c, box) {
  c.fillStyle = c.createPattern(paperCanvas(), 'repeat')
  c.fillRect(box.left, box.top, box.size, box.size)
}
function print(d, box) {
  const c = canvas(1024)
  c.scale(1024 / box.size, 1024 / box.size)
  c.translate(-box.left, -box.top)
  kraftFill(c, box)
  c.globalAlpha = 0.96
  for (const s of d.ink) drawInk(c, s, d.paper)
  c.globalAlpha = 1
  // The fibers are visible through the marker.
  c.globalCompositeOperation = 'overlay'
  c.globalAlpha = 0.23
  kraftFill(c, box)
  c.globalCompositeOperation = 'source-over'
  c.globalAlpha = 1
  for (const poly of d.paper)
    for (const ring of poly) {
      c.lineJoin = 'round'
      c.beginPath()
      for (const [x, y] of ring) c.lineTo(x, y)
      c.closePath()
      c.lineWidth = 7
      c.strokeStyle = '#99572868'
      c.stroke()
      c.lineWidth = 4
      c.strokeStyle = '#ffda9a'
      c.stroke()
    }
  return texture(c)
}
let edge
function flutes() {
  if (edge) return edge
  const c = canvas(256, 64)
  c.fillStyle = '#804823'
  c.fillRect(0, 0, 256, 64)
  c.fillStyle = '#ffd596'
  c.fillRect(0, 0, 256, 10)
  c.fillRect(0, 54, 256, 10)
  c.beginPath()
  c.lineWidth = 7
  c.strokeStyle = '#e6ab67'
  for (let x = 0; x <= 256; x++) c.lineTo(x, 32 + 21 * Math.cos((x * Math.PI) / 32))
  c.stroke()
  grain(c, 23)
  edge = new T.MeshStandardMaterial({ map: texture(c, true), roughness: 1, side: T.DoubleSide })
  return edge
}
// Preview.hit maps triangle indices back to panels. Keep the two faces of
// each triangle together, followed by the edge strips of all the panels.
export function objectGeometry(box, model) {
  const faces = new T.BufferGeometry()
  const flat = model.panels.reduce((n, p) => n + p.tri.length * 2, 0)
  const sides = model.panels.reduce((n, p) => n + p.points.length * 6, 0)
  faces.setAttribute('position', new T.Float32BufferAttribute((flat + sides) * 3, 3))
  faces.setAttribute('uv', new T.Float32BufferAttribute((flat + sides) * 2, 2))
  faces.addGroup(0, flat, 0)
  faces.addGroup(flat, sides, 1)
  writeVertices(faces, model, box)
  return faces
}
// poseFrame shares immutable panel topology. A fresh compile, even with the
// same vertex count, can change the winding, holes or printed coordinates.
export function updatePose(geometry, previous, model) {
  if (previous === model) return true
  if (
    !previous ||
    previous.scale !== model.scale ||
    previous.thickness !== model.thickness ||
    previous.panels.length !== model.panels.length ||
    model.panels.some((p, i) => p.tri !== previous.panels[i].tri || p.poly !== previous.panels[i].poly)
  )
    return false
  writeVertices(geometry, model)
  return true
}
const winding = [2, 1, 0, 0, 1, 2]
function writeVertices(geometry, model, box) {
  const { position, uv } = geometry.attributes
  const offset = new T.Vector3()
  let face = 0,
    side = geometry.groups[1].start
  for (const { xyz, normal, tri, points, poly } of model.panels) {
    offset.copy(normal).multiplyScalar(model.thickness / 2)
    const vertex = (i, j, dir) => {
      const { x, y, z } = xyz[j]
      position.setXYZ(i, x + dir * offset.x, y + dir * offset.y, z + dir * offset.z)
    }
    const edgeVertex = (j, dir, u) => {
      vertex(side, j, dir)
      if (box) uv.setXY(side, u, dir === 1 ? 1 : 0)
      side++
    }
    for (let i = 0; i < tri.length; i += 3)
      for (let k = 0; k < winding.length; k++) {
        const j = tri[i + winding[k]]
        vertex(face, j, k < 3 ? 1 : -1)
        if (box) {
          const [x, y] = points[j]
          uv.setXY(face, (x - box.left) / box.size, 1 - (y - box.top) / box.size)
        }
        face++
      }
    let start = 0,
      along = 0
    for (const ring of poly) {
      const n = ring.length - 1
      for (let i = 0; i < n; i++) {
        const a = i + start,
          b = start + ((i + 1) % n)
        const end = box ? along + xyz[a].distanceTo(xyz[b]) / (model.thickness * 4) : 0
        edgeVertex(a, -1, along)
        edgeVertex(a, 1, along)
        edgeVertex(b, 1, end)
        edgeVertex(a, -1, along)
        edgeVertex(b, 1, end)
        edgeVertex(b, -1, end)
        along = end
      }
      start += n
    }
  }
  position.needsUpdate = true
  geometry.computeVertexNormals()
  if (geometry.boundingBox) geometry.computeBoundingBox()
  if (geometry.boundingSphere) geometry.computeBoundingSphere()
}
export function objectMesh(d, model, material) {
  const box = atlas(d.paper)
  const faces = objectGeometry(box, model)
  const paper = material || new T.MeshStandardMaterial({ map: print(d, box), roughness: 1 })
  const mesh = new T.Mesh(faces, [paper, flutes()])
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}
export function disposeMesh(mesh) {
  mesh.geometry.dispose()
  mesh.material[0].map.dispose()
  mesh.material[0].dispose()
}
export function lights(scene, range = 10) {
  const sun = new T.DirectionalLight(0xffecd0, 2.38)
  sun.position.set(-7, 14, 6)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, {
    near: 0.1,
    far: 48,
    left: -range,
    right: range,
    bottom: -range,
    top: range,
  })
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -0.00018
  sun.shadow.normalBias = 0.012
  sun.shadow.radius = 3
  const fill = new T.HemisphereLight(0xfff9ed, 0xffe0c9, 1.81)
  scene.add(sun, fill)
}
export function contact() {
  const c = canvas(128)
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, '#160d06a8')
  g.addColorStop(0.58, '#140e074c')
  g.addColorStop(1, '#160b0000')
  c.fillStyle = g
  c.fillRect(0, 0, 128, 128)
  const plane = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({ map: texture(c), transparent: true, depthWrite: false }),
  )
  plane.rotation.x = -Math.PI / 2
  return plane
}
