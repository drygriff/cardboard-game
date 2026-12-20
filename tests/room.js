import { page, browser, url, errors, count, make, draw } from './util.js'
import assert from 'node:assert/strict'
try {
  const host = await page()
  await host.click('#multi')
  await host.fill('#name', 'Host')
  await host.click('#host')
  await host.waitForSelector('#code, #toast:not([hidden])', { timeout: 23000 })
  const code = await host
    .locator('#code')
    .textContent({ timeout: 1200 })
    .catch(() => null)
  assert.ok(code, await host.textContent('#toast'))
  console.log('Host ready')
  await host.click('#dismiss')
  const guest = await page(url + '#join=' + code)
  await guest.fill('#name', 'Guest')
  await guest.click('#join')
  await host.waitForFunction(() => document.querySelector('#people').innerText.includes('2/4'), undefined, {
    timeout: 26000,
  })
  await guest.waitForSelector('#people:not([hidden])')
  console.log('Connected')
  await host.click('#create')
  await make(guest, 'Guest pattern')
  await guest.click('#place')
  await guest.waitForSelector('#studio', { state: 'hidden' })
  await host.keyboard.press('Escape')
  await count(host, 7)
  await count(guest, 7)
  console.log('Guest placed a folded cutout while host edited')
  const late = await page(url + '#join=' + code)
  await late.click('#join')
  await late.waitForSelector('#people:not([hidden])')
  await count(late, 7)
  console.log('New arrival received all seven objects')
  const fourth = await page(url + '#join=' + code)
  await fourth.click('#join')
  await fourth.waitForSelector('#people:not([hidden])')
  await count(fourth, 7)
  await host.waitForFunction(() => document.querySelector('#people').innerText.includes('4/4'))
  await fourth.mouse.click(816, 400)
  await fourth.keyboard.press('f')
  await host.mouse.click(816, 400)
  await host.waitForFunction(() => document.querySelector('#selection b').innerText === 'Pinned · Cherry die')
  console.log('Fourth player changed physics on the host')
  await fourth.keyboard.press('Delete')
  await fourth.waitForSelector('#restore:visible')
  await host.waitForSelector('#selection', { state: 'hidden' })
  await count(host, 6)
  assert.equal(await host.isVisible('#restore'), false)
  await guest.keyboard.press('Control+z')
  await guest.waitForFunction(() =>
    document.querySelector('#toast').textContent.includes('Nothing to restore'),
  )
  await fourth.keyboard.press('Control+z')
  await fourth.waitForFunction(
    () =>
      document.querySelector('#selection b').innerText === 'Pinned · Cherry die' &&
      !document.querySelector('#selection').hidden,
  )
  await count(host, 7)
  await count(late, 7)
  console.log('Undo is private to the deleting player and restores a pinned object for all')
  await fourth.close()
  await host.click('#settings')
  await host.click('#empty')
  await host.click('#confirm')
  await guest.waitForTimeout(500)
  await count(guest, 0)
  await count(late, 0)
  await guest.click('#create')
  await draw(guest, 'rect', [
    [200, 195],
    [660, 565],
  ])
  await guest.click('[data-mode=add]')
  await draw(guest, 'rect', [
    [720, 320],
    [820, 460],
  ])
  await draw(guest, 'fold', [
    [480, 130],
    [480, 630],
  ])
  await guest.click('.steps [data-cmd=folds]')
  await guest.check('[data-h=enabled]')
  await guest.check('[data-h=powered]')
  await guest.click('[data-cmd=arrange]')
  await guest.selectOption('#piece', '1')
  await guest.click('#stack')
  await guest.mouse.click(469, 422)
  await guest.waitForSelector('#unglue')
  await guest.click('#place')
  await guest.waitForSelector('#power')
  await guest.keyboard.press('f')
  await guest.waitForFunction(() => document.querySelector('#selection b').innerText.startsWith('Pinned'))
  await guest.waitForTimeout(900)
  await count(late, 1)
  // Select the base wherever it was pinned while falling.
  for (let y = 405; y >= 245; y -= 25) {
    await host.mouse.click(515, y)
    if (await host.isVisible('#power')) break
  }
  await host.waitForSelector('#power')
  await host.click('#power')
  await guest.waitForFunction(() => document.querySelector('#power').innerText === 'Start motor')
  await guest.click('#power')
  await host.waitForFunction(() => document.querySelector('#power').innerText === 'Stop motor')
  await host.keyboard.press('e')
  await host.click('.steps [data-cmd=folds]')
  assert.ok(await host.isChecked('[data-h=powered]'))
  await host.click('[data-cmd=arrange]')
  assert.equal(await host.textContent('.bondInfo'), '2 pieces · 1 bonds')
  await host.keyboard.press('Escape')
  console.log('Glued, powered assembly and control changes synced across the room')
  await guest.click('#multi')
  await guest.click('#leave')
  await count(guest, 6)
  await host.waitForFunction(() => document.querySelector('#people').innerText.includes('2/4'))
  assert.deepEqual(errors, [])
  console.log('Room reset and guest return to solo passed')
} finally {
  await browser.close()
}
