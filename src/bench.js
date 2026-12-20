import * as T from 'three'
import { canvas, texture, grain, contact, paperCanvas } from './material.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

function mat() {
  const c = canvas(2560)
  c.fillStyle = '#277b68'
  c.fillRect(0, 0, 2560, 2560)
  function line(x, y, u, v, col, w = 1) {
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(u, v)
    c.strokeStyle = col
    c.lineWidth = w
    c.stroke()
  }
  for (let i = 0; i <= 64; i++) {
    const s = i * 40,
      color = i % 4 ? '#9ddbb542' : '#c0edbb78',
      w = i % 4 ? 1.15 : 1.7
    line(0, s, 2560, s, color, w)
    line(s, 0, s, 2560, color, w)
    if (i % 4 === 0)
      for (let j = 0; j <= 2560; j += 160) {
        line(s - 7, j, s + 7, j, '#efffd99e', 2.4)
        line(s, j - 7, s, j + 7, '#efffd99e', 2.4)
      }
  }
  for (let i = 0; i < 4; i++) {
    c.translate(2560, 0)
    c.rotate(Math.PI / 2)
    line(0, 320, 2560, 320, '#ddffd5ad', 3)
    line(0, 312, 2560, 312, '#ddffd5ae', 1)
    c.font = 'bold 21px monospace'
    c.fillStyle = '#efffce8a'
    for (let j = 0; j < 320; j++) {
      const x = j * 8
      line(x, 312, x, 312 - (j % 5 ? 8 : 22), '#d4ffddb0', 1.5)
      if (j % 10 === 0) c.fillText(String(j / 5), x + 5, 292)
    }
  }
  grain(c, 13)
  const map = texture(c, true)
  map.repeat.set(3, 3)
  const ground = new T.Mesh(new T.PlaneGeometry(72, 72), new T.MeshStandardMaterial({ map, roughness: 1 }))
  ground.rotation.order = 'YXZ'
  ground.rotation.x = -Math.PI / 2
  ground.rotation.y = -0.105
  ground.receiveShadow = true
  return ground
}
function prop(parent, geo, mat, x, y, z) {
  const m = new T.Mesh(geo, mat.isMaterial ? mat : new T.MeshStandardMaterial({ color: mat }))
  m.position.set(x, y, z)
  m.castShadow = m.receiveShadow = true
  parent.add(m)
  return m
}
function pencil(scene, x, z, yaw) {
  const group = new T.Group()
  function cylinder(a, b, r, s, color, n = 12) {
    const m = prop(group, new T.CylinderGeometry(r, s, b - a, n), color, (a + b) / 2, 0, 0)
    m.rotation.z = -Math.PI / 2
  }
  cylinder(-3.55, -0.71, 0.138, 0.138, 0xfbb30b, 6)
  cylinder(-0.71, -0.14, 0.037, 0.139, 0xf6cc95, 12)
  cylinder(-0.17, 0, 0.006, 0.041, 0x433734, 12)
  cylinder(-4.1, -3.91, 0.117, 0.119, 0xe76d64)
  cylinder(-3.92, -3.49, 0.132, 0.132, 0xb3b5ae, 32)
  for (const a of [-3.9, -3.84, -3.57, -3.51]) cylinder(a, a + 0.034, 0.14, 0.14, 0x818888, 32)
  prop(group, new T.BoxGeometry(2.72, 0.009, 0.024), 0xdd6013, -2.09, 0.122, 0.054)
  group.position.set(x, 0.126, z)
  group.rotation.y = yaw
  group.scale.setScalar(1.27)
  scene.add(group)
}
function ruler(scene, x, z, yaw) {
  const c = canvas(1536, 208)
  c.fillStyle = '#eab976'
  c.fillRect(0, 0, 1536, 208)
  for (let j = 0; j < 208; j++) {
    c.fillStyle = 'rgba(136,71,24,' + (0.05 + 0.035 * Math.sin(j * 0.45)) + ')'
    c.fillRect(0, j, 1536, 1)
  }
  c.fillStyle = '#5b371e'
  c.font = 'bold 44px sans-serif'
  for (let i = 0; i <= 150; i++) {
    const n = 35 + i * 9.8
    c.fillRect(n, 0, i % 5 ? 2 : 4, i % 10 === 0 ? 65 : i % 5 ? 30 : 46)
    if (i % 10 === 0) c.fillText(i / 10, n - 11, 116)
  }
  c.fillRect(0, 165, 1536, 4)
  grain(c, 19)
  const m = prop(scene, new RoundedBoxGeometry(7, 0.096, 0.95, 2, 0.033), 0xb67b41, x, 0.055, z)
  const p = prop(
    m,
    new T.PlaneGeometry(6.96, 0.914),
    new T.MeshStandardMaterial({ map: texture(c) }),
    0,
    0.049,
    0,
  )
  p.rotation.x = -Math.PI / 2
  p.rotation.z = Math.PI
  m.rotation.y = yaw
}
function scraps(scene) {
  const map = new T.CanvasTexture(paperCanvas())
  map.colorSpace = T.SRGBColorSpace
  const tan = new T.MeshStandardMaterial({ map, side: T.DoubleSide })
  for (const [x, z, s, a] of [
    [-5.85, 0.18, 0.69, 0.8],
    [-5.46, 0.44, 0.33, 2.5],
    [-4.51, -4.28, 0.42, 2],
    [4.18, -1.91, 0.43, -0.4],
    [4.68, -2.17, 0.85, 1],
    [5.15, 2.45, 0.39, -0.35],
    [-4.57, 3.07, 0.52, 2.83],
    [2.87, -4.68, 0.28, 2.3],
  ]) {
    const shape = new T.Shape()
    shape.moveTo(0, 0)
    shape.lineTo(s, 0.02)
    shape.lineTo(s * 0.12, s * 0.53)
    shape.closePath()
    const item = prop(
      scene,
      new T.ExtrudeGeometry(shape, { depth: 0.027, bevelEnabled: false }),
      tan,
      x,
      0.004,
      z,
    )
    item.rotation.order = 'YXZ'
    item.rotation.x = -Math.PI / 2
    item.rotation.y = a
  }
}
function tape(scene, x, z) {
  const g = new T.Group()
  const shape = new T.Shape()
  shape.absarc(0, 0, 0.75, 0, Math.PI * 2)
  const h = new T.Path()
  h.absarc(0, 0, 0.53, 0, Math.PI * 2, true)
  shape.holes.push(h)
  prop(
    g,
    new T.ExtrudeGeometry(shape, { depth: 0.47, bevelEnabled: false, curveSegments: 50 }),
    0xffe7b3,
    0,
    0,
    0,
  ).rotation.x = -Math.PI / 2
  prop(
    g,
    new T.CylinderGeometry(0.528, 0.528, 0.47, 64, 1, true),
    new T.MeshStandardMaterial({ color: 0x99623e, side: T.DoubleSide }),
    0,
    0.24,
    0,
  )
  for (let i = 0; i < 6; i++)
    prop(g, new T.TorusGeometry(0.57 + i * 0.032, 0.004, 5, 96), 0xdac391, 0, 0.471, 0).rotation.x =
      -Math.PI / 2
  const s = contact()
  s.scale.set(2.3, 2.3, 1)
  s.position.y = 0.008
  g.add(s)
  g.position.set(x, 0, z)
  scene.add(g)
}
export function workshop(scene) {
  scene.add(mat())
  pencil(scene, -12.7, -0.72, -1.28)
  ruler(scene, 5.8, -13.4, -0.15)
  tape(scene, 13.25, 1.96)
  scraps(scene)
}
