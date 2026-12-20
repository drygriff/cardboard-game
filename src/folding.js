import { Euler, Matrix4, Vector3 } from 'three'
import { clamp } from './pattern.js'
import { changeLimit, toggleSelection } from './joints.js'
import { setLayout, transformPiece, attach } from './assembly.js'

import { $, icon, toast } from './icons.js'
const rad = Math.PI / 180
export const smartButton = (mode) =>
  `<button class="plain smart" id="smart${mode}" data-cmd="smart" title="Smart snapping">${icon('smart')} Smart snap</button>`
export const foldTools = () => `<div id="foldBar">
<div class="choices" id="foldMode"><button class="plain" data-cmd="bend">Bend</button><button class="plain" data-cmd="arrange">Arrange & glue</button></div>
${smartButton('Fold')}<button class="plain" id="standQuick">Upright</button>
<button id="foldDetails" class="plain" aria-pressed="false">${icon('settings')} Details</button></div>`
export function hingeUI(f, i) {
  const h = f.hinge
  const n = i + 1
  return `<div class="hinge">
 <label><input type="checkbox" data-h="enabled" aria-label="Hinge ${n}" ${h ? 'checked' : ''}>Hinge</label>
 ${
   h
     ? `<div class="limits"><label>Min <input type="number" data-h="min" min="-180" max="179" aria-label="Minimum angle ${n}" value="${h.min}">°</label>
 <label>Max <input type="number" data-h="max" min="-179" max="180" aria-label="Maximum angle ${n}" value="${h.max}">°</label></div>
 <label><input type="checkbox" data-h="powered" aria-label="Powered ${n}" ${h.powered ? 'checked' : ''}>Powered</label>`
     : ''
 }</div>`
}
export function wireHinge(e, row, i) {
  for (const el of row.querySelectorAll('[data-h]')) {
    const field = el.dataset.h
    if (el.type === 'number') {
      el.oninput = () => {
        if (Number.isFinite(el.valueAsNumber)) changeLimit(e, field, el.valueAsNumber)
      }
      el.onchange = el.onblur = () => {
        e.endAdjust()
        el.value = e.d.folds[i].hinge[field]
      }
    } else
      el.onchange = () => {
        const scroll = $('.properties').scrollTop
        toggleSelection(e, field, el.checked)
        $('.properties').scrollTop = scroll
      }
  }
}
export function configureMode(e) {
  e.piece = clamp(e.piece || 0, 0, e.d.paper.length - 1)
  if (e.d.paper.length < 2) e.arranging = false
  $('#foldMode').hidden = e.d.paper.length < 2
  $('#standQuick').classList.toggle('active', e.d.stand)
  $('#standQuick').setAttribute('aria-pressed', e.d.stand)
  $('#arrangeBar').hidden = !e.arranging || !e.folded
  $('#assembly').hidden = !e.arranging
  $('#angleOptions').hidden = e.arranging
  for (const name of ['bend', 'arrange'])
    $('[data-cmd=' + name + ']').classList.toggle('active', e.arranging === (name === 'arrange'))
  for (const [mode, on] of [
    ['Cut', e.cutSnap],
    ['Fold', e.foldSnap],
  ]) {
    const b = $('#smart' + mode)
    b.classList.toggle('active', on)
    b.setAttribute('aria-pressed', on)
  }
  $('#previewHint').textContent = !e.folded
    ? 'Drag to orbit'
    : e.glueMode
      ? 'Click the receiving face · Esc to cancel'
      : e.arranging
        ? 'Drag to move · Shift for height · Right drag to orbit'
        : !e.d.folds.length
          ? 'No creases needed for a rigid object · Continue to Describe'
          : 'Drag a flap to bend · Shift-click to select · Right drag to orbit'
  if (e.arranging) arrangePanel(e)
}
const coords = (v) => v.toArray().map((n) => +n.toFixed(2))
function pivot(part) {
  let n = 0
  const p = new Vector3()
  for (const panel of part.panels)
    for (const v of panel.xyz) {
      p.add(v)
      n++
    }
  return p.divideScalar(n || 1)
}
function pose(e) {
  const part = e.model.pieces[e.piece]
  const center = pivot(part).add(e.model.center).divideScalar(e.model.scale)
  const rotation = new Euler().setFromRotationMatrix(part.matrix, 'YXZ')
  const origin = new Vector3(500, 0, 380).applyAxisAngle(new Vector3(1, 0, 0), e.d.stand ? Math.PI / 2 : 0)
  return {
    center,
    position: coords(center.clone().sub(origin)),
    rotation: coords(new Vector3(rotation.x, rotation.y, rotation.z).divideScalar(rad)),
  }
}
export function positionValues(e) {
  if (!e.arranging) return
  const current = pose(e)
  for (const el of document.querySelectorAll('[data-pose]')) {
    if (el !== document.activeElement) el.value = current[el.dataset.pose][+el.dataset.axis]
  }
}
function axes(name, label, step) {
  return (
    '<b>' +
    label +
    '</b><div class="triple">' +
    ['X', 'Y', 'Z']
      .map(
        (a, i) =>
          `<label>${a}<input aria-label="${name} ${a}" type="number" step="${step}" data-pose="${name}" data-axis="${i}"></label>`,
      )
      .join('') +
    '</div>'
  )
}
function arrangePanel(e) {
  const i = e.piece,
    bond = e.d.layout?.[i]?.glue
  $('#assembly').innerHTML = `
 <label>Piece <select class="propsSelect" id="piece">${e.d.paper.map((_, j) => `<option value="${j}" ${i === j ? 'selected' : ''}>Piece ${j + 1}${e.d.layout?.[j]?.glue ? ' · glued' : ''}</option>`).join('')}</select></label>
 ${
   bond
     ? `<p>Attached to piece ${bond.target + 1}. Move its parent to move them together.</p>
 <button id="unglue">Unglue</button>`
     : `
 <p>Drag the selected piece to move it. Hold Shift to lift it, or enter exact values below.</p>
 ${axes('position', 'Position · sheet units', 5)}${axes('rotation', 'Rotation · degrees', 15)}
 <button class="plain" id="resetPiece">Reset piece</button>
 <button class="primary" id="glue">${e.glueMode === 'glue' ? 'Cancel glue' : 'Glue in place'}</button>
 <button id="stack">${e.glueMode === 'stack' ? 'Cancel placement' : 'Stack & glue'}</button>
 <p>${e.glueMode ? 'Click a face on another piece to attach this one.' : 'Glue in place keeps this pose. Stack & glue places the selected face against another face.'}</p>`
 }
 <div class="bondInfo">${e.d.paper.length} pieces · ${e.model.links.length} bonds</div>`
  $('#piece').onchange = (ev) => {
    e.piece = +ev.target.value
    e.glueMode = null
    e.source = null
    configureMode(e)
    e.render()
  }
  const bar = $('#arrangeBar')
  bar.innerHTML =
    '<strong>Piece ' +
    (i + 1) +
    '</strong>' +
    (bond
      ? '<button data-proxy="unglue">Unglue</button>'
      : '<button class="plain" data-proxy="turn">Turn 15°</button><button data-proxy="glue">' +
        $('#glue').textContent +
        '</button><button data-proxy="stack">' +
        $('#stack').textContent +
        '</button>')
  for (const btn of bar.querySelectorAll('button'))
    btn.onclick = () => {
      if (btn.dataset.proxy === 'turn') {
        const field = $('[data-pose=rotation][data-axis="1"]')
        field.value = +field.value + 15
        field.onchange()
      } else $('#' + btn.dataset.proxy).click()
    }
  if (bond) {
    $('#unglue').onclick = () => e.commit(transformPiece(e.d, i, e.model.pieces[i].matrix))
    return
  }
  for (const name of ['glue', 'stack'])
    $('#' + name).onclick = () => {
      e.glueMode = e.glueMode === name ? null : name
      configureMode(e)
    }
  $('#resetPiece').onclick = () => e.commit(setLayout(e.d, i, null))
  for (const input of document.querySelectorAll('[data-pose]')) {
    const apply = () => {
      if (!Number.isFinite(input.valueAsNumber)) {
        input.value = pose(e)[input.dataset.pose][+input.dataset.axis]
        return
      }
      const { center, position, rotation } = pose(e),
        axis = +input.dataset.axis
      let m = e.model.pieces[i].matrix.clone()
      if (input.dataset.pose === 'position') {
        const v = new Vector3().setComponent(axis, clamp(input.valueAsNumber, -1600, 1600) - position[axis])
        m.premultiply(new Matrix4().makeTranslation(v))
      } else {
        rotation[axis] = input.valueAsNumber % 360
        const pivot = center.clone().applyMatrix4(m.clone().invert())
        m = new Matrix4().makeRotationFromEuler(new Euler(...rotation.map((a) => a * rad), 'YXZ'))
        m.setPosition(center.sub(pivot.applyMatrix4(m)))
      }
      e.adjust(transformPiece(e.d, i, m))
    }
    input.oninput = () => {
      if (input.classList.contains('scrubbing')) apply()
    }
    input.onchange = () => {
      if (!e.adjusting) apply()
      e.endAdjust()
      input.value = pose(e)[input.dataset.pose][+input.dataset.axis]
    }
  }
  positionValues(e)
}
export function glueTo(e, target, point) {
  try {
    const part = e.model.pieces[e.piece]
    const source = part.panels[e.source] || part.panels[0]
    if (target.piece === e.piece) throw Error('Pick a different piece.')
    let d = e.d
    let from = source
    if (e.glueMode === 'stack') {
      const n = target.normal.clone()
      const center = pivot({ panels: [source] })
      const faceSide = point.clone().sub(target.xyz[0]).dot(n) < 0 ? -1 : 1
      n.multiplyScalar(faceSide)
      // Align the source face with the destination and account for the two half-thicknesses.
      const dest = point.clone().addScaledVector(n, e.model.thickness / 2)
      const a = center.add(e.model.center).divideScalar(e.model.scale)
      const b = dest.add(e.model.center).divideScalar(e.model.scale)
      const rot = new Matrix4()
      const axis = source.normal.clone().cross(n)
      if (axis.lengthSq() < 1e-10) axis.copy(source.xyz[1]).sub(source.xyz[0])
      rot.makeRotationAxis(axis.normalize(), source.normal.angleTo(n))
      const delta = new Matrix4()
        .makeTranslation(b)
        .multiply(rot)
        .multiply(new Matrix4().makeTranslation(a.negate()))
      from = { ...source, m: delta.multiply(source.m) }
    }
    const next = attach(d, from, target)
    e.glueMode = null
    if (!e.commit(next)) configureMode(e)
  } catch (error) {
    toast(error.message)
  }
}
