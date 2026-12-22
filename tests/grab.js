// Start with an empty table. Pin only the wall so a grab at the second
// position proves that the door actually swung across the opening.
export async function checkGrab(p) {
  const hint = (text) =>
    p.waitForFunction((s) => document.querySelector('#lookHint span').textContent === s, text)
  await p.click('#browse')
  for (const [name, x, y] of [
    ['Little cottage', 533, 267],
    ['Paper pal', 550, 401],
  ]) {
    await p.dragAndDrop('[aria-label="Place ' + name + '"]', '#world', { targetPosition: { x, y } })
    await p.waitForFunction((n) => document.querySelector('#selection b').textContent === n, name)
    if (name === 'Little cottage') {
      await p.waitForTimeout(1300)
      await p.keyboard.press('f')
      await p.waitForFunction(() => document.querySelector('#selection b').textContent.startsWith('Pinned'))
    }
  }
  await p.click('#closeShelf')
  if ((await p.getAttribute('#behaviour', 'aria-pressed')) === 'true') await p.click('#behaviour')
  await p.click('#inhabit')
  await p.waitForTimeout(1700)
  await p.mouse.move(510, 275)
  await hint('Drag to look')
  await p.mouse.move(585, 265)
  await hint('Drag to grab')
  await p.mouse.down()
  await p.mouse.move(466, 320, { steps: 10 })
  await hint('Release to let go')
  await p.waitForTimeout(700)
  await p.mouse.up()
  await p.mouse.move(510, 275)
  await hint('Drag to grab')
  await p.screenshot({ path: 'qa/pilot-open.png' })
  await p.keyboard.press('v')
  await p.waitForFunction(() => document.pointerLockElement)
  await p.mouse.move(490, 295)
  await hint('Drag to grab')
  await p.mouse.down()
  await p.mouse.move(895, 195, { steps: 12 })
  await hint('Release to let go')
  await p.waitForTimeout(750)
  await p.mouse.up()
  await hint('Mouse look')
  await p.screenshot({ path: 'qa/pilot-closed.png' })
  await p.keyboard.press('i')
  await p.waitForSelector('#pilot', { state: 'hidden' })
  console.log('Dragged a hinged panel open in third person and closed it in first person.')
}
