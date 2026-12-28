// The first ride: five small lessons learned by doing, from Knowledge City past Inorbit to the middle of the cable bridge, while the sun goes golden. Pure.
import { MIYAPUR, start } from '../districts/active.ts'
import { schoolLessons, schoolProgress } from '../districts/miyapur/lesson.ts'
import type { First } from './store.ts'
import { toX, toZ } from '../core/geo.ts'
/** Where it begins: Inorbit Mall Road in front of Sattva Knowledge City, its towers on the right, Inorbit and the lake ahead (the user's wish; the same point as START in core/main.ts). */
export const BEGIN = start
/** Mid-water on the carriageway that leaves the Inorbit side (OSM way 852586032). */
export const END = MIYAPUR ? { x:621.9, z:-56.6, deck:false } : { x: toX(78.38994), z: toZ(17.43177), deck: true }
/** Golden hour: the sun stands about 5 degrees high in core/env.ts. */
export const GOLD = 17.4
export const DESTINATION = MIYAPUR
  ? { id:'community', icon:'book', name:'MRWA Community Center', task:'Stop at the book exchange' }
  : { id:'bridge', icon:'bridge', name:'Cable bridge', task:'To the cable bridge' }
export type Lesson = { teach: First['teach']; text: string; sub: string; /** seconds after which it lets one go on anyway */ long: number }
export const LESSONS: Lesson[] = MIYAPUR ? schoolLessons : [
  { teach: 'go', text: 'Set off', sub: 'Knowledge City is on your right, Inorbit and the lake are ahead.', long: 25 },
  { teach: 'steer', text: 'Lean left, then right', sub: 'Keep to the left side of the road. Everybody does, mostly.', long: 14 },
  { teach: 'brake', text: 'Brake once, softly', sub: 'One day there will be chai on the back.', long: 12 },
  { teach: 'horn', text: 'Say hello with the bell', sub: 'In Hyderabad this is a greeting.', long: 12 },
  { teach: 'ride', text: 'Now ride on to the cable bridge', sub: 'The sun is doing the rest.', long: 1e9 },
]
export interface Hands { throttle: number; brake: number; steer: number; horn: boolean }
export class FirstRide {
  i = 0; t = 0; all = 0; done = 0; private l = 0; private r = 0; private from = 0; private horn = false; private far0 = 0; far = 0; readonly view: First = { teach: 'go', text: '', sub: '', step: 1, steps: LESSONS.length, done: 0 }
  constructor() { this.show() }
  private show() { const l = LESSONS[this.i], v = this.view; v.teach = l.teach; v.text = l.text; v.sub = l.sub; v.step = this.i + 1; v.done = 0 }
  /** Returns 'next' when the lesson changed, 'end' on the bridge, 'away' if the rider went for a ride of their own. */
  update(dt: number, p: { x: number; z: number; speed: number }, h: Hands): '' | 'next' | 'end' | 'away' {
    this.t += dt; this.all += dt; this.far = Math.hypot(p.x - END.x, p.z - END.z); if (!this.far0) this.far0 = this.far; const v = Math.abs(p.speed); let d = 0
    if (h.horn) this.horn = true
    if (MIYAPUR) {
      if (this.i===1 && h.brake>.1 && v>.3) this.from+=dt
      d=schoolProgress(this.i,p.x,p.z,v,this.from,this.far)
    } else switch (LESSONS[this.i].teach) {
      case 'go': d = Math.min(1, v / 3); break
      case 'steer': if (v > 1) { if (h.steer < -0.2) this.l += dt; if (h.steer > 0.2) this.r += dt } d = Math.min(1, this.l / 0.25) * 0.5 + Math.min(1, this.r / 0.25) * 0.5; break
      case 'brake': if (h.brake > 0.1 && v > 0.5) this.from += dt; d = Math.min(1, this.from / 0.35); break
      case 'horn': d = this.horn ? 1 : 0; break
      case 'ride': d = Math.max(0, Math.min(1, 1 - (this.far - 14) / Math.max(30, this.far0 - 14)))
    }
    this.view.done = this.done = d
    if (MIYAPUR ? this.far<9 && v<.56 : this.far<16) return 'end'
    if ((MIYAPUR && this.i<4 && (p.z>168 || p.x>658 || p.x<582)) || this.far > this.far0 + 260 || this.all > 420) return 'away'
    if (this.i < LESSONS.length - 1 && (d >= 1 || (this.t > LESSONS[this.i].long && v > 1))) { this.i++; this.t = 0; this.show(); return 'next' }
    return ''
  }
}
