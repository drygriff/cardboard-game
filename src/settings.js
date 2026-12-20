import { $ } from './icons.js'

const sliders = {
  volume: ['Sound volume', 0, 100, 65],
  rotate: ['Grab rotation', 20, 240, 100],
  lift: ['Vertical movement', 20, 240, 100],
  orbit: ['Camera orbit', 20, 240, 100],
  zoom: ['Scroll zoom', 20, 240, 100],
  fold: ['Drag to fold', 20, 240, 100],
  preview: ['Editor orbit', 20, 240, 100],
}
const defaults = {
  ...Object.fromEntries(Object.entries(sliders).map(([k, a]) => [k, a[3]])),
  muted: false,
  hints: true,
  quality: 'auto',
}
export const prefs = { ...defaults }
const key = 'cardboard.controls'
try {
  const data = JSON.parse(localStorage.getItem(key)) || {}
  for (const [id, [, lo, hi]] of Object.entries(sliders))
    if (Number.isFinite(data[id]) && data[id] >= lo && data[id] <= hi) prefs[id] = data[id]
  for (const id of ['muted', 'hints']) if (typeof data[id] === 'boolean') prefs[id] = data[id]
  if (['light', 'auto', 'high'].includes(data.quality)) prefs.quality = data.quality
} catch {}
export function saveSettings() {
  try {
    localStorage.setItem(key, JSON.stringify(prefs))
  } catch {}
  document.body.classList.toggle('hideHints', !prefs.hints)
}
export const sensitivity = (name) => prefs[name] / 100
export function settingsUI() {
  return `<div class="preferences">
 <div class="between"><h3>Sound & controls</h3><button class="plain" id="defaults">Defaults</button></div>
 <label><input type="checkbox" data-pref="muted"> Mute sounds</label>
 ${Object.entries(sliders)
   .map(
     ([id, [label, lo, hi]]) =>
       `<label class="prefSlider">${label}<input type="range" data-pref="${id}" min="${lo}" max="${hi}"><output></output></label>`,
   )
   .join('')}
 <div class="between"><label><input type="checkbox" data-pref="hints"> Control hints</label>
 <label>Graphics <select data-pref="quality"><option value="light">Low</option><option value="auto">Auto</option><option value="high">High</option></select></label></div>
 </div>`
}
export function wireSettings(update) {
  function sync() {
    for (const el of document.querySelectorAll('[data-pref]')) {
      const value = prefs[el.dataset.pref]
      if (el.type === 'checkbox') el.checked = value
      else el.value = value
      if (el.type === 'range') el.nextElementSibling.value = value + '%'
    }
  }
  sync()
  $('#defaults').onclick = () => {
    Object.assign(prefs, defaults)
    sync()
    update(true)
  }
  for (const el of document.querySelectorAll('[data-pref]')) {
    const name = el.dataset.pref
    el.oninput = () => {
      prefs[name] = el.type === 'checkbox' ? el.checked : el.type === 'range' ? +el.value : el.value
      if (name === 'volume' && +el.value) prefs.muted = false
      sync()
      update(name === 'quality', name === 'volume')
    }
  }
}
