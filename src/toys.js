import { craft } from './examples.js'
import { newLabel } from './labels.js'
import { rect, oval } from './pattern.js'
import { primitive } from './primitives.js'

const navy = '#23253f',
  cream = '#fff5d4',
  coral = '#ef4b38',
  gold = '#ffb51c'
const jade = '#179884',
  mint = '#74eac5',
  sky = '#52bff1',
  blue = '#2656b8',
  plum = '#6d398c'

const label = (word, settings) => ({ ...newLabel(word, 0), ...settings })
function solid(name, scale, stand, kind, dimensions) {
  const { paper, folds, base, facets } = primitive(kind, dimensions)
  const kit = craft(name, scale, stand, paper[0][0])
  Object.assign(kit.d, { folds, base })
  return { ...kit, facets }
}
const disk = (x, y, r, n = 24) => oval(x, y, r, r, n)
const star = (x, y, r, n = 5, ratio = 0.48) =>
  Array.from({ length: n * 2 }, (_, i) => {
    const a = (i * Math.PI) / n,
      size = i % 2 ? r * ratio : r
    return [x + Math.sin(a) * size, y - Math.cos(a) * size]
  })

// Coordinates on both sides of the centre line, or turned around the hub.
const side = (s) => (x, y) => [500 + s * x, y]
const turn = (a) => (x, y) => [500 + x * Math.cos(a) - y * Math.sin(a), 380 + x * Math.sin(a) + y * Math.cos(a)]
function rings(fill, x, y, radius, ...colors) {
  colors.forEach((color, i) => fill(color, disk(x, y, radius * (1 - i / colors.length))))
}

function moth() {
  const { d, add, fill, pen, fold } = craft('Luna moth', 0.34, false, oval(500, 374, 43, 184, 28))
  add(oval(500, 222, 61, 47, 20))
  d.base = [500, 360]
  fill(navy, rect(170, 100, 660, 550))
  for (const s of [-1, 1]) {
    const p = side(s)
    const feeler = [p(14, 190), p(48, 132), p(95, 112), p(60, 148), p(26, 200)]
    add(feeler)
    fill(gold, feeler)
    const wing = [
      p(0, 310),
      p(170, 195),
      p(315, 158),
      p(287, 279),
      p(246, 351),
      p(190, 380),
      p(220, 446),
      p(197, 495),
      p(166, 510),
      p(133, 633),
      p(95, 560),
      p(92, 498),
      p(0, 398),
    ]
    add(wing)
    const inside = [p(40, 302), p(174, 213), p(295, 180), p(268, 279), p(237, 335), p(180, 366), p(40, 362)]
    fill(mint, inside)
    fill(jade, [
      p(40, 374),
      p(172, 383),
      p(203, 444),
      p(184, 480),
      p(151, 494),
      p(129, 591),
      p(111, 556),
      p(110, 486),
      p(40, 431),
    ])
    pen(jade, 9, p(44, 348), p(176, 266), p(268, 206))
    pen(cream, 10, p(86, 283), p(168, 234), p(220, 216))
    rings(fill, ...p(195, 295), 41, navy, gold, plum)
    rings(fill, ...p(148, 432), 28, mint, navy, gold)
    for (const x of [70, 112, 154]) fill(cream, disk(...p(x, 329), 6, 10))
    fill(cream, oval(...p(25, 215), 15, 21, 16))
    fill(navy, disk(...p(26, 207), 9, 12))
    fold(p(40, 273), p(40, 452), 9)
    Object.assign(d.folds.at(-1), { group: 'Wings', hinge: { powered: true, min: -15, max: 72 } })
  }
  for (const y of [285, 326, 367, 408, 449]) pen(gold, 15, [481, y], [500, y + 8], [519, y])
  d.labels = [
    label('creature', { anchor: [500, 236], point: [0, 0.14, -0.4], speed: 3.8, nature: 'follow' }),
    label('flying', { lift: 4 }),
  ]
  d.clips = [
    {
      name: 'Flutter',
      state: 'idle',
      loop: true,
      duration: 0.7,
      frames: [
        [10, 10],
        [48, 48],
      ],
      ease: 'smooth',
    },
    {
      name: 'Wingbeat',
      state: 'fly',
      loop: true,
      duration: 0.34,
      frames: [
        [-12, -12],
        [66, 66],
      ],
      ease: 'smooth',
    },
  ]
  return d
}

function springPad() {
  const { d, fill, pen } = craft('Jump pad', 0.61, false, disk(500, 380, 225, 8))
  fill(navy, disk(500, 380, 226, 8))
  for (let i = 0; i < 16; i++) {
    const p = turn((i * Math.PI) / 8)
    fill(i % 2 ? coral : gold, [p(-29, -203), p(29, -203), p(20, -165), p(-20, -165)])
  }
  fill('#26636b', disk(500, 380, 153))
  fill(mint, disk(500, 380, 143))
  for (const y of [283, 365, 447]) {
    const chevron = [
      [423, y + 42],
      [500, y],
      [577, y + 42],
    ]
    pen(navy, 53, ...chevron)
    pen(y === 283 ? cream : gold, 32, ...chevron)
  }
  d.labels = [label('spring', { power: 8 })]
  return d
}

function magnet() {
  const arc = (r) => disk(500, 430, r, 32).slice(0, 17)
  const shape = [[700, 167], ...arc(200), [300, 167], [411, 167], ...arc(89).reverse(), [589, 167]]
  const { d, fill, pen } = craft('Horseshoe magnet', 0.41, false, shape)
  fill(coral, rect(299, 160, 402, 480))
  fill(blue, rect(500, 160, 201, 480))
  pen('#9f3348', 10, [405, 295], ...arc(95).reverse())
  pen(cream, 10, [322, 290], ...arc(178).slice(9).reverse())
  for (const x of [300, 589]) {
    fill('#adbacc', rect(x, 167, 111, 84))
    fill(cream, rect(x, 167, 111, 55))
    fill(navy, rect(x, 251, 111, 11))
    pen(cream, 16, [x + 30, 353], [x + 80, 353])
  }
  pen(cream, 16, [355, 328], [355, 378])
  fill(navy, disk(500, 575, 56))
  fill(gold, [
    [505, 529],
    [467, 581],
    [497, 578],
    [491, 621],
    [534, 563],
    [506, 567],
  ])
  d.labels = [label('magnet', { power: 9, range: 4 }), label('holdable', { point: [0, 0, 0.48] })]
  return d
}

function pinwheel() {
  const { d, add, fill, fold } = craft('Pinwheel', 0.49, false, rect(455, 335, 90, 90))
  d.base = [500, 380]
  for (const [i, c] of [coral, gold, jade, blue].entries()) {
    const p = turn((i * Math.PI) / 2)
    const blade = [p(-44, -42), p(-44, -226), p(122, -226), p(44, -145), p(44, -42)]
    add(blade)
    fill(c, blade)
    fill(cream, [p(-36, -214), p(99, -214), p(37, -150)])
    fill(navy, [p(-44, -226), p(44, -146), p(44, -126)])
    fold(p(-44, -115), p(44, -115), 24)
  }
  rings(fill, 500, 380, 56, navy, cream, gold, coral)
  d.labels = [label('spinner', { speed: 160 })]
  return d
}

function lantern() {
  const { d, fill, pen } = solid('Firefly lantern', 0.48, false, 'Cylinder', {
    size: 180,
    height: 235,
    sides: 6,
  })
  fill(gold, rect(220, 100, 560, 560))
  for (const y of [100, 465]) fill(navy, rect(220, y, 560, 195))
  for (const y of [270, 480]) fill(coral, rect(220, y, 560, 8))
  for (let x = 230; x < 770; x += 90) {
    fill(navy, rect(x - 6, 279, 12, 191))
    fill(cream, [
      [x + 16, 432],
      [x + 16, 328],
      [x + 45, 301],
      [x + 74, 328],
      [x + 74, 432],
      [x + 45, 459],
    ])
    fill('#ff7618', star(x + 45, 380, 28, 4))
    pen(gold, 5, [x, 300], [x, 455])
  }
  for (const y of [185, 575]) {
    rings(fill, 545, y, 69, plum, coral)
    fill(gold, star(545, y, 38))
  }
  d.labels = [label('glowing', { brightness: 1 }), label('holdable')]
  return d
}

function portal(sun) {
  const name = sun ? 'Sun portal' : 'Moon portal'
  const { d, fill, pen } = craft(name, 0.57, false, disk(500, 380, 215, 32))
  const light = sun ? gold : mint,
    accent = sun ? coral : sky
  fill(light, disk(500, 380, 215, 32))
  fill(navy, disk(500, 380, 205, 32))
  for (let i = 0; i < 12; i++) {
    const p = turn((i * Math.PI) / 6)
    pen(accent, 14, p(-25, -175), p(0, -178), p(25, -175))
    pen(cream, 7, p(-13, -189), p(0, -173), p(-8, -161))
    fill(light, disk(...p(49, -182), 7, 10))
  }
  fill(sky, disk(500, 380, 149, 32))
  fill(blue, disk(500, 380, 138, 32))
  for (let i = 0; i < 6; i++) {
    const p = turn((i * Math.PI) / 3)
    pen(navy, 13, p(0, -128), p(50, -112), p(78, -83), p(85, -36))
    fill(cream, star(...p(8, -111), 16, 4))
  }
  if (sun) {
    fill(accent, star(500, 380, 98, 12, 0.66))
    rings(fill, 500, 380, 57, light, cream)
  } else {
    fill(light, disk(498, 380, 72))
    fill(blue, disk(532, 357, 59))
    fill(cream, star(540, 354, 33, 4))
  }
  d.labels = [label('portal', { match: 'blue' })]
  return d
}

function mallet() {
  const { d, fill, pen } = craft('Carnival mallet', 0.32, true, [
    [299, 176],
    [361, 176],
    [378, 192],
    [622, 192],
    [639, 176],
    [701, 176],
    [701, 337],
    [639, 337],
    [622, 321],
    [521, 321],
    [528, 620],
    [472, 620],
    [479, 321],
    [378, 321],
    [361, 337],
    [299, 337],
  ])
  fill(navy, rect(280, 156, 440, 490))
  fill(coral, rect(381, 196, 238, 120))
  fill('#ff8d40', rect(381, 208, 238, 19))
  fill(gold, rect(488, 321, 24, 290))
  for (const x of [308, 641]) {
    fill(blue, rect(x, 184, 51, 146))
    fill(sky, rect(x, 196, 51, 25))
    fill(gold, rect(x + (x === 308 ? 54 : -15), 187, 12, 139))
  }
  rings(fill, 500, 256, 70, navy, gold)
  fill(cream, star(500, 256, 44))
  for (let y = 470; y <= 604; y += 20) pen(plum, 12, [479, y], [521, y - 10])
  d.labels = [
    label('holdable', { anchor: [500, 536], point: [0, -0.3, 0] }),
    label('swingable'),
    label('heavy', { mass: 2 }),
  ]
  return d
}

function starPopper() {
  const bolt = craft('Comet', 0.3, true, star(500, 380, 46))
  bolt.fill(gold, disk(500, 380, 50))
  bolt.fill(cream, star(500, 380, 27))
  bolt.d.labels = [label('projectile'), label('glowing', { brightness: 1 })]
  const { d, add, fill, pen } = craft('Star popper', 0.33, true, rect(320, 281, 340, 110))
  add([
    [350, 367],
    [455, 367],
    [414, 528],
    [323, 528],
  ])
  add(rect(644, 258, 44, 156))
  add(disk(375, 335, 81))
  fill(navy, rect(270, 240, 430, 300))
  fill(plum, [
    [357, 368],
    [445, 368],
    [407, 518],
    [336, 518],
  ])
  for (let y = 434; y < 512; y += 20) pen(mint, 7, [358 - (y - 434) / 4, y], [415 - (y - 434) / 4, y])
  fill(sky, rect(418, 292, 223, 87))
  fill(cream, rect(418, 301, 223, 13))
  fill(blue, rect(418, 354, 223, 25))
  for (const x of [476, 525, 574]) pen(navy, 13, [x, 312], [x + 20, 335], [x, 358])
  fill(coral, rect(652, 267, 28, 138))
  rings(fill, 375, 335, 70, coral, plum)
  fill(gold, star(375, 335, 55))
  fill(cream, star(375, 335, 30))
  d.labels = [
    label('holdable', { anchor: [378, 465], point: [-0.25, -0.17, 0], yaw: -90 }),
    label('launcher', {
      anchor: [670, 335],
      point: [0.57, 0.13, 0],
      yaw: -90,
      speed: 11,
      cooldown: 0.35,
      ammo: bolt.d,
    }),
  ]
  return d
}

function dart() {
  const shape = [
    [500, 241],
    [534, 320],
    [514, 312],
    [514, 401],
    [551, 453],
    [551, 519],
    [500, 489],
    [449, 519],
    [449, 453],
    [486, 401],
    [486, 312],
    [466, 320],
  ]
  const { d, fill, pen, fold } = craft('Comet dart', 0.3, false, shape)
  fill(coral, shape)
  fill(navy, rect(460, 240, 80, 82))
  fill(sky, [
    [500, 260],
    [500, 300],
    [480, 307],
  ])
  fill(cream, rect(486, 350, 28, 37))
  for (const s of [-1, 1]) {
    const p = side(s)
    pen(gold, 13, p(10, 444), p(41, 479))
    fold(p(14, 401), p(14, 515), 43)
  }
  d.base = [500, 352]
  d.labels = [
    label('throwable', { match: 'darts' }),
    label('holdable'),
    label('projectile'),
    label('trail', { duration: 0.7 }),
  ]
  return d
}

function dartboard() {
  const { d, add, hole, fill, pen, fold } = craft('Dartboard', 0.52, true, disk(500, 314, 208, 32))
  add(rect(456, 450, 88, 190))
  add(rect(305, 578, 390, 132))
  d.base = [500, 314]
  // Opposing feet keep the target standing when it drops onto the mat.
  for (const x of [405, 589]) hole(rect(x, 608, 6, 108))
  fold([305, 610], [405, 610], 90)
  fold([411, 610], [589, 610], -90)
  fold([595, 610], [695, 610], 90)
  fill(navy, rect(282, 97, 436, 625))
  fill(jade, rect(310, 616, 380, 88))
  pen(mint, 10, [329, 680], [671, 680])
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8
    const p = turn(a)
    const wedge = (r) =>
      [p(0, -r), p(r * Math.sin(Math.PI / 8), -r * Math.cos(Math.PI / 8))].map(([x, y]) => [x, y - 66])
    for (const [r, color] of [
      [175, i % 2 ? cream : navy],
      [145, i % 2 ? coral : jade],
      [128, i % 2 ? cream : navy],
      [85, i % 2 ? coral : jade],
      [68, i % 2 ? cream : navy],
    ])
      fill(color, [[500, 314], ...wedge(r)])
    fill(cream, disk(500 + Math.sin(a) * 189, 314 - Math.cos(a) * 189, 5, 8))
  }
  rings(fill, 500, 314, 35, jade, coral)
  d.labels = [label('target', { match: 'darts', anchor: [500, 314], point: [0, 0.17, 0] })]
  return d
}

function racer() {
  // The roof is the base. Fold both doors down with their tyre silhouettes.
  const { d, add, fill, pen, fold } = craft('Redline racer', 0.44, false, rect(386, 165, 228, 440))
  d.base = [500, 380]
  fill(coral, rect(228, 160, 544, 450))
  for (const y of [165, 605]) {
    add(rect(392, y, 216, y === 165 ? -74 : 74))
    fold([392, y], [608, y], -90)
    fill(coral, rect(392, y, 216, y === 165 ? -74 : 74))
    fill(navy, rect(404, y === 165 ? 103 : 645, 192, 22))
    for (const x of [405, 553]) fill(y === 165 ? gold : cream, rect(x, y === 165 ? 133 : 619, 42, 18))
  }
  for (const s of [-1, 1]) {
    const p = side(s)
    add([p(114, 165), p(196, 175), p(226, 255), p(226, 552), p(191, 605), p(114, 605)])
    fold(p(114, 165), p(114, 605), -90)
    for (const y of [255, 524]) {
      add(disk(...p(210, y), 57))
      rings(fill, ...p(210, y), 57, navy, navy, cream, blue, gold)
      fill(cream, rect(p(80, 0)[0] - 19, y === 255 ? 177 : 578, 38, 14))
    }
    pen(gold, 8, p(158, 331), p(192, 365), p(158, 399), p(192, 433))
    pen(cream, 14, p(33, 170), p(33, 599))
  }
  fill(navy, [
    [404, 270],
    [596, 270],
    [574, 357],
    [426, 357],
  ])
  fill(blue, [
    [417, 279],
    [582, 279],
    [565, 346],
    [435, 346],
  ])
  fill(sky, [
    [426, 279],
    [513, 279],
    [448, 346],
    [435, 346],
  ])
  fill(navy, [
    [427, 490],
    [573, 490],
    [591, 541],
    [409, 541],
  ])
  pen(sky, 8, [448, 504], [554, 504])
  fill(cream, disk(500, 421, 59))
  pen(navy, 16, [479, 398], [522, 398], [493, 452])
  d.labels = [
    label('creature', { speed: 6, anchor: [500, 337], point: [0, 0.35, -0.22], behaviour: 'off' }),
    label('drivable'),
    label('trail'),
  ]
  return d
}

function boomerang() {
  const shape = [
    [238, 511],
    [312, 353],
    [446, 208],
    [478, 190],
    [522, 190],
    [554, 208],
    [688, 353],
    [762, 511],
    [745, 539],
    [708, 536],
    [584, 406],
    [500, 331],
    [416, 406],
    [292, 536],
    [255, 539],
  ]
  const { d, fill, pen } = craft('Sunset boomerang', 0.31, false, shape)
  fill('#ff7842', shape)
  for (const s of [-1, 1]) {
    const p = side(s)
    fill(gold, [p(0, 190), p(54, 208), p(188, 353), p(262, 511), p(0, 265)])
    fill(blue, [p(161, 448), p(226, 396), p(275, 541), p(207, 565)])
    pen(cream, 15, p(136, 405), p(191, 344))
    pen(navy, 15, p(154, 425), p(203, 375))
    for (const x of [65, 94, 123]) fill(navy, disk(...p(x, x + 245), 8, 12))
  }
  rings(fill, 500, 258, 55, navy, cream, coral)
  d.labels = [
    label('throwable'),
    label('returning'),
    label('holdable', { anchor: [500, 254], point: [0, 0, -0.22] }),
    label('trail'),
  ]
  return d
}

function cracker() {
  const { d, add, fill, pen } = craft('Party cracker', 0.31, true, [
    [350, 296],
    [391, 341],
    [391, 304],
    [609, 304],
    [609, 341],
    [650, 296],
    [650, 464],
    [609, 419],
    [609, 456],
    [391, 456],
    [391, 419],
    [350, 464],
  ])
  add(rect(344, 289, 10, 182))
  add(rect(646, 289, 10, 182))
  fill(coral, rect(338, 287, 316, 189))
  for (const x of [395, 586]) fill(gold, rect(x, 304, 19, 152))
  fill(plum, rect(414, 304, 172, 152))
  fill(gold, star(500, 380, 77, 10, 0.69))
  fill(cream, star(500, 380, 51))
  for (const s of [-1, 1]) {
    const p = side(s)
    for (const y of [335, 380, 425]) pen(cream, 7, p(124, 380), p(147, y))
  }
  d.labels = [label('throwable'), label('explosive'), label('projectile')]
  return d
}

function beachBall() {
  const { d, fill, facets } = solid('Beach ball', 0.46, true, 'Sphere', { size: 190, sides: 8 })
  fill(cream, rect(175, 185, 650, 390))
  for (const { i, flap, center } of facets) {
    if (i % 2) continue
    const half = (flap.at(-1)[0] - flap[0][0]) / 2
    fill([coral, gold, jade, blue][i / 2], [[center[0] - half, 380], ...flap, [center[0] + half, 380]])
  }
  d.labels = [label('ball'), label('bouncy'), label('lightweight'), label('holdable')]
  return d
}

function fan() {
  const { d, hole, fill, pen } = craft('Wind turbine', 0.47, false, disk(500, 380, 233, 36))
  fill(jade, disk(500, 380, 233, 36))
  fill(cream, disk(500, 380, 209))
  fill(navy, disk(500, 380, 197))
  for (let i = 0; i < 6; i++) {
    const p = turn((i * Math.PI) / 3)
    fill(sky, [
      p(-20, -36),
      p(-55, -118),
      p(-50, -165),
      p(-21, -183),
      p(40, -175),
      p(68, -140),
      p(40, -80),
      p(15, -32),
    ])
    fill(mint, [p(-20, -36), p(-55, -118), p(-50, -165), p(-26, -136), p(-5, -39)])
    pen(cream, 8, p(-37, -130), p(-21, -158), p(20, -157))
    hole([p(-10, -109), p(2, -136), p(35, -113), p(4, -64)])
  }
  rings(fill, 500, 380, 57, navy, cream, gold)
  d.labels = [label('wind')]
  return d
}

function saucer() {
  const { d, add, fill, pen, fold } = craft('Repulsor UFO', 0.5, true, oval(500, 399, 237, 90, 32))
  add(oval(500, 360, 132, 148, 28))
  d.base = [500, 338]
  fold([248, 417], [752, 417], 65)
  fill(plum, rect(255, 200, 490, 320))
  fill(navy, oval(500, 365, 140, 156))
  fill(sky, oval(500, 363, 126, 140))
  fill(mint, oval(500, 343, 68, 72))
  for (const x of [472, 528]) fill(navy, oval(x, 328, 12, 20, 12))
  pen(cream, 14, [408, 318], [424, 285], [450, 259])
  fill(navy, oval(500, 428, 251, 71, 32))
  fill(blue, oval(500, 437, 248, 66, 32))
  for (let i = -3; i <= 3; i++) rings(fill, 500 + i * 63, 413 + 2 * i * i, 21, navy, gold)
  pen(mint, 12, [413, 465], [500, 482], [587, 465])
  d.labels = [label('repulsor'), label('floating')]
  return d
}

function puck() {
  const { d, fill, pen } = solid('Ice puck', 0.37, false, 'Cylinder', { size: 160, height: 47, sides: 12 })
  fill(navy, rect(200, 180, 600, 400))
  fill(sky, rect(200, 370, 600, 20))
  for (const y of [279, 481]) {
    rings(fill, 521, y, 66, blue, navy)
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI) / 3
      const dx = 49 * Math.cos(a),
        dy = 49 * Math.sin(a)
      pen(cream, 11, [521 - dx, y - dy], [521 + dx, y + dy])
    }
    fill(mint, disk(521, y, 22))
  }
  d.labels = [label('slippery'), label('throwable', { match: 'soccer' })]
  return d
}

function handbell() {
  const rim = [
    [500, 225],
    [570, 245],
    [621, 298],
    [645, 438],
    [684, 494],
    [714, 514],
    [714, 558],
    [500, 558],
  ]
  const { d, add, fill, pen } = craft('Golden handbell', 0.31, true, [
    ...rim,
    ...rim
      .slice(1, -1)
      .reverse()
      .map(([x, y]) => [1000 - x, y]),
  ])
  add(rect(472, 117, 56, 150))
  add(disk(500, 119, 44))
  add(disk(500, 553, 54))
  fill(navy, rect(276, 71, 448, 541))
  fill('#a74a34', rect(480, 116, 40, 145))
  pen('#ef9050', 8, [491, 151], [491, 209])
  rings(fill, 500, 119, 35, gold, coral)
  fill(gold, rect(427, 222, 146, 27))
  fill('#ce6621', [
    [435, 253],
    [565, 253],
    [612, 306],
    [636, 445],
    [678, 502],
    [322, 502],
    [364, 445],
    [388, 306],
  ])
  fill(gold, [
    [435, 253],
    [544, 253],
    [580, 308],
    [595, 444],
    [635, 502],
    [322, 502],
    [364, 445],
    [388, 306],
  ])
  pen(cream, 19, [438, 283], [414, 320], [399, 413])
  fill(navy, rect(342, 439, 316, 32))
  for (let x = 375; x <= 625; x += 25) fill(coral, star(x, 455, 14, 4, 0.62))
  rings(fill, 500, 554, 44, coral, gold)
  fill(navy, rect(286, 496, 428, 62))
  fill(gold, rect(294, 509, 412, 37))
  fill(cream, rect(314, 514, 122, 11))
  fill(cream, star(542, 347, 49, 4))
  fill(cream, star(502, 391, 19, 4))
  d.labels = [
    label('musical', { pitch: 60, voice: 'bell' }),
    label('holdable', { anchor: [500, 185], point: [0, 0.33, 0] }),
  ]
  return d
}

function guitar() {
  const { d, add, fill, pen } = craft('Sunburst guitar', 0.33, true, oval(500, 562, 145, 114, 32))
  add(oval(500, 416, 112, 87, 28))
  add(rect(419, 425, 162, 95))
  add(rect(469, 102, 62, 284))
  add(rect(456, 54, 88, 114))
  fill(navy, rect(340, 44, 320, 650))
  for (const [c, pad] of [
    [coral, 12],
    ['#ff842f', 28],
    [gold, 46],
  ]) {
    fill(c, oval(500, 562, 145 - pad, 114 - pad))
    fill(c, oval(500, 416, 112 - pad, 87 - pad))
    fill(c, rect(419 + pad, 410, 162 - 2 * pad, 140))
  }
  for (const s of [-1, 1]) {
    const p = side(s)
    for (const y of [74, 109, 144]) {
      add(disk(...p(50, y), 14, 10))
      fill(gold, disk(...p(50, y), 14, 10))
      fill(cream, disk(...p(26, y), 8, 10))
    }
  }
  fill(cream, star(500, 107, 22, 4))
  pen(cream, 9, [397, 533], [387, 566], [396, 599], [421, 622])
  fill('#653544', rect(476, 178, 48, 221))
  for (let y = 185; y < 390; y += 18) fill(cream, rect(470, y, 60, 4))
  for (const y of [211, 265, 319]) fill(mint, disk(500, y, 6, 10))
  rings(fill, 500, 459, 73, navy, mint, cream, navy, '#442942', navy)
  fill(navy, rect(436, 560, 128, 33))
  for (const x of [475, 485, 495, 505, 515, 525]) {
    pen(cream, 3, [x, 166], [x, 573])
    fill(gold, disk(x, 580, 4, 10))
  }
  fill(cream, star(570, 531, 24, 4))
  fill(cream, star(582, 558, 11, 4))
  d.labels = [
    label('musical', { pitch: 64, voice: 'guitar' }),
    label('holdable', { anchor: [500, 306], point: [0, 0.13, 0] }),
  ]
  return d
}

function drum() {
  const { d, fill, pen } = solid('Parade drum', 0.52, false, 'Cylinder', { size: 260, sides: 10, height: 164 })
  fill(navy, rect(90, 43, 820, 680))
  fill(coral, rect(90, 306, 820, 148))
  for (const y of [318, 435]) fill(gold, rect(90, y, 820, 8))
  for (let i = 0; i < 10; i++) {
    const x = 500 + (i - 5) * 260 * Math.sin(Math.PI / 10)
    fill(blue, [
      [x, 330],
      [x + 80, 330],
      [x + 40, 430],
    ])
    pen(cream, 6, [x, 330], [x + 40, 430], [x + 80, 330])
    fill(cream, star(x + 40, 357, 15))
    for (const [u, y] of [
      [x, 330],
      [x + 40, 430],
    ])
      rings(fill, u, y, 9, navy, gold)
  }
  for (const y of [174, 586]) {
    fill(gold, disk(540, y, 116))
    fill(cream, disk(540, y, 106))
    rings(fill, 540, y, 68, coral, gold)
    fill(cream, star(540, y, 51))
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5
      fill(navy, disk(540 + Math.cos(a) * 88, y + Math.sin(a) * 88, 6, 8))
    }
  }
  d.labels = [label('musical', { pitch: 67, voice: 'drum' })]
  return d
}

function piano() {
  const { d, fill, pen } = solid('Pocket piano', 0.72, false, 'Box', { size: 260, depth: 144, height: 65 })
  fill(plum, rect(90, 198, 820, 364))
  for (const y of [356, 401]) pen(mint, 6, [95, y], [904, y])
  for (const y of [204, 413]) {
    fill(navy, rect(102, y + 6, 248, 132))
    for (let i = 0; i < 10; i++) {
      const x = 111 + i * 23
      fill(cream, rect(x, y + 44, 21, 88))
      fill([coral, gold, mint, sky, plum][i % 5], rect(x, y + 118, 21, 14))
      if (![0, 3, 7].includes(i)) fill(navy, rect(x - 8, y + 44, 15, 50))
    }
    for (const x of [124, 328]) rings(fill, x, y + 25, 13, blue, sky)
    for (let i = 0; i < 6; i++) fill([coral, gold, mint][i % 3], rect(155 + 14 * i, y + 19, 10, 12))
    for (let i = 0; i < 4; i++) pen(cream, 4, [259 + i * 10, y + 18], [259 + i * 10, y + 31])
  }
  d.labels = [label('musical', { pitch: 72, voice: 'piano' })]
  return d
}

export function toys() {
  return [
    moth(),
    racer(),
    springPad(),
    magnet(),
    boomerang(),
    starPopper(),
    cracker(),
    portal(true),
    portal(false),
    lantern(),
    pinwheel(),
    fan(),
    saucer(),
    dart(),
    dartboard(),
    mallet(),
    beachBall(),
    puck(),
    handbell(),
    guitar(),
    drum(),
    piano(),
  ]
}
