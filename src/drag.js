import { Quaternion, Vector3 } from 'three'
import { clamp } from './pattern.js'

export const reach = 3

// A flap has a single pivot. Pulling the larger support or a multi-joint
// body still moves it freely, with the solver taking care of its neighbours.
export function flap(model, part, pinned) {
  const joints = model.joints.filter(({ a, b }) => a === part || b === part)
  if (joints.length !== 1) return
  const { a, b, axis, anchor, hinge } = joints[0]
  const base = part === a ? b : a
  const group = model.groups[part]
  if (!pinned(base) && group.size.length() > model.groups[base].size.length()) return
  return {
    base,
    axis,
    arm: group.center.clone().sub(anchor),
    limit: ((hinge.max - hinge.min) * Math.PI) / 360,
  }
}

// Both bodies are modelled at the midpoint of the allowed arc.
export function bend({ axis }, rotation, base) {
  const q = new Quaternion().copy(base).invert().multiply(new Quaternion().copy(rotation))
  const sin = q.x * axis.x + q.y * axis.y + q.z * axis.z
  return 2 * Math.atan2(q.w < 0 ? -sin : sin, Math.abs(q.w))
}

export function dragPath(entry, part, camera, height, origin) {
  const { mesh } = entry.parts[part]
  const hinge = flap(entry.model, part, (i) => entry.parts[i].pin)
  const scale =
    (2 * Math.tan((camera.fov * Math.PI) / 360) * mesh.position.distanceTo(camera.position)) / height
  if (!hinge) {
    // A loose piece travels with the player, including between mouse events.
    const point = mesh.position.clone().sub(origin)
    return (dx, dy) => {
      point.addScaledVector(new Vector3(dx, -dy, 0).applyQuaternion(camera.quaternion), scale)
      return { relative: point.toArray() }
    }
  }
  const base = entry.parts[hinge.base].mesh.quaternion
  let angle = bend(hinge, mesh.quaternion, base)
  // Use the middle of the swing for a consistent direction even when the
  // flap turns edge-on. Drag down to pull a vertical door toward the camera.
  const tangent = new Vector3().crossVectors(hinge.axis, hinge.arm)
  const radius = Math.max(0.25, tangent.length())
  tangent.applyQuaternion(base).applyQuaternion(camera.quaternion.clone().invert())
  const vertical = Math.abs(hinge.axis.clone().applyQuaternion(base).y)
  const x = tangent.x
  const y = vertical > 0.7 ? tangent.z : -tangent.y
  const speed = clamp(scale / (2 * radius), 3 / height, 10 / height)
  const length = Math.hypot(x, y)
  return (dx, dy) => {
    const delta = length > 0.001 ? (dx * x + dy * y) / length : -dy
    angle = clamp(angle + delta * speed, -hinge.limit, hinge.limit)
    return { angle }
  }
}
