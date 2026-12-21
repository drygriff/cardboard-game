import assert from 'node:assert/strict'
import { browser, errors, page } from './util.js'

const p = await page()
const snap = (name) => p.screenshot({ path: 'qa/pilot-' + name + '.png' })
const locked = () => p.waitForFunction(() => document.pointerLockElement === document.querySelector('#world'))
const free = () => p.waitForFunction(() => !document.pointerLockElement)
const aim = (visible) => p.waitForSelector('#aimName', { state: visible ? 'visible' : 'hidden' })
try {
  await p.click('#settings')
  await p.click('#empty')
  await p.click('#confirm')
  await p.click('#browse')
  for (const [name, x, y] of [
    ['Basketball hoop', 495, 155],
    ['Basketball', 654, 320],
    ['Sword', 440, 345],
    ['Skitter', 550, 400],
  ]) {
    await p.dragAndDrop('[aria-label="Place ' + name + '"]', '#world', { targetPosition: { x, y } })
    await p.waitForFunction((n) => document.querySelector('#selection b').textContent === n, name)
  }
  await p.click('#closeShelf')
  if ((await p.getAttribute('#behaviour', 'aria-pressed')) === 'true') await p.click('#behaviour')
  await p.click('#inhabit')
  await p.waitForSelector('#pickup')
  await p.waitForFunction(() => document.querySelector('#moveState').textContent === 'idle')
  assert.equal(await p.textContent('#itemName'), 'Basketball')
  await snap('choices')
  await p.click('#pickup')
  await aim(true)
  assert.equal(await p.textContent('#aimName'), 'Basketball hoop')
  assert.equal(await p.textContent('#fire'), 'Throw')
  await snap('aim')

  // Turning away and back changes the host's actual throw choice.
  await p.mouse.move(300, 350)
  await p.keyboard.press('v')
  await locked()
  await p.waitForSelector('#reticle')
  await snap('first')
  await p.mouse.move(800, 350)
  await aim(false)
  await p.mouse.move(300, 350)
  await aim(true)
  await p.keyboard.press('Tab')
  await free()
  await p.waitForSelector('#reticle', { state: 'hidden' })
  await p.mouse.move(800, 350)
  await p.waitForTimeout(220)
  assert.ok(await p.isVisible('#aimName'))
  await p.click('#world', { position: { x: 300, y: 350 } })
  await locked()
  await p.keyboard.press('v')
  await free()
  await p.waitForSelector('#reticle', { state: 'hidden' })

  // Pointer lock can be denied in embedded browsers.
  await p.evaluate(() => {
    document.querySelector('#world').requestPointerLock = () => Promise.reject(new Error('Unavailable'))
  })
  await p.mouse.move(300, 350)
  await p.keyboard.press('v')
  await p.waitForSelector('#reticle')
  await free()
  await p.mouse.move(800, 350)
  await aim(false)
  await p.mouse.move(300, 350)
  await aim(true)
  await p.keyboard.press('v')
  await p.setViewportSize({ width: 390, height: 844 })
  await snap('narrow')
  for (const id of ['#pilotBar', '#interaction', '#pilotHints']) {
    const box = await p.locator(id).boundingBox()
    assert.ok(box.x >= 0 && box.x + box.width <= 390, id)
  }
  await p.click('#fire')
  await p.waitForSelector('#fire', { state: 'hidden' })
  await p.evaluate(() => delete document.querySelector('#world').requestPointerLock)
  await p.click('#cameraMode')
  await locked()
  await p.keyboard.press('i')
  await free()
  await p.waitForSelector('#pilot', { state: 'hidden' })
  assert.ok(await p.isVisible('nav'))
  assert.deepEqual(errors, [])
  console.log('Pickup and throw prompts, first-person mouse look, cursor release, fallback and exit passed.')
} catch (e) {
  await snap('error')
  throw e
} finally {
  await browser.close()
}
