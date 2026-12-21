import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import fs from 'node:fs'
export const errors = []
export const url = process.env.CARDBOARD_URL || pathToFileURL('index.html').href
fs.mkdirSync('qa', { recursive: true })
export const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: [
    '--enable-unsafe-swiftshader',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
  ],
})
export async function page(address = url) {
  const p = await browser.newPage({ viewport: { width: 1100, height: 740 } })
  p.on('pageerror', (e) => {
    errors.push(e.stack)
    console.error(e.stack)
  })
  p.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 200))
  })
  p.setDefaultTimeout(14000)
  await p.goto(address, { waitUntil: 'domcontentloaded' })
  await p.waitForSelector('#loading', { state: 'hidden' })
  return p
}
export const latestDesign = (p) =>
  p.evaluate(() => JSON.parse(localStorage.getItem('cardboard.designs')).entries[0].design)
export async function count(p, n) {
  await p.click('#settings')
  const result = await p.innerText('#count')
  await p.click('#dismiss')
  assert.equal(parseInt(result), n)
}
export async function draw(p, tool, points) {
  const target = p.locator('[data-draw=' + tool + ']')
  if (!(await target.isVisible())) {
    const parent = await target.evaluate((b) => b.parentElement.id)
    await p.click('[aria-controls="' + parent + '"]')
  }
  await target.click()
  const { x, y, width: w, height: h } = await p.locator('#pattern').boundingBox()
  const z = Math.min(w / 950, h / 690)
  const move = ([u, v]) => p.mouse.move(x + w / 2 + (u - 500) * z, y + h / 2 + (v - 380) * z)
  await move(points[0])
  await p.mouse.down()
  for (const pt of points.slice(1)) await move(pt)
  await p.mouse.up()
}
export async function make(p, name) {
  await p.click('#create')
  await p.fill('#title', name)
  if ((await p.getAttribute('[data-cmd=grid]', 'aria-pressed')) === 'false') await p.click('[data-cmd=grid]')
  await draw(p, 'rect', [
    [230, 214],
    [780, 515],
  ])
  await draw(p, 'oval', [
    [282, 300],
    [408, 425],
  ])
  await draw(p, 'ink', [
    [460, 300],
    [505, 370],
    [550, 270],
  ])
  await draw(p, 'fold', [
    [600, 140],
    [600, 617],
  ])
  await p.click('.steps [data-cmd=folds]')
  await p.click('#foldDetails')
  const angle = p.locator('#angles input[type=number]').first()
  await angle.fill('72')
  await angle.press('Enter')
  assert.equal(await angle.inputValue(), '72')
}
