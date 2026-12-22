import { labelNames, normalize } from './vocabulary.js'

// Phrases go through the player's regular Describe path. Keep the brief
// examples distinct from the full, searchable vocabulary.
export const ideas = {
  'Try a mix': [
    'Fast jumping person',
    'Friendly dragon',
    'Blue race car',
    'Glowing boomerang',
    'Jump pad',
    'Moving fan',
  ],
  'People & pets': [
    'Waving knight',
    'Shy cat',
    'Playful puppy',
    'Dancing robot',
    'Happy astronaut',
    'Fast beetle',
    'Tiny pet dinosaur',
    'Friendly horse',
  ],
  'In the air': [
    'Firefly',
    'Flying dog',
    'Purple glider',
    'Phoenix',
    'Helicopter',
    'Flying carpet',
    'Fast spaceship',
    'Sky blue drone',
  ],
  'Music box': [
    'Bell C4',
    'Piano D4',
    'Guitar E4',
    'Drum G3',
    'Bell G4',
    'Piano A4',
    'Guitar C5',
    'Glowing musical star',
  ],
  'On wheels': ['Race car', 'Red truck', 'Go kart', 'Motorcycle', 'Tank', 'Bus', 'Train', 'Tractor'],
  'Table tricks': [
    'Magnet',
    'Repulsor',
    'Wind turbine',
    'Trampoline',
    'Blue portal',
    'Spinner',
    'Floating lantern',
    'Green trail',
  ],
  'Tools & toys': [
    'Handheld cannon',
    'Gun that shoots fireballs',
    'Bow',
    'Sword',
    'Hammer',
    'Boomerang',
    'Tiny projectile',
    'Glowing laser',
  ],
  Sports: [
    'Basketball',
    'Basketball hoop',
    'Soccer ball',
    'Soccer goal',
    'Bowling ball',
    'Bowling pin',
    'Dart',
    'Dartboard',
    'Frisbee',
    'Disc golf basket',
  ],
  Materials: [
    'Slippery puck',
    'Bouncy ball',
    'Heavy hammer',
    'Lightweight glider',
    'Floating rock',
    'Pink glowing star',
  ],
}

export const labelGroups = {
  Play: [
    'musical',
    'creature',
    'holdable',
    'launcher',
    'swingable',
    'throwable',
    'ball',
    'target',
    'projectile',
  ],
  Motion: ['flying', 'drivable', 'spinner', 'returning', 'explosive', 'trail', 'glowing'],
  Forces: ['spring', 'wind', 'magnet', 'repulsor', 'portal'],
  Matter: ['bouncy', 'slippery', 'heavy', 'lightweight', 'floating'],
}
export function matches(query, limit = 8) {
  const key = normalize(query)
  if (!key) return []
  const start = [],
    other = []
  for (const name of labelNames) {
    if (name.startsWith(key)) start.push(name)
    else if (name.includes(key)) other.push(name)
    if (start.length >= limit) break
  }
  return start.concat(other).slice(0, limit)
}
