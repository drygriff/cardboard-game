import { latestDesign, page, browser, errors, draw } from './util.js'
import assert from 'node:assert/strict'
const p = await page()
const click = (s) => p.click(s)
const snap = async (name) => {
  await p.waitForTimeout(200)
  await p.screenshot({ path: 'qa/' + name + '.png' })
}
const save = async () => {
  await click('[data-cmd=save]')
  return latestDesign(p)
}
async function library(name) {
  await click('#browse')
  await click('[aria-label="Edit ' + name + '"]')
}
try {
  await click('#settings')
  await click('#empty')
  await click('#confirm')
  await click('#create')
  assert.equal(await p.getAttribute('#smartCut', 'aria-pressed'), 'false')
  assert.equal(await p.getAttribute('[data-cmd=grid]', 'aria-pressed'), 'false')
  assert.deepEqual(await p.locator('[data-draw]:visible').allTextContents(), [
    'Select',
    'Freehand',
    'Draw',
    'Crease',
  ])
  assert.equal(await p.locator('[data-draw=delete]').count(), 0)
  await click('[data-tools=Shapes]')
  await snap('shapes')
  await click('[data-draw=primitive]')
  await p.selectOption('#solidKind', 'Sphere')
  await snap('primitive')
  await draw(p, 'primitive', [
    [500, 380],
    [602, 426],
  ])
  let d = await save()
  assert.equal(d.paper.length, 1)
  assert.equal(d.folds.length, 11)
  assert.equal(new Set(d.folds.map((f) => f.group)).size, 3)
  await click('.steps [data-cmd=folds]')
  await snap('primitive-fold')
  await click('.steps [data-cmd=pattern]')
  await p.selectOption('#solidKind', 'Box')
  await p.fill('#solidHeight', '110')
  await click('#stampSolid')
  d = await save()
  assert.equal(d.paper.length, 2)
  assert.equal(d.folds.length, 16)
  await p.keyboard.press('Control+z')
  assert.equal((await save()).paper.length, 1)
  await click('[data-cmd=exit]')
  await library('Basketball hoop')
  await click('#advanced summary')
  await click('.steps [data-cmd=labels]')
  if (!(await p.isVisible('[data-match]'))) await click('.labelCard summary')
  assert.equal(await p.inputValue('[data-match]'), 'basketball')
  await p.fill('[data-match]', 'custom')
  await p.press('[data-match]', 'Tab')
  assert.equal((await save()).labels[0].match, 'custom')
  await click('[data-cmd=exit]')
  await library('Sword')
  await click('#place')
  await library('Paper pal')
  await p.fill('#answer', 'person')
  await p.press('#answer', 'Enter')
  await p.waitForSelector('#testMotion')
  await click('#advanced summary')
  await click('.steps [data-cmd=animate]')
  await p.selectOption('#clipList', { label: 'Swing' })
  assert.equal(await p.inputValue('#trigger'), 'swing')
  await snap('swing')
  await click('#place')
  await click('#behaviour')
  await p.waitForSelector('#behaviour[aria-pressed=false]')
  await click('#inhabit')
  await p.waitForSelector('#pilot')
  await p.waitForTimeout(900)
  await p.keyboard.press('g')
  await p.waitForFunction(() => document.querySelector('#fire').textContent === 'Swing')
  await p.waitForTimeout(500)
  await snap('sword-carried')
  await p.keyboard.press('f')
  await snap('sword-swing')
  await p.keyboard.press('g')
  await p.waitForFunction(() => document.querySelector('#pickup').textContent === 'Pick up')
  await click('#dismount')
  assert.deepEqual(errors, [])
  console.log(
    'Tool groups, primitive creation and editing, sports pairing, Swing trigger and player weapon controls passed.',
  )
} catch (e) {
  await snap('play-error')
  console.log(await p.textContent('#toast'))
  throw e
} finally {
  await browser.close()
}
