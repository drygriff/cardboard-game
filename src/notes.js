export const voices = { bell: 'Bell', drum: 'Drum', piano: 'Piano', guitar: 'Guitar' }

// Each voice is also a vocabulary family. More specific names select a
// timbre without adding instrument IDs to a saved design.
export const instruments = {
  bell: [
    'chime',
    'handbell',
    'cowbell',
    'doorbell',
    'jingle bell',
    'church bell',
    'wind chime',
    'music box',
    'glockenspiel',
    'xylophone',
    'vibraphone',
    'ding',
    'chiming',
    'tuning fork',
  ],
  drum: [
    'drum kit',
    'drum set',
    'drumming',
    'drum pad',
    'snare',
    'snare drum',
    'kick drum',
    'bass drum',
    'tom tom',
    'bongo',
    'conga',
    'timpani',
    'percussion',
    'tambourine',
    'marimba',
  ],
  piano: [
    'piano key',
    'grand piano',
    'electric piano',
    'musical keyboard',
    'synth',
    'synthesizer',
    'organ',
    'accordion',
    'flute',
    'trumpet',
    'saxophone',
    'harmonica',
    'recorder',
  ],
  guitar: [
    'acoustic guitar',
    'electric guitar',
    'bass guitar',
    'banjo',
    'ukulele',
    'harp',
    'lute',
    'mandolin',
    'violin',
    'fiddle',
    'viola',
    'cello',
    'double bass',
  ],
}

const semitones = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }
export function writtenNote(text) {
  const match = /\b([a-g])([#♯b♭]?)([2-6])\b/i.exec(text)
  if (!match) return
  const [, letter, accidental, octave] = match
  const shift = !accidental ? 0 : /[#♯]/.test(accidental) ? 1 : -1
  const pitch = 12 * (Number(octave) + 1) + semitones[letter.toLowerCase()] + shift
  if (pitch >= 36 && pitch <= 84) return { name: match[0], pitch }
}

const presets = {
  // Frequency ratio, relative gain and decay in seconds. The gains of a
  // complete note sum to one so layered partials stay below the UI click.
  bell: {
    pitch: 60,
    attack: 0.004,
    tones: [
      [1, 0.68, 0.82],
      [2.01, 0.21, 0.52],
      [3.97, 0.11, 0.32],
    ],
  },
  drum: {
    pitch: 43,
    attack: 0.002,
    tones: [
      [1, 0.77, 0.26],
      [1.58, 0.16, 0.14],
      [3.09, 0.07, 0.06],
    ],
  },
  piano: {
    pitch: 64,
    attack: 0.007,
    tones: [
      [1, 0.72, 0.63],
      [2, 0.18, 0.43],
      [3, 0.1, 0.28],
    ],
  },
  guitar: {
    pitch: 55,
    attack: 0.003,
    tones: [
      [1, 0.64, 0.47],
      [2, 0.23, 0.33],
      [4, 0.13, 0.14],
    ],
  },
}

export function noteName(pitch) {
  const names = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
  return names[pitch % 12] + (Math.floor(pitch / 12) - 1)
}
export function noteFor(recipe) {
  const text = recipe?.text ?? ''
  const voice = recipe?.voice ?? 'bell'
  return { pitch: writtenNote(text)?.pitch ?? presets[voice].pitch, voice }
}

// The caller owns the context, user gesture and mute switch. Every
// oscillator has a scheduled release and stop, even if the table resets.
export function playNote(ctx, volume, pitch, voice) {
  if (!ctx || !(volume > 0) || !Number.isFinite(pitch) || !Object.hasOwn(presets, voice)) return
  const { attack, tones } = presets[voice]
  const base = 440 * 2 ** ((Math.max(36, Math.min(84, pitch)) - 69) / 12)
  const start = ctx.currentTime
  for (const [ratio, level, decay] of tones) {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    const hz = base * ratio
    osc.type = voice === 'guitar' ? 'triangle' : 'sine'
    if (voice === 'drum') {
      osc.frequency.setValueAtTime(hz * 1.9, start)
      osc.frequency.exponentialRampToValueAtTime(hz, start + 0.05)
    } else osc.frequency.setValueAtTime(hz, start)
    const peak = Math.min(volume, 1) * 0.074 * level
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(peak, start + attack)
    gain.gain.exponentialRampToValueAtTime(peak * 0.001, start + decay)
    gain.gain.linearRampToValueAtTime(0, start + decay + 0.01)
    osc.connect(gain).connect(ctx.destination)
    osc.start(start)
    osc.stop(start + decay + 0.02)
  }
}
