import assert from 'node:assert/strict'
import { count } from './util.js'
import { describe, examplesForDescription } from '../src/describe.js'
import { tag } from '../src/labels.js'
import { launcherSheet } from './launcher.js'

export async function checkAim(p, host = p) {
  const gun = describe({ ...launcherSheet(), scale: 0.34 }, 'gun')
  const pal = describe({ ...examplesForDescription('person'), name: 'Pilot' }, 'person')
  tag(pal, 'creature').behaviour = 'off'
  await p.evaluate((data) => localStorage.setItem('cardboard.designs', JSON.stringify(data)), [gun, pal])
  await p.click('#browse')
  for (const [name, x] of [
    [gun.name, 638],
    [pal.name, 550],
  ]) {
    await p.dragAndDrop('[aria-label="Place ' + name + '"]', '#world', { targetPosition: { x, y: 365 } })
    await p.waitForFunction((n) => document.querySelector('#selection b').innerText === n, name)
    if (host !== p) await p.waitForTimeout(450)
  }
  await p.click('#closeShelf')
  await p.click('#inhabit')
  await p.waitForSelector('#pickup:visible')
  await p.keyboard.press('g')
  await p.waitForSelector('#reticle:visible')
  await p.waitForTimeout(650)
  assert.equal(await p.innerText('#lookHint span'), 'Drag to aim')
  const look = async (dy) => {
    await p.mouse.move(420, 320)
    await p.mouse.down()
    await p.mouse.move(420, 320 + dy, { steps: 4 })
    await p.mouse.up()
    await p.waitForTimeout(450)
  }
  const level = await p.locator('#reticle').boundingBox()
  await look(-130)
  const raised = await p.locator('#reticle').boundingBox()
  assert.ok(raised && raised.y < level.y - 30)
  await host.screenshot({ path: host === p ? 'qa/pilot-gun.png' : 'qa/room-gun.png' })
  await p.mouse.click(460, 320)
  await look(234)
  await p.keyboard.press('v')
  await p.waitForSelector('#reticle:visible')
  const first = await p.locator('#reticle').boundingBox()
  assert.equal(first.y + first.height / 2, 370)
  await p.waitForTimeout(550)
  await p.keyboard.press('f')
  await p.keyboard.press('v')
  await p.keyboard.press('g')
  await p.waitForSelector('#reticle', { state: 'hidden' })
  await p.keyboard.press('i')
  await p.waitForSelector('#pilot', { state: 'hidden' })
  await count(host, 4)
  console.log('Third-person aiming, first-person aim, firing and release passed.')
}
