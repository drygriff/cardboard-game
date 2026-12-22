import { test } from 'node:test'
import assert from 'node:assert/strict'
import { instruments, voices, noteFor, playNote } from '../src/notes.js'
import { newLabel } from '../src/labels.js'
import { interpret, labelFor } from '../src/vocabulary.js'

test('instrument names supply playable notes and keep their grip in Describe', () => {
  assert.deepEqual(noteFor(), { pitch: 60, voice: 'bell' })
  for (const [voice, names] of Object.entries(instruments)) {
    assert.ok(voices[voice])
    for (const name of [voice, ...names]) {
      assert.equal(labelFor(name), 'musical')
      const recipe = interpret(name)
      assert.deepEqual(recipe.words, ['musical', 'holdable'])
      const label = newLabel('musical', 0, recipe)
      assert.equal(label.voice, voice, name)
      assert.ok(label.pitch >= 36 && label.pitch <= 84)
    }
  }
  assert.equal(labelFor('drum stick'), 'swingable')
  assert.equal(labelFor('guitarist'), 'creature')
})

test('written pitches include accidentals and respect the supported range', () => {
  for (const [text, voice, pitch] of [
    ['C2 drums', 'drum', 36],
    ['a glowing A3 guitar', 'guitar', 57],
    ['D#4 piano', 'piano', 63],
    ['bells Eb4', 'bell', 63],
    ['A♯4 music box', 'bell', 70],
    ['b♭4 snare drum', 'drum', 70],
    ['chime C6', 'bell', 84],
  ]) {
    const recipe = interpret(text)
    assert.deepEqual(recipe.unknown, [], text)
    assert.deepEqual(noteFor(recipe), { pitch, voice }, text)
  }
  assert.deepEqual(interpret('bell D6').unknown, ['d6'])
  assert.deepEqual(interpret('A4 dog').unknown, ['a4'])
})

// Record the Web Audio scheduling calls without opening a device.
function audio() {
  const oscillators = []
  const param = () => ({
    events: [],
    setValueAtTime(value, time) {
      this.events.push([value, time])
    },
    linearRampToValueAtTime(value, time) {
      this.events.push([value, time])
    },
    exponentialRampToValueAtTime(value, time) {
      assert.ok(value > 0)
      this.events.push([value, time])
    },
  })
  return {
    oscillators,
    currentTime: 1,
    destination: {},
    createGain: () => ({ gain: param(), connect: (destination) => destination }),
    createOscillator() {
      const osc = {
        frequency: param(),
        connect(gain) {
          this.envelope = gain.gain.events
          return gain
        },
        start(t) {
          this.startTime = t
        },
        stop(t) {
          this.stopTime = t
        },
      }
      oscillators.push(osc)
      return osc
    },
  }
}

test('every voice plays a tuned note, fades out and stops at a bounded volume', () => {
  const sounds = new Set()
  for (const voice of Object.keys(voices)) {
    const ctx = audio()
    playNote(ctx, 0, 69, voice)
    assert.equal(ctx.oscillators.length, 0)
    playNote(ctx, 0.5, 69, voice)
    assert.equal(ctx.oscillators[0].frequency.events.at(-1)[0], 440)
    let peak = 0
    for (const osc of ctx.oscillators) {
      peak += Math.max(...osc.envelope.map(([gain]) => gain))
      assert.deepEqual(osc.envelope[0], [0, ctx.currentTime])
      assert.equal(osc.envelope.at(-1)[0], 0)
      assert.equal(osc.startTime, ctx.currentTime)
      assert.ok(osc.stopTime > osc.envelope.at(-1)[1])
      assert.ok(osc.stopTime < ctx.currentTime + 1)
    }
    assert.ok(peak > 0 && peak < 0.5 * 0.097)
    sounds.add(JSON.stringify(ctx.oscillators))
  }
  assert.equal(sounds.size, Object.keys(voices).length)
})
