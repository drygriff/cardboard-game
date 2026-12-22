import test from 'node:test'
import assert from 'node:assert/strict'
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import { compile, cut, poseFrame, rect, sheet } from '../src/pattern.js'
import { atlas, objectGeometry, updatePose } from '../src/material.js'

function flap(angle) {
  const d = sheet()
  d.paper = cut(d.paper, rect(610, 300, 80, 80))
  d.folds = [{ a: [500, 140], b: [500, 620], angle }]
  return d
}

test('folding reuses the print and buffers while the faces, hole and edge stay pickable', () => {
  const d = flap(0)
  const box = atlas(d.paper)
  const base = compile(d)
  const geometry = objectGeometry(box, base)
  const { position, normal, uv } = geometry.attributes
  const materials = [new MeshBasicMaterial(), new MeshBasicMaterial({ side: DoubleSide })]
  const mesh = new Mesh(geometry, materials)
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  let previous = base
  for (const angle of [85, -55, 0]) {
    const model = poseFrame(flap(angle), base)
    const fresh = objectGeometry(box, model)
    const referenceMesh = new Mesh(fresh, materials)
    const version = position.version
    const normalVersion = normal.version
    assert.ok(updatePose(geometry, previous, model))
    assert.equal(geometry.attributes.position, position)
    assert.equal(geometry.attributes.normal, normal)
    assert.equal(geometry.attributes.uv, uv)
    assert.equal(uv.version, 0)
    assert.ok(position.version > version)
    assert.ok(normal.version > normalVersion)
    for (const name of ['position', 'normal', 'uv'])
      assert.deepEqual(geometry.attributes[name].array, fresh.attributes[name].array)
    fresh.computeBoundingBox()
    fresh.computeBoundingSphere()
    assert.deepEqual(geometry.boundingBox, fresh.boundingBox)
    assert.deepEqual(geometry.boundingSphere, fresh.boundingSphere)

    // Hit the second panel's front, back, outer edge and inner edge in order.
    const face = model.panels[0].tri.length * 2
    const edge = geometry.groups[1].start + model.panels[0].points.length * 6
    const hole = edge + (model.panels[1].poly[0].length - 1) * 6
    for (const i of [face, face + 3, edge, hole]) {
      const point = new Vector3()
      for (let j = i; j < i + 3; j++)
        point.add(new Vector3().fromBufferAttribute(fresh.attributes.position, j))
      const n = new Vector3().fromBufferAttribute(fresh.attributes.normal, i)
      const ray = new Raycaster(point.divideScalar(3).addScaledVector(n, 0.01), n.negate())
      const hit = ray.intersectObject(mesh)[0]
      const reference = ray.intersectObject(referenceMesh)[0]
      assert.equal(hit.faceIndex, i / 3)
      assert.deepEqual(hit.point, reference.point)
      assert.deepEqual(hit.uv, reference.uv)
    }
    previous = model
  }
})

test('a new cut or scale cannot reuse stale UVs, and an unchanged pose skips uploads', () => {
  const d = flap(0)
  const model = compile(d)
  const geometry = objectGeometry(atlas(d.paper), model)
  const before = geometry.attributes.position.version
  assert.equal(updatePose(geometry, model, model), true)
  assert.equal(updatePose(geometry, model, compile({ ...d, folds: [] })), false)
  assert.equal(updatePose(geometry, model, poseFrame({ ...d, scale: 0.6 }, model)), false)
  assert.equal(updatePose(geometry, model, compile(flap(85))), false)
  assert.equal(geometry.attributes.position.version, before)
})
