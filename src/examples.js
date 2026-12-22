import { sheet, rect, oval, cut, sheetThickness, W, H } from './pattern.js'
import clip from 'polygon-clipping'

const ivory = '#fff2d2',
  coral = '#e45537',
  umber = '#653821',
  blue = '#3893ca'
export function craft(name, scale, stand, outline) {
  const d = { ...sheet(), name, scale, stand, paper: clip.union([outline]) }
  return {
    d,
    add: (p) => (d.paper = cut(d.paper, p, 'add')),
    hole: (p) => (d.paper = cut(d.paper, p)),
    fill: (c, p) => d.ink.push({ c, w: 0, p }),
    pen: (c, w, ...p) => d.ink.push({ c, w, p }),
    fold: (a, b, angle) => d.folds.push({ a, b, angle }),
  }
}
// Bake a template's size into its cut pattern before adding layouts or labels.
// Keep the same stock so the folded surfaces and colliders stay in place.
export function atFullSize(d) {
  const point = ([x, y]) => [W / 2 + (x - W / 2) * d.scale, H / 2 + (y - H / 2) * d.scale]
  return {
    ...d,
    scale: 1,
    baseThickness: sheetThickness(d),
    ...(d.base && { base: point(d.base) }),
    paper: d.paper.map((poly) => poly.map((ring) => ring.map(point))),
    folds: d.folds.map((f) => ({ ...f, a: point(f.a), b: point(f.b) })),
    ink: d.ink.map((s) => ({ ...s, p: s.p.map(point), w: s.w * d.scale })),
  }
}
function cottage() {
  const { d, add, hole, fill, pen, fold } = craft('Little cottage', 1.62, true, rect(55, 346, 842, 165))
  for (const x of [240, 661])
    add([
      [x, 346],
      [x + 118, 251],
      [x + 236, 346],
    ])
  add(rect(476, 43, 185, 303))
  add(rect(460, 43, 217, 278))
  hole(oval(358, 316, 19, 19, 24))
  const trim = (x, y, w, h, c = ivory) => pen(c, 6, [x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y])
  function window(x, y, s) {
    fill(ivory, rect(x - 6, y - 6, s + 12, s + 12))
    const n = (s - 6) / 2
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) hole(rect(x + i * (n + 6), y + j * (n + 6), n, n))
    pen('#bd5437', 8, [x - 10, y + s + 8], [x + s + 10, y + s + 8])
  }
  d.base = [358, 380]
  window(268, 391, 65)
  window(533, 387, 71)
  window(740, 383, 78)
  window(114, 386, 68)
  // Cut three sides of the door and leave its left edge attached.
  hole([
    [448, 512],
    [448, 388],
    [374, 388],
    [374, 393],
    [443, 393],
    [443, 512],
  ])
  fill('#418b87', rect(374, 393, 70, 119))
  trim(382, 400, 52, 98, '#276965')
  fill('#ffc752', oval(428, 450, 6, 6, 14))
  pen(ivory, 6, ...oval(358, 316, 23, 23, 36), [381, 316])
  pen(ivory, 5, [254, 348], [358, 265], [461, 348])
  for (const x of [55, 240, 476, 661]) pen(ivory, 9, [x, 504], [x, 508])
  pen(ivory, 5, [55, 500], [373, 500])
  pen(ivory, 5, [448, 500], [897, 500])
  fill(coral, rect(459, 36, 219, 309))
  for (let row = 0; row < 8; row++) {
    const y = 193 + (row < 4 ? -1 : 1) * (27 + Math.abs(row % 4) * 36)
    const s = row < 4 ? -1 : 1
    for (let j = 0; j < 5; j++) {
      const x = 462 + j * 43
      pen(
        '#b43c2b',
        3,
        [x, y],
        [x + 5, y + s * 6],
        [x + 14, y + s * 10],
        [x + 27, y + s * 10],
        [x + 36, y + s * 6],
        [x + 42, y],
      )
    }
  }
  pen('#ff9666', 6, [460, 193], [677, 193])
  pen('#aa3525', 6, [476, 342], [661, 342])
  // Local hinges along wall seams and eaves.
  for (const x of [240, 476, 661]) fold([x, 346], [x, 511], -90)
  fold([476, 346], [661, 346], -51.16)
  fold([460, 194.5], [677, 194.5], -77.68)
  fold([374, 393], [374, 511], 35)
  d.folds.at(-1).hinge = { min: 0, max: 110, powered: false }
  return atFullSize(d)
}
function pine(scale) {
  const side = [
    [500, 110],
    [632, 289],
    [577, 289],
    [672, 418],
    [603, 418],
    [702, 562],
    [534, 562],
    [534, 628],
    [607, 628],
    [607, 651],
  ]
  const shape = side.concat(
    side
      .slice(1)
      .reverse()
      .map(([x, y]) => [1000 - x, y]),
  )
  const { d, fold, fill, pen } = craft(scale < 1 ? 'Small evergreen' : 'Evergreen', scale, true, shape)
  fill('#218264', shape)
  fill('#a66337', rect(466, 562, 68, 80))
  fill('#ca8e51', rect(392, 628, 216, 23))
  pen('#efd09c', 4, [478, 565], [478, 642])
  for (const [y, w] of [
    [289, 78],
    [418, 104],
  ]) {
    pen('#125c4a', 8, [500 - w, y], [500, y + 34], [500 + w, y])
  }
  for (const [x, y] of [
    [464, 224],
    [531, 247],
    [425, 358],
    [484, 387],
    [557, 344],
    [594, 392],
    [381, 520],
    [464, 493],
    [550, 515],
    [590, 470],
    [625, 538],
  ]) {
    pen('#8abb78', 6, [x - 8, y - 10], [x, y], [x + 8, y - 10])
  }
  fold([500, 110], [500, 651], -48)
  return d
}
function star() {
  const shape = Array.from({ length: 10 }, (_, i) => {
    const a = (i * Math.PI) / 5,
      r = i % 2 ? 110 : 217
    return [500 + Math.sin(a) * r, 380 - Math.cos(a) * r]
  })
  const { d, fill, pen } = craft('Lucky star', 0.76, false, shape)
  fill('#ffbd24', shape)
  for (const x of [455, 545]) {
    fill('#422925', oval(x, 360, 10, 19, 16))
    fill('#f77b44', oval(x + (x < 500 ? -24 : 24), 394, 18, 10, 15))
  }
  pen('#422925', 9, [474, 391], [484, 402], [499, 406], [515, 402], [525, 391])
  return d
}
function plane() {
  const shape = [
    [500, 74],
    [819, 633],
    [501, 572],
    [181, 633],
  ]
  const { d, fold, pen, fill } = craft('Sky skipper', 0.92, false, shape)
  fill(ivory, shape)
  for (const k of [-1, 1]) {
    const pt = (x, y) => [500 + k * x, y]
    fill(blue, [pt(0, 74), pt(319, 633), pt(254, 621)])
    fill('#ee6644', [pt(78, 465), pt(273, 552), pt(290, 582), pt(86, 493)])
    fill('#f5a744', [pt(84, 502), pt(295, 592), pt(303, 605), pt(85, 519)])
    fill('#81c4e1', [pt(0, 74), pt(96, 591), pt(0, 574)])
    pen('#186496', 6, pt(0, 78), pt(95, 591))
  }
  // One wing is the base. Successive folds create the keel and the opposite wing.
  fold([500, 74], [404, 590.6], -78)
  fold([500, 74], [500, 572], 149)
  fold([500, 74], [596, 590.5], -78)
  return d
}
function die() {
  const { d, add, fold, fill } = craft('Cherry die', 1.1, false, rect(160, 293, 680, 170))
  add(rect(330, 123, 170, 510))
  fill('#dc493d', rect(156, 120, 689, 518))
  function dots(x, y, n) {
    const pip = (i, j) => fill(ivory, oval(x + 85 + i * 46, y + 85 + j * 46, 15, 15, 20))
    if (n % 2) pip(0, 0)
    if (n > 1) {
      pip(-1, -1)
      pip(1, 1)
    }
    if (n > 3) {
      pip(-1, 1)
      pip(1, -1)
    }
    if (n === 6) {
      pip(-1, 0)
      pip(1, 0)
    }
  }
  dots(160, 293, 2)
  dots(330, 293, 5)
  dots(500, 293, 4)
  dots(670, 293, 1)
  dots(330, 123, 6)
  dots(330, 463, 3)
  for (const x of [330, 500, 670]) fold([x, 293], [x, 463], 90)
  for (const y of [293, 463]) fold([330, y], [500, y], 90)
  return d
}
// Library example built with the same sheet, hinge and clip data as user designs.
export function walker() {
  const { d, add, pen, fill, fold } = craft('Skitter', 0.92, false, rect(390, 305, 220, 150))
  fill('#258260', rect(390, 305, 220, 150))
  for (const x of [397, 546])
    for (const y of [305, 455]) {
      const s = y === 305 ? -1 : 1
      const leg = rect(x, y, 57, 108 * s)
      add(leg)
      fill('#ffad39', leg)
      fill('#e35536', rect(x, y + 81 * s, 57, 27 * s))
      fold([x, y], [x + 57, y], -58)
      Object.assign(d.folds.at(-1), {
        group: 'Feet',
        hinge: { powered: true, min: -108, max: 10 },
      })
    }
  for (const x of [456, 544]) {
    fill(ivory, oval(x, 361, 30, 32, 28))
    fill('#37241d', oval(x, 356, 14, 18, 24))
    fill('#ffffff', oval(x - 4, 351, 5, 6, 12))
    pen('#ff9976', 10, [x - 6, 402], [x + 6, 402])
  }
  pen('#37241d', 8, [482, 402], [488, 409], [500, 412], [512, 409], [518, 402])
  const all = (v) => [v, v, v, v]
  d.labels = [
    {
      word: 'creature',
      piece: 0,
      point: [0, 0.42, -0.22],
      yaw: 0,
      pitch: -6,
      speed: 3.6,
      jump: 5.5,
      ik: true,
    },
  ]
  d.clips = [
    { name: 'Breathe', state: 'idle', loop: true, duration: 2, frames: [all(-58), all(-63)] },
    {
      name: 'Scuttle',
      state: 'walk',
      loop: true,
      duration: 0.68,
      frames: [[-40, -71, -71, -40], all(-66), [-71, -40, -40, -71], all(-66)],
    },
    { name: 'Spring', state: 'jump', loop: false, duration: 0.26, frames: [all(-78), all(-20)] },
    { name: 'Land', state: 'fall', loop: false, duration: 0.32, frames: [all(-20), all(-69)] },
  ]
  return d
}
export function examples() {
  return [
    [cottage(), 0.08, -1.6, -0.44],
    [pine(1), -2.83, -2.83, -0.31],
    [pine(0.7), -4.59, -1.18, -0.68],
    [plane(), -3.03, 1.85, 0.91],
    [star(), 0.83, 1.83, -0.19],
    [die(), 3.49, 0.85, -0.36],
  ]
}
