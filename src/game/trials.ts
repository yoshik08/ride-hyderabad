// Time trials on real roads, with a ghost of the best run. Pure.
import { GACHIBOWLI, MIYAPUR } from '../districts/active.ts'
import { GACHIBOWLI_TRIALS } from '../districts/gachibowli/routes.ts'
import { MIYAPUR_TRIALS } from '../districts/miyapur/routes.ts'
import { headingDir, toX, toZ } from '../core/geo.ts'
import { Follow, join, type Route, type Spot, type Vehicle } from './route.ts'

export interface TrialDef { id: string; name: string; about: string; /** points the route must pass, from OSM */ via: [lat: number, lon: number, deck?: 1][] }
export const TRIALS: readonly TrialDef[] = MIYAPUR ? MIYAPUR_TRIALS : [
  ...(GACHIBOWLI ? GACHIBOWLI_TRIALS : []),
  { id: 'sprint', name: 'Bridge sprint', about: 'From Inorbit down to the lake, over the cable bridge and off at Road No. 45.', via: [[17.43319, 78.38566], [17.43177, 78.38994, 1], [17.4351401, 78.3948058]] },
  { id: 'flyover', name: 'HITEC flyover loop', about: 'Past Cyber Towers over the flyover, round, and back over it.', via: [[17.4481, 78.378618], [17.4531431, 78.3826067, 1], [17.4528622, 78.3823916, 1], [17.44619, 78.37756]] },
  { id: 'circuit', name: 'Knowledge City circuit', about: 'Round the glass: T-Hub, Knowledge City, Inorbit Mall Road, T-Works and home.', via: [[17.43297, 78.37934], [17.43183, 78.38164], [17.43528, 78.37774], [17.43297, 78.37934]] },
  { id: 'lake', name: 'Round the Secret Lake', about: 'Over the bridge, through Kavuri Hills and down the lake road.', via: [[17.4313, 78.38803, 1], [17.43177, 78.38994, 1], [17.4351401, 78.3948058], [17.4388, 78.389], [17.43382, 78.38826], [17.43127, 78.38823]] },
]
export const viaSpots = (t: TrialDef): Spot[] => t.via.map(([la, lo, d]) => ({ x: toX(lo), z: toZ(la), deck: !!d }))
/** Trials pass their points on the very road named, not on the one beside it. */
export const VIA = 0.5
export interface Gate { x: number; y: number; z: number; /** degrees */ heading: number; /** half width */ hw: number; /** metres from the start */ at: number }
export interface Course { def: TrialDef; route: Route; gates: Gate[] }
/** Medal times. Racing pace on an empty road; the gold needs a clean line, not luck. */
export const medals = (r: Route, veh: Vehicle) => { const c = r.turns * 1.8 + 4, t = r.ride[veh]; return { gold: Math.round(t * 0.78 + c), silver: Math.round(t * 0.95 + c), bronze: Math.round(t * 1.3 + c) } }
export const medalOf = (t: number, m: { gold: number; silver: number; bronze: number }) => t <= m.gold ? 'gold' : t <= m.silver ? 'silver' : t <= m.bronze ? 'bronze' : ''
/** Gates every 200 m or so, never in the middle of a corner. The first is the start, the last the finish. */
export function course(def: TrialDef, legs: Route[], width = (_e: number) => 7): Course {
  const route = join(legs), n = Math.max(3, Math.round(route.len / 210)), gates: Gate[] = []
  for (let k = 0; k <= n; k++) {
    let best = -1, score = 1e9; const want = Math.min(route.len - 1, Math.max(1, route.len * k / n)), slack = k && k < n ? 45 : 0.1
    for (let i = 0; i < route.n - 1; i++) { const mid = (route.cum[i] + route.cum[i + 1]) / 2, L = route.cum[i + 1] - route.cum[i]; const at = route.cum[i] <= want && route.cum[i + 1] >= want ? want : mid; if (Math.abs(at - want) > slack) continue; const bend = i && i + 2 < route.n ? Math.abs(turn(route, i - 1, i) + turn(route, i, i + 1)) : 0, s = bend * 60 + Math.abs(at - want) - Math.min(L, 10); if (s < score) { score = s; best = i } }
    const i = Math.max(0, best), L = route.cum[i + 1] - route.cum[i] || 1, at = route.cum[i] <= want && route.cum[i + 1] >= want ? want : (route.cum[i] + route.cum[i + 1]) / 2, t = (at - route.cum[i]) / L
    gates.push({ x: route.x[i] + (route.x[i + 1] - route.x[i]) * t, y: route.y[i] + (route.y[i + 1] - route.y[i]) * t, z: route.z[i] + (route.z[i + 1] - route.z[i]) * t, heading: (Math.atan2(route.x[i + 1] - route.x[i], -(route.z[i + 1] - route.z[i])) * 180 / Math.PI + 360) % 360, hw: Math.max(2.6, Math.min(7.5, width(route.edges[0]) / 2 + 0.4)), at })
  }
  return { def, route, gates }
}
const turn = (r: Route, a: number, b: number) => { const h0 = Math.atan2(r.x[a + 1] - r.x[a], -(r.z[a + 1] - r.z[a])), h1 = Math.atan2(r.x[b + 1] - r.x[b], -(r.z[b + 1] - r.z[b])); let d = h1 - h0; d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI; return d }

// ---- Ghost: five numbers four times a second, as small steps, so a three-minute run is about 5 kB of text.
export const HZ = 4
/** seconds; a run longer than this is called off, so the ghost always holds the whole run */
const MAX = 1200
const S = 5
export class Recorder {
  private d = new Int32Array(S * HZ * MAX); n = 0; private next = 0
  reset() { this.n = 0; this.next = 0 }
  add(t: number, x: number, y: number, z: number, heading: number, lean: number) { while (t >= this.next && (this.n + 1) * S <= this.d.length) { const o = this.n++ * S, d = this.d; d[o] = Math.round(x * 10); d[o + 1] = Math.round(y * 10); d[o + 2] = Math.round(z * 10); d[o + 3] = Math.round((((heading % 360) + 360) % 360) / 360 * 256) & 255; d[o + 4] = Math.round(lean * 80); this.next += 1 / HZ } }
  /** First sample in full, then steps of one byte; a step too large for a byte ends the ghost there (a crash reset). */
  encode() {
    const out: number[] = [1], d = this.d; if (!this.n) return ''; for (let k = 0; k < S; k++) out.push(d[k] & 255, (d[k] >> 8) & 255)
    for (let i = 1; i < this.n; i++) { const row: number[] = []; for (let k = 0; k < S; k++) { let v = d[i * S + k] - d[(i - 1) * S + k]; if (k === 3) v = ((v + 128) & 255) - 128; if (v < -128 || v > 127) return toText(out); row.push(v & 255) } out.push(...row) }
    return toText(out)
  }
}
/** The same ride for somebody whose metres count from another place: the first sample is moved, the steps stay. */
export function moveGhost(text: string, dx: number, dz: number): string {
  try { const s = atob(text); if (s.length < 11 || s.charCodeAt(0) !== 1) return ''; const b = Array.from(s, c => c.charCodeAt(0)); for (const [i, v] of [[1, dx], [5, dz]]) { const q = (b[i] | b[i + 1] << 8) + Math.round(v * 10) & 65535; b[i] = q & 255; b[i + 1] = q >> 8 } return toText(b) } catch { return '' }
}
const toText = (b: number[]) => { let s = ''; for (const v of b) s += String.fromCharCode(v); return btoa(s) }
export class Ghost {
  readonly d: Int32Array; readonly n: number
  private constructor(d: Int32Array, n: number) { this.d = d; this.n = n }
  /** The text holds 16 bits of a place, which come round again every 6.5 km: `start`, where the course begins, says which round it is. */
  static decode(text: unknown, start?: { x: number; z: number }): Ghost | null {
    try {
      if (typeof text !== 'string' || text.length < 16 || text.length > 40000) return null
      const s = atob(text), L = s.length; if (s.charCodeAt(0) !== 1 || (L - 1 - S * 2) % S) return null
      const n = 1 + (L - 1 - S * 2) / S, d = new Int32Array(n * S), at = (i: number) => s.charCodeAt(i)
      for (let k = 0; k < S; k++) d[k] = (at(1 + k * 2) | at(2 + k * 2) << 8) << 16 >> 16
      if (start) for (const [k, v] of [[0, start.x], [2, start.z]]) d[k] += 65536 * Math.round((v * 10 - d[k]) / 65536)
      for (let i = 1; i < n; i++) for (let k = 0; k < S; k++) { const v = at(1 + S * 2 + (i - 1) * S + k) << 24 >> 24; d[i * S + k] = k === 3 ? (d[(i - 1) * S + 3] + v) & 255 : d[(i - 1) * S + k] + v }
      return new Ghost(d, n)
    } catch { return null }
  }
  get secs() { return (this.n - 1) / HZ }
  /** Where the ghost is at time t. */
  at(t: number, out: { x: number; y: number; z: number; heading: number; lean: number }) {
    const f = Math.max(0, Math.min(this.n - 1, t * HZ)), i = Math.min(this.n - 2, Math.floor(f)), g = f - i, d = this.d, a = Math.max(0, i) * S, b = a + (this.n > 1 ? S : 0)
    out.x = (d[a] + (d[b] - d[a]) * g) / 10; out.y = (d[a + 1] + (d[b + 1] - d[a + 1]) * g) / 10; out.z = (d[a + 2] + (d[b + 2] - d[a + 2]) * g) / 10; let h = d[b + 3] - d[a + 3]; h = ((h + 128) & 255) - 128; out.heading = ((d[a + 3] + h * g) / 256 * 360 + 360) % 360; out.lean = (d[a + 4] + (d[b + 4] - d[a + 4]) * g) / 80; return out
  }
}

export type TrialEvent = '' | 'go' | 'gate' | 'finish' | 'stop'
export class TrialRun {
  readonly c: Course; readonly veh: Vehicle; phase: 'count' | 'ride' | 'done' | 'off' = 'count'; /** seconds to go before the start */ count = 3; t = 0; i = 1
  readonly rec = new Recorder(); readonly splits: number[] = [0]; readonly best: number[] | null; delta = NaN; readonly follow = new Follow(); private px = NaN; private pz = 0; private idle = 0
  constructor(c: Course, veh: Vehicle, best: number[] | null) { this.c = c; this.veh = veh; this.best = best && best.length === c.gates.length ? best : null; this.follow.set(c.route) }
  get gate() { return this.c.gates[Math.min(this.i, this.c.gates.length - 1)] }
  update(dt: number, p: { x: number; y: number; z: number; heading: number; speed: number; lean: number }, jumped = false): TrialEvent {
    if (this.phase === 'done' || this.phase === 'off') return ''
    if (jumped && this.phase === 'ride') { this.phase = 'off'; return 'stop' }
    if (this.phase === 'count') { this.count -= dt; this.px = p.x; this.pz = p.z; if (this.count <= 0) { this.phase = 'ride'; return 'go' } return '' }
    this.t += dt; this.rec.add(this.t, p.x, p.y, p.z, p.heading, p.lean); this.follow.update(p.x, p.y, p.z)
    this.idle = Math.abs(p.speed) < 0.5 ? this.idle + dt : 0; if (this.idle > 40 || this.t > MAX - 1) { this.phase = 'off'; return 'stop' }
    const g = this.gate, d = headingDir(g.heading), a = (this.px - g.x) * d.x + (this.pz - g.z) * d.z, b = (p.x - g.x) * d.x + (p.z - g.z) * d.z; let hit = false
    if (a < 0 && b >= 0) { const f = a / (a - b), cx = this.px + (p.x - this.px) * f - g.x, cz = this.pz + (p.z - this.pz) * f - g.z; hit = Math.abs(cx * -d.z + cz * d.x) < g.hw + 7 && Math.abs(p.y - g.y) < 5 }
    this.px = p.x; this.pz = p.z; if (!hit) return ''
    this.splits.push(Math.round(this.t * 100) / 100); this.delta = this.best ? this.t - this.best[this.i] : NaN; this.i++
    if (this.i >= this.c.gates.length) { this.phase = 'done'; return 'finish' } return 'gate'
  }
}
