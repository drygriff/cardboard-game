import { page, browser, errors, draw, count } from './util.js'
import assert from 'node:assert/strict'
const p = await page()
try {
  await p.click('#create')
  await p.selectOption('#gridKind', 'triangle')
  assert.equal(await p.getAttribute('[data-cmd=grid]', 'aria-pressed'), 'true')
  await draw(p, 'fold', [
    [300, 100],
    [300, 640],
  ])
  await p.selectOption('#gridKind', 'hex')
  await draw(p, 'fold', [
    [680, 125],
    [680, 620],
  ])
  await p.screenshot({ path: 'qa/hex.png' })
  assert.equal(await p.locator('.foldRow').count(), 2)
  await draw(p, 'erase', [
    [245, 290],
    [755, 290],
  ])
  assert.equal(await p.locator('.foldRow').count(), 0)
  await p.keyboard.press('Control+z')
  assert.equal(await p.locator('.foldRow').count(), 2)
  await p.click('[data-cmd=eraseAll]')
  assert.equal(await p.locator('.foldRow').count(), 0)
  await p.click('[data-cmd=undo]')
  await p.click('.steps [data-cmd=folds]')
  const input = p.locator('[aria-label="Angle 1"]')
  await p.screenshot({ path: 'qa/before.png' })
  await input.fill('110')
  await input.press('Enter')
  await p.screenshot({ path: 'qa/after.png' })
  await p.click('[data-cmd=exit]')
  const die = async () => {
    await p.mouse.move(816, 400)
    await p.mouse.down()
    await p.mouse.move(831, 400)
    await p.waitForTimeout(200)
  }
  await die()
  await p.keyboard.down('Shift')
  await p.mouse.move(831, 290, { steps: 5 })
  await p.keyboard.up('Shift')
  await p.waitForTimeout(350)
  await p.screenshot({ path: 'qa/lift.png' })
  await p.keyboard.down('r')
  await p.mouse.move(732, 265, { steps: 5 })
  await p.keyboard.up('r')
  await p.waitForTimeout(250)
  await p.screenshot({ path: 'qa/rotated.png' })
  await p.keyboard.press('3')
  await p.keyboard.press('2')
  await p.mouse.up()
  await p.waitForFunction(() => document.querySelector('#selection b').textContent === 'Pinned · Cherry die')
  await count(p, 7)
  await p.keyboard.press('Delete')
  await count(p, 6)
  await p.click('#restore')
  await count(p, 7)
  assert.equal(await p.textContent('#selection b'), 'Pinned · Cherry die')
  await p.click('#settings')
  await p.click('#reset')
  await p.click('#confirm')
  await p.waitForTimeout(400)
  await die()
  await p.keyboard.press('5')
  await p.mouse.up()
  await count(p, 5)
  await p.keyboard.press('Control+z')
  await count(p, 6)
  await p.mouse.move(550, 260)
  await p.mouse.down()
  await p.mouse.move(560, 262)
  await p.keyboard.press('4')
  await p.mouse.up()
  assert.equal(await p.inputValue('#title'), 'Little cottage')
  assert.equal(await p.isVisible('#studio'), true)
  assert.deepEqual(errors, [])
  console.log('Grid, erase, undo and held-object controls passed.')
} finally {
  await browser.close()
}
