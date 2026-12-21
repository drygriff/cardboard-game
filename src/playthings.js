import { Matrix4 } from 'three'
import clip from 'polygon-clipping'
import { sheet, rect, oval, compile, inside } from './pattern.js'
import { attach } from './assembly.js'
import { primitive } from './primitives.js'
import { describe } from './describe.js'

function design(name, scale, stand, shape) {
  const d = { ...sheet(), name, scale, stand, paper: clip.union([shape]) }
  const paint = (c, p, w = 0) => d.ink.push({ c, p, w })
  const fold = (a, b, angle, group) => d.folds.push({ a, b, angle, group })
  return { d, paint, fold }
}
const dark = '#29354c',
  gold = '#efad38',
  white = '#fff7e4',
  blue = '#175384',
  red = '#df4926'

export function sword() {
  const shape = [
    [500, 108],
    [538, 179],
    [530, 470],
    [587, 452],
    [602, 465],
    [592, 491],
    [522, 509],
    [516, 606],
    [536, 621],
    [526, 653],
    [474, 653],
    [464, 621],
    [484, 606],
    [478, 509],
    [408, 491],
    [398, 465],
    [413, 452],
    [470, 470],
    [462, 179],
  ]
  const { d, paint } = design('Sword', 0.3, true, shape)
  paint(dark, shape)
  paint('#e9f5f8', [
    [500, 120],
    [532, 182],
    [524, 482],
    [476, 482],
    [468, 182],
  ])
  paint('#8197b2', [
    [500, 120],
    [532, 182],
    [524, 482],
    [500, 482],
  ])
  paint('#b5d5e1', [
    [500, 165],
    [515, 198],
    [511, 476],
    [490, 476],
    [485, 198],
  ])
  paint('#587494', [
    [500, 190],
    [503, 213],
    [503, 461],
    [497, 461],
    [497, 213],
  ])
  paint('#793833', rect(486, 501, 28, 112))
  for (let y = 520; y < 603; y += 17)
    paint(
      '#ce7945',
      [
        [487, y],
        [513, y - 12],
      ],
      7,
    )
  paint(gold, [
    [405, 468],
    [414, 459],
    [500, 484],
    [586, 459],
    [595, 468],
    [587, 485],
    [500, 510],
    [413, 485],
  ])
  paint(
    '#ffe08a',
    [
      [415, 465],
      [500, 489],
      [585, 465],
    ],
    5,
  )
  paint(gold, [
    [472, 625],
    [500, 605],
    [528, 625],
    [519, 647],
    [481, 647],
  ])
  for (const [y, r] of [
    [486, 33],
    [628, 15],
  ]) {
    for (const [size, c] of [
      [r, dark],
      [r - 5, gold],
      [r - 10, '#1ba7b5'],
    ])
      paint(c, [
        [500, y - size],
        [500 + size, y],
        [500, y + size],
        [500 - size, y],
      ])
  }
  const item = describe(d, 'sword')
  const grip = item.labels.find((t) => t.word === 'holdable')
  grip.anchor = [500, 557]
  grip.point = [0, (380.5 - 557) * compile(item).scale, 0]
  grip.generated = false
  return item
}

export function basketball(soccer = false) {
  const { paper, folds, base, facets } = primitive('Sphere', { size: 120, sides: 8 })
  const d = {
    ...sheet(),
    name: soccer ? 'Soccer ball' : 'Basketball',
    scale: 0.36,
    stand: true,
    paper,
    folds,
    base,
  }
  const paint = (c, p, w = 0) => d.ink.push({ c, p, w })
  paint(soccer ? white : '#f17c1b', rect(288, 258, 424, 244))
  const ink = '#431f20'
  for (const { i, s, flap, center } of facets) {
    const tip = flap[2]
    if (soccer) {
      if (i % 2 === 0) paint(dark, [flap[1], tip, flap[3], [center[0], flap[0][1]]])
      else if (s > 0) paint(dark, oval(...center, 20, 18, 5))
    } else {
      paint(s < 0 ? '#ff8b23' : '#df6015', flap)
      if (i === 0 || i === 4) paint(ink, [center, tip], 4)
      if (i % 4 === 2) paint(ink, [center, [center[0], flap[0][1]], flap[1], tip], 3.4)
    }
  }
  if (!soccer)
    paint(
      ink,
      [
        [320, 380],
        [680, 380],
      ],
      4.5,
    )
  return describe(d, soccer ? 'soccer ball' : 'basketball')
}

export function soccerGoal() {
  const { d, paint, fold } = design('Soccer goal', 0.58, true, rect(100, 215, 800, 280))
  d.paper = clip.union(d.paper, [rect(250, 495, 500, 150)])
  d.paper = clip.difference(d.paper, [rect(274, 239, 452, 236)])
  d.base = [500, 226]
  for (const x of [250, 750]) fold([x, 215], [x, 495], 90, 'Sides')
  fold([250, 495], [750, 495], 90, 'Foot')
  paint('#168371', rect(250, 495, 500, 150))
  paint(white, rect(250, 215, 500, 280))
  paint(white, rect(250, 611, 500, 8))
  for (let x = 276; x < 735; x += 68) paint(red, rect(x, 215, 34, 24))
  for (const x of [250, 726]) for (let y = 242; y < 480; y += 64) paint(red, rect(x, y, 24, 32))
  for (const x of [100, 750]) {
    paint(blue, rect(x, 215, 150, 280))
    for (let i = 0; i < 5; i++) paint('#8ed4d8', rect(x + 10 + i * 30, 215, 3, 280))
    for (let i = 0; i < 9; i++) paint('#8ed4d8', rect(x, 230 + i * 30, 150, 3))
  }
  return describe(d, 'soccer goal')
}

export function hoop() {
  const { d, paint, fold } = design('Basketball hoop', 0.55, true, rect(130, 46, 358, 188))
  const ringX = 770,
    rimY = 292
  const ring = clip.difference(clip.union([oval(ringX, rimY, 112, 112, 32)], [rect(732, 129, 76, 94)]), [
    oval(ringX, rimY, 93, 93, 32),
  ])
  d.paper = clip.union(d.paper, [rect(283, 210, 52, 354)], [rect(160, 552, 298, 202)], ring)
  d.base = [309, 118]
  fold([150, 560], [467, 560], 90, 'Stand')
  fold([720, 167], [820, 167], 90, 'Rim')
  paint(blue, rect(279, 206, 60, 360))
  paint('#53a7be', rect(291, 221, 9, 347))
  paint(dark, rect(154, 560, 310, 200))
  paint(blue, rect(169, 569, 280, 176))
  for (const x of [191, 427]) paint('#61c9ce', rect(x, 580, 7, 152))
  paint(blue, rect(130, 46, 358, 188))
  paint(white, rect(139, 55, 340, 170))
  paint(red, rect(222, 73, 174, 113))
  paint(white, rect(231, 82, 156, 95))
  paint(dark, rect(259, 157, 100, 37))
  paint(red, rect(640, 110, 260, 310))
  paint('#ff9950', oval(ringX, rimY, 102, 102, 32).concat([[ringX + 102, rimY]]), 4)
  // Glue the folded tab to the backboard. Keep the opening as a real
  // cutout so an unassisted throw can pass through as well.
  d.layout = [null, { base: [770, 148], pose: [0, 0, 0, 0, 0, 0, 1] }]
  const m = compile(d)
  const board = m.panels.find((p) => inside(p.poly, [309, 130]))
  const tab = m.panels.find((p) => inside(p.poly, [770, 148]))
  const align = new Matrix4().makeTranslation(309 - ringX, 0, m.thickness / m.scale)
  const glued = attach(d, { ...tab, m: align.multiply(tab.m) }, board)
  return describe(glued, 'basketball hoop')
}
