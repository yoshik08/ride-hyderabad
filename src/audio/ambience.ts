import type { Ctx } from '../core/types'
import { BEDS, around, birdsong, cityFlow, clamp, hornsWanted, mixBeds, nextGap, smooth, xfA, xfB, type Place } from './math.ts'
import { SPOTS, placesOf, spotGain, type SpotKind } from './places.ts'
import { Deck, type Desk, type Ear } from './graph.ts'
/** Trim of each bed. Set so that whole places come out as in docs/research/street/sound.md: junction 0 dB, bridge deck -2, market -1, mall -6, campus -8, side road -12, lake -14. */
const TRIM = [0.4, 1.5, 1.05, 0.55, 0.38, 0.25, 1.2, 0.8, 0.75, 1, 0.4]
/**
 * One ambience recording that never comes round audibly: two decks play the same loop from random places, and every 11-23 s one
 * fades into the other over four seconds, so there is no period to recognise.
 */
class Bed {
  a: Deck; b: Deck; level = 0; private swap = 0; private xf = 1; private quiet = 0; private i: number; private trim: number; private desk: Desk; private rnd: () => number
  constructor(desk: Desk, id: string, trim: number, rnd: () => number) { this.desk = desk; this.i = desk.bank.has(id) ? desk.bank.find(id) : -1; this.trim = trim; this.rnd = rnd; this.a = new Deck(desk.ac, desk.bank, desk.bus.ambience); this.b = new Deck(desk.ac, desk.bank, desk.bus.ambience) }
  update(want: number, t: number, dt: number) {
    if (this.i < 0) return; this.level += (want - this.level) * Math.min(1, dt / 1.4); const g = this.level < 0.012 ? 0 : this.level * this.trim * this.desk.bank.all[this.i].gain
    if (!g) { if (this.a.src || this.b.src) { this.quiet += dt; this.a.g.to(0, t, 0.4); this.b.g.to(0, t, 0.4); if (this.quiet > 4) { this.a.cut(0.1); this.b.cut(0.1) } } return }
    this.quiet = 0
    if (!this.a.src) { if (!this.a.start(this.i, true, 0.985 + 0.03 * this.rnd(), this.rnd())) return; this.swap = t + 11 + 12 * this.rnd(); this.xf = 1 }
    if (t > this.swap && this.xf >= 1) { if (this.b.start(this.i, true, 0.985 + 0.03 * this.rnd(), this.rnd())) { const q = this.a; this.a = this.b; this.b = q; this.xf = 0; this.swap = t + 11 + 12 * this.rnd() } }
    if (this.xf < 1) { this.xf = Math.min(1, this.xf + dt / 4); if (this.xf >= 1) this.b.cut(0.1) }
    this.a.g.to(g * xfB(this.xf), t, 0.1); if (this.b.src) this.b.g.to(g * xfA(this.xf), t, 0.1)
  }
}
/** Single sounds that come at random: how many a minute here and now, how far off, how high, how loud. */
interface Chance { id: string; near: number; far: number; up: number; ref: number; max: number; gain: number; prio: number; /** only from the north */ north?: boolean; rate(p: Place, h: number, rain: number): number }
const dry = (r: number) => 1 - smooth(0.1, 0.5, r)
/** Shares of the horns that come from out of sight; how many in all is hornsWanted() less those the vehicles around really sounded. */
const CHANCES: Chance[] = [
  { id: 'horn_bike', near: 45, far: 130, up: 1, ref: 7, max: 210, gain: 0.8, prio: 0, rate: () => 0.42 },
  { id: 'horn_car', near: 55, far: 160, up: 1, ref: 8, max: 240, gain: 0.8, prio: 0, rate: () => 0.26 },
  { id: 'horn_auto', near: 50, far: 130, up: 1, ref: 7, max: 210, gain: 0.8, prio: 0, rate: () => 0.26 },
  { id: 'horn_bus', near: 90, far: 240, up: 2, ref: 11, max: 360, gain: 0.8, prio: 0, rate: () => 0.06 },
  { id: 'reverse', near: 60, far: 150, up: 1, ref: 7, max: 200, gain: 0.45, prio: 0, rate: (p, h) => 0.25 * cityFlow(h) * (0.3 + p.campus) },
  { id: 'whistle', near: 18, far: 45, up: 1.6, ref: 6, max: 160, gain: 0.7, prio: 1, rate: (p, h) => 2.4 * smooth(0.55, 0.95, p.junction) * Math.max(around(h, 9.5, 2.4), around(h, 18.6, 2.8)) },
  // Koels hardly sing from October to December: a call or two at dawn, no chorus.
  { id: 'bird_koel', near: 35, far: 110, up: 9, ref: 11, max: 230, gain: 0.45, prio: 1, rate: (p, h, r) => 0.45 * around(h, 6.1, 1) * (0.4 + p.green + 0.7 * p.lake + 0.4 * p.campus) * dry(r) },
  { id: 'bird_evening', near: 30, far: 90, up: 7, ref: 9, max: 180, gain: 0.4, prio: 0, rate: (p, h, r) => 0.8 * around(h, 18.3, 1.3) * (0.1 + p.green + 0.6 * p.lake + 0.4 * p.campus) * dry(r) },
  { id: 'bird_myna', near: 10, far: 45, up: 5, ref: 6, max: 110, gain: 0.32, prio: 0, rate: (p, h, r) => 3 * Math.max(0.9 * around(h, 6.8, 1.6), around(h, 17.6, 1.3), 0.3 * (h > 7 && h < 18 ? 1 : 0)) * (0.25 + p.green + 0.6 * p.campus) * dry(r) },
  { id: 'bird_crow', near: 18, far: 90, up: 9, ref: 9, max: 200, gain: 0.5, prio: 0, rate: (p, h, r) => 2.6 * Math.max(around(h, 5.8, 1.7), 0.35 * (h > 6 && h < 18.5 ? 1 : 0)) * (0.5 + 0.6 * p.market + 0.4 * p.green) * dry(r) },
  { id: 'bird_kite', near: 40, far: 110, up: 38, ref: 16, max: 260, gain: 0.4, prio: 0, rate: (p, h, r) => 0.7 * around(h, 14, 5) * (0.35 + p.lake + 0.3 * p.green) * dry(r) },
  { id: 'bird_parakeet', near: 15, far: 60, up: 11, ref: 8, max: 150, gain: 0.4, prio: 0, rate: (p, h, r) => 1.1 * birdsong(h) * (0.1 + p.green + 0.5 * p.campus) * dry(r) },
  { id: 'bird_water', near: 25, far: 80, up: 0.3, ref: 8, max: 160, gain: 0.35, prio: 1, rate: (p, h, r) => 2.2 * smooth(0.4, 0.95, p.lake) * (h > 5.5 && h < 19 ? 1 : 0.25) * dry(r) },
  { id: 'dog', near: 40, far: 170, up: 0.5, ref: 9, max: 260, gain: 0.8, prio: 0, rate: (p, h, r) => (0.2 + 1.6 * Math.max(around(h, 2.5, 3), 0.4 * around(h, 22.5, 2))) * (1 - 0.5 * p.major) * dry(r) },
  { id: 'cooker', near: 22, far: 55, up: 6, ref: 5, max: 90, gain: 0.5, prio: 0, rate: (p, h) => 0.5 * Math.max(around(h, 7.8, 1.6), around(h, 12.4, 1.2), around(h, 20, 1.6)) * (1 - Math.max(p.campus, p.major)) * (1 - p.lake) },
  // Heard from under a deck: wheels crossing the joints above, two beats per vehicle. Most vehicles are cars and two-wheelers.
  { id: 'joint', near: 1, far: 16, up: 0, ref: 7, max: 60, gain: 0.55, prio: 1, rate: (p, h) => 46 * p.under * (0.12 + 0.88 * cityFlow(h)) },
  // guess: the main line runs north of the area (it is not in our map data). Goods trains and night expresses; a horn carries for kilometres in cool still air.
  { id: 'train_far', near: 300, far: 380, up: 6, ref: 60, max: 900, gain: 0.3, prio: 1, north: true, rate: (p, h, r) => 0.5 * Math.max(around(h, 0.5, 4), around(h, 4, 2.2)) * (1 - 0.7 * Math.max(p.major, p.junction)) * dry(r) },
  { id: 'shutter', near: 14, far: 45, up: 1, ref: 5, max: 110, gain: 0.6, prio: 0, rate: (p, h) => 1.3 * p.market * Math.max(around(h, 8.6, 1.7), 0.8 * around(h, 22, 1)) },
]
const NX = 7
/** Beds, chance sounds, and sounds tied to real places (temples, mosques, building sites, malls) from OpenStreetMap. */
export interface SoundMap { x0: number; z0: number; step: number; nx: number; nz: number; ch?: number; points: [string, number, number, number, string][] }
/** The sound maps of all areas laid beside one another. Where nobody knows anything it is quiet and far from water. */
export function soundMap(list: { m: SoundMap; g: Uint8Array }[]): { m: SoundMap; g: Uint8Array } {
  if (list.length === 1) return list[0]; const s = list[0].m.step, x0 = Math.min(...list.map(q => q.m.x0)), z0 = Math.min(...list.map(q => q.m.z0)), nx = Math.max(...list.map(q => (q.m.x0 - x0) / s + q.m.nx)), nz = Math.max(...list.map(q => (q.m.z0 - z0) / s + q.m.nz)), g = new Uint8Array(nx * nz * NX)
  for (let i = 0; i < g.length; i += NX) g[i] = 255
  for (const { m, g: from } of list) { const a = (m.x0 - x0) / s, b = (m.z0 - z0) / s; for (let j = 0; j < m.nz; j++) g.set(from.subarray(j * m.nx * NX, (j + 1) * m.nx * NX), ((j + b) * nx + a) * NX) }
  return { m: { x0, z0, step: s, nx, nz, points: list.flatMap(q => q.m.points) }, g }
}
export class Ambience {
  readonly place: Place = { deck: 0, major: 0, junction: 0, lake: 0, campus: 0, market: 0, mall: 0, green: 0, under: 0, height: 0 }
  readonly lv = new Float32Array(BEDS.length); /** horns the traffic itself sounded near us lately */ heardHorns = 0; /** horns a minute that suit this place now */ wanted = 0; private beds: Bed[]; private due: Float64Array; private grid: Uint8Array | null = null; private meta = { x0: 0, z0: 0, step: 32, nx: 0, nz: 0 }; private c = new Float32Array(NX); private desk: Desk; private rnd: () => number
  /** metres up to the deck, for its joints */ private over = 0; private spots: Spot[] = []; /** those within reach */ private reach: Spot[] = []; private turn = 0; private lastHour = -1; private scan = 0
  /** Set by the System: opens and closes placed loops. */ open: (id: string, x: number, y: number, z: number, gain: number, ref: number, max: number, rate: number) => number = () => 0; exists: (name: string) => boolean = () => false; close: (h: number) => void = () => {}; level: (h: number, gain: number) => void = () => {}
  shot: (id: string, x: number, y: number, z: number, gain: number, ref: number, max: number, prio: number, rate: number) => void = () => {}; groundY: (x: number, z: number) => number = () => 0
  constructor(desk: Desk, rnd: () => number) { this.desk = desk; this.rnd = rnd; this.beds = BEDS.map((id, i) => new Bed(desk, id, TRIM[i], rnd)); this.due = new Float64Array(CHANCES.length).fill(-1) }
  setMap(m: SoundMap, g: Uint8Array) {
    this.meta = m; this.grid = g
    for (const s of this.spots) if (s.h) this.close(s.h); this.spots = []; this.reach = []
    for (const o of placesOf(m.points)) for (const s of SPOTS[o.kind]) this.spots.push({ ...s, up: o.up ?? s.up, x: o.x, z: o.z, needs: o.needs ?? '', h: 0, next: -1, hot: false })
  }
  /** The seven map channels at a point, smoothly between cells, 0..1 (channel 0: metres to open water). */
  private look(x: number, z: number) {
    const m = this.meta, g = this.grid, c = this.c; if (!g) { c.fill(0); c[0] = 999; c[1] = 0.5; return c }
    const u = clamp((x - m.x0) / m.step - 0.5, 0, m.nx - 1.001), v = clamp((z - m.z0) / m.step - 0.5, 0, m.nz - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, o = (j * m.nx + i) * NX, p = o + m.nx * NX
    for (let k = 0; k < NX; k++) c[k] = ((g[o + k] * (1 - a) + g[o + NX + k] * a) * (1 - b) + (g[p + k] * (1 - a) + g[p + NX + k] * a) * b) * (k ? 1 / 255 : 2)
    return c
  }
  /** under: metres to a deck overhead or 0. deck: the ear is on one. */
  update(ear: Ear, ctx: Ctx, under: number, deck: boolean, ground: number, frame: number, dt: number) {
    const t = this.desk.ac.currentTime, h = ctx.env.hour, rain = ctx.env.rain, p = this.place; this.over = under
    if ((frame & 15) === 0) {
      const c = this.look(ear.x, ear.z), up = Math.max(0, ear.y - ground); p.lake = 1 - smooth(15, 190, c[0]); p.major = c[1]; p.junction = smooth(0.25, 0.85, c[2]); p.campus = c[3] * (1 - 0.8 * c[1]); p.green = c[4]; p.market = c[5] * (1 - 0.4 * c[3]); p.mall = smooth(0.35, 0.95, c[6]); p.under = under > 0 ? 1 - smooth(11, 20, under) : 0; p.height = smooth(4, 14, up); p.deck = deck ? smooth(2.5, 6, up) : 0; this.wanted = hornsWanted(p, h)
      mixBeds(p, h, rain, this.lv, ctx.env.wet)
    }
    for (let i = 0; i < this.beds.length; i++) this.beds[i].update(this.lv[i], t, dt)
    if (dt <= 0) return
    // A jump of the clock (menu, tests) must not let a queue of waiting sounds loose.
    if (this.lastHour >= 0 && Math.abs(h - this.lastHour) > 0.5 && Math.abs(h - this.lastHour) < 23.5) this.due.fill(-1); this.lastHour = h
    const n = frame % CHANCES.length, C = CHANCES[n]; this.heardHorns *= 1 - Math.min(1, dt / 40); let r = C.rate(p, h, rain); if (n < 4) r *= Math.max(0, this.wanted - this.heardHorns * 1.5)   // 40 s memory: x 1.5 = a minute
    // `due` counts down at the present rate (1 = one mean gap), so a place or hour that changes counts at once, however long the last gap drawn.
    const D = this.due; if (D[n] < 0) D[n] = nextGap(60, this.rnd()) * this.rnd(); else if ((D[n] -= r / 60 * Math.min(dt, 0.1) * CHANCES.length) <= 0) { this.around(C, ear); D[n] = nextGap(60, this.rnd()) }
    // Two of all the places are looked at in every odd frame (once round in about 3 s); those within reach come up one by one in the even frames (once round in well under a second), so that nobody rides past a fountain before it is heard.
    const N = this.spots.length, L = this.reach; if (N && (frame & 1)) for (let k = 0; k < 2; k++) { const s = this.spots[this.scan = (this.scan + 1) % N]; if (!s.hot && Math.hypot(s.x - ear.x, s.z - ear.z) < s.max + 80) { s.hot = true; L.push(s) } }
    else if (L.length) { const i = this.turn = (this.turn + 1) % L.length, s = L[i]; this.spot(s, ear, h, rain, t); if (!s.h && Math.hypot(s.x - ear.x, s.z - ear.z) > s.max + 100) { s.hot = false; L[i] = L[L.length - 1]; L.pop() } }
  }
  private around(c: Chance, ear: Ear) {
    const a = c.north ? (this.rnd() - 0.5) * 1.6 : this.rnd() * Math.PI * 2, d = c.near + (c.far - c.near) * Math.sqrt(this.rnd()), x = ear.x + Math.sin(a) * d, z = ear.z - Math.cos(a) * d
    const over = c.id === 'joint' ? ear.y + this.over : Math.max(ear.y - 2, this.groundY(x, z)) + c.up; this.shot(c.id, x, over, z, c.gain * (0.7 + 0.5 * this.rnd()), c.ref, c.max, c.prio, 0.95 + 0.1 * this.rnd())
  }
  private spot(s: Spot, ear: Ear, h: number, rain: number, t: number) {
    const d = Math.hypot(s.x - ear.x, s.z - ear.z), v = d < s.max && rain < s.wet ? spotGain(s, h) : 0
    if (s.loop) {
      const g = v && s.needs && !this.there(s.needs, t) ? 0 : v
      if (g > 0.01) { if (!s.h) s.h = this.open(s.id, s.x, this.groundY(s.x, s.z) + s.up, s.z, g, s.ref, s.max, s.pitch ?? 1); else this.level(s.h, g) } else if (s.h) { this.close(s.h); s.h = 0 } return
    }
    if (d >= s.max || rain >= s.wet || !(s.from < s.to ? h >= s.from && h < s.to : h >= s.from || h < s.to)) { s.next = -1; return }
    if (s.next < 0) s.next = t + nextGap(s.rate, this.rnd()) * 0.5
    else if (t > s.next) {
      // `busy` thins them out: of the sounds of a full hour only that share is made.
      if (!s.busy || this.rnd() < s.busy(h)) { const w = s.pitch ?? 0.03; this.shot(s.id, s.x, this.groundY(s.x, s.z) + s.up, s.z, s.gain, s.ref, s.max, 1, s.steady ? 1 : 1 - w + 2 * w * this.rnd()) }
      s.next = t + Math.max(s.gap, nextGap(s.rate, this.rnd()))
    }
  }
  private seen = new Map<string, number>()
  /** Whether something that makes a sound is in the scene (some water is built only near the rider, or only on trial). Asked at most every eight seconds. */
  private there(name: string, t: number) { const q = this.seen.get(name) ?? -9; if (q === Infinity) return true; if (t - q < 8) return false; const y = this.exists(name); this.seen.set(name, y ? Infinity : t); return y }
}
interface Spot extends SpotKind { x: number; z: number; /** height over the ground */ up: number; needs: string; h: number; next: number; /** in the list of those within reach */ hot: boolean }
