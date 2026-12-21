import { page, browser, errors, count } from './util.js'
import { sword } from '../src/playthings.js'
import assert from 'node:assert/strict'

const p = await page()
const click = (s) => p.click(s)
const snap = async (name) => {
  await p.waitForTimeout(350)
  await p.screenshot({ path: 'qa/' + name + '.png' })
}
const place = async (name) => {
  await click('[aria-label="Place ' + name + '"]')
  await p.waitForFunction((n) => document.querySelector('#selection b').textContent === n, name)
  assert.equal(await p.isVisible('#studio'), false)
  assert.equal(await p.isVisible('#shelf'), true)
}
try {
  const data = {
    version: 2,
    folders: ['Gear'],
    entries: [{ id: 'saved', folder: 'Gear', design: { ...sword(), name: 'My blade' } }],
  }
  await p.evaluate((a) => localStorage.setItem('cardboard.designs', JSON.stringify(a)), data)
  await click('#settings')
  await click('#empty')
  await click('#confirm')
  await click('#create')
  await p.fill('#title', 'Still working')
  await click('[data-cmd=exit]')
  await p.keyboard.press('l')
  await p.waitForFunction(
    () => [...document.querySelectorAll('#shelf img')].filter((i) => i.naturalWidth).length >= 4,
  )
  await snap('shelf')
  await p.selectOption('#shelfScope', 'folder:Gear')
  assert.equal(await p.locator('.shelfCard').count(), 1)
  await place('My blade')
  await place('My blade')
  await count(p, 2)
  await p.selectOption('#shelfScope', 'builtins')
  await p.fill('#shelfQuery', 'Patch')
  await p.press('#shelfQuery', 'Backspace')
  await p.press('#shelfQuery', 'h')
  assert.equal(await p.locator('.shelfCard').count(), 1)
  await place('Patch')
  assert.ok(await p.isVisible('#behaviour'))
  await p.fill('#shelfQuery', '')
  await place('Paper pal')
  assert.ok(await p.isVisible('#inhabit'))
  await snap('shelf-creatures')
  await p.fill('#shelfQuery', 'basketball')
  await p.dragAndDrop('[aria-label="Place Basketball"]', '#world', { targetPosition: { x: 183, y: 325 } })
  await count(p, 5)
  assert.equal(await p.textContent('#selection b'), 'Basketball')
  await snap('shelf-drop')
  await p.keyboard.press('Escape')
  assert.equal(await p.isVisible('#shelf'), false)
  await click('#create')
  assert.equal(await p.inputValue('#title'), 'Still working')
  await click('[data-cmd=exit]')
  await p.setViewportSize({ width: 390, height: 844 })
  await click('#browse')
  await p.fill('#shelfQuery', '')
  await p.selectOption('#shelfScope', 'all')
  await place('Sword')
  await snap('shelf-mobile')
  await p.setViewportSize({ width: 844, height: 390 })
  await snap('shelf-wide')
  const panel = await p.locator('#shelf').boundingBox()
  const tools = await p.locator('nav.paper').boundingBox()
  assert.ok(panel.y + panel.height < tools.y)
  await click('#closeShelf')
  await count(p, 6)
  assert.deepEqual(
    await p.evaluate(() => JSON.parse(localStorage.getItem('cardboard.designs'))),
    JSON.parse(JSON.stringify(data)),
  )
  assert.deepEqual(errors, [])
  console.log(
    'Table library placement, drag, folders, creature presets, mobile layout and draft preservation passed.',
  )
} catch (err) {
  await snap('shelf-error')
  console.log(await p.textContent('#toast'))
  throw err
} finally {
  await browser.close()
}
