import { prefs, sensitivity } from './settings.js'
import { playNote } from './notes.js'

let audio
export function sound(n = 350, instrument) {
  if (prefs.muted || !prefs.volume || !window.AudioContext) return
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') audio.resume()
    if (instrument) return playNote(audio, sensitivity('volume'), instrument.pitch, instrument.voice)
    const osc = audio.createOscillator(),
      gain = audio.createGain(),
      t = audio.currentTime
    osc.type = 'sine'
    osc.frequency.setValueAtTime(n, t)
    osc.frequency.exponentialRampToValueAtTime(n * 0.48, t + 0.105)
    gain.gain.setValueAtTime(0.097 * sensitivity('volume'), t)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14)
    osc.connect(gain).connect(audio.destination)
    osc.start()
    osc.stop(t + 0.15)
  } catch {}
}
