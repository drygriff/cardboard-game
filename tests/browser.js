import { page, browser, errors, count, make, draw } from './util.js'
import assert from 'node:assert/strict'
const p = await page()
try {
  await count(p, 6)
  await p.waitForTimeout(650)
  await p.screenshot({ path: 'qa/start.png' })
  await p.mouse.click(550, 260)
  assert.equal(await p.textContent('#selection b'), 'Little cottage')
  await p.keyboard.press('e')
  assert.equal(await p.inputValue('#title'), 'Little cottage')
  assert.equal(await p.textContent('.objectOptions output'), '100%')
  await p.screenshot({ path: 'qa/cottage.png' })
  await p.click('.steps [data-cmd=folds]')
  await p.click('#foldDetails')
  assert.equal(await p.locator('.foldRow').count(), 6)
  await p.fill('[aria-label="Angle 6"]', '65')
  await p.keyboard.press('Enter')
  await p.screenshot({ path: 'qa/folds.png' })
  await p.click('[data-cmd=undo]')
  assert.equal(await p.inputValue('[aria-label="Angle 6"]'), '35')
  await p.click('[data-cmd=redo]')
  assert.equal(await p.inputValue('[aria-label="Angle 6"]'), '65')
  await p.click('[data-cmd=exit]')
  await make(p, 'Cutaway')
  await p.click('[data-cmd=pattern]')
  await draw(p, 'fold', [
    [600, 140],
    [640, 160],
  ])
  await p.click('[data-draw=ink]')
  await p.click('[data-brush=fill]')
  await p.click('[data-color="#da4935"]')
  await draw(p, 'ink', [[690, 302]])
  await p.click('.steps [data-cmd=folds]')
  assert.equal(await p.inputValue('[aria-label="Angle 1"]'), '72')
  assert.equal(await p.locator('.foldRow').count(), 1)
  await p.click('[data-cmd=save]')
  await p.screenshot({ path: 'qa/cutaway.png' })
  await p.click('#place')
  await count(p, 7)
  await p.waitForTimeout(1750)
  await p.screenshot({ path: 'qa/placed.png' })
  await p.keyboard.press('Delete')
  await count(p, 6)
  await p.click('#create')
  await draw(p, 'free', [
    [235, 263],
    [335, 210],
    [413, 292],
    [490, 209],
    [733, 251],
    [646, 425],
    [355, 484],
    [230, 375],
  ])
  await draw(p, 'line', [
    [415, 120],
    [415, 607],
  ])
  assert.match(await p.innerText('.hint'), /Loose cuts/)
  await draw(p, 'select', [[345, 370]])
  await p.keyboard.press('Delete')
  assert.doesNotMatch(await p.innerText('.hint'), /Loose cuts/)
  await p.click('[data-cmd=load]')
  await p.click('#library section button:first-child')
  assert.equal(await p.inputValue('#title'), 'Cutaway')
  await p.click('#place')
  await count(p, 7)
  await p.click('#settings')
  await p.click('#reset')
  await p.click('#confirm')
  await p.waitForTimeout(400)
  await p.mouse.move(816, 400)
  await p.mouse.down()
  await p.mouse.move(935, 480, { steps: 9 })
  await p.mouse.wheel(0, -150)
  await p.waitForTimeout(280)
  await p.mouse.up()
  assert.equal(await p.textContent('#selection b'), 'Cherry die')
  await p.keyboard.press('f')
  await p.waitForFunction(() => document.querySelector('#selection b').textContent.includes('Pinned'))
  await p.keyboard.press('f')
  await p.waitForFunction(() => !document.querySelector('#selection b').textContent.includes('Pinned'))
  await p.keyboard.press('Delete')
  await count(p, 5)
  await p.setViewportSize({ width: 390, height: 844 })
  await p.screenshot({ path: 'qa/mobile.png' })
  await p.click('#create')
  await p.screenshot({ path: 'qa/mobileEditor.png' })
  await p.click('.steps [data-cmd=folds]')
  await p.click('#place')
  await count(p, 6)
  assert.deepEqual(errors, [])
  console.log('Solo interaction and editor checks passed.')
} catch (e) {
  await p.screenshot({ path: 'qa/error.png' })
  throw e
} finally {
  await browser.close()
}
