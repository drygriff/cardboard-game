import { sheet, cut, rect } from '../src/pattern.js'

export function launcherSheet() {
  const d = sheet()
  const barrel = cut(d.paper, rect(220, 260, 340, 60), 'keep')
  const gun = cut(barrel, rect(220, 300, 60, 140), 'add')
  return {
    ...d,
    name: 'Two pieces',
    stand: true,
    paper: cut(gun, rect(620, 275, 75, 30), 'add'),
    ink: [
      { p: [[230, 280]], w: 10, c: '#222222' },
      { p: [[650, 290]], w: 10, c: '#2277ff' },
    ],
  }
}
