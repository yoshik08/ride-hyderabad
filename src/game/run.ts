// One job from the first "yes" to the last thank-you. Pure: no three.js, no DOM.
import { MIYAPUR } from '../districts/active.ts'
import { RULES, payFor, type Job, type Rules, type Stop } from './jobs.ts'
import type { Atlas, Halt } from './atlas.ts'
import { slop, type Motion, type PlayerView } from './motion.ts'
import { Follow, rideTime, tip, type Route, type Router, type Spot, type Vehicle } from './route.ts'

/** Hands route searches to the router one after the other, a slice a frame. */
export class Planner {
  private r: Router; private q: { a: Spot; b: Spot; veh: Vehicle; heading: number; reach: number; done: (r: Route | null) => void }[] = []; private cur: (typeof this.q)[0] | null = null
  constructor(r: Router) { this.r = r }
  ask(a: Spot, b: Spot, veh: Vehicle, done: (r: Route | null) => void, heading = NaN, reach = 6) { this.q.push({ a: { ...a }, b, veh, heading, reach, done }) }
  /** A whole chain, leg after leg. */
  chain(spots: Spot[], veh: Vehicle, done: (legs: (Route | null)[]) => void, heading = NaN, reach = 6) { const out: (Route | null)[] = [], go = (a: Spot, i: number) => { if (i >= spots.length) done(out); else this.ask(a, spots[i], veh, r => { out.push(r); go(r ? tip(r) : spots[i], i + 1) }, i === 1 ? heading : NaN, reach) }; go(spots[0], 1) }
  clear() { this.q.length = 0; this.cur = null; this.r.busy = false }
  get idle() { return !this.cur && !this.q.length }
  step(n = 50) {
    if (!this.cur) { const c = this.cur = this.q.shift() ?? null; if (!c) return; if (!this.r.begin(c.a, c.b, c.veh, c.heading, c.reach)) { this.cur = null; c.done(null); return } }
    const c = this.cur!, got = this.r.step(n); if (got || !this.r.busy) { this.cur = null; c.done(got) }
  }
}

/** Metres from the marker within which one has arrived. Covers the width of the road. */
export const REACH = 13
export const PHOTO = { reach: 20, turn: 40, hold: 1.4 }
/** The clock of a job: expected riding time with room to spare. */
export const jobLimit = (j: Job, legs: Route[], veh: Vehicle) => !j.slack ? 0 : Math.ceil((legs.reduce((s, r) => s + rideTime(r, veh), 0) * j.slack + 20 + (j.extra ?? 0)) / 5) * 5
const near = (p: { x: number; y: number; z: number }, h: Halt) => { const a = Math.hypot(p.x - h.mx, p.z - h.mz), b = Math.hypot(p.x - h.x, p.z - h.z) - Math.max(0, h.hw - 3); return Math.max(0, Math.min(a, b)) + (Math.abs(p.y - h.y) > 3.5 && h.y !== 0 ? 50 : 0) }

export type Event = '' | 'ready' | 'stop' | 'done' | 'fail'
export class JobRun {
  readonly job: Job; readonly rules: Rules; readonly veh: Vehicle; readonly halts: Halt[]
  phase: 'plan' | 'ride' | 'done' | 'fail' = 'plan'; legs: (Route | null)[] = []; i = 0
  /** seconds on the clock; it starts when the wheels do */ t = 0; limit = 0; private waited = 0; private rolling = false
  /** 0..1, what is left of the load */ load = 1; crashes = 0; metres = 0
  /** photo being taken, 0..1 */ aim = 0; readonly follow = new Follow(); reason: '' | 'time' | 'spill' | 'lost' | 'route' = ''
  /** set by the follower of an escort */ astray = 0
  private offFor = 0; private askAt = 0; private asked = 0; private plan: Planner; routeV = 0
  constructor(job: Job, atlas: Atlas, plan: Planner, veh: Vehicle, p: PlayerView) {
    this.job = job; this.rules = job.rules ?? RULES[job.kind]; this.veh = veh; this.plan = plan; this.halts = job.to.map(s => atlas.get(s.at)); this.legs = job.to.map(() => null)
    plan.chain([{ x: p.x, y: p.y, z: p.z }, ...this.halts], veh, legs => { this.legs = legs; this.begin(legs.some(r => !r)) }, p.heading)
  }
  get stop(): Stop { return this.job.to[Math.min(this.i, this.job.to.length - 1)] }
  get halt(): Halt { return this.halts[Math.min(this.i, this.halts.length - 1)] }
  private started = false
  private begin(bad: boolean) {
    // Without a road graph one can still ride there: allow for a crooked way.
    const legs = this.legs.filter(r => r) as Route[]; this.metres = legs.reduce((s, r) => s + r.len, 0); this.limit = jobLimit(this.job, legs, this.veh); if (bad && this.job.slack) this.limit += 240
    this.phase = 'ride'; this.started = true; this.follow.set(this.legs[this.i]); this.routeV++
  }
  /** Degrees or per cent of the thing that cools, for the meter. */
  get heat() { const h = this.rules.heat; if (!h) return 0; if (!this.limit) return h.from; const k = Math.log((h.from - h.room) / (h.to - h.room)) / this.limit; return h.room + (h.from - h.room) * Math.exp(-k * this.t) }
  get left() { return this.limit ? Math.max(0, this.limit - this.t) : -1 }
  /** How well it went, 0..1. */
  get quality() { const time = this.limit ? Math.min(1, this.left / this.limit * 2.2) : 1, load = this.rules.spill ? this.load : Math.max(0, 1 - this.crashes * 0.25); return Math.max(0, Math.min(1, load * 0.65 + time * 0.35)) }
  pay(streak: number) { return payFor(this.job, this.metres, this.quality, streak) }
  update(dt: number, p: PlayerView, m: Motion): Event {
    if (this.phase === 'plan' || this.phase === 'done' || this.phase === 'fail') return ''
    if (this.started) { this.started = false; return 'ready' }
    if (m.crashed) { this.crashes++; if (this.rules.spill) this.load -= 0.28 * this.rules.spill.ease }
    if (!this.rolling) { this.waited += dt; if (Math.abs(p.speed) > 1.2 || this.waited > 10) this.rolling = true } else this.t += dt
    const s = this.rules.spill
    if (s && p.mode !== 'crash') { let v = slop(m, p.lean) * s.ease; if (this.rules.wind && p.speed > this.rules.wind) v += (p.speed - this.rules.wind) * 0.01; this.load -= v * dt }
    if (this.load < 0) this.load = 0
    if (s && this.load < s.keep) return this.end('spill'); if (this.limit && this.t > this.limit) return this.end('time')
    if (this.astray > 45) return this.end('lost')
    // Off the line for a while: look for a new way from here. The clock does not change.
    const f = this.follow; f.update(p.x, p.y, p.z); this.askAt += dt; this.offFor = f.off > (MIYAPUR?25:40) || m.jumped ? this.offFor + dt : 0
    if ((this.offFor > 1.2 || (!f.route && this.askAt > 6)) && this.askAt > 3 && this.plan.idle) { this.askAt = 0; this.offFor = 0; const k = this.i, n = ++this.asked; this.plan.ask(p, this.halt, this.veh, r => { if (r && k === this.i && n === this.asked && this.phase === 'ride') { f.set(r); this.routeV++ } }, p.heading) }
    return this.arrived(dt, p) ? this.next() : ''
  }
  private arrived(dt: number, p: PlayerView) {
    const s = this.stop, h = this.halt, d = near(p, h)
    if (s.how === 'photo') { let a = Math.abs(p.heading - (s.look ?? p.heading)) % 360; if (a > 180) a = 360 - a; if (d < PHOTO.reach && Math.abs(p.speed) < 0.9 && a < PHOTO.turn) this.aim += dt / PHOTO.hold; else this.aim = Math.max(0, this.aim - dt); return this.aim >= 1 }
    return s.how === 'pass' ? d < 17 : d < REACH && Math.abs(p.speed) < 1.8 && p.mode !== 'crash'
  }
  /** Metres to the stop, along the road when known. */
  distance(p: PlayerView) { const d = Math.hypot(p.x - this.halt.mx, p.z - this.halt.mz); return this.follow.route ? Math.max(d, this.follow.left) : d }
  private next(): Event { this.i++; this.aim = 0; if (this.i >= this.halts.length) { this.i = this.halts.length - 1; this.phase = 'done'; return 'done' } this.follow.set(this.legs[this.i]); this.routeV++; this.askAt = 0; return 'stop' }
  private end(why: 'time' | 'spill' | 'lost'): Event { this.reason = why; this.phase = 'fail'; return 'fail' }
}

/** A vehicle that follows the rider's own tracks, so it never leaves the road the rider took. */
export class Tail {
  x = 0; y = 0; z = 0; /** radians, 0 north, clockwise */ heading = 0; speed = 0; /** metres behind */ gap = 0; /** seconds out of sight */ astray = 0
  private tx = new Float32Array(1024); private ty = new Float32Array(1024); private tz = new Float32Array(1024); private a = 0; private b = 0
  start(x: number, y: number, z: number, heading: number) { this.x = x; this.y = y; this.z = z; this.heading = heading * Math.PI / 180; this.speed = 0; this.astray = 0; this.a = this.b = 0 }
  update(dt: number, p: { x: number; y: number; z: number; speed: number }) {
    const M = 1023, l = (this.b - 1) & M; if (this.a === this.b || Math.hypot(p.x - this.tx[l], p.z - this.tz[l]) > 1.5) { this.tx[this.b & M] = p.x; this.ty[this.b & M] = p.y; this.tz[this.b & M] = p.z; this.b++; if (this.b - this.a > 1000) this.a = this.b - 1000 }
    const dx = p.x - this.x, dz = p.z - this.z; this.gap = Math.sqrt(dx * dx + dz * dz)
    // Pull off at most as an auto can, stop 6 m short of the rider.
    const want = this.gap < 6 ? 0 : Math.min(10.5, (this.gap - 6) * 0.7 + Math.max(0, p.speed) * 0.4), acc = want > this.speed ? 1.6 : -4; this.speed = acc > 0 ? Math.min(want, this.speed + acc * dt) : Math.max(want, this.speed + acc * dt)
    let step = this.speed * dt
    while (step > 0 && this.a < this.b) { const k = this.a & M, ex = this.tx[k] - this.x, ez = this.tz[k] - this.z, d = Math.sqrt(ex * ex + ez * ez); if (d < 0.2) { this.a++; continue } const g = Math.min(1, step / d); this.x += ex * g; this.z += ez * g; this.y += (this.ty[k] - this.y) * g; let t = Math.atan2(ex, -ez) - this.heading; t -= Math.round(t / (2 * Math.PI)) * 2 * Math.PI; this.heading += t * Math.min(1, dt * 5); step -= d * g; if (g >= 1) this.a++; else break }
    this.astray = this.gap > 120 ? this.astray + dt : Math.max(0, this.astray - dt * 3)
  }
}
/** Expected seconds of a job for the lists. */
export const jobTime = (legs: Route[], veh: Vehicle) => legs.reduce((s, r) => s + rideTime(r, veh), 0)
