import { MIYAPUR } from '../districts/active.ts'
import { around, clamp, meals, rush, smooth } from './math.ts'
/** One sound of a kind of place. */
export interface SpotKind {
  id: string; loop: boolean; /** hours; 0 to 24 = always */ from: number; to: number; /** stops above this rain */ wet: number; gain: number; ref: number; max: number; up: number
  /** a minute */ rate: number; /** least seconds between */ gap: number; steady?: boolean; /** share of the full loudness (loops) or of the events (single sounds) at an hour */ busy?: (h: number) => number
  /** pitch of a loop, or how far single sounds differ from one another */ pitch?: number
}
const S = (id: string, loop: boolean, from: number, to: number, gain: number, ref: number, max: number, up: number, rate = 1, gap = 5, wet = 2, steady = false, busy?: (h: number) => number, pitch?: number): SpotKind => ({ id, loop, from, to, wet, gain, ref, max, up, rate, gap, steady, busy, pitch })
const full = (s: SpotKind, busy: (h: number) => number) => (s.busy = busy, s)
/** Prayer hours follow the sun at this season (sound.md: noon, mid-afternoon, just after sunset, end of dusk; the dawn call has other words, so our recording is not used for it).
 *  A call is played whole, at its own pitch, from a real mosque and from afar; mosques never start together. Temple hours: sound.md. */
const call = (from: number, to: number) => S('azaan', false, from, to, 0.75, 34, 620, 14, 1.6, 900, 0.6, true)
/** Work on a building site: by day, slow in the dinner hour. */
export const shift = (h: number) => 1 - 0.85 * around(h, 13.4, 1.1)
/** Cooling of offices: full while people work, a third of the fans at night (guess). */
export const plant = (h: number) => 0.45 + 0.55 * smooth(6.5, 9, h) * (1 - smooth(20, 22.5, h))
export const SPOTS: Record<string, SpotKind[]> = {
  temple: [S('temple_bell', false, 6, 7, 0.7, 6, 130, 2, 2.2, 9), S('temple_bell', false, 18.5, 19.5, 0.7, 6, 130, 2, 3, 8)],
  mosque: [call(12.9, 13.15), call(16.17, 16.4), call(17.86, 18.05), call(19.08, 19.3)],
  site: [S('site_mixer', true, 8.5, 18, 0.7, 7, 150, 1.5, 1, 5, 0.7), S('site_hammer', false, 8.5, 18, 1.3, 8, 260, 6, 3, 7, 0.5), S('site_drill', false, 9, 18, 1.2, 8, 260, 8, 1.4, 16, 0.5)],
  mall: [full(S('crowd', true, 10, 22.8, 0.6, 14, 95, 2), h => 0.45 + 0.55 * around(h, 19.3, 4))],
  food: [full(S('crowd', true, 7, 23.5, 0.55, 7, 60, 1.6), meals), S('cup', false, 8, 22.5, 0.5, 3, 30, 1, 9, 1.5), S('tea_pour', false, 7, 22, 0.6, 2.5, 26, 1, 3, 9), S('stove', true, 7, 22.5, 0.45, 2, 24, 1)],
  station: [full(S('crowd', true, 6, 23.2, 0.55, 9, 70, 8), rush)],
  /** diesel set: evenings, when the mains fail most (guess) */ gen: [S('gen', true, 18.5, 23, 0.5, 5, 85, 1)],
  /** transformers of a small substation */ power: [S('hum', true, 0, 24, 0.6, 2.5, 60, 1.5)],
  // Big towers going up. sound.md: 5 to 15 dB above the junction at 20 m (breaker, bars, piling); these stand at the lower end, about +3 at 20 m.
  // The yard: mixer, bundles of reinforcement bars. The top slab: steel on steel, hammers on shuttering, drills. The crane: its hoist, high above.
  site_yard: [S('site_mixer', true, 8.5, 18, 0.6, 7, 150, 1.5, 1, 5, 0.7), S('site_bars', false, 8, 18.2, 1.1, 16, 260, 0.6, 1.8, 5, 0.5, false, shift, 0.14)],
  site_top: [S('site_steel', false, 8, 18.2, 1, 18, 360, 1, 2.6, 8, 0.5, false, shift, 0.08), S('site_hammer', false, 8.2, 18.2, 1.3, 13, 320, 1, 3, 6, 0.5, false, shift, 0.08), S('site_drill', false, 9, 18, 1.1, 12, 320, 1, 1, 20, 0.5, false, shift, 0.05)],
  site_crane: [S('site_crane', false, 8, 18.2, 0.9, 14, 360, 0, 1.5, 19, 0.7, false, shift, 0.06)],
  /** a 220 kV transformer: about 75 dB(A) at 2 m, so 55 at 40 m (estimate): drowned by day, plain at night */ hum: [S('hum', true, 0, 24, 0.9, 4, 130, 0)],
  cooler: [S('cooler', true, 0, 24, 0.9, 6, 170, 0, 1, 5, 2, false, plant)],
  /** a data centre never rests */ cooler_dc: [S('cooler', true, 0, 24, 0.85, 7, 170, 0, 1, 5, 2, false, undefined, 1.07)],
  fountain: [S('fountain', true, 0, 24, 0.45, 2.5, 70, 0.4)], fountain_small: [S('fountain', true, 0, 24, 0.28, 2, 40, 0.4)], water_wall: [S('fountain', true, 0, 24, 0.35, 2.5, 50, 1, 1, 5, 2, false, undefined, 0.9)],
  /** jets up to 20 m on the lake, only in the hours of the show (src/landmarks/durgam-lake/lake.ts) */ lake_jets: [S('fountain', true, 18.4, 21.6, 1, 11, 260, 1, 1, 5, 2, false, undefined, 0.82)],
}
/** A place that OpenStreetMap does not hold, or holds only as a plot. */
export interface Own { kind: string; x: number; z: number; /** metres above the ground (y: true = height in the world) */ up?: number; y?: number; name: string; from: string; /** heard only while an object of this name is in the scene */ needs?: string }
/**
 * Places of the brief of 25 December. Footprints and heights: public/world/buildings/all.json; what stands on them: the owner's aerial pictures (docs/research/apple-views.md, numbers in `from`).
 * Things on a roof lie just above the roof of the model, things on the ground outside its blocks: a ray to them would otherwise end in their own walls.
 * Accuracy of the points: on their building or plot, inside it within about 15 m, 30 m where it says guess.
 */
export const OWN: readonly Own[] = MIYAPUR ? [] : [
  { kind: 'site_top', x: -328, z: 240, up: 70, name: 'Sattva Image Tower, top slab', from: 'landmark t-hub, frame TOWER, within 30 m' },
  { kind: 'site_yard', x: -358, z: 143, name: 'Sattva Image Tower, yard towards the road', from: 'pictures 08, 19: precast parts and bars at the foot, on the road side' },
  { kind: 'site_crane', x: -365, z: 193, up: 95, name: 'Sattva Image Tower, crane', from: 'where src/towers puts the mast; two to three cranes in pictures 02, 08' },
  { kind: 'site_top', x: -585, z: -20, up: 14, name: 'site between Galaxy, IKEA and the flyover, decks', from: 'plot w764360781; guess: red decks in its north part, pictures 08, 19' },
  { kind: 'site_yard', x: -597, z: 60, name: 'site between Galaxy, IKEA and the flyover, pit', from: 'middle of plot w764360781' },
  { kind: 'site_crane', x: -610, z: 85, up: 45, name: 'site beside Galaxy, crane', from: 'guess within 30 m: yellow mast between Galaxy and the pit in picture 08' },
  { kind: 'site_top', x: -663, z: -11, up: 26, name: 'site at the Mindspace flyover, top slab', from: 'frame of src/landmarks/pit-site, within 15 m' },
  { kind: 'site_crane', x: -575, z: 40, up: 46, name: 'site at the Mindspace flyover, crane', from: 'site of src/landmarks/kc-around, within 15 m' },
  { kind: 'hum', x: -800, z: 320, up: 3, name: 'TG Transco 220 kV substation, transformer bay north', from: 'picture 11 against the hall g-779_285: bays 23 and 50 m south of it, level with its west end' },
  { kind: 'hum', x: -800, z: 346, up: 3, name: 'TG Transco 220 kV substation, transformer bay south', from: 'as above' },
  { kind: 'cooler', x: -400, z: 949, up: 14.5, name: 'Sattva Knowledge Park, six cooling towers', from: 'picture 13; block g-400_949' },
  { kind: 'cooler', x: -440, z: 922, up: 14, name: 'Sattva Knowledge Park, rows of chillers on the plant building', from: 'picture 13; block vfdef7174dd (13 m)' },
  { kind: 'cooler_dc', x: -92, z: 176, up: 34, name: 'CtrlS data centre (Pioneer Towers on the map), roof', from: 'picture 08; w296969037 (34 m)' },
  { kind: 'cooler', x: -650, z: 500, up: 30, name: 'club house of My Home Bhooja, fans along the roof', from: 'picture 10; w820206333 (29 m)' },
  { kind: 'cooler', x: -633, z: 410, up: 19, name: 'Cafe Niloufer, fans on the roof', from: 'picture 10; w1206817965 (18 m)' },
  { kind: 'temple', x: -728, z: 492.5, name: 'temple at My Home Bhooja', from: 'pictures 09, 10: west of the club house, open arcade towards the road; block v580add561c' },
  { kind: 'temple', x: 129, z: 525, name: 'Sri Abhayaanjaneya Swamy Temple, My Home Abhra', from: 'name and lane in picture 06; guess within 15 m: the pointed roof in the strip south-east of the lane' },
  { kind: 'fountain', x: -52, z: 430, name: 'fountain in the court of Knowledge City', from: 'src/landmarks/knowledge-city/court.ts (its place there is a guess)' },
  { kind: 'water_wall', x: -297.8, z: 611.4, name: 'stepped water wall beside Argus', from: 'src/landmarks/knowledge-city-west/site.ts' },
  { kind: 'fountain_small', x: 289, z: 556, name: 'ITC Kohenur, small fountains at the name wall', from: 'docs/research/corridor-knowledge.md, Inorbit Mall Road at 0 m' },
  { kind: 'lake_jets', x: 904.3, z: 274.5, name: 'Durgam Cheruvu, floating fountain', from: 'src/landmarks/durgam-lake/lake.ts', needs: 'durgam-lake:fountain' },
]
/** Points of the map without those that an own place describes better: a building plot or a substation close to one of ours. */
export function placesOf(points: readonly (readonly [string, number, number, number, string])[], own: readonly Own[] = OWN): Own[] {
  const near = (k: string, x: number, z: number) => own.some(o => (k === 'site' ? o.kind.startsWith('site_') : k === 'power' ? o.kind === 'hum' : k === o.kind) && Math.hypot(o.x - x, o.z - z) < 85)
  return [...points.filter(p => !near(p[0], p[1], p[2])).map(([kind, x, z, , name]) => ({ kind, x, z, name, from: 'OpenStreetMap' })), ...own].filter(o => SPOTS[o.kind])
}
/** Loudness of a loop at an hour: comes and goes over half an hour of the game's clock, and follows the people: nothing switches on. */
export function spotGain(s: SpotKind, h: number) {
  const inside = s.from < s.to ? h >= s.from && h < s.to : h >= s.from || h < s.to; if (!inside) return 0; const always = s.to - s.from >= 24
  return s.gain * (always ? 1 : smooth(s.from, s.from + 0.5, h) * (1 - smooth(s.to - 0.5, s.to, h))) * (s.busy ? clamp(s.busy(h), 0, 1) : 1)
}
