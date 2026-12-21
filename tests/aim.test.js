import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { init, Table } from '../src/world.js'
import { describe, examplesForDescription } from '../src/describe.js'
import { maxLookPitch, pointOn } from '../src/creatures.js'
import { tag } from '../src/motion.js'
import { launcherSheet } from './launcher.js'

await init()

function play(run, person = examplesForDescription('person')) {
  const table = new Table()
  try {
    table.reset(true)
    const d = describe(person, 'person')
    tag(d, 'creature').behaviour = 'off'
    const id = table.add(d, 0, 4, 0, true)
    const actor = table.items.get(id)
    const act = (type, data) => table.act('pilot', { id, type, ...data })
    const drive = (pitch, yaw = 0, move = [0, 0]) => act('drive', { pitch, yaw, move })
    const step = (n) => {
      for (let i = 0; i < n; i++) table.step()
    }
    const equip = () => {
      const weapon = describe({ ...launcherSheet(), scale: 0.34 }, 'gun')
      const object = table.add(weapon, 0.8, 4, 0, true)
      act('pickup', { object })
      return table.items.get(object)
    }
    act('inhabit')
    return run({ table, actor, act, drive, step, equip })
  } finally {
    table.dispose()
  }
}
const pitchAt = (item, word) => {
  const { rotation } = pointOn(item, tag(item.d, word))
  return Math.asin(new Vector3(0, 0, -1).applyQuaternion(rotation).y)
}
const close = (value, expected, tolerance = 0.02) =>
  assert.ok(Math.abs(value - expected) < tolerance, value + ' vs ' + expected)

test('walking with a launcher matches empty-handed travel throughout a stride', () => {
  const distance = (armed) =>
    play(({ actor, drive, equip, step }) => {
      if (armed) equip()
      const body = actor.bodies[actor.creature.root]
      step(75)
      const start = body.translation().z
      for (const pitch of [0, 0.6, -0.6, 0]) {
        drive(pitch, 0, [0, -1])
        step(50)
      }
      return start - body.translation().z
    })
  const reference = distance(false)
  assert.ok(reference > 9)
  close(distance(true), reference, 0.05)
})

test('only the carrier ignores the held gun, and dropping it restores contacts', () =>
  play(({ table, actor, equip, act, step }) => {
    const gun = equip()
    step(60)
    const overlaps = (item) => {
      const center = item.bodies[item.creature.root].translation()
      gun.body.setTranslation(center, true)
      step(1)
      let contact = false
      for (let i = 0; i < gun.body.numColliders(); i++) {
        const collider = gun.body.collider(i)
        table.world.contactPairsWith(collider, (other) => {
          if (!item.creature.members.has(other.parent()?.handle)) return
          table.world.contactPair(collider, other, (manifold) => {
            if (manifold.numSolverContacts()) contact = true
          })
        })
      }
      return contact
    }
    assert.equal(overlaps(actor), false)
    const other = table.items.get(table.add(actor.d, 1.5, 4, 0, true))
    assert.equal(overlaps(other), true)
    act('pickup')
    assert.equal(overlaps(actor), true)
    assert.equal(table.carriers.size, 0)
  }))

test('pitch controls the muzzle and each shot, including a look just before firing', () =>
  play(({ table, actor, drive, equip, step, act }) => {
    const gun = equip()
    for (const pitch of [0.74, -0.65, 0]) {
      drive(pitch, 0.6)
      step(55)
      close(pitchAt(gun, 'launcher'), pitch)
      const aim = pitch || -0.4
      drive(aim, 0.6)
      act('use')
      const shot = table.items.get(table.serial)
      const velocity = new Vector3().copy(shot.body.linvel()).normalize()
      close(Math.asin(velocity.y), aim)
      close(Math.atan2(-velocity.x, -velocity.z), 0.6)
      table.remove(shot.id)
    }
    for (const pitch of [Infinity, NaN, '0', maxLookPitch + 0.01]) assert.throws(() => drive(pitch))
    close(actor.creature.pitch, -0.4)
    act('exit')
    assert.equal(table.carriers.size, 0)
  }))

test('the powered neck follows part of the look arc, then settles after dismount', () => {
  for (const reverse of [false, true]) {
    const person = examplesForDescription('person')
    const neck = person.folds[0]
    if (reverse) [neck.a, neck.b] = [neck.b, neck.a]
    play(({ actor, act, drive, step }) => {
      const saved = JSON.stringify(actor.d)
      step(60)
      for (const sign of [1, -1]) {
        drive(sign * maxLookPitch, 0.9)
        step(45)
        const tilt = sign * pitchAt(actor, 'creature')
        assert.ok(tilt > 0.34 && tilt < 0.5)
      }
      act('exit')
      step(60)
      close(pitchAt(actor, 'creature'), 0, 0.1)
      assert.equal(JSON.stringify(actor.d), saved)
    }, person)
  }
})

test('multiple creases share the tilt and authored neck limits still apply', () => {
  const tilt = (person) =>
    play(({ actor, drive, step }) => {
      drive(maxLookPitch)
      step(70)
      return pitchAt(actor, 'creature')
    }, person)
  const person = examplesForDescription('person')
  const { a, b } = person.folds[0]
  const single = tilt(person)
  person.folds.push({ a: [b[0], b[1] - 2], b: [a[0], a[1] - 2], angle: 0, manualRole: 'neck' })
  close(tilt(person), single)
  person.folds.pop()
  person.folds[0].hinge = { min: -6, max: 6, powered: true }
  close(tilt(person), Math.PI / 30)
  close(tilt({ ...person, folds: [] }), 0)
})
