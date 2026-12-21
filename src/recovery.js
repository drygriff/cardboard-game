import { Box3, Matrix4, Quaternion, Vector3 } from 'three'
import { yawRotation } from './creatures.js'

const zero = new Vector3()
function extent(group, position, rotation) {
  return new Box3()
    .setFromCenterAndSize(zero, group.size)
    .applyMatrix4(
      new Matrix4()
        .makeRotationFromQuaternion(new Quaternion().copy(rotation))
        .setPosition(position.x, position.y, position.z),
    )
}

// Search in table space, using the entire connected rest pose. Loose
// accessories, including pieces in the same design, are obstacles too.
export function unstick(table, item) {
  const c = item.creature
  const turn = yawRotation(c.yaw - (c.t.yaw * Math.PI) / 180)
  const origin = item.bodies[c.root].translation()
  const pose = [],
    bounds = new Box3(),
    occupied = []
  for (const i of c.chain.keys()) {
    const g = item.model.groups[i]
    const position = g.position.clone().applyQuaternion(turn)
    const rotation = turn.clone().multiply(g.rotation)
    pose.push({ body: item.bodies[i], position, rotation })
    bounds.union(extent(g, position, rotation))
  }
  for (const o of table.items.values())
    o.bodies.forEach((b, i) => {
      if (o !== item || !c.chain.has(i))
        occupied.push(extent(o.model.groups[i], b.translation(), b.rotation()).expandByScalar(0.09))
    })
  const center = bounds.getCenter(new Vector3())
  const half = bounds.getSize(new Vector3()).multiplyScalar(0.5)
  const trial = new Box3()
  for (let ring = 1; ring <= 56; ring++) {
    const count = ring * 6
    for (let k = 0; k < count; k++) {
      const angle = c.yaw + (k * 2 * Math.PI) / count
      const point = new Vector3(
        origin.x + ring * 0.55 * Math.sin(angle),
        half.y + 0.045,
        origin.z + ring * 0.55 * Math.cos(angle),
      )
      if (Math.abs(point.x) + half.x > 11.65 || Math.abs(point.z) + half.z > 11.65) continue
      trial.setFromCenterAndSize(point, half.clone().multiplyScalar(2))
      if (occupied.some((box) => box.intersectsBox(trial))) continue
      const delta = point.sub(center)
      for (const { body, position, rotation } of pose) {
        body.setTranslation(position.add(delta), true)
        body.setRotation(rotation, true)
        body.setLinvel(zero, true)
        body.setAngvel(zero, true)
      }
      for (const m of item.motors)
        if (m.inChain) m.pos = m.from = ((item.d.folds[m.i].angle - m.mid) * Math.PI) / 180
      Object.assign(c, {
        grounded: false,
        onObstacle: false,
        jump: false,
        jumpGrace: 0,
        leaping: false,
        wedged: 0,
        roam: null,
        timer: 1,
        target: null,
      })
      item.ragdoll = false
      return true
    }
  }
  return false
}

// Contacts from the solver predate standUpright and supportPose. Query
// the corrected shapes explicitly, then move the connected body as one
// so that clearing an obstacle doesn't stretch the joints apart.
export function clearContacts(table, item, dt) {
  const c = item.creature
  if (!c) return
  c.onObstacle = false
  if (!c.active) {
    c.wedged = 0
    return
  }
  const chain = c.chain
  let deepest = 0,
    normal
  for (const i of chain.keys()) {
    const body = item.bodies[i],
      p = body.translation(),
      q = body.rotation()
    const nearby = []
    const half = item.model.groups[i].size.length() / 2 + 0.025
    table.world.collidersWithAabbIntersectingAabb(p, { x: half, y: half, z: half }, (other) => {
      const handle = other.parent()?.handle
      if (
        other.handle !== table.floor.handle &&
        !c.members.has(handle) &&
        table.carriers.get(handle) !== c.members
      )
        nearby.push(other)
      return true
    })
    for (const other of nearby) {
      for (let k = 0; k < body.numColliders(); k++) {
        const hit = other.contactShape(body.collider(k).shape, p, q, 0.012)
        if (!hit) continue
        if (hit.normal1.y > 0.65 && (!c.leaping || item.bodies[c.root].linvel().y <= 0)) c.onObstacle = true
        if (-hit.distance > deepest) {
          deepest = -hit.distance
          normal = hit.normal1
        }
      }
    }
  }
  if (c.onObstacle) {
    c.grounded = true
    c.leaping = false
  }
  if (deepest > 0.002) {
    const n = new Vector3().copy(normal)
    // Downward corrections cannot push a planted creature through the floor.
    if (c.grounded && !c.onObstacle) n.y = Math.max(0, n.y)
    const offset = n.clone().multiplyScalar(Math.min(deepest + 0.001, 0.12))
    for (const i of chain.keys()) {
      const body = item.bodies[i]
      body.setTranslation(new Vector3().copy(body.translation()).add(offset), true)
      const v = new Vector3().copy(body.linvel())
      if (v.dot(n) < 0) body.setLinvel(v.addScaledVector(n, -v.dot(n)), true)
    }
  }
  // Ordinary contact, even continuous contact, is not a reason to relocate.
  c.wedged = deepest > 0.022 ? (c.wedged || 0) + dt : 0
  if (c.wedged > 0.55) {
    unstick(table, item)
    c.wedged = 0
  }
}
