import { latestDesign, page, browser, errors, draw, count } from './util.js'
import assert from 'node:assert/strict'
const p = await page()
const click = (s) => p.click(s)
const snap = async (name) => {
  await p.waitForTimeout(150)
  await p.screenshot({ path: 'qa/' + name + '.png' })
}
const save = async () => {
  await click('[data-cmd=save]')
  return latestDesign(p)
}
const answer = async (text) => {
  await p.fill('#answer', text)
  await p.press('#answer', 'Enter')
}
try {
  await click('#settings')
  await click('#empty')
  await click('#confirm')
  await click('#create')
  await click('[data-cmd=load]')
  await click('[data-example=person]')
  await click('.steps [data-cmd=pattern]')
  assert.equal(await p.textContent('.objectOptions output'), '100%')
  await snap('person-pattern')
  await click('[data-tools=More]')
  await click('[data-draw=erase]')
  await click('[data-cmd=eraseAll]')
  await click('.steps [data-cmd=describe]')
  await answer('person')
  await p.waitForSelector('#proposal')
  assert.equal(await p.locator('#guideMap path').count(), 9)
  await snap('suggest')
  assert.equal((await save()).folds.length, 0)
  await click('#decline')
  assert.equal(await p.isVisible('#suggest'), false)
  await click('[data-cmd=undo]')
  await click('#suggest')
  assert.equal((await save()).folds.length, 9)
  await click('[data-cmd=undo]')
  await answer('static person')
  assert.equal(await p.isVisible('#proposal'), false)
  assert.equal((await save()).clips.length, 0)
  await click('[data-cmd=load]')
  await click('[data-example=person]')
  await click('.steps [data-cmd=folds]')
  assert.equal(await p.isVisible('.properties'), false)
  await click('#enableJoint')
  await click('#powerJoint')
  assert.equal(await p.getAttribute('#powerJoint', 'aria-pressed'), 'true')
  await click('#enableJoint')
  assert.equal(await p.getAttribute('#powerJoint', 'aria-pressed'), 'false')
  await click('.steps [data-cmd=describe]')
  await answer('fast jumping person')
  await p.waitForSelector('#testMotion')
  assert.equal((await p.innerText('#testMotion')).trim(), 'Pause')
  await snap('fast-person')
  await click('#partsToggle')
  await p.selectOption('#jointRole', 'left wrist')
  await click('#guideMap [data-pin="2"]')
  await click('[data-mark="head"]')
  await p.mouse.click(375, 250)
  await snap('tuned')
  const feet = await p
    .locator('#guideMap .caption')
    .filter({ hasText: /foot/i })
    .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().toJSON()))
  assert.equal(feet.length, 2)
  const [a, b] = feet
  assert.ok(
    a.bottom <= b.top || b.bottom <= a.top || a.right <= b.left || b.right <= a.left,
    'Separate foot captions',
  )
  let d = await save()
  assert.equal(d.folds[2].role, 'left wrist')
  assert.ok(d.labels[0].parts.head.anchor[1] > 125)
  assert.equal(d.clips.length, 5)
  assert.ok(d.labels[0].speed > 3)
  await click('#fineTune [data-cmd=animate]')
  assert.equal(await p.locator('[data-lane]').count(), 9)
  await p.selectOption('#clipList', '1')
  await p.fill('#clipName', 'My stride')
  await p.press('#clipName', 'Enter')
  await snap('personalized')
  await click('.steps [data-cmd=describe]')
  await answer('slow person')
  const retuned = await save()
  assert.ok(retuned.clips.some((c) => c.name === 'My stride'))
  assert.deepEqual(retuned.labels[0].parts.head, d.labels[0].parts.head)
  await click('#place')
  await click('#inhabit')
  await p.waitForSelector('#pilot')
  await p.keyboard.down('w')
  await p.waitForFunction(() => document.querySelector('#moveState').textContent === 'walk')
  await snap('walking-pal')
  await p.keyboard.up('w')
  await p.keyboard.press('Escape')
  await click('#create')
  await draw(p, 'rect', [
    [460, 340],
    [540, 420],
  ])
  await p.fill('#title', 'Bean')
  await click('.steps [data-cmd=describe]')
  await p.fill('#answer', 'tiny projectile')
  assert.equal((await save()).labels[0].word, 'projectile')
  await click('[data-cmd=new]')
  await draw(p, 'rect', [
    [260, 240],
    [660, 300],
  ])
  await click('.steps [data-cmd=describe]')
  await answer('a gun that shoots beans')
  await click('#partsToggle')
  await snap('armory')
  d = await save()
  assert.equal(d.labels.find((t) => t.word === 'launcher').ammo.name, 'Bean')
  assert.ok(d.labels.find((t) => t.word === 'holdable'))
  await click('#place')
  await click('#shoot')
  await count(p, 3)
  assert.deepEqual(errors, [])
  console.log(
    'Describe, optional flat creases, in-view toggles, body corrections, editable motion and named payloads passed.',
  )
} catch (error) {
  await snap('describeError')
  console.log(await p.textContent('#toast'))
  throw error
} finally {
  await browser.close()
}
