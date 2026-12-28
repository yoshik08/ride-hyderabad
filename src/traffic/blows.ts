// What happens to vehicles that are hit or blow up: which one a swing meets, dents, two-wheelers thrown over with whoever sat on them, picking them
// up again, burnt-out shells. index.ts draws what this file remembers; topple.ts has the physics, harm.ts the damage table for the shader.
import type { Ctx } from '../core/types'
import type { Blows, Car, Place, Struck, Thrown } from './api'
import type { Fresh } from './fresh'
import { KIND } from './glb.ts'
import { char, graze, type Harm, meet, meetsRider, type Spot, TORN } from './harm.ts'
import type { Library } from './library'
import type { Parked, Slot } from './parked'
import { MODE, type TrafficSim } from './sim.ts'
import { Fall, Hop, outline } from './topple.ts'
import { TYPES } from './types.ts'
import { hypot2, hypot3 } from '../core/hypot.ts'

/** A vehicle that is not as it was: fallen over, thrown up, burnt. Times in seconds of the simulation. */
export interface State { fall?: Fall; hop?: Hop; /** since when it lies or stands burnt */ since: number; burnt: boolean; sink: number; /** how many went over before it in a row */ chain: number; /** frames for which it is not listed, so that its engine falls silent */ hush: number; look: number }
export interface Deps {
  s: TrafficSim; lib: Library; harm: Harm; fresh: Fresh; ground: Ctx['ground']; bus: Ctx['bus']; parked: () => Parked | null
  head: Float32Array; lean: Float32Array; bp: Float32Array; br: Float32Array; hurtOf: Uint8Array; /** 1 the driver has got out, 2 nobody is in it */ away: Uint8Array
  /** who sits on vehicle i, as drawn */ riders(i: number): Thrown[]; /** passengers of vehicle i */ passengers(i: number): number; seen(x: number, y: number, z: number): boolean
}
/** Into the space of a vehicle: undoes the turns of `place`. */
const inside = (v: number[], h: number, g: number, l: number) => { let [x, y, z] = v, c = Math.cos(h), s = Math.sin(h), a = x * c + z * s; z = z * c - x * s; x = a; c = Math.cos(g); s = Math.sin(g); a = y * c + z * s; z = z * c - y * s; y = a; c = Math.cos(l); s = Math.sin(l); return [x * c - y * s, y * c + x * s, z] }
const PARKED = 1e6, LEAN = -.13, some = (a: number, b: number) => a + Math.random() * (b - a), sign = () => Math.random() < .5 ? -1 : 1
/** guess: seconds and metres after which something is tidied away */ const LIES = 90, FAR = 60, ASHES = 240, GONE = 120

export class Hurts implements Blows {
  private d: Deps; /** of each vehicle on the road */ readonly state: (State | undefined)[]; /** parked ones with a state */ private lot = new Set<Slot>(); private nextRef = PARKED; private hulls = new Map<number, Float64Array>(); private p = new Float32Array(20); private swept = 0
  constructor(d: Deps) { this.d = d; this.state = new Array(d.s.cap).fill(undefined) }
  /** Another vehicle has this place now. */
  forget(i: number) { this.state[i] = undefined }
  private hull(sh: number) { let h = this.hulls.get(sh); if (!h) this.hulls.set(sh, h = outline(this.d.lib, sh)); return h }
  // ---- how it is drawn --------------------------------------------------------------------------------------------------------------
  /** Moves a pose (x y z heading, grade, lean, body pitch, body roll) to where the vehicle really is. */
  bend(t: State, v: Float32Array) {
    const f = t.fall, q = t.hop, c = Math.cos(v[3]), s = Math.sin(v[3])
    if (f) { v[0] += c * f.u + s * f.f; v[2] += s * f.u - c * f.f; v[1] += f.y; v[3] += f.yaw; v[5] = f.a; v[6] = v[7] = 0 }
    if (q) { v[1] += q.y; v[3] += q.yaw; v[4] += q.pitch; v[5] += q.roll } v[1] -= t.sink
  }
  /** Lies, or has burnt out: no lamps, no engine. */ dead(t: State | undefined) { return !!t && (t.burnt || !!t.fall && !t.fall.up) }
  /** The middle of one that lies, sideways from the line between its wheels. */ aside(t: State) { const f = t.fall; return f ? Math.sin(f.a) * .5 : 0 }
  private pose(i: number) { const { s, head, lean } = this.d, v = this.p; v.fill(0); v[0] = s.x[i]; v[1] = s.y[i]; v[2] = s.z[i]; v[3] = head[i]; v[4] = Math.atan(s.pitch[i]); v[5] = lean[i]; const t = this.state[i]; if (t) this.bend(t, v); return v }
  private slotPose(q: Slot) { const v = this.p; v.fill(0); v[0] = q.x; v[1] = q.y; v[2] = q.z; v[3] = q.h; v[4] = q.grade; v[5] = q.lean; if (q.state) this.bend(q.state, v); return v }
  // ---- the bat ----------------------------------------------------------------------------------------------------------------------
  /** The first vehicle a ray meets, moving or parked, gets a dent or a broken pane there; a two-wheeler goes over. */
  smash = (x: number, y: number, z: number, dx: number, dy: number, dz: number, most: number, power: number): Struck | null => {
    const { s, lib } = this.d, Q = this.d.parked(); let best: Spot | null = null, at = -1, slot: Slot | null = null
    const ask = (v: Float32Array, sh: number, seats: number, lies: boolean) => {
      const o = inside([x - v[0], y - v[1], z - v[2]], v[3], v[4], v[5]), d = inside([dx, dy, dz], v[3], v[4], v[5]), far = best?.t ?? most; let q = meet(lib, sh, o[0], o[1], o[2], d[0], d[1], d[2], far)
      if (TYPES[sh].two) {
        // tubes and gaps: whatever the barrel (and the arms behind it) would catch counts, and so does whoever sits there
        for (let k = 0; k < seats; k++) { const c = lib.shapes[sh].seats[k], t = c ? meetsRider(c, o[0], o[1], o[2], d[0], d[1], d[2], q?.t ?? far) : -1; if (t >= 0) { const g = graze(lib, sh, o[0], o[1], o[2], d[0], d[1], d[2], far, .7); if (g) { g.t = t; q = g } } }
        if (!q) { const g = lies ? inside([0, -1, 0], v[3], v[4], v[5]) : null; q = graze(lib, sh, o[0], o[1], o[2], d[0], d[1], d[2], far, .3, g ? .75 : 0, g?.[0], g?.[1], g?.[2]) }
      }
      if (q) best = q; return !!q
    }
    for (let i = 0; i < s.cap; i++) if (s.on[i] && hypot2(s.x[i] - x, s.z[i] - z) < s.hl[i] + most + 1 && Math.abs(s.y[i] - y) < 5) { const t = this.state[i]; if (ask(this.pose(i), s.type[i], this.d.away[i] ? 0 : 1 + this.d.passengers(i), !!t?.fall && !t.fall.up)) { at = i; slot = null } }
    if (Q) for (const q of Q.list) if (hypot2(q.x - x, q.z - z) < TYPES[q.type].L / 2 + most + 1 && Math.abs(q.y - y) < 5 && ask(this.slotPose(q), q.type, 0, !!q.state?.fall && !q.state.fall.up)) { slot = q; at = -1 }
    if (!best) return null; const b = best as Spot, sh = slot ? (slot as Slot).type : s.type[at], t = TYPES[sh], row = this.row(slot ?? at), H = this.d.harm, burnt = H.burnt(row)
    const lamps = lib.shapes[sh], whole = () => t.two ? [...lamps.head, ...lamps.tail].filter(l => !H.dark(row, l.x, l.y, l.z)).length : 0, had = whole()
    let what: Struck['what'] = burnt ? 'metal' : b.kind === KIND.GLASS ? 'glass' : b.kind === KIND.HEAD || b.kind === KIND.TAIL || b.kind === KIND.IND ? 'lamp' : 'metal', broke = H.add(row, b, power, t.two), down = false, thrown: Thrown[] | undefined
    if (t.two) { this.tear(row, sh, b); if (!burnt && whole() < had) { what = 'lamp'; broke = true } }
    if (slot) { const q = slot as Slot; if (t.car && !q.state?.burnt && !(q.alarm! > s.time)) q.alarm = s.time + 8 } else if (!t.two) { this.d.br[at] += Math.sign(b.dx) * -.02 * power; this.d.bp[at] += b.dz * -.012 * power }
    if (t.two) { if (!slot && !this.d.away[at] && !this.state[at]) thrown = this.d.riders(at); down = this.push(slot ?? at, dx, dz, power, b) }
    return { t: b.t, x: x + dx * b.t, y: y + dy * b.t, z: z + dz * b.t, what, broke, blows: H.count(row), id: slot ? 0 : this.d.fresh.id(at), ref: this.ref(slot ?? at), key: t.key, two: t.two, big: t.big, down: down || undefined, thrown: thrown?.length ? thrown : undefined }
  }
  /** Row of the damage table for this vehicle. Whoever loses theirs is whole again. */
  private row(who: number | Slot) {
    const { s, harm, fresh, hurtOf } = this.d, me = s.me, id = typeof who === 'number' ? fresh.id(who) : who
    const [r, lost] = harm.take(id, s.time, w => { const q = typeof w === 'number' ? fresh.place(w) : -1, X = q >= 0 ? s.x[q] : (w as Slot).x, Z = q >= 0 ? s.z[q] : (w as Slot).z; return hypot2(X - me.x, Z - me.z) < 60 })
    if (typeof lost === 'number') { const k = fresh.place(lost); if (k >= 0) { hurtOf[k] = 0; if (this.state[k]?.burnt) s.gone(k) } } else if (lost) { const q = lost as Slot; q.hurt = 0; if (q.state?.burnt) this.mend(q) }
    if (typeof who === 'number') hurtOf[who] = r; else who.hurt = r; return r
  }
  /** Mirrors, indicators and the plate do not stand a blow close by. */
  private tear(row: number, sh: number, b: Spot) {
    const q = this.d.lib.shapes[sh], near = (x: number, y: number, z: number, r: number) => hypot3(b.x - x, b.y - y, b.z - z) < r; let bits = 0
    if (near(.28, 1.08, -.36, .42)) bits |= TORN.MR; if (near(-.28, 1.08, -.36, .42)) bits |= TORN.ML; const p = q.plates.rear ?? q.plates.front; if (p && near(p.x, p.y, p.z, .4)) bits |= TORN.PLATE
    for (const l of q.ind) if (near(l.x, l.y, l.z, .34)) bits |= l.z < 0 ? l.x > 0 ? TORN.FR : TORN.FL : l.x > 0 ? TORN.RR : TORN.RL; if (bits) this.d.harm.tear(row, bits)
  }
  private make(who: number | Slot): State { const old = typeof who === 'number' ? this.state[who] : who.state; if (old) return old; const t: State = { since: this.d.s.time, burnt: false, sink: 0, chain: 0, hush: 0, look: 0 }; if (typeof who === 'number') this.state[who] = t; else { who.state = t; this.lot.add(who) } return t }
  /** The blow throws it over, or shoves it if it lies already. True if it stood. */
  private push(who: number | Slot, dx: number, dz: number, power: number, b: Spot) {
    const { s, head, lean } = this.d, road = typeof who === 'number', t = this.make(who), h = (road ? head[who] : who.h) + (t.fall?.yaw ?? 0), c = Math.cos(h), n = Math.sin(h), side = dx * c + dz * n, along = dx * n - dz * c, stood = !t.fall || t.fall.up, type = road ? s.type[who] : who.type
    t.fall ??= new Fall(this.hull(type), road ? lean[who] : who.lean, road ? 0 : LEAN); const f = t.fall, l = road ? lean[who] : who.lean; this.floor(who, t, Math.abs(side) > .15 ? Math.sign(side) : Math.sign(l) || 1); if (t.burnt) power *= .6
    if (stood) t.chain = 0; f.hit(Math.abs(side) > .15 ? Math.sign(side) : Math.sign(l) || 1, power, Math.max(-.9, Math.min(.9, -b.z)), along); if (!road) this.beside(who, f); if (stood) this.laid(who, t); return stood
  }
  /** The machine next to a parked one, on the side it falls to. */
  private beside(q: Slot, f: Fall) {
    const c = Math.cos(q.h), n = Math.sin(q.h); let best: Slot | null = null, at = 1.15; for (const o of this.d.parked()!.list) { if (o === q || Math.abs(o.x - q.x) > 2 || Math.abs(o.z - q.z) > 2 || Math.abs(o.y - q.y) > .4) continue; const X = o.x - q.x, Z = o.z - q.z, u = (X * c + Z * n) * f.side, a = Math.abs(X * n - Z * c); if (u > .25 && u < at && a < .9 && TYPES[o.type].two) { at = u; best = o } }
    this.next.set(q, best); const l = best?.state?.fall; f.next = !best ? null : l && !l.up ? { at: at - .15, up: .3 } : { at: at - .27, up: Infinity }
  }
  private next = new Map<Slot, Slot | null>()
  /** It has come down on the one beside it, which goes over in its turn; after a few the push is spent and the last one only leans on the next. guess: how many */
  private touched(q: Slot, f: Fall) { f.touch = false; const o = this.next.get(q); const chain = q.state!.chain; if (!o || chain >= 4 || o.state?.fall && !o.state.fall.up || o.state?.burnt || f.next?.up !== Infinity) return; const t = this.make(o); t.chain = chain + 1; t.fall ??= new Fall(this.hull(o.type), o.lean, LEAN); this.floor(o, t, f.side); t.fall.hit(f.side, .1, 0, 0); this.beside(o, t.fall); this.laid(o, t); f.next = { at: f.next.at + .12, up: .3 } }
  /** It is on its way down: nobody on it, out of the traffic, its wall low. */
  private laid(who: number | Slot, t: State) { t.since = this.d.s.time; t.hush = 30; if (typeof who === 'number') { this.d.away[who] = 2; this.d.s.keep(who); if (TYPES[this.d.s.type[who]].two) this.d.s.hw[who] = .8 } else { if (TYPES[who.type].two) who.low = true; this.d.parked()?.rewall(who) } }
  private floor(who: number | Slot, t: State, side: number) { const { s, ground, head } = this.d, road = typeof who === 'number', x = road ? s.x[who] : who.x, y = road ? s.y[who] : who.y, z = road ? s.z[who] : who.z, h = road ? head[who] : who.h, a = ground.at(x, z, y + .5).y, b = ground.at(x + Math.cos(h) * side * .8, z + Math.sin(h) * side * .8, y + .5).y; t.fall!.floor(0, Math.abs(b - a) < .5 ? (b - a) / .8 * side : 0) }
  // ---- numbers ----------------------------------------------------------------------------------------------------------------------
  private ref(who: number | Slot) { return typeof who === 'number' ? this.d.fresh.id(who) : who.ref ??= this.nextRef++ }
  private find(ref: number): number | Slot | null { if (ref >= PARKED) { return this.d.parked()?.find(ref) ?? null } const i = this.d.fresh.place(ref); return i >= 0 && this.d.s.on[i] ? i : null }
  private place(who: number | Slot): Place {
    const { s, fresh } = this.d, road = typeof who === 'number', sh = road ? s.type[who] : who.type, t = TYPES[sh], q = road ? this.state[who] : who.state, v = road ? this.pose(who) : this.slotPose(who), lies = !!q?.fall && !q.fall.up, m = q && lies ? this.aside(q) : 0
    return { x: v[0] + Math.cos(v[3]) * m, y: lies || q?.hop ? (road ? s.y[who] : who.y) : v[1], z: v[2] + Math.sin(v[3]) * m, h: v[3], hl: t.L / 2, hw: lies ? .55 : t.W / 2, hh: lies ? .6 : t.H, two: t.two, big: t.big, key: t.key, id: road ? fresh.id(who) : 0, burnt: !!q?.burnt }
  }
  spot = (ref: number): Place | null => { const q = this.find(ref); return q === null ? null : this.place(q) }
  around = (x: number, z: number, r: number): number[] => {
    const { s } = this.d, out: [number, number][] = [], ask = (X: number, Z: number, who: number | Slot) => { const d = hypot2(X - x, Z - z); if (d < r) out.push([d, this.ref(who)]) }
    for (let i = 0; i < s.cap; i++) if (s.on[i]) ask(s.x[i], s.z[i], i); for (const q of this.d.parked()?.list ?? []) ask(q.x, q.z, q); return out.sort((a, b) => a[0] - b[0]).map(q => q[1])
  }
  car = (id: number): Car | null => {
    const { s, fresh, head, lib } = this.d, i = fresh.place(id); if (i < 0 || !s.on[i]) return null; const t = TYPES[s.type[i]], u = s.seed[i], v = Math.sin(u * 613.7 + 9 * 41.17) * 24634.63, q = this.state[i], f = q?.fall
    const c: Car = { x: s.x[i], y: s.y[i], z: s.z[i], h: head[i], hl: s.hl[i], hw: t.W / 2, v: s.v[i], seat: lib.shapes[s.type[i]].seats[0]?.z ?? -t.L * .05, woman: !!t.car && v - Math.floor(v) < .12, seed: u, key: t.key, two: t.two, big: t.big, held: s.mode[i] === MODE.HELD || !!s.kept[i], lies: f && !f.up ? f.side : 0 }
    if (q) { const p = this.pose(i); c.x = p[0]; c.z = p[2]; c.h = p[3] } return c
  }
  hold = (id: number, secs: number) => { const i = this.d.fresh.place(id); return i >= 0 && this.d.s.stay(i, secs) }
  release = (id: number) => { const i = this.d.fresh.place(id); if (i >= 0) this.d.s.release(i) }
  empty = (id: number, on: boolean) => { const i = this.d.fresh.place(id), a = this.d.away; if (i >= 0 && (on || !this.dead(this.state[i]))) a[i] = on ? Math.max(1, a[i]) : 0 }
  bail = (id: number): number => { const i = this.d.fresh.place(id); if (i < 0 || !this.d.s.on[i]) return 0; const n = this.d.away[i] === 2 ? 0 : this.d.passengers(i); this.d.away[i] = 2; return n }
  /** Somebody picks a two-wheeler up. */
  lift = (id: number, k: number) => {
    const i = id >= PARKED ? -1 : this.d.fresh.place(id), who = i >= 0 ? i : this.find(id), t = who === null ? undefined : typeof who === 'number' ? this.state[who] : who.state; if (who === null || !t?.fall || t.burnt || t.fall.up) return
    t.fall.lift(k); if (!t.fall.up) return; if (typeof who === 'number') this.d.s.upright(who); else { who.low = false; this.d.parked()?.rewall(who) }
  }
  // ---- fire -------------------------------------------------------------------------------------------------------------------------
  /** It blows up. guess: how high a car hops; films show more, real tanks burn rather than burst. */
  wreck = (ref: number) => {
    const who = this.find(ref); if (who === null) return; const { s, harm, lib } = this.d, road = typeof who === 'number', sh = road ? s.type[who] : who.type, t = TYPES[sh], q = this.make(who); if (q.burnt) return
    const row = this.row(who); q.burnt = true; q.since = s.time; char(harm, row, lib, sh); if (!road) who.alarm = 0
    if (t.two) { harm.tear(row, 127); q.fall ??= new Fall(this.hull(sh), road ? this.d.lean[who] : who.lean, 0); const side = q.fall.lying ? q.fall.side : sign(); this.floor(who, q, side); q.fall.burst(side, some(3.6, 4.4), some(5, 8)) }
    else { q.hop = new Hop(t.L / 2, t.W / 2); const up = t.big ? some(2.5, 2.8) : t.mass > 2200 ? some(3.2, 3.6) : some(4.3, 4.8), k = t.big ? .4 : 1; q.hop.burst(up, k * sign() * some(.08, .28), k * sign() * some(.15, .42), k * sign() * some(.05, .35)) }
    this.laid(who, q)
  }
  // ---- once a frame -----------------------------------------------------------------------------------------------------------------
  step(dt: number) {
    const { s, hurtOf } = this.d, sweep = (this.swept += dt) > 1; if (sweep) this.swept = 0
    for (let i = 0; i < s.cap; i++) { const t = this.state[i]; if (!t) continue; if (!s.on[i]) { this.state[i] = undefined; continue } this.move(t, i, hurtOf[i], dt)
      const f = t.fall; if (f?.up && s.mode[i] !== MODE.HELD) { this.d.away[i] = 0; if (f.home(.6 * dt * Math.min(1, s.v[i]))) this.state[i] = undefined; continue }
      if (sweep && this.over(t, s.x[i], s.y[i], s.z[i])) s.gone(i) }
    for (const q of this.lot) { const t = q.state!; this.move(t, q, q.hurt ?? 0, dt); if (sweep && this.over(t, q.x, q.y, q.z)) this.mend(q) }
  }
  private move(t: State, who: number | Slot, row: number, dt: number) {
    if (t.hush) t.hush--; if (t.burnt && t.sink < .08 && !t.fall) t.sink = Math.min(.08, t.sink + dt * .25); const f = t.fall, q = t.hop
    if (f?.live) { f.step(dt); if (f.touch && typeof who !== 'number') this.touched(who, f); if (f.knock > .9 && f.lying) { const n = Math.sin(f.a) > 0 ? 1 : -1; this.d.harm.scrape(row, n); this.d.harm.tear(row, n > 0 ? TORN.MR | TORN.FR | TORN.RR : TORN.ML | TORN.FL | TORN.RL); this.thud(who, f.knock / 3); f.knock = 0 } }
    if (q?.live) { q.step(dt); if (q.knock > 1.5) { this.thud(who, q.knock / 4); q.knock = 0 } }
  }
  private thud(who: number | Slot, k: number) { const { s, bus } = this.d, t = typeof who === 'number' ? this.state[who]! : who.state!; if (s.time < t.look) return; t.look = s.time + .25; bus.emit('sound', { id: 'bump_hard', x: typeof who === 'number' ? s.x[who] : who.x, y: (typeof who === 'number' ? s.y[who] : who.y) + .2, z: typeof who === 'number' ? s.z[who] : who.z, gain: Math.min(1, .35 + k * .6) }) }
  /** Long enough, and nobody looks: tidy it away. */
  private over(t: State, x: number, y: number, z: number) { const { s, seen } = this.d, D = hypot2(x - s.me.x, z - s.me.z), age = s.time - t.since; if (D > 260) return true; if (!t.burnt && t.fall?.up) return false; return (t.burnt ? D > GONE || age > ASHES && D > 25 : age > LIES && D > FAR) && !seen(x, y, z) }
  /** A parked one is as it was. */
  private mend(q: Slot) { this.d.harm.clear(this.d.harm.rowOf(q)); q.hurt = q.alarm = 0; q.state = undefined; q.low = false; this.lot.delete(q); this.next.delete(q); this.d.parked()?.rewall(q) }
}
