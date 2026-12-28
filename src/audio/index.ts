import type { Ctx, System } from '../core/types'
import { SURF } from '../core/surfaces.ts'
import { connect, type AudioApi, type EngineKind, type PlayOpts } from './api.ts'
import { Ambience, soundMap, type SoundMap } from './ambience.ts'
import { Bank, type SoundInfo } from './bank.ts'
import { Emitters } from './emitters.ts'
import { Desk, Dial, NEAR, VOICES, type Ear } from './graph.ts'
import { clamp, distGain, roomOf, type Room } from './math.ts'
import { Rider, setFreewheelHz } from './rider.ts'
import { DOOR_UP, along, follow, known, motorGain, motorRate, type Cue, type Known } from './metro.ts'
import type { Train } from '../traffic/metro.ts'
import { Street } from './street.ts'

const DIR = 'assets/audio/', RAY = 45
/** What a horn of each kind of vehicle is called in the sound bank. */
const HORNS: Record<string, string> = { cycle: 'bell', scooter: 'horn_bike', bike: 'horn_bike', bullet: 'horn_bullet', auto: 'horn_auto', car: 'horn_car', bus: 'horn_bus', truck: 'horn_truck', bulb: 'horn_bulb', metro: 'horn_metro' }
/** The engine that plays the city. Works on any audio context, so tests can render it faster than time. */
export class Sound implements AudioApi {
  readonly ear: Ear = { x: 0, y: 0, z: 0, fx: 0, fz: -1, vx: 0, vz: 0 }; readonly bank: Bank; desk!: Desk; emit!: Emitters; rider!: Rider; amb!: Ambience; running = false; shots = 0; lost = 0; ms = 0; msMax = 0
  private hit = new Float32Array(8).fill(RAY); private room: Room = { slap: 0, slapL: 0.05, slapR: 0.05, hall: 0 }; private under = 0; private frame = 0; private ps = 0; private acc = 0; private ctx: Ctx; private seed = 12345; private map: { m: any; g: Uint8Array } | null = null; private later: { t: number; f: () => void }[] = []; private warm = 0
  constructor(ctx: Ctx, table: Record<string, SoundInfo>, load: (f: string) => Promise<ArrayBuffer>) { this.ctx = ctx; this.bank = new Bank(table, load, ctx.quality.level === 0 ? 30 : 54); const f = table.bike_freewheel; if (f?.rpm) setFreewheelHz(f.rpm) }
  rnd = () => { let t = this.seed += 0x6D2B79F5; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296 }
  setMap(m: any, g: Uint8Array) { this.map = { m, g }; this.amb?.setMap(m, g) }
  start(ac: BaseAudioContext) {
    this.desk = new Desk(ac, this.bank, this.rnd, this.ctx.quality.level > 0); this.emit = new Emitters(this.desk, this.bank); this.rider = new Rider(this.desk, this.rnd); const a = this.amb = new Ambience(this.desk, this.rnd); if (this.map) a.setMap(this.map.m, this.map.g)
    a.shot = (id, x, y, z, gain, ref, max, prio, rate) => { this.o.gain = gain; this.o.ref = ref; this.o.max = max; this.o.prio = prio; this.o.rate = rate; this.o.vx = this.o.vz = this.o.delay = 0; this.playAt(id, x, y, z, this.o) }
    a.open = (id, x, y, z, gain, ref, max, rate) => this.loopAt(id, x, y, z, { gain, ref, max, rate, prio: 0 }); a.exists = n => !!this.ctx.scene?.getObjectByName(n); a.close = h => this.stop(h); a.level = (h, g) => this.level(h, g); a.groundY = (x, z) => this.ctx.ground.base(x, z)
    this.running = true
  }
  private o: Required<PlayOpts> = { gain: 1, rate: 1, ref: 4, max: 90, prio: 1, vx: 0, vz: 0, delay: 0 }
  /** Sounds that must be there at once: called before the first gesture so that nothing is late. */
  preload(ids: string[]) { for (const i of ids) this.bank.want(i) }
  list() { return this.bank.all.map(s => s.id) }
  play(id: string, gain = 1, rate = 1, bus: 'ui' | 'music' | 'vehicle' | 'world' | 'ambience' = 'ui') {
    if (!this.running) return; const i = this.bank.find(id); if (i < 0) return; const b = this.bank.get(i); if (!b) { this.retry(() => this.play(id, gain, rate, bus)); return }
    const ac = this.desk.ac, n = ac.createBufferSource(), g = ac.createGain(); n.buffer = b; n.playbackRate.value = rate; g.gain.value = gain * this.bank.all[i].gain; n.connect(g); g.connect(this.desk.bus[bus]); n.start(); this.shots++
  }
  /** A sound that is still loading is tried again for a short while: a late horn is better than none, a very late one is not. */
  private retry(f: () => void) { if (this.later.length < 12) this.later.push({ t: this.desk.ac.currentTime + 0.12, f }) }
  playAt(id: string, x: number, y: number, z: number, o?: PlayOpts, tries = 0): void {
    if (!this.running) return; const i = this.bank.find(id); if (i < 0) return
    const gain = o?.gain ?? 1, ref = o?.ref ?? 4, max = o?.max ?? 90, prio = o?.prio ?? 1, e = this.ear, d = Math.hypot(x - e.x, y - e.y, z - e.z); if (d > max) return
    if (!this.bank.get(i)) { if (tries < 6) { const c = { ...o }, name = this.bank.all[i].id; this.retry(() => this.playAt(name, x, y, z, c, tries + 1)) } return }
    const vi = this.desk.claim(gain, prio, d, ref, max); if (vi < 0) { this.lost++; return }
    const v = this.desk.voices[vi], ac = this.desk.ac, rate = o?.rate ?? 1, s = this.bank.all[i], when = ac.currentTime + (o?.delay ?? 0)
    v.x = x; v.y = y; v.z = z; v.vx = o?.vx ?? 0; v.vz = o?.vz ?? 0; v.gain = gain; v.rate = rate; v.ref = ref; v.max = max; v.prio = prio; v.shot = true; v.owner = -1; v.motor.a.start(i, false, rate, 0, when); v.motor.a.g.jump(s.gain, ac.currentTime); v.until = when + s.dur / (rate * 0.8) + 0.05; this.shots++
  }
  loopAt(id: string, x: number, y: number, z: number, o?: PlayOpts) { return this.running ? this.emit.loop(id, x, y, z, o) : 0 }
  move(h: number, x: number, y: number, z: number, vx = 0, vz = 0) {
    if (!h) return; const E = this.emit, i = E.at(h); if (i < 0) return
    // Traffic tells us the middle of a train 65 m long; its wheels are heard from the nearest part.
    if (E.kind[i] === 'metro_roll') for (const t of this.trains) if (Math.abs(t.x - x) + Math.abs(t.z - z) < 1) { const k = this.met.get(t.id); if (k) { const a = along(k, this.ear.x, this.ear.z); x += k.fx * a; z += k.fz * a; vx = k.fx * t.v; vz = k.fz * t.v } break }
    E.x[i] = x; E.y[i] = y; E.z[i] = z; E.vx[i] = vx; E.vz[i] = vz }
  level(h: number, gain: number, rate?: number) { if (!h) return; const i = this.emit.at(h); if (i < 0) return; this.emit.gain[i] = gain; if (rate !== undefined) this.emit.rate[i] = rate }
  stop(h: number) { if (h) this.emit.stop(h) }
  horn(kind: string, x: number, y: number, z: number, vx = 0, vz = 0) {
    const id = HORNS[kind] ?? (this.bank.has(kind) ? kind : 'horn_car'), big = kind === 'bus' || kind === 'truck', bell = id === 'bell'
    this.playAt(id, x, y, z, { gain: bell ? 0.8 : 1, ref: big ? 9 : bell ? 3 : 6, max: big ? 320 : bell ? 70 : 220, prio: 2, vx, vz, rate: 0.96 + 0.08 * this.rnd() })
  }
  setEngine(kind: EngineKind, rpm: number, load: number) { const r = this.rider; if (!r) return; r.kind = kind; r.rpm = rpm; r.load = load; r.told = this.frame }
  setBike(speed: number, cadence: number, coasting: boolean, brake: number, surface: number, slip = 0, hit = 0) {
    const r = this.rider; if (!r) return; r.speed = speed; r.cadence = Math.abs(cadence); r.coasting = coasting; r.brake = brake; r.surface = surface; r.slip = slip; r.toldBike = this.frame
    if (hit > 0.35 && this.running) this.play(hit > 1.6 ? 'bump_hard' : 'bump_soft', clamp(hit * 0.45, 0.12, 1.1), 0.92 + 0.16 * this.rnd(), 'vehicle')
  }
  /** Counts horns of real vehicles near us, so that the background sounds fewer of its own. */
  near2(x: number, z: number) { if (this.amb && Math.hypot(x - this.ear.x, z - this.ear.z) < 150) this.amb.heardHorns++ }
  get now() { return this.frame } fellAt = -1; private crowd = 0; private lie = { x: 0, y: 0, z: 0, on: false, lv: 0, n: 0 }; private count = (i: number) => { const m = this.ctx.movers, o = i * m.stride; if (m.d[o + 9] === 1 && Math.hypot(m.d[o] - this.lie.x, m.d[o + 2] - this.lie.z) < 9) this.lie.n++ }
  /** The murmur round a fallen rider grows with those who really come, and dies away when they go. Runs three times a second. */
  private gather() {
    const L = this.lie; L.n = 0; this.ctx.movers.each(L.x, L.z, 9, this.count); const want = L.on && L.n > 1 ? clamp(0.07 * L.n, 0.12, 0.5) : 0; L.lv += clamp(want - L.lv, -0.05, 0.05)
    if (L.lv > 0.01 && !this.crowd) this.crowd = this.loopAt('crowd', L.x, L.y + 1.5, L.z, { gain: 0, ref: 5, max: 45, prio: 1 }); if (this.crowd) { if (L.lv > 0.01) this.level(this.crowd, L.lv); else { this.stop(this.crowd); this.crowd = 0 } }
  }
  /** The rider comes off: the body lands where it lies, the machine clatters on beside us in ever shorter hops, the engine dies, and whoever stands near murmurs. No words: we have no recorded voices for them. */
  fell(x: number, y: number, z: number, force: number) {
    if (!this.running) return; this.fellAt = this.frame; const k = clamp(force / 8, 0.2, 1), p = this.ctx.player; this.rider.stalled = true
    this.playAt('fall', x, y + 0.2, z, { gain: 0.45 + 0.5 * k, delay: 0.25 + 0.25 * k, prio: 3 })
    if (k > 0.3) for (let i = 0, t = 0.16; i < 2 + Math.round(3 * k); i++, t += 0.3 * Math.pow(0.72, i) + 0.06 * this.rnd()) this.playAt('hit_metal', p.x, p.y + 0.3, p.z, { gain: 0.42 * k * Math.pow(0.7, i), delay: t, rate: 0.85 + 0.35 * this.rnd(), ref: 4, max: 90, prio: 2 })
    this.stop(this.crowd); this.crowd = 0; this.lie.x = x; this.lie.y = y; this.lie.z = z; this.lie.on = true; this.lie.lv = 0
  }
  up(x: number, y: number, z: number, riding: boolean) {
    if (!this.running) return; if (!riding) { for (let i = 0; i < 2; i++) this.playAt('step', x, y, z, { gain: 0.5, delay: 0.1 + 0.42 * i, rate: 0.9 + 0.1 * this.rnd(), prio: 1 }); return }
    this.lie.on = false; const v = this.ctx.player.vehicle; if (this.rider.stalled && v !== 'cycle') this.play('start_' + v, 0.5, 1, 'vehicle'); this.rider.stalled = false
  }
  mover(id: number, kind: EngineKind) { this.emit?.tell(id, kind) }
  duck(db: number, s: number) { this.desk?.duck(db, s) }
  volume(b: string, v?: number) { return this.desk?.volume(b, v) ?? 1 }
  mute(on?: boolean) { return this.desk?.mute(on) ?? false }

  private near = (i: number) => {
    const m = this.ctx.movers, o = i * m.stride, d = m.d; if (d[o + 9] !== 0) return
    const p = this.ctx.player; if (p.mode !== 'free' && Math.abs(d[o] - p.x) < 0.7 && Math.abs(d[o + 2] - p.z) < 0.7) return      // the rider's own machine, should it be listed
    if (this.street?.off.size && d[o + 11] >= 10000 && this.street.off.has(d[o + 11] % 200)) return      // waits at a stand, engine off (its number in the traffic's table: src/traffic/index.ts, report)
    this.emit.mover(d[o + 11], d[o], d[o + 1], d[o + 2], d[o + 4], d[o + 5], d[o + 6], d[o + 3], d[o + 7], d[o + 8], this.ear, this.frame, this.dt)
  }
  private dt = 0; private deck = false; private stay: number[] = []; private gust = 0; private gustTo = 0; private gustAt = 0
  /** Wind in the stays, pylons and railings of the cable bridge. Louder with the square of the wind, higher with its speed, in slow gusts. guess: how loud (no recording or level of this bridge found); a faint hum on a calm day, plain in a storm. */
  private stays(t: number, dt: number) {
    if (!this.stay.length) { if (this.frame > 60 && this.bank.has('wind_stay')) for (const [x, y, z, k] of STAYS) this.stay.push(this.loopAt('wind_stay', x, y, z, { gain: 0, ref: k === 2 ? 10 : 16, max: k === 2 ? 90 : 190, prio: 1 })); return }
    if (t > this.gustAt) { this.gustAt = t + 3 + 6 * this.rnd(); this.gustTo = 0.6 + 0.9 * this.rnd() * (0.6 + 0.8 * this.rnd()) } this.gust += (this.gustTo - this.gust) * Math.min(1, dt * 0.5)
    const i = this.frame % (STAYS.length * 4); if (i & 3) return; const s = i >> 2, k = STAYS[s][3], n = this.ctx.env.wind, w = Math.hypot(n.x, n.y) * 1.7 * this.gust      // 35 m up the wind is about 1.7 times that at head height
    this.level(this.stay[s], clamp(0.028 * w * w * STAY[k][0], 0.01, 1), clamp((0.8 + 0.07 * w) * STAY[k][1], 0.5, 1.7))
  }
  /** Trains on the line, set by the System from traffic's list. */ trains: readonly Train[] = []; /** bus stops, auto stands and tea stalls; set by the System */ street: Street | null = null; private met = new Map<number, Known>()
  /** Metro: the wheels are traffic's own loop; here is what a stop sounds like: squeal, doors, chime, the hum of the standing train, motors as it pulls away. Each comes from the part of the train nearest to us. */
  private metro(e: Ear, dt: number, f: number) {
    for (const t of this.trains) {
      let k = this.met.get(t.id); const d = Math.hypot(t.x - e.x, t.z - e.z)
      if (d > 420) { if (k) { this.hush(k); this.met.delete(t.id) } continue } if (!k) { this.met.set(t.id, k = known(t)); k.frame = f; continue }
      k.frame = f; follow(k, t, dt, c => this.cue(c, k!, t, e)); const a = along(k, e.x, e.z), x = t.x + k.fx * a, z = t.z + k.fz * a, g = motorGain(t.v, k.acc)
      if (g > 0.02 || k.motor) { if (!k.motor) k.motor = this.loopAt('metro_motor', x, t.y + 0.4, z, { gain: 0, ref: 9, max: 260, prio: 2 }); this.move(k.motor, x, t.y + 0.4, z, k.fx * t.v, k.fz * t.v); this.level(k.motor, 0.75 * g, motorRate(t.v)); if (g < 0.005 && t.v < 0.1) { this.stop(k.motor); k.motor = 0 } }
      const s = clamp(1 - t.v / 4, 0, 1); if (s > 0 || k.stand) { if (!k.stand) k.stand = this.loopAt('metro_stand', x, t.y + 3, z, { gain: 0, ref: 6, max: 110, prio: 1 }); this.move(k.stand, x, t.y + 3, z); this.level(k.stand, 0.5 * s, 1); if (s <= 0) { this.stop(k.stand); k.stand = 0 } }
    }
    if (f % 50 === 0) for (const [id, k] of this.met) if (f - k.frame > 40) { this.hush(k); this.met.delete(id) }
  }
  private hush(k: Known) { this.stop(k.motor); this.stop(k.stand); k.motor = k.stand = 0 }
  private cue(c: Cue, k: Known, t: Train, e: Ear) {
    const a = along(k, e.x, e.z, 28); if (c === 'brake') { this.playAt('metro_brake', t.x + k.fx * a, t.y + 0.3, t.z + k.fz * a, { gain: 0.8, ref: 9, max: 240, prio: 2, rate: 0.97 + 0.06 * this.rnd() }); return }
    // Twelve doors a side move together; the nearest and one in the next car are enough to hear the length of the train.
    for (let i = 0; i < 2; i++) { const q = i ? a + (a > 0 ? -21.6 : 21.6) : a, x = t.x + k.fx * q, z = t.z + k.fz * q, y = t.y + DOOR_UP, delay = i * 0.07; if (c === 'chime') this.playAt('metro_chime', x, y, z, { gain: 0.42, ref: 4, max: 90, prio: 2, delay }); else this.playAt('metro_doors', x, y, z, { gain: 0.8, ref: 4, max: 95, prio: 2, rate: c === 'open' ? 1.12 : 0.98, delay }) }
  }
  update(dt: number) {
    if (!this.running) return; const T0 = performance.now(), ctx = this.ctx, e = this.ear, c = ctx.camera.position, m = ctx.camera.matrixWorld.elements, p = ctx.player, t = this.desk.ac.currentTime, f = ++this.frame; this.dt = dt; this.bank.clock = f
    let fx = -m[8], fz = -m[10]; const l = Math.hypot(fx, fz) || 1; fx /= l; fz /= l; const jump = Math.hypot(c.x - e.x, c.z - e.z) > 25
    if (dt > 0 && !jump) { const k = Math.min(1, dt * 14); e.vx += ((c.x - e.x) / dt - e.vx) * k; e.vz += ((c.z - e.z) / dt - e.vz) * k } else if (jump) { e.vx = e.vz = 0; this.hit.fill(RAY) }
    e.x = c.x; e.y = c.y; e.z = c.z; e.fx = fx; e.fz = fz
    if (dt > 0) { const a = (Math.abs(p.speed) - Math.abs(this.ps)) / dt; this.acc += (clamp(a, -12, 12) - this.acc) * Math.min(1, dt * 7); this.ps = p.speed }
    this.probe(e, f, t)
    if (dt > 0) ctx.movers.each(e.x, e.z, 100, this.near)
    this.emit.update(e, f, dt)
    const g = ctx.ground.surfaceAt(p.x, p.z), step = this.rider.update(p.vehicle, p.mode, p.mode === 'free' ? 0 : p.speed, this.acc, g || SURF.asphalt, ctx.env.wet, Math.hypot(ctx.env.wind.x, ctx.env.wind.y) * 0.5, f, dt)
    if (step) this.play(step === 2 ? 'step_soil' : 'step', 0.5, 0.94 + 0.12 * this.rnd(), 'vehicle')
    this.amb.update(e, ctx, this.under, this.deck, ctx.ground.base(e.x, e.z), f, dt); this.stays(t, dt); if (this.trains.length || this.met.size) this.metro(e, dt, f); if (f % 20 === 0 && (this.lie.on || this.crowd)) this.gather(); if (this.street && dt > 0 && f % 5 === 0) this.street.update(e); this.desk.update(e, f, 0)
    for (let i = this.later.length - 1; i >= 0; i--) if (t > this.later[i].t) { const q = this.later[i].f; this.later.splice(i, 1); q() }
    if (this.warm < WARM.length && (f & 31) === 0) this.bank.want(WARM[this.warm++])
    const ms = performance.now() - T0; this.ms += (ms - this.ms) * 0.03; this.msMax = Math.max(this.msMax * 0.999, ms)
  }
  /** One ray a frame: eight for the shape of the street, then one for what stands between us and each of the nearest voices. */
  private probe(e: Ear, f: number, t: number) {
    const n = f % 14, S = this.ctx.solids
    if (n < 8) { const a = Math.atan2(e.fx, -e.fz) + n * Math.PI / 4; this.hit[n] = S.ray(e.x, e.y, e.z, Math.sin(a), -Math.cos(a), RAY) }
    else {
      const i = this.desk.slotVoice(n - 8) >= 0 ? this.desk.slotVoice(n - 8) : -1
      if (i >= 0) { const v = this.desk.voices[i], dx = v.x - e.x, dz = v.z - e.z, d = Math.hypot(dx, dz); if (d > 2 && d < 120) { const r = S.ray(e.x, Math.max(e.y, v.y + 0.3), e.z, dx / d, dz / d, d - 1.2); v.wall += ((r < d - 1.3 ? 1 : 0) - v.wall) * 0.6 } else v.wall *= 0.5 }
    }
    if (n === 5) this.deck = this.ctx.ground.at(e.x, e.z, e.y).deck >= 0
    if (n === 3) { const y = this.ctx.ground.at(e.x, e.z, e.y + 24).y, q = y - e.y; this.under = q > 1.2 ? q : 0; roomOf(this.hit, RAY, this.under, this.room); this.desk.room(this.room, t) }
  }
  stats() { const b = this.bank; return { hornsWanted: +(this.amb?.wanted ?? 0).toFixed(1), hornsHeard: +((this.amb?.heardHorns ?? 0) * 1.5).toFixed(1), ms: +this.ms.toFixed(3), msMax: +this.msMax.toFixed(2), voices: this.desk?.table.busy ?? 0, emitters: this.emit?.count ?? 0, engines: this.emit?.engines ?? 0, renamed: this.emit?.renamed ?? 0, shots: this.shots, refused: this.lost, steals: this.desk?.table.steals ?? 0, decodedMB: +(b.mem / 1048576).toFixed(1), peakMB: +(b.peak / 1048576).toFixed(1), fetchedMB: +(b.fetched / 1048576).toFixed(2), failed: b.failed, evicted: b.evicted, paramCalls: Dial.calls } }
}
/** Places on the Durgam Cheruvu cable bridge where the wind sings (world x, y, z; from the bridge model): 0 pylon, 1 fan of stays, 2 railing at the deck's edge. */
const STAYS = [[632.3, 38.9, 724.1, 0], [858.9, 39.5, 666.4, 0], [593.5, 33.8, 734, 1], [671.1, 34, 714.2, 1], [820.3, 34.4, 676.2, 1], [897.8, 34.5, 656.5, 1], [748.9, 22.7, 707.7, 2], [742.5, 22.7, 682.7, 2]] as const
/** loudness and pitch of each kind: thick pylon low, stays middle, thin rails high */ const STAY = [[0.8, 0.7], [1, 1], [0.7, 1.35]] as const
/** Fetched one by one during the first minute, most likely first, so that they are ready when the moment comes. */
const WARM = ['horn_bike', 'horn_car', 'horn_auto', 'horn_bus', 'bell', 'eng_auto', 'eng_bike', 'eng_car', 'eng_scooter', 'eng_bus', 'crash', 'splash', 'bike_squeal', 'tyre_skid', 'tyre_gravel', 'step', 'bump_soft', 'bump_hard', 'bird_myna', 'bird_crow', 'dog', 'ui']
let sound: Sound | null = null, live: AudioContext | null = null
export const VOICE_LIMIT = VOICES, HRTF_LIMIT = NEAR
const sys: System = {
  name: 'audio', after: ['traffic', 'people', 'bike', 'landmarks'],
  async init(ctx: Ctx) {
    if (ctx.params.get('sound') === '0') return
    const table = await ctx.assets.json<{ sounds: Record<string, SoundInfo> }>(DIR + 'audio.json'), S = sound = new Sound(ctx, table.sounds, f => ctx.assets.bin(DIR + f))
    Promise.all([ctx.assets.each<SoundMap>(DIR + 'places.json'), ctx.assets.eachBin(DIR + 'places.bin.gz')]).then(([m, g]) => { const q = soundMap(m.flatMap((a, i) => a && g[i] ? [{ m: a, g: new Uint8Array(g[i]!) }] : [])); S.setMap(q.m, q.g) }).catch(e => console.warn('[audio] no sound map', e)); connect(S); Promise.all([import('../traffic/api.ts'), import('../people/index.ts'), import('../people/sim.ts')]).then(([T, P, Q]) => {
      S.trains = T.trains; const none: never[] = []; S.street = new Street({ buses: T.busesAt, cabs: T.cabsAt, stalls: () => P.crowd?.anchors ?? none, pouring: i => P.crowd?.ca[i] === Q.CLIP.POUR, tea: Q.ANCHOR.TEA }, S)
    }).catch(e => console.warn('[audio] no trains, stops or stalls', e))
    // Browsers let a page make sound only after a key, click or touch.
    const EV = ['pointerdown', 'keydown', 'touchend'] as const
    const wake = () => {
      if (!live) { try { live = new AudioContext({ latencyHint: 'interactive' }) } catch (e) { console.warn('[audio]', e); return } S.start(live) }
      if (live.state !== 'running') live.resume().catch(() => {}); if (live.state === 'running') for (const e of EV) removeEventListener(e, wake, true)
    }
    for (const e of EV) addEventListener(e, wake, true)
    document.addEventListener('visibilitychange', () => { if (!live) return; if (document.hidden) live.suspend().catch(() => {}); else live.resume().catch(() => {}) })
    const b = ctx.bus, D = Math.PI / 180
    b.on('horn', e => { S.near2(e.x, e.z); const mine = e.by === 'player', h = ctx.player.heading * D, v = ctx.player.speed; S.horn(e.kind, e.x, e.y + 0.8, e.z, mine ? Math.sin(h) * v : 0, mine ? -Math.cos(h) * v : 0) })
    b.on('bell', e => S.playAt('bell', e.x, e.y + 0.9, e.z, { ref: 3.5, max: 80, prio: 2, vx: ctx.player.vx, vz: ctx.player.vz }))
    b.on('crash', e => { const k = clamp(e.force / 8, 0.15, 1), hard = /car|auto|bus|truck|vehicle|rail|pole|metal/i.test(e.with); S.playAt(k < 0.35 ? 'bump_hard' : 'crash', e.x, e.y + 0.4, e.z, { gain: 0.35 + 0.85 * k, ref: 5, max: 130, prio: 3 }); if (hard && k > 0.3) S.playAt('hit_metal', e.x, e.y + 0.6, e.z, { gain: 0.5 + 0.5 * k, ref: 5, max: 130, prio: 2 }); if (k > 0.35) { if (S.fellAt !== S.now) S.playAt('fall', e.x, e.y + 0.2, e.z, { gain: 0.8 * k, delay: 0.32, prio: 2 }); S.duck(7, 1.1) } })
    b.on('fall', e => S.fell(e.x, e.y, e.z, e.force)); b.on('up', e => S.up(e.x, e.y, e.z, e.riding))
    b.on('splash', e => S.playAt('splash', e.x, e.y, e.z, { gain: clamp(e.force * 0.25, 0.2, 1.1), ref: 4, max: 70, prio: 1, rate: 0.92 + 0.16 * S.rnd() }))
    b.on('sound', e => {
      // The sky times its thunder by the distance of the strike; near ones crack, far ones roll.
      if (e.id === 'thunder') { const g = e.gain ?? 0.5, a = S.rnd() * 6.28, d = 170; S.playAt(g > 0.62 ? 'thunder_near' : 'thunder_far', S.ear.x + Math.sin(a) * d, S.ear.y + 70, S.ear.z + Math.cos(a) * d, { gain: 0.35 + 0.8 * g, ref: 90, max: 900, prio: 2, rate: 0.88 + 0.2 * S.rnd() }); return }
      if (e.x === undefined || e.z === undefined) S.play(e.id, e.gain ?? 1); else S.playAt(e.id, e.x, e.y ?? ctx.ground.base(e.x, e.z) + 1, e.z, { gain: e.gain ?? 1 }) })
    b.on('vehicle', e => { if (S.running && e.id !== 'cycle') S.play('start_' + e.id, 0.5, 1, 'vehicle') })
    b.on('chat', () => S.duck(3, 1.6))
    b.on('place', () => S.play('ui_place', 0.5))
    const first = ctx.player.vehicle === 'cycle' ? ['tyre_road', 'bike_chain', 'bike_freewheel'] : ['tyre_road', 'eng_' + ctx.player.vehicle]
    setTimeout(() => S.preload([...first, 'wind_ride', 'bed_far', 'bed_road']), 1500)
  },
  update(dt) { sound?.update(dt) },
  stats() { return sound?.stats() ?? {} },
}
export default sys
