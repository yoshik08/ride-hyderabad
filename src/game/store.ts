// What the game layer tells the interface, and the buttons it offers. The interface agent reads this file and nothing else in src/game.
//
//   import { game, onGame, act } from '../game/store'
//
// `game` is one object, changed in place. Numbers (distance, time, meters) change every frame: read them when you draw.
// Everything that would change the layout (a goal appears, a card, a prompt) raises `game.v` and calls the onGame listeners.
// Nothing here allocates per frame, so never keep the arrays: read, draw, forget.
import type { Vehicle } from './route.ts'

export type Tone = 'good' | 'warn' | 'bad'
/** A small bar under the goal: how hot, how full, how fresh. `value` 0..1, `text` is ready to print ("61 °C"). */
export interface Meter { id: string; label: string; value: number; text: string; tone: Tone; /** the number inside `text` */ n: number }

export interface Goal {
  kind: 'job' | 'trial' | 'first'
  /** job or trial id */ id: string
  /** icon name: tiffin chai cross metro camera auto flower cycle sun book rain card flag */ icon: string
  /** "Lunch for Building 9" */ title: string
  /** what to do right now, one short line: "Ride to T-Works" */ task: string
  /** who asked, or '' */ who: string
  /** where to go now; draw it on the minimap */ x: number; y: number; z: number; target: string
  /** the way there: x,z pairs, `routeN` points, valid from point `routeAt` on. `routeV` rises when the line is a new one. routeN 0 = still looking. */
  route: Float32Array; routeN: number; routeAt: number; routeV: number
  /** Upcoming junctions indexed by remaining route length. */
  turns?: { dir:'left'|'right'|'back'; left:number }[]
  offRoute?: boolean
  /** metres left along the road */ left: number
  /** seconds left, or -1 when there is no hurry; `limit` is the whole time */ time: number; limit: number
  /** stop number, from 1, and how many */ step: number; steps: number
  /** at most two */ meters: Meter[]
  /** time trial: seconds so far and seconds ahead (-) or behind (+) your best at the last gate, NaN when there is none */ clock: number; delta: number
}
/** One line in Telugu or Hindi, always with how it sounds and what it means. */
export interface Line { text: string; lang: 'te' | 'hi'; roman: string; mean: string }
/** Something to press. Show it near the bottom middle: "[E] Talk to Salma Aunty · Lunch for T-Works". */
export interface Prompt { key: string; title: string; sub: string; icon: string; line: Line | null }
/** Shown once, for `secs` seconds, then gone. For places, finished jobs, found things, awards. Never needs a click. */
export interface Card {
  kind: 'place' | 'job' | 'fail' | 'trial' | 'found' | 'award'
  id: string; icon: string; title: string; /** name in Telugu, or '' */ te: string
  body: string; /** rupees earned, 0 = none */ rupees: number; /** small facts to print in a row: "3:12", "57 °C", "streak 4" */ bits: string[]
  line: Line | null; secs: number
}
/** Marks for the map and the minimap. */
export interface Pin { kind: 'job' | 'trial' | 'place' | 'hint'; id: string; icon: string; name: string; x: number; y: number; z: number; /** place seen, or trial with a record */ done: boolean }
/** The guided first ride. `text` says what to do ("Set off"), without key names: print the keys of the action `teach` beside it ('ride' has none). */
export interface First { teach: 'go' | 'steer' | 'brake' | 'horn' | 'ride'; text: string; sub: string; step: number; steps: number; /** 0..1, how far this lesson is done */ done: number }
export interface Skill {
  /** this ride */ metres: number; top: number; near: number; /** 0..100, how gently you ride */ smooth: number
  /** ever */ allMetres: number; allTop: number; allNear: number
}
export interface Trial { id: string; name: string; metres: number; gates: number; /** seconds */ gold: number; silver: number; bronze: number; best: number; medal: '' | 'bronze' | 'silver' | 'gold' }
export interface Award { id: string; name: string; text: string; got: boolean }
export interface Secret { id: string; name: string; hint: string; found: boolean }
export interface Seen { id: string; name: string; te: string; fact: string; seen: boolean }

export interface Game {
  /** rises with every change of layout */ v: number
  ready: boolean
  goal: Goal | null; prompt: Prompt | null; card: Card | null; first: First | null
  pins: Pin[]; skill: Skill
  rupees: number; streak: number; bestStreak: number; jobsDone: number; finished: string[]
  /** lists for the "journal" page; rebuilt only when they change */ places: Seen[]; secrets: Secret[]; awards: Award[]; trials: Trial[]
  vehicle: Vehicle
  /** a saved ride exists: offer "Carry on" */ canResume: boolean
}
export const game: Game = {
  v: 0, ready: false, goal: null, prompt: null, card: null, first: null, pins: [],
  skill: { metres: 0, top: 0, near: 0, smooth: 100, allMetres: 0, allTop: 0, allNear: 0 },
  rupees: 0, streak: 0, bestStreak: 0, jobsDone: 0, finished: [], places: [], secrets: [], awards: [], trials: [], vehicle: 'bullet', canResume: false,
}

/** Buttons. Safe to call at any time, also before the game is ready. Keys E (yes) and X (stop) do the same as `yes` and `stop`. */
export const act = {
  /** take the offer in `game.prompt` */ yes: () => {},
  /** give up the job or trial, or skip the first ride */ stop: () => {},
  /** put the rider back where they stopped last time */ resume: () => {},
  /** start the guided first ride again */ teach: () => {},
  /** forget everything saved on this computer */ forget: () => {},
}

const subs: ((g: Game) => void)[] = []
export const onGame = (f: (g: Game) => void) => { subs.push(f); return () => { const i = subs.indexOf(f); if (i >= 0) subs.splice(i, 1) } }
/** For src/game only. */
export const changed = () => { game.v++; for (let i = 0; i < subs.length; i++) try { subs[i](game) } catch (e) { console.error('[game] listener', e) } }
