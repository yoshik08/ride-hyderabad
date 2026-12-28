// The traffic simulation. Pure: no three.js, no allocation per step, runs in node.
//
// Every vehicle follows a chain of segments (link, connector, link, ...) with a distance s along the current one (its FRONT AXLE)
// and a continuous lateral position d. The rear axle is dragged behind the front one, so long vehicles cut corners as real ones do.
// Thinking has three parts: look along the path and put everything nearby into path coordinates; choose where to be across the
// road; take the gentlest of all accelerations asked for by leaders, curves, breakers, stop lines and crossing traffic.
import { Rng } from '../core/rng.ts'
import { CF, CONF, TURN, type Net, type Pt } from './net.ts'
import { LIGHT, Signals } from './signals.ts'
import { open } from '../people/marks.ts'
import { typeFor, WAIT, type Stand } from './stands.ts'
import { HORNS, SIGNALS } from './places.ts'
import { AREA, busyAt, busyOn, K, mixAt, TYPES, type VType } from './types.ts'
import { hypot2 } from '../core/hypot.ts'

export interface Me { x: number; y: number; z: number; /** unit vector the player faces */ hx: number; hz: number; vx: number; vz: number; hl: number; hw: number; /** 0 not there, 1 riding, 2 lying in the road */ state: number }
export interface World { hour: number; /** 0..1 */ rain: number; wet: number }
/** CONTRA: a two-wheeler riding against a one-way carriageway along the kerb, to save a U-turn */
/** Seconds over which horns are counted. */ const HEAR = 40
export const MODE = { DRIVE: 0, DWELL: 1, SHELTER: 2, ENDED: 3, CONTRA: 4, /** hit by somebody on foot: stands until `until`, or until release() */ HELD: 5 } as const
export const TAG = { CAB: 1, ELECTRIC: 2, CRAWL: 4 } as const
export const WHY = { FREE: 0, LEAD: 1, LINE: 2, YIELD: 3, STOP: 4, PLAYER: 5, END: 6 } as const
export const OBST = 96
const KS = 9, NB = 72, ADJ = 10, CELL = 12, HASH = 2048, BIG = 1e9
const cell = (x: number, z: number) => (Math.imul(Math.floor(x / CELL), 73856093) ^ Math.imul(Math.floor(z / CELL), 19349663)) & (HASH - 1)

// Places in the scratch array `f`.
const fV = 0, fV0 = 1, fA = 2, fDT = 3, fST = 4, fLOOK = 5, fRL = 6, fRH = 7, fX0 = 8, fX1 = 9, fZ0 = 10, fZ1 = 11, fT = 12, fSLOW = 13, fNOSE = 14, fD = 15, fWANT = 16, fURGE = 17, fBLO = 18, fBHI = 19, fBEST = 20, fSWING = 21
const /* lead(): shift, side clearance, seconds, metres; answers */ fLC = 22, fLM = 23, fLT = 24, fLS = 25, fLA = 26, fLU = 27, /* clip() */ fCLO = 28, fCHI = 29, fCS = 30, fREACH = 31, /* cross() */ fPOS = 32, fZS = 33, fZE = 34, fOS = 35, fOE = 36, fOUT = 37, fINSET = 38, fTS = 45, fTD = 46, fVN = 47, /* beside() */ fGL = 48, fGR = 49, /* clear(): seconds kept to one behind, half my width */ fKEEP = 50, fW2 = 51, /* going round: places it may reach further out, how much less room is enough, my present aim, the worth of a place */ fWIDE = 52, fSNUG = 53, fCUR = 54, fU = 55, /* whoever ends further back than this, from my front axle, does not hinder my steering */ fREAR = 56, /* move() */ fDD = 43, fDN = 44, /* turned() */ fS = 39, fE = 40, fCO = 41, fSI = 42
/** All points have the same shape from the start: floats everywhere. */
const pt = (): Pt => ({ x: 0.5, y: 0.5, z: 0.5, tx: 0.5, tz: 0.5, lo: 0.5, hi: 0.5, slope: 0.5 })
export class TrafficSim {
  net: Net; sig: Signals; rng: Rng; cap: number; types: VType[] = TYPES; time = 0; tick = 0; count = 0; target = 0
  me: Me = { x: 0.5, y: 0.5, z: 0.5, hx: 0.5, hz: 0.5, vx: 0.5, vz: 0.5, hl: 0.9, hw: 0.35, state: 0 }; world: World = { hour: 0.5, rain: 0.5, wet: 0.5 }
  /** Is this place in the player's sight? Set by the owner; the default is a plain cone. */
  seen: (x: number, y: number, z: number) => boolean
  // state, one entry a vehicle
  on: Uint8Array; type: Uint8Array; seed: Float32Array; sg: Int32Array; s: Float32Array; d: Float32Array; v: Float32Array; acc: Float32Array; at: Float32Array; dv: Float32Array; dT: Float32Array; dLo: Float32Array; dHi: Float32Array
  /** how much lower the right side stands, per metre of width */ bank: Float32Array; keen: Float32Array; pref: Float32Array; mode: Uint8Array; /** lies or has burnt out: nobody takes it away (keep) */ kept: Uint8Array; why: Uint8Array; whoBy: Int16Array; until: Float32Array; stopS: Float32Array; stopSeg: Int32Array; still: Float32Array; wait: Float32Array; held: Float32Array; age: Float32Array; blockT: Float32Array; /** seconds standing for no lawful reason, and metres still to back up */ jamT: Float32Array; back: Float32Array
  /** up to ADJ neighbours close enough to touch, refreshed with every thought */ adj: Int16Array
  /** who last stood in my way, when, and how fast I shuffle sideways to get clear */ foe: Int16Array; foeT: Float32Array; nudge: Float32Array
  /** blocked and indicating: so many metres to the right (negative: left) would get me past; whoever comes up on that side may let me out */ wants: Float32Array
  tk: Int32Array; tail: Int32Array; hornT: Float32Array; hornIn: Float32Array; ind: Int8Array; load: Uint8Array; far: Uint8Array; born: Float32Array; tried: Int32Array
  // rear axle and pose
  rx: Float32Array; rz: Float32Array; pitch: Float32Array
  /** world boxes: vehicles 0..cap-1, then the player at cap, then people */ x: Float32Array; y: Float32Array; z: Float32Array; hx: Float32Array; hz: Float32Array; hl: Float32Array; hw: Float32Array; vx: Float32Array; vz: Float32Array; nObs = 0
  /** horns since the last drain: vehicle numbers and how angry (0 short, 1 long) */ horns = new Int16Array(64); hornHow = new Uint8Array(64); nHorn = 0
  /** ms per step, smoothed */ ms = 0; thinks = 0; stats = { spawned: 0, retired: 0, freed: 0, served: 0 }
  /** places on links, by link: bus stops, breakers, and stretches under a flyover [s0, s1] */ stops = new Map<number, number[]>(); bumps = new Map<number, number[]>(); shelter = new Map<number, number[]>()
  /** links that parked vehicles or works narrow: extra clearance from the left edge */ kerb: Float32Array; /** AREA of each link; the owner marks campus roads and the bridge */ area: Uint8Array; /** cab, electric, auto looking for passengers */ tag: Uint8Array; private contraAt = 20; contras = 0
  /** places at landmarks where vehicles wait; which one, and which place of it, vehicle i has */ stands: Stand[] = []; standOf: Int16Array; private spot: Int8Array; private standsOn = new Map<number, number[]>(); /** small roads that lead to one */ private lure: Uint8Array; /** the place to stop at is on the next link */ private ahead: Uint8Array
  private head = new Int16Array(HASH); private nxt: Int16Array; /** the grid cell each one is listed in */ private inCell: Int16Array; private jHead: Int16Array; private jNext: Int16Array; private jTouched: number[] = []; private starve: Int16Array; private exArea: Float32Array; private exTouched: Int32Array; private nEx = 0
  private mix = new Float32Array(TYPES.length); private near: number[] = []; private nearW = new Float32Array(4096); private nearSum = 0; private nearX = BIG; private nearZ = BIG; private nearT = -99; private stamp: Int32Array; private stampN = 0; private free = 0; private ticket = 1
  /** vehicles live within this distance; the crowd of them is kept where the player looks */ radius = 280; private meters = 0; /** emptier roads are driven faster */ private haste = 1
  // scratch
  private p = pt()
  private pa = pt(); private pb = pt()
  private kx = new Float32Array(KS); private ky = new Float32Array(KS); private kz = new Float32Array(KS); private ktx = new Float32Array(KS); private ktz = new Float32Array(KS)
  private nI = new Int16Array(NB); private nS = new Float32Array(NB); private nA = new Float32Array(NB); private nE = new Float32Array(NB); private nB = new Float32Array(NB); private nV = new Float32Array(NB); private nU = new Float32Array(NB); private nL = new Float32Array(NB); private nH = new Float32Array(NB); private nC = new Float32Array(NB); private nG = new Float32Array(NB); private nR = new Float32Array(NB); private nn = 0; /** corners of turned neighbours in path coordinates: along, across, four times */ private nQ = new Float32Array(NB * 8); private nT = new Uint8Array(NB)
  /** Numbers handed from one stage of thinking to the next. A float given to a function that is not inlined goes on the heap, an entry here does not. */
  private f = new Float64Array(60); private who = -1; /** why the vehicle that is thinking holds back, and who is in its way */ private cause: number = WHY.FREE; private by = -1

  constructor(net: Net, sig: Signals, cap = 150, seed = 1) {
    // Fields that will hold floats get one first. One that turns from integer to float later changes the layout of the object, and all code compiled for it is thrown away.
    this.time = this.ms = this.haste = this.meters = this.nearSum = this.nearX = this.nearZ = this.nearT = this.contraAt = this.radius = 0.5; Object.assign(this.me, { x: 0, y: 0, z: 0, hx: 0, hz: -1, vx: 0, vz: 0 }); Object.assign(this.world, { hour: 17, rain: 0, wet: 0 })
    this.time = this.ms = this.meters = this.nearSum = 0; this.haste = 1; this.nearX = this.nearZ = BIG; this.nearT = -99; this.contraAt = 20; this.radius = 280
    this.net = net; this.sig = sig; this.cap = cap; this.rng = new Rng(seed * 7919 + 13); const f = (n = cap) => new Float32Array(n), M = cap + OBST
    this.on = new Uint8Array(cap); this.type = new Uint8Array(cap); this.seed = f(); this.sg = new Int32Array(cap * 4).fill(-1); this.s = f(); this.d = f(); this.v = f(); this.acc = f(); this.at = f(); this.dv = f(); this.dT = f(); this.dLo = f(); this.dHi = f()
    this.keen = f(); this.pref = f(); this.mode = new Uint8Array(cap); this.kept = new Uint8Array(cap); this.why = new Uint8Array(cap); this.whoBy = new Int16Array(cap); this.until = f(); this.stopS = f(); this.stopSeg = new Int32Array(cap); this.still = f(); this.wait = f(); this.held = f(); this.age = f(); this.blockT = f(); this.jamT = f(); this.back = f(); this.foe = new Int16Array(cap).fill(-1); this.foeT = f(); this.nudge = f(); this.wants = f(); this.adj = new Int16Array(cap * ADJ).fill(-1)
    this.tk = new Int32Array(cap); this.tail = new Int32Array(cap).fill(-1); this.hornT = f(); this.hornIn = f(); this.ind = new Int8Array(cap); this.load = new Uint8Array(cap); this.far = new Uint8Array(cap); this.born = f(); this.tried = new Int32Array(cap)
    this.rx = f(); this.rz = f(); this.pitch = f(); this.bank = f(); this.x = f(M); this.y = f(M); this.z = f(M); this.hx = f(M); this.hz = f(M); this.hl = f(M); this.hw = f(M); this.vx = f(M); this.vz = f(M)
    this.goT = f(); this.backAt = f(); this.snug = new Uint8Array(cap); this.standOf = new Int16Array(cap).fill(-1); this.spot = new Int8Array(cap); this.lure = new Uint8Array(net.nLinks); this.busTo = f(net.nLinks).fill(BIG); this.ahead = new Uint8Array(cap); this.saw = new Uint8Array(cap); this.slip = new Int8Array(cap); this.fare = new Uint8Array(cap).fill(255); this.aid = new Uint8Array(cap); this.door = f(net.nLinks); this.inside = new Uint8Array(net.nLinks); this.nxt = new Int16Array(M); this.inCell = new Int16Array(M); this.jHead = new Int16Array(net.junctions.length).fill(-1); this.jNext = new Int16Array(cap * 2); this.starve = new Int16Array(net.junctions.length).fill(-1); this.exArea = f(net.nLinks); this.exTouched = new Int32Array(cap * 2); this.stamp = new Int32Array(net.nLinks); this.kerb = f(net.nLinks); this.area = new Uint8Array(net.nLinks); for (let l = 0; l < net.nLinks; l++) if (net.rank[l] <= 2) this.area[l] = AREA.SIDE; this.tag = new Uint8Array(cap)
    this.seen = (x, _y, z) => { const dx = x - this.me.x, dz = z - this.me.z, L = hypot2(dx, dz); return L < 270 && (dx * this.me.hx + dz * this.me.hz) > L * 0.62 }
  }

  // ---- one step -----------------------------------------------------------------------------------------------------------------
  step(dt: number) {
    if (dt <= 0) return; const t0 = performance.now(); this.time += dt; this.sig.time = this.time; this.sig.hour = this.world.hour; this.haste = 1 + 0.28 * Math.max(0, 1 - busyAt(this.world.hour) / 0.4); this.tick++; this.index(); this.lists()
    // Near vehicles think every step (every other one when steps are short); far ones every fourth. Everyone moves every step.
    const quick = dt < 0.0115 ? 1 : 0; let n = 0
    if ((this.me.state === 2) !== this.isDown) this.fallen(!this.isDown)
    for (let i = 0; i < this.cap; i++) if (this.on[i]) { if (this.mode[i] === MODE.CONTRA) { if (this.kept[i]) { this.v[i] = Math.max(0, this.v[i] - 6 * dt); this.acc[i] = -6; if (!this.v[i]) { this.vx[i] = this.vz[i] = 0; continue } } this.contra(i, dt); continue } const f = this.far[i], every = f === 2 ? 4 : f === 1 ? 2 << quick : 1 << quick; if ((this.tick + i) % every === 0) { this.f[fDT] = dt * every; this.think(i); n++ } }
    for (let i = 0; i < this.cap; i++) if (this.on[i] && this.mode[i] !== MODE.CONTRA) { this.f[fDT] = dt; this.move(i) }
    this.heard -= this.heard * dt / HEAR; const u = (this.wantHorns + 1.5) / (this.heard + 1.5); this.urge = u > 2.15 ? 10 : u * u * u
    this.thinks = n; this.manage(dt); this.ms = this.ms * 0.97 + (performance.now() - t0) * 0.03
  }
  /** Runs without the player seeing it, so that queues and gaps look settled. */
  warm(seconds: number, dt = 0.1) { for (let t = 0; t < seconds; t += dt) this.step(dt) }

  private index() {
    this.head.fill(-1); this.inCell.fill(-1); const { me, cap } = this; let n = cap
    if (me.state) { const down = me.state === 2; this.x[n] = me.x; this.y[n] = me.y; this.z[n] = me.z; this.hx[n] = me.hx; this.hz[n] = me.hz; this.hl[n] = down ? 1 : me.hl + 0.15; this.hw[n] = down ? 0.75 : me.hw + 0.15; const go = Math.sqrt(me.vx * me.vx + me.vz * me.vz); this.pad = down ? 0 : 0.1 + 0.35 * Math.min(1, go / 2.5); /* rider and machine on the ground */ this.vx[n] = me.vx; this.vz[n] = me.vz; this.put(n) }
    for (n = cap + 1; n < cap + 1 + this.nObs; n++) this.put(n)
    for (let i = 0; i < cap; i++) if (this.on[i]) this.put(i)
  }
  /** What drivers add to the player's box when they look at it: with their usual distance that makes 0.7 m beside somebody who stands, a metre beside one who rides. */ private pad = 0
  private put(i: number) {
    const h = cell(this.x[i], this.z[i]), o = this.inCell[i]
    if (o >= 0) { /* left and came back as another one within this step: out of the old list first, or the list bites its own tail and whoever walks along it never returns */ if (this.head[o] === i) this.head[o] = this.nxt[i]; else { let j = this.head[o]; while (j >= 0 && this.nxt[j] !== i) j = this.nxt[j]; if (j >= 0) this.nxt[j] = this.nxt[i] } }
    this.inCell[i] = h; this.nxt[i] = this.head[h]; this.head[h] = i
  }
  /** People and other moving things to brake for. Call begin, then add each. */
  beginPeople() { this.nObs = 0; this.bodyAt = -1 }
  /** Where the fallen rider lies, up to 15 m from the machine (me), and which way. */ readonly body = { x: 0, y: 0, z: 0, hx: 0, hz: 1 }; private bodyAt = -1
  /** The rider lies apart from the machine, or walks back to it: call after beginPeople in every frame of that time. */
  addBody() { if (this.nObs >= OBST - 1) return; const b = this.body; this.bodyAt = this.cap + 1 + this.nObs; this.addBlock(b.x, b.y, b.z, b.hx, b.hz, 0.9, 0.8) /* nobody knows which way the body lies */ }
  /** The player, or the player's body on the road. */ private mine(j: number) { return j === this.cap || j >= 0 && j === this.bodyAt }
  /** Something that stands on the road for good, such as a parked motorbike. Call it after beginPeople, too. */
  addBlock(x: number, y: number, z: number, hx: number, hz: number, hl: number, hw: number) { if (this.nObs >= OBST - 1) return; const n = this.cap + 1 + this.nObs; this.addPerson(x, y, z, 0, 0); this.hx[n] = hx; this.hz[n] = hz; this.hl[n] = hl; this.hw[n] = hw }
  addPerson(x: number, y: number, z: number, vx: number, vz: number, r = 0.3) { if (this.nObs >= OBST - 1) return; const n = this.cap + 1 + this.nObs++; this.x[n] = x; this.y[n] = y; this.z[n] = z; this.hx[n] = 0; this.hz[n] = 1; this.hl[n] = this.hw[n] = r; this.vx[n] = vx; this.vz[n] = vz }

  /** Who is in or near each junction, and how full each way out is. */
  private lists() {
    const { net } = this; for (const j of this.jTouched) { this.jHead[j] = -1; this.starve[j] = -1 } this.jTouched.length = 0; for (let k = 0; k < this.nEx; k++) this.exArea[this.exTouched[k]] = 0; this.nEx = 0
    const add = (j: number, e: number) => { if (this.jHead[j] < 0) this.jTouched.push(j); this.jNext[e] = this.jHead[j]; this.jHead[j] = e }
    for (let i = 0; i < this.cap; i++) {
      if (!this.on[i]) continue; const a = this.sg[i * 4], t = this.types[this.type[i]], area = t.L * (t.W + 0.4)
      if (net.con[a]) { add(net.jn[a], i * 2); this.fill(net.cout[a], area); continue }
      const c = this.sg[i * 4 + 1], D = net.len[a] - this.s[i]; if (c >= 0 && (D < 90 || this.tk[i])) { const j = net.jn[c]; add(j, i * 2); if (this.tk[i]) this.fill(net.cout[c], area); else if (this.wait[i] > 11 && (this.starve[j] < 0 || this.wait[this.starve[j]] < this.wait[i])) this.starve[j] = i }
      const b = this.tail[i]; if (b >= 0) add(net.jn[b], i * 2 + 1)
      if (this.v[i] < 1.5 && this.s[i] - t.wb < 14) this.fill(a, area)
    }
  }
  private fill(link: number, area: number) { if (this.exArea[link] === 0 && this.nEx < this.exTouched.length) this.exTouched[this.nEx++] = link; this.exArea[link] += area }

  // ---- routes -------------------------------------------------------------------------------------------------------------------
  private choose(i: number, link: number): number {
    const net = this.net, j = net.jn[link]; if (net.flag[link] & 2 || j < 0) return -1; if (!net.junctions[j].built) net.build(j)
    const n = net.outN[link], o = net.out0[link]; if (!n) return -1; const t = this.types[this.type[i]]; let sum = 0
    for (let pass = 0; pass < 2; pass++) {
      const at = pass ? this.rng.next() * sum : 0; let run = 0
      for (let c = o; c < o + n; c++) {
        const l = net.cout[c], r = net.rank[l], turn = net.turn[c]; let w = r >= 5 ? 6 : r === 4 ? 4 : r === 3 ? 2.2 : r === 2 ? (t.two || t.key === 'auto' ? 0.7 : 0.35) : t.two ? 0.2 : 0.06
        if (net.rank[link] <= 2 && r <= 2) w *= 3; if (t.big && r <= 2) w *= 0.01; if (t.key === 'cycle') w = 1; if (t.key === 'bus' && this.busTo[l] < 700) w *= 1 + 9 * (1 - this.busTo[l] / 700); if (this.lure[l] && r <= 2) w = this.tag[i] & TAG.CAB ? 0.8 : t.key === 'auto' ? 0.4 : t.car ? 0.2 : w
        if (this.door[l] > 0 && !t.big && t.key !== 'cycle') { const d = this.door[l] * this.pull(true) * (t.two ? 0.9 : t.key === 'van' ? 2 : t.car ? 0.9 : t.key === 'auto' ? 0.15 : 0.3) * (net.rank[link] >= 3 ? 1.6 : 6); if (d > w) w = d }
        w *= turn === TURN.STRAIGHT ? 1.7 : turn === TURN.UTURN ? 0.13 : 0.75; if (turn === TURN.UTURN && net.room[c] < (t.big ? 16 : t.two ? 2.5 : t.key === 'auto' ? 5 : 8)) w *= 0.004
        if (net.surface && net.rough(c) > (turn === TURN.UTURN ? 0.6 : 1.5)) w *= 0.0001; if (net.wide[l] < t.W + 0.5) w *= 0.001; if (net.tight[l] && !t.two && t.key !== 'cycle') w *= 0.0005; if (net.flag[l] & 4 && !this.door[l]) w *= 0.03; if (net.len[l] < 4) w *= 0.3
        run += w; if (pass && run >= at) return c
      }
      sum = run
    } return o
  }
  /** Fills the chain ahead so that three segments beyond the current one are known where possible. */
  private route(i: number) {
    const o = i * 4, sg = this.sg, net = this.net; for (let k = 1; k < 4; k++) if (sg[o + k] < 0) { const p = sg[o + k - 1]; if (p < 0) break; sg[o + k] = net.con[p] ? net.cout[p] : this.choose(i, p) }
  }
  /** Standing on the wrong side for the turn ahead? Then take one that fits, as drivers do who are swept along. */
  private swap(i: number, link: number, W2: number) {
    const net = this.net, sg = this.sg, o = i * 4, c = sg[o + 1], d = this.d[i], off = (k: number) => Math.max(net.w0[k] + W2 - d, d - net.w1[k] + W2, 0), now = off(c); if (now < 0.7) return
    let best = -1, b = now - 0.6; for (let k = net.out0[link], e = k + net.outN[link]; k < e; k++) if (k !== c && net.turn[k] !== TURN.UTURN && this.may(i, net.cout[k]) && this.exArea[net.cout[k]] < Math.min(16, net.len[net.cout[k]]) * net.wide[net.cout[k]] * 0.6) { const q = off(k); if (q < b) { b = q; best = k } }
    if (best >= 0) { sg[o + 1] = best; sg[o + 2] = net.cout[best]; sg[o + 3] = -1; this.route(i) }
  }
  /** Too far over to be in the right place for the turn ahead in `sec` seconds without cutting across everybody? guess: a car moves over by 0.9 m a second at most, a bus 0.7, a two-wheeler 1.6. */
  private late(i: number, t: VType, sec: number) { const net = this.net, c = this.sg[i * 4 + 1], d = this.d[i], W2 = t.W / 2; return c >= 0 && Math.max(net.w0[c] + W2 - d, d - net.w1[c] + W2) > sec * (t.big ? 0.7 : t.two ? 1.6 : 0.9) + 0.4 }
  /** Is this road wide and important enough for this vehicle? */
  private may(i: number, l: number) { const net = this.net, t = this.types[this.type[i]]; return !(net.flag[l] & 4) && net.wide[l] >= t.W + 0.5 && !(t.big && net.rank[l] <= 2) && !(net.tight[l] && !t.two && t.key !== 'cycle') }
  /** Backwards over the start of a link or connector; false if it is not known where this one came from. */
  private prev(i: number) {
    const o = i * 4, sg = this.sg, net = this.net, a = sg[o], onCon = !!net.con[a], b = onCon ? net.cin[a] : this.tail[i]; if (b < 0) return false; const off = onCon ? net.c0[a] : -net.c1[b]
    this.s[i] += net.len[b]; this.d[i] += off; this.dT[i] += off; this.dLo[i] += off; this.dHi[i] += off; sg[o + 3] = sg[o + 2]; sg[o + 2] = sg[o + 1]; sg[o + 1] = a; sg[o] = b; this.tail[i] = -1; this.tk[i] = onCon ? 0 : this.ticket++; return true
  }
  private next(i: number) {
    const o = i * 4, sg = this.sg, net = this.net, a = sg[o], b = sg[o + 1]; if (b < 0) return false; const off = net.con[b] ? -net.c0[b] : net.c1[a]
    this.s[i] -= net.len[a]; this.d[i] += off; this.dT[i] += off; this.dLo[i] += off; this.dHi[i] += off
    if (net.con[a]) { this.tail[i] = a; this.tk[i] = 0; this.stats.served++; this.lane(i, b) } else { this.tail[i] = -1; if (!this.tk[i]) this.tk[i] = this.ticket++ }
    this.wait[i] = 0; sg[o] = b; sg[o + 1] = sg[o + 2]; sg[o + 2] = sg[o + 3]; sg[o + 3] = -1; this.route(i); if (!net.con[b]) this.plan(i, b); return true
  }
  /** Where across the road this driver likes to be, as a share of the free width. */
  private lane(i: number, link: number) {
    const t = this.types[this.type[i]], w = this.net.wide[link], r = this.rng; let u = 0.5
    if (t.two) u = r.next() < 0.3 ? r.range(0, 0.2) : r.range(0.05, 0.85); else if (t.key === 'cycle') u = r.range(0, 0.05); else if (t.key === 'auto') u = this.tag[i] & TAG.CRAWL ? 0 : r.range(0.02, 0.45); else if (t.big || t.key === 'lcv') u = r.range(0.02, 0.35)
    else { const n = Math.max(1, Math.round(w / 3.1)), k = Math.min(n - 1, Math.floor(r.next() * n)); u = w > t.W + 0.3 ? ((k + 0.5) / n * w - t.W / 2) / (w - t.W) : 0.5; u += r.range(-0.03, 0.03) }
    this.pref[i] = u < 0 ? 0 : u > 1 ? 1 : u
  }
  /** Decides on entering a link whether to stop somewhere along it. */
  private plan(i: number, link: number) {
    if (this.ahead[i] && this.stopSeg[i] === link) { this.ahead[i] = 0; return } // decided one link before
    this.ahead[i] = 0; this.stopSeg[i] = this.standOf[i] = -1; const t = this.types[this.type[i]], net = this.net, L = net.len[link], r = this.rng; if (this.stands.length) { const next = this.sg[i * 4 + 2]; if (this.standsOn.has(link) && this.comes(i, t, link, 0) || next >= 0 && this.standsOn.has(next) && this.comes(i, t, next, L - this.s[i] + net.len[this.sg[i * 4 + 1]])) return }
    if (t.key === 'bus' || t.key === 'van') { if (t.key === 'bus' || r.chance(0.4)) { if (!this.calls(i, t, link, 0)) { const next = this.sg[i * 4 + 2]; if (next >= 0) this.calls(i, t, next, L - this.s[i] + net.len[this.sg[i * 4 + 1]]) } } return }
    if (t.two && this.world.rain > 0.3) { const l = this.shelter.get(link); if (l && r.chance(0.75)) for (let k = 0; k + 1 < l.length; k += 2) if (l[k + 1] > this.s[i] + 20) { this.stopSeg[i] = link; this.stopS[i] = r.range(Math.max(l[k], this.s[i] + 18), l[k + 1]); this.until[i] = -1; this.pref[i] = r.next() * Math.min(0.5, 2 / net.wide[link]); return } }
    if (L < 60 || net.rank[link] < 2 || net.wide[link] < 5.5) return; const p = t.key === 'auto' ? 0.3 : this.tag[i] & TAG.CAB ? 0.08 : t.key === 'lcv' ? 0.05 : t.two ? 0.012 : 0.01
    if (r.chance(Math.min(0.7, p * L / 120))) { this.stopSeg[i] = link; this.stopS[i] = r.range(Math.max(22, this.s[i] + 25), L - 18); if (this.stopS[i] < this.s[i] + 20) { this.stopSeg[i] = -1; return } this.until[i] = 5 + r.next() ** 2 * (t.key === 'auto' ? 35 : 25); if (t.key === 'auto') this.tag[i] &= ~TAG.CRAWL }
  }

  /** guess: this much more of the cars are cabs where a place for cabs is near */ private cabby = 0
  /** Metres to the next bus stop along the road, by link: city buses keep to roads that have stops. */ private busTo: Float32Array
  busRoads() {
    const { net } = this, d = this.busTo.fill(BIG), into = new Map<number, number[]>(); for (let l = 0; l < net.nLinks; l++) if (!net.con[l] && !(net.flag[l] & 1) && net.jn[l] >= 0) { const q = into.get(net.jn[l]); if (q) q.push(l); else into.set(net.jn[l], [l]) }
    const todo: number[] = []; for (const l of this.stops.keys()) { d[l] = 0; todo.push(l) }
    while (todo.length) { let b = 0; for (let k = 1; k < todo.length; k++) if (d[todo[k]] < d[todo[b]]) b = k; const l = todo.splice(b, 1)[0], at = d[l] + net.len[l]; if (at > 700 || net.js[l] < 0) continue; for (const p of into.get(net.js[l]) ?? []) if (net.rank[p] >= 3 && at < d[p]) { if (d[p] === BIG) todo.push(p); d[p] = at } }
  }
  // ---- office gates ---
  /** Booms on each link: place, number, place, number ... */ booms = new Map<number, number[]>(); /** name of each boom, and how far it is up: 0 down, 1 up; the owner tells, one never heard of stands open */ boomId: string[] = []; boomUp = new Float32Array(0)
  /** Links that lead to a gate from outside: how much they draw people who work there. Links behind a gate from which one comes out again. */ private door: Float32Array; private inside: Uint8Array
  gateRoads() {
    const { net } = this; this.boomUp = new Float32Array(this.boomId.length).fill(1); this.door.fill(0); this.inside.fill(0); if (!this.boomId.length) return
    const into = new Map<number, number[]>(), from = new Map<number, number[]>(), put = (m: Map<number, number[]>, k: number, v: number) => { const q = m.get(k); if (q) q.push(v); else m.set(k, [v]) }; for (let l = 0; l < net.nLinks; l++) if (!net.con[l] && !(net.flag[l] & 1)) { if (net.jn[l] >= 0) put(into, net.jn[l], l); if (net.js[l] >= 0) put(from, net.js[l], l) }
    /** metres from the nearest main road, driving there (back) or coming from it */
    const far = (back: boolean) => { const d = new Float32Array(net.nLinks).fill(BIG); let todo: number[] = []; for (let l = 0; l < net.nLinks; l++) if (!net.con[l] && net.rank[l] >= 3) { d[l] = 0; todo.push(l) } while (todo.length) { const next: number[] = []; for (const l of todo) { const j = back ? net.js[l] : net.jn[l], at = d[l] + (net.rank[l] >= 3 ? 0 : net.len[l]); if (at > 900 || j < 0) continue; for (const q of (back ? into : from).get(j) ?? []) if (at < d[q] - 1) { d[q] = at; next.push(q) } } todo = next } return d }
    const out = far(true), inn = far(false)
    for (const l of this.booms.keys()) {
      const entry = inn[l] <= out[l]; if (entry) { let now = [l]; this.door[l] = 1; for (let k = 0; k < 5; k++) { const up: number[] = []; for (const q of now) if (net.js[q] >= 0) for (const e of into.get(net.js[q]) ?? []) if (net.rank[e] <= 2 && this.door[e] < 1 - 0.1 * (k + 1)) { this.door[e] = 1 - 0.1 * (k + 1); up.push(e) } now = up } }
      else { let now = [l]; this.inside[l] = 1; for (let k = 0; k < 4; k++) { const up: number[] = []; for (const q of now) if (net.js[q] >= 0) for (const e of into.get(net.js[q]) ?? []) if (net.rank[e] <= 2 && !this.inside[e] && !this.booms.has(e)) { this.inside[e] = 1; up.push(e) } now = up } }
    }
  }
  /** How strongly the offices draw in (8 to 11 h) and let go (17 to 21 h). guess, after docs/research/street/traffic.md */
  private pull(goingIn: boolean) { const h = this.world.hour, bell = (m: number, w: number) => Math.exp(-(((h - m) / w) ** 2)); return h < 6.5 || h > 23 ? 0.05 : goingIn ? 0.25 + bell(9.3, 1.2) + 0.3 * bell(14, 1) : 0.25 + bell(18.6, 1.5) + 0.3 * bell(13.2, 1) }
  /** The arm of a gate: stop a bonnet's length before it until it is up. */
  private boom(i: number, t: VType, bl: number[], before: number) { const f = this.f; for (let k = 0; k < bl.length; k += 2) { const D = before + bl[k] - this.s[i] - t.fo; if (D > -0.6 && D < f[fLOOK] && this.boomUp[bl[k + 1]] < 0.9) this.hold(this.idm(t, f[fV], f[fV0], Math.max(0.05, D - 1.2), 0, 0.4, 0.3), WHY.STOP) } }
  private busT = 0
  /** City buses run a service: where there are stops, two or three are always on their way to one (2 % of the traffic, docs/research/street/traffic.md). */
  private buses(anywhere: boolean) {
    const h = this.world.hour; if (h < 5.5 || h > 23) return; let n = 0, near = 0; for (let i = 0; i < this.cap; i++) if (this.on[i] && this.types[this.type[i]].key === 'bus') n++
    for (const l of this.near) if (this.busTo[l] < 450 && this.net.rank[l] >= 3) near++; if (!near) return; const want = Math.max(1, Math.round(this.target * 0.021)); for (let tries = 0; tries < (anywhere ? 80 : 24) && n < want && this.count < this.cap; tries++) if (this.spawn(anywhere, K.BUS)) n++
  }
  // ---- places to wait ---------------------------------------------------------------------------------------------------------------
  /** Stands at landmarks (stands.ts). Small roads on the way there get more cabs and autos than they would by chance. */
  setStands(list: Stand[]) {
    const { net } = this; this.stands = list; this.standsOn.clear(); this.lure.fill(0); this.standOf.fill(-1); const into = new Map<number, number[]>(); for (let l = 0; l < net.nLinks; l++) if (!net.con[l] && net.jn[l] >= 0) { const q = into.get(net.jn[l]); if (q) q.push(l); else into.set(net.jn[l], [l]) }
    list.forEach((q, k) => {
      const on = this.standsOn.get(q.link); if (on) on.push(k); else this.standsOn.set(q.link, [k])
      let now = [q.link]; for (let deep = 0; deep < 6 && now.length; deep++) { const next: number[] = []; for (const l of now) { if (net.rank[l] > 2 || this.lure[l]) continue; this.lure[l] = 1; if (net.js[l] >= 0) next.push(...into.get(net.js[l]) ?? []) } if (now.some(l => net.rank[l] > 2)) break; now = next }
    })
  }
  private taken(k: number, p: number) { const w = this.stands[k].who[p]; return w >= 0 && this.on[w] === 1 && this.standOf[w] === k && this.spot[w] === p }
  /** The next bus stop on this link, `off` metres from here, if there is still room to brake. */
  private calls(i: number, t: VType, link: number, off: number) {
    const l = this.stops.get(link); if (!l) return false; const from = (off ? -off : this.s[i]) + this.v[i] * this.v[i] / (2.2 * t.b) + 4
    for (let k = 0; k < l.length; k++) if (l[k] > from) { this.stopSeg[i] = link; this.stopS[i] = l[k]; this.until[i] = this.rng.range(15, 25); this.ahead[i] = off ? 1 : 0; return true } return false
  }
  /** Does the one who comes to this link, `off` metres from here, stop at a stand on it? It joins behind the last one there. */
  private comes(i: number, t: VType, link: number, off: number) {
    for (const k of this.standsOn.get(link)!) {
      const q = this.stands[k], w = WAIT[q.kind]; if (!open(q.m, this.world.hour) || !this.rng.chance(t.key === 'auto' ? w.auto : t.key === 'bus' ? w.bus : !t.car ? 0 : this.tag[i] & TAG.CAB ? w.cab : w.car)) continue
      const from = (off ? -off : this.s[i]) + this.v[i] * this.v[i] / (2.6 * t.b) + 2; let p = -1; for (let n = q.at.length - 1; n >= 0 && !this.taken(k, n); n--) if (q.at[n] > from) p = n; if (p < 0) continue
      this.stand(i, k, p); this.stopSeg[i] = link; this.stopS[i] = q.at[p]; this.ahead[i] = off ? 1 : 0; this.tag[i] &= ~TAG.CRAWL; return true
    } return false
  }
  private stand(i: number, k: number, p: number) { const w = WAIT[this.stands[k].kind], u = this.rng.next(); this.stands[k].who[p] = i; this.standOf[i] = k; this.spot[i] = p; this.until[i] = w.lo + u * u * (w.hi - w.lo) }
  /** In a row only the front one leaves; the others move up when there is room. */
  private queue(i: number, link: number) {
    const k = this.standOf[i], p = this.spot[i], q = this.stands[k]; if (p <= 0) { if (this.fare[i] > 0 && this.fare[i] < 4) return false; if (this.time > this.until[i] && q.kind !== 'drop' && !this.taken(k, 1) && this.rng.chance(0.7)) this.until[i] = this.time + this.rng.range(8, 25); /* nobody behind: no hurry, wait for a passenger */ return false } if ((this.tick + i & 31) || this.taken(k, p - 1)) return true
    this.stand(i, k, p - 1); this.stopS[i] = q.at[p - 1]; this.stopSeg[i] = link; this.mode[i] = MODE.DRIVE; return true
  }
  /** Puts a row there at once when the player comes near and does not see it. */
  private fillStands(anywhere: boolean) {
    const { me } = this; this.cabby = 0; for (let k = 0; k < this.stands.length; k++) {
      const q = this.stands[k], D = hypot2(q.x - me.x, q.z - me.z); if (D > this.radius + 60) { q.full = false; continue } if (q.kind !== 'autos' && q.kind !== 'buses') this.cabby = 0.22; if (q.full || D > this.radius - 20 || !anywhere && (D < 60 || this.seen(q.x, me.y + 1, q.z))) continue; q.full = true; if (!open(q.m, this.world.hour)) continue
      const n = Math.round(q.at.length * Math.min(1, busyAt(this.world.hour) * 1.1) * this.rng.range(0.55, 1)); for (let p = 0; p < n; p++) if (!this.taken(k, p)) this.fillOne(k, p)
    }
  }
  private fillOne(k: number, p: number) {
    const { net, me, rng } = this, q = this.stands[k], l = q.link, s = q.at[p], c = this.p; let i = -1; for (let n = 0; n < this.cap; n++) if (!this.on[n]) { i = n; break } if (i < 0) return
    const ty = typeFor(q.kind, rng.next()), t = this.types[ty]; net.at(l, s, 0, c); const d = c.lo + this.kerb[l] + t.W / 2; net.at(l, s, d, c); const X = c.x, Z = c.z
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let j = this.head[cell(X + a * CELL, Z + b * CELL)]; j >= 0; j = this.nxt[j]) if (hypot2(this.x[j] - X, this.z[j] - Z) < 0.4 + (j < this.cap && this.standOf[j] === k ? 2.5 : this.hl[j] + t.L / 2) && Math.abs(this.y[j] - c.y) < 3) return
    this.type[i] = ty; this.seed[i] = rng.next(); this.load[i] = Math.floor(rng.next() * 256) & (t.key === 'auto' ? ~3 : 255); this.tag[i] = q.kind === 'cabs' || q.kind === 'officeCabs' || q.kind === 'drop' && rng.chance(0.6) ? TAG.CAB : 0; this.keen[i] = rng.range(0.82, 1.2); this.pref[i] = 0; this.d[i] = d
    this.enter(i, l, s, 0, t, hypot2(X - me.x, Z - me.z), c); this.route(i); this.f[fDT] = 0; this.pose(i, t); this.put(i); this.fare[i] = 0; this.stand(i, k, p); this.stopSeg[i] = l; this.stopS[i] = s; this.mode[i] = MODE.DWELL; this.until[i] += this.time
  }

  // ---- junction rules -------------------------------------------------------------------------------------------------------------
  /** Seconds to cover x metres from speed v with acceleration a up to speed c. */
  private eta(x: number, v: number, a: number, c: number) { if (x <= 0) return 0; if (v >= c) return x / v; const q = (c * c - v * v) / (2 * a); return x < q ? (Math.sqrt(v * v + 2 * a * x) - v) / a : (c - v) / a + (x - q) / c }
  /** Position of a list entry's front axle along its connector, and which connector that is. */
  private entry(e: number, out: { c: number; p: number }) {
    const i = e >> 1, net = this.net; if (e & 1) { out.c = this.tail[i]; out.p = net.len[out.c] + this.s[i] } else { const a = this.sg[i * 4]; if (net.con[a]) { out.c = a; out.p = this.s[i] } else { out.c = this.sg[i * 4 + 1]; out.p = this.s[i] - net.len[a] } } return out
  }
  private en = { c: 0, p: 0.5 }
  private lateral(i: number, c: number) { return this.net.con[this.sg[i * 4]] ? this.d[i] : this.sg[i * 4 + 1] === c ? this.d[i] - this.net.c0[c] : this.d[i] - this.net.c1[c] }
  /** Half the width a vehicle needs on connector c: a long one sweeps more than its own width in a turn, the nose outwards, the tail inwards. */
  private sweep(t: VType, c: number) { const w = t.W / 2; if (t.L < 7) return w; const k = this.net.turn[c]; return k === TURN.STRAIGHT ? w : w + Math.min(1.1, (t.fo * t.fo / 2 + t.wb * t.wb / 4) * (k === TURN.UTURN ? 3.1 : 1.5) / this.net.len[c]) }
  /** Conflict zone between my connector A and theirs B: [zs, ze] on mine and [os, oe] on theirs. False if they do not meet. */
  private zone(i: number, A: number, o: number, B: number) {
    const net = this.net, J = net.junctions[net.jn[A]], n = J.nCon, T = J.conf, q = ((A - J.con0) * n + B - J.con0) * CF, type = T[q]; if (type === CONF.NONE) return false
    const r = ((B - J.con0) * n + A - J.con0) * CF, ti = this.types[this.type[i]], to = this.types[this.type[o]], da = this.lateral(i, A), db = this.lateral(o, B), wi = this.sweep(ti, A), wo = this.sweep(to, B)
    if (type === CONF.MERGE) {
      const la = net.len[A], lb = net.len[B], need = wi + wo + 0.55, a = this.pa, b = this.pb; let r = 0, meet = -1, sign = 0
      for (; r <= 27; r += 3) { net.at(A, la - r, da, a); net.at(B, lb - r, db, b); const dx = b.x - a.x, dz = b.z - a.z, side = dx * -a.tz + dz * a.tx, s = side > 0 ? 1 : -1; if (Math.abs(side) < need && dx * dx + dz * dz < need * need * 2 || sign && s !== sign) meet = r; else if (meet >= 0 || r > 12) break; sign = s }
      if (meet < 0) return false; this.f[fZS] = la - meet - 1.5; this.f[fOS] = lb - meet - 1.5; this.f[fZE] = this.f[fZS] + 3; this.f[fOE] = this.f[fOS] + 3; return true }
    const S = T[q + 3], C = T[q + 4], as = Math.abs(S), cl = (v: number) => v < -9 ? -9 : v > 9 ? 9 : v, ta = cl((da * C - db) / S), tb = cl((db * C - da) / -S), ha = Math.min(8, (wo + 0.45 + wi * Math.abs(C)) / as), hb = Math.min(8, (wi + 0.45 + wo * Math.abs(C)) / as)
    this.f[fZS] = T[q + 1] + ta - ha; this.f[fZE] = T[q + 2] + ta + ha; this.f[fOS] = T[r + 1] + tb - hb; this.f[fOE] = T[r + 2] + tb + hb; return true
  }
  /** May this vehicle, D metres before the stop line, enter the junction on connector c? */
  private grant(i: number, c: number, D: number) {
    const net = this.net, link = this.sg[i * 4], jn = net.jn[c], J = net.junctions[jn], t = this.types[this.type[i]], v = this.v[i], st = this.sig.state(link)
    // Turning left on red is normal here, after a look; two-wheelers creep off a moment before green.
    if (st !== LIGHT.NONE) { if (st === LIGHT.RED && net.turn[c] !== TURN.LEFT && !(t.two && (this.sig.left(link) < 0.5 + this.seed[i] || this.seed[i] > 0.985 && this.wait[i] > 5))) return false; if (st === LIGHT.AMBER && D > v * v / 7) return false }
    const ring = ((net.flag[net.cout[c]] | net.flag[link]) & 8) !== 0, patience = this.wait[i], row = (c - J.con0) * J.nCon * CF, vc = Math.min(net.vmax[c], t.v, 9), a = t.a * 0.9, re = t.wb + (t.L - t.wb - t.fo), e = this.en; let busy = false
    const green = st === LIGHT.GREEN, margin = green ? 0.5 : Math.max(0.1, 1.3 - patience * 0.09)
    for (let q = this.jHead[jn]; q >= 0; q = this.jNext[q]) {
      const o = q >> 1; if (o === i) continue; this.entry(q, e); if (e.c < 0 || net.jn[e.c] !== jn) continue; const inside = !!(q & 1) || this.tk[o] > 0 || net.con[this.sg[o * 4]] === 1
      // Into the same turn beside a bus or lorry, or as one beside somebody: only if both fit with what the long one sweeps. Whoever was let in first goes first.
      if (e.c === c && inside && patience < 30 && net.turn[c] !== TURN.STRAIGHT && (t.L >= 7 || this.types[this.type[o]].L >= 7)) {
        const to = this.types[this.type[o]], nose = t.fo - D; if (e.p - to.L + to.fo < nose + 0.8 && e.p + to.fo > nose - t.L && Math.abs(this.lateral(i, c) - this.lateral(o, c)) < this.sweep(t, c) + this.sweep(to, c) + 0.2) { busy = true; break }
      }
      if (net.cin[e.c] === net.cin[c] && !(q & 1)) { // from the same road: do not turn across somebody coming up on that side
        if (e.c === c || net.turn[c] === net.turn[e.c] || net.turn[c] === TURN.STRAIGHT || net.con[this.sg[o * 4]]) continue; const lat = (this.d[o] - this.d[i]) * (net.turn[c] === TURN.LEFT ? -1 : 1), ahead = this.s[o] - this.s[i]
        if (lat > 0.3 && ahead < 3 && ahead > -(3 + Math.max(0, this.v[o] - v * 0.5) * 2.4) && (this.v[o] > 0.7 || patience < 5)) { busy = true; break } continue
      }
      if (!J.conf[row + (e.c - J.con0) * CF]) continue
      if (!inside) { // someone on the way who has the better right
        if (net.prio[e.c] <= net.prio[c] + 0.35 || this.v[o] < 0.8 || green) continue; if (this.starve[jn] === i && -e.p > this.v[o] * this.v[o] / 5) continue; const so = this.sig.state(this.sg[o * 4]); if (so === LIGHT.RED || so === LIGHT.AMBER) continue
      }
      if (patience > 3 && this.v[o] < 0.5 && this.waitsFor(o, i)) continue // it stands because of me: nobody would ever go
      if (patience > 24 && this.still[o] > 3 && !ring) continue // enough waited for somebody who does not move: push in, eyes on the bumper
      if (!this.zone(i, c, o, e.c)) continue; const to = this.types[this.type[o]], ro = to.L - to.fo; if (e.p - ro > this.f[fOE] || this.still[o] > 2 && e.p + to.fo < this.f[fOS]) continue
      const co = Math.max(3, Math.min(net.vmax[e.c], to.v, 10)), mi = this.eta(this.f[fZS] + D - t.fo, v, a, vc), mo = this.eta(this.f[fZE] + D + re, v, a, vc), oi = this.eta(this.f[fOS] - e.p - to.fo, this.v[o], to.a, co), oo = this.v[o] < 0.3 && this.still[o] > 2 && e.p + to.fo > this.f[fOS] ? 60 : this.eta(this.f[fOE] - e.p + ro, this.v[o], to.a, co)
      if (mo + margin < oi || mi > oo + 0.25) continue; busy = true; break
    }
    if (busy) return false
    const w = this.starve[jn]; if (w >= 0 && w !== i && !green && this.wait[w] > patience + 3 && D > v * v / (2 * t.b)) { const cw = this.sg[w * 4 + 1]; if (cw >= 0 && net.jn[cw] === jn && J.conf[row + (cw - J.con0) * CF] && this.sig.state(this.sg[w * 4]) !== LIGHT.RED) return false }
    // Do not enter if there is no room to leave, where others have to cross. Two-wheelers always find room.
    if (!t.two && patience < (ring ? 75 : 18)) { /* a roundabout must be kept clear, or it locks up */ let cross = false; for (let k = 0; k < J.nCon; k++) if (J.conf[row + k * CF] === CONF.CROSS && net.rank[net.cin[J.con0 + k]] >= 3) { cross = true; break } if (cross) { const l = net.cout[c], cap = Math.min(16, net.len[l]) * net.wide[l] * 0.62; if (this.exArea[l] > 0 && this.exArea[l] + t.L * (t.W + 0.4) > Math.max(cap, t.L * (t.W + 0.5))) return false } }
    return true
  }

  /** Does o stand because of i, directly or behind up to four others? */
  private waitsFor(o: number, i: number) { for (let k = 0; k < 5; k++) { const w = this.why[o]; if (w !== WHY.LEAD && w !== WHY.YIELD) return false; o = this.whoBy[o]; if (o === i) return true; if (o < 0 || o >= this.cap || this.v[o] > 0.5) return false } return false }

  // ---- thinking -------------------------------------------------------------------------------------------------------------------
  private idm(t: VType, v: number, v0: number, gap: number, lead: number, T: number, s0: number) { const g = gap < 0.05 ? 0.05 : gap, r = v / v0, dv = v * T + v * (v - lead) / (2 * Math.sqrt(t.a * t.b)), q = (s0 + (dv > 0 ? dv : 0)) / g; return t.a * (1 - r * r * r * r - q * q) }
  private think(i: number) {
    if (this.beyond(i) > 0) return
    const t = this.types[this.type[i]], f = this.f, rain = this.world.rain, link = this.sg[i * 4], onLink = !this.net.con[link]
    this.self = i; this.who = -1; this.cause = WHY.FREE; f[fV] = this.v[i]; f[fSLOW] = 1 - 0.27 * Math.max(rain, this.world.wet * 0.45); f[fT] = t.T * (1 + 0.35 * rain)
    const n = this.path(i, t); this.bends(i, t, n); if (this.me.state === 2) this.mind(i, t, link, onLink); const nn = this.gather(i, n, t); this.touch(i, nn); f[fD] = onLink ? this.net.len[link] - this.s[i] : 0
    if (onLink) this.wish(i, t, link); else { f[fWANT] = 0; f[fURGE] = 0.05 }
    this.across(i, t, nn, link, onLink); if (this.mode[i] === MODE.DRIVE) this.rules(i, t, link, onLink); else this.rest(i, t, link)
    const a = f[fA]; this.at[i] = a < -8 ? -8 : a > t.a ? t.a : a; this.why[i] = this.cause; this.temper(i, t, nn, onLink); this.lamps(i, t, nn, link, onLink)
  }
  /** 1. Points along the way at my lateral position, and what the road allows there. Returns how many. */
  private path(i: number, t: VType) {
    const f = this.f, net = this.net, sg = this.sg, o = i * 4, v = f[fV], W2 = t.W / 2, p = this.p, look = Math.min(62, Math.max(13, 9 + v * 3.1)), st = look / (KS - 1); let seg = sg[o], sl = this.s[i], dl = this.d[i], q = 0, run = 0
    let v0 = Math.min(net.vmax[seg] * this.keen[i] * this.haste, t.v * this.haste, this.tag[i] & TAG.CRAWL && !net.con[seg] && net.wide[seg] > 6.2 ? 2.4 + this.seed[i] : BIG) * f[fSLOW], RL = -BIG, RH = BIG, x0 = BIG, x1 = -BIG, z0 = BIG, z1 = -BIG, n = 0
    for (; n < KS; n++) {
      const at = n * st; while (sl + at - run > net.len[seg]) { const nx = q < 3 ? sg[o + q + 1] : -1; if (nx < 0) break; run += net.len[seg] - sl; sl = 0; dl += net.con[nx] ? -net.c0[nx] : net.c1[seg]; seg = nx; q++ }
      const here = sl + at - run; if (here > net.len[seg]) break
      net.at(seg, here, dl, p); this.kx[n] = p.x; this.ky[n] = p.y; this.kz[n] = p.z; this.ktx[n] = p.tx; this.ktz[n] = p.tz
      const slack = at * 0.13, kb = net.con[seg] ? 0 : this.kerb[seg], l = p.lo + kb + W2 - dl - slack, h = p.hi - W2 - dl + slack; if (l > RL) RL = l; if (h < RH) RH = h
      if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.z < z0) z0 = p.z; if (p.z > z1) z1 = p.z
    }
    f[fST] = st; f[fLOOK] = look; if (n < 2) { this.short(i); n = 2 }
    const back = t.L - t.fo + 1, X = this.kx[0] - this.hx[i] * back, Z = this.kz[0] - this.hz[i] * back; f[fX0] = X < x0 ? X : x0; f[fX1] = X > x1 ? X : x1; f[fZ0] = Z < z0 ? Z : z0; f[fZ1] = Z > z1 ? Z : z1
    if (RL > RH) RL = RH = (RL + RH) / 2; f[fRL] = RL; f[fRH] = RH
    net.at(sg[o], this.s[i], 0, p); const out = Math.max(p.lo + W2 - this.d[i], this.d[i] + W2 - p.hi); if (out > 0.25) v0 = Math.min(v0, Math.max(1.6, 5 - out * 3)); if (out > 1.4 && t.two && net.con[sg[o]] && this.still[i] < 5) v0 = Math.max(0.3, v * 0.8) /* pushed aside by somebody who turns: let them pass, then back into line */; f[fV0] = v0
    const bend = n > 3 ? (this.ktx[0] * this.ktz[3] - this.ktz[0] * this.ktx[3]) / (3 * st) : 0; f[fSWING] = Math.max(-1.3, Math.min(1.3, -bend * t.wb * t.wb * 0.5)); return n
  }
  /** The road ends right in front of me: two points on its last metre. */
  private short(i: number) { const net = this.net, l = this.sg[i * 4], st = this.f[fST]; net.at(l, net.len[l], this.d[i], this.p); this.kx[1] = this.kx[0] + this.ktx[0] * st; this.kz[1] = this.kz[0] + this.ktz[0] * st; this.ky[1] = this.ky[0]; this.ktx[1] = this.ktx[0]; this.ktz[1] = this.ktz[0] }
  /** 2. Slow for bends and breakers. */
  private bends(i: number, t: VType, n: number) {
    const f = this.f, v = f[fV], st = f[fST], slow = f[fSLOW]; let a = BIG, v0 = f[fV0]
    for (let k = 0; k + 1 < n; k++) { const c = Math.abs(this.ktx[k] * this.ktz[k + 1] - this.ktz[k] * this.ktx[k + 1]) / st; if (c > 0.004) { const vc = Math.max(1.6, Math.sqrt(t.lat * slow / c)); if (v > vc) { const l = (vc * vc - v * v) / (2 * Math.max(1, k * st)); if (l < a) a = Math.max(l, -t.b * 1.3) } else if (k === 0 && vc < v0) v0 = vc } }
    f[fA] = a; f[fV0] = v0; const bl = this.bumps.get(this.sg[i * 4]); if (bl) this.breakers(i, t, bl)
    f[fNOSE] = t.fo + Math.min(0.6, Math.abs(this.hx[i] * -this.ktz[0] + this.hz[i] * this.ktx[0]) * (t.W / 2))
  }
  private breakers(i: number, t: VType, bl: number[]) { const f = this.f, v = f[fV]; for (let k = 0; k < bl.length; k++) { const D = bl[k] - this.s[i]; if (D > -t.wb - 0.3 && D < f[fLOOK]) { const vc = t.hump * this.keen[i]; if (v > vc) f[fA] = Math.min(f[fA], Math.max(-t.b, (vc * vc - v * v) / (2 * Math.max(0.6, D - 0.6)))); else if (D < 1.5) f[fV0] = Math.min(f[fV0], vc) } } }
  /** Somebody lies on the road: whoever passes within 8 to 10 m slows down to look, some horn to warn those behind, one or two riders pull over and stay. */
  private mind(i: number, t: VType, link: number, onLink: boolean) {
    const f = this.f, v = f[fV], hx = this.hx[i], hz = this.hz[i]; let ahead = BIG, side = BIG
    for (let j = this.cap; j >= 0; j = j === this.cap ? this.bodyAt : -1) { const dx = this.x[j] - this.x[i], dz = this.z[j] - this.z[i], dy = this.y[j] - this.y[i], a = dx * hx + dz * hz, e = Math.abs(dz * hx - dx * hz); if (dy > 3 || dy < -3 || a < -1.5 || a > 55 || e > 10) continue; if (e < side) side = e; if (a < ahead) ahead = a }
    if (ahead === BIG) return; const vc = (side < 3 ? 2.2 : side < 8 ? 2.2 + (side - 3) * 0.55 : 4.95 + (side - 8) * 2) * (0.85 + 0.3 * this.seed[i]), D = ahead - t.fo - 4 // guess: walking pace beside the body, 15 to 20 km/h two lanes away
    if (v > vc) { const l = D > 1 ? (vc * vc - v * v) / (2 * D) : -BIG; if (l < -0.9) { const a = Math.max(l, -t.b * 1.3); if (a < f[fA]) f[fA] = a } } else if (D < 5 && vc < f[fV0]) f[fV0] = vc
    if (this.saw[i] !== this.mishap) { this.saw[i] = this.mishap; if (this.time > this.tootAt && (this.tootAt === 0 || this.rng.chance(t.key === 'auto' ? 0.6 : 0.3))) { this.hornIn[i] = this.rng.range(0.2, 1.1); this.tootAt = this.time + this.rng.range(1.2, 4) } }
    if (this.nAid < 2 && this.time > this.aidAt && onLink && (t.two && t.key !== 'cycle' || t.key === 'auto' && this.time > this.aidAt + 2) && side < 7.5 && ahead > 9 && v > 1 && this.stopSeg[i] < 0 && !this.tk[i]) this.pullOver(i, link, ahead)
  }
  private pullOver(i: number, link: number, ahead: number) { const at = this.s[i] + ahead - 4 - 3 * this.seed[i]; if (at > this.net.len[link] - 4 || at < this.s[i] + 6) return; this.stopSeg[i] = link; this.stopS[i] = at; this.until[i] = 60; this.ahead[i] = 0; this.aid[i] = 1; this.nAid++; this.aidAt = this.time + 5 }
  /** The rider is down, or up again. */
  private fallen(down: boolean) {
    this.isDown = down; if (down) { this.mishap = this.mishap % 250 + 1; this.tootAt = 0; this.nAid = 0; this.aidAt = this.time + 0.7; return }
    for (let i = 0; i < this.cap; i++) if (this.aid[i]) { this.aid[i] = 0; if (!this.on[i]) continue; if (this.mode[i] === MODE.DWELL) this.until[i] = this.time + this.rng.range(1.5, 4.5); else this.stopSeg[i] = -1 }
  }
  /** those who have seen this fall, those who stopped to help */ private saw: Uint8Array; private aid: Uint8Array; private isDown = false; private mishap = 0; private tootAt = 0; private nAid = 0; private aidAt = 0
  /** Who is close enough to touch, seen from my body as it stands (the tail of a turning bus is not on its path). */
  private touch(i: number, nn: number) {
    let q = i * ADJ; const e = q + ADJ, hx = this.hx[i], hz = this.hz[i], reach = this.hl[i] + 1.1 + this.f[fV] * 0.12, side = this.hw[i] + 0.8
    for (let k = 0; k < nn && q < e; k++) { const j = this.nI[k], dx = this.x[j] - this.x[i], dz = this.z[j] - this.z[i], c = Math.abs(this.hx[j] * hx + this.hz[j] * hz), s = Math.abs(this.hx[j] * hz - this.hz[j] * hx); if (Math.abs(dx * hx + dz * hz) < reach + c * this.hl[j] + s * this.hw[j] && Math.abs(dz * hx - dx * hz) < side + s * this.hl[j] + c * this.hw[j]) this.adj[q++] = j } if (q < e) this.adj[q] = -1
  }
  /** 4. Where across the road would I like to be? On a road: my own habit, then what the next turn or stop asks for. */
  private wish(i: number, t: VType, link: number) {
    const f = this.f, net = this.net, p = this.p, W2 = t.W / 2, D = f[fD]; net.at(link, this.s[i], 0, p); const wlo = p.lo + this.kerb[link] + W2, whi = p.hi - W2; let dp = wlo + this.pref[i] * Math.max(0, whi - wlo), urge = 0.05; const c = this.sg[i * 4 + 1]
    if (c >= 0 && D < 95) { const l = net.w0[c] + W2 + 0.05, h = net.w1[c] - W2 - 0.05, q = 1 - D / 95; if (h > l) dp = dp < l ? l : dp > h ? h : dp; if (net.wide[link] > 6) urge += 0.16 * q; if (!t.two && t.key !== 'auto' && this.sig.ofLink[link] >= 0) urge += 0.4 * q }
    if (this.stopSeg[i] === link && this.mode[i] === MODE.DRIVE && this.stopS[i] - this.s[i] < 55) { dp = wlo + (t.two && this.until[i] < 0 ? this.pref[i] * (whi - wlo) : t.big && net.wide[link] > 9 ? 1.5 : 0); urge = 0.3 } if (this.mode[i] !== MODE.DRIVE) dp = this.d[i]
    f[fWANT] = dp - this.d[i]; f[fURGE] = urge
  }
  /** Tries a few places across the road and takes the best; how hard to brake or pull away there. */
  private across(i: number, t: VType, nn: number, link: number, onLink: boolean) {
    const f = this.f, me = this.cap, v = f[fV], W2 = t.W / 2, RL = f[fRL], RH = f[fRH], urge = f[fURGE]; let want = f[fWANT] + f[fSWING]; want = want < RL ? RL : want > RH ? RH : want; let bLo = -BIG, bHi = BIG; const rear = f[fREAR] = t.big ? -t.wb : v < 1 && this.blockT[i] > 5 ? -t.wb * (t.two ? 0.8 : 1) : -BIG
    for (let k = 0; k < nn; k++) if (this.nG[k] < 0.25 && this.nR[k] < 0.04 && this.nS[k] + this.nA[k] > rear) { if (this.nE[k] >= 0) { const h = this.nE[k] - this.nB[k] - W2 - 0.1; if (h < bHi) bHi = h } else { const l = this.nE[k] + this.nB[k] + W2 + 0.1; if (l > bLo) bLo = l } } f[fBLO] = bLo; f[fBHI] = bHi
    const patient = this.snug[i] ? Math.max(9, this.jamT[i]) : this.jamT[i], tight = patient < 6 ? 0.05 : Math.max(-0.13, 0.05 - (patient - 6) * 0.02), m = patient < 4 ? t.m + 0.012 * v : Math.max(tight + 0.02, t.m - (patient - 4) * 0.03)
    f[fSNUG] = 0; if (this.blockT[i] > 3 || this.goT[i] > 0) this.resolve(i, t, onLink); else this.going = false
    f[fLC] = 0; f[fLM] = m; f[fLT] = f[fT]; f[fLS] = t.s0; this.lead(t, nn); let lead0 = this.who, m1 = m
    // A queue: two-wheelers go up between the others with a hand's breadth to spare, slowly.
    const slip = this.filter && t.two && !this.going && v < 7 && lead0 >= 0 && lead0 < me && this.v[lead0] < 1.5 && (!this.types[this.type[lead0]].two || this.still[lead0] > 1.5) && this.gaps(lead0, nn, W2); if (slip) { m1 = f[fLM] = Math.min(m, 0.1 + 0.03 * v); this.lead(t, nn); lead0 = this.who }
    const baseA = f[fLA], baseU = f[fLU]; let best = 0, bestU = -BIG, bestA = baseA, bestWho = lead0
    if (onLink || v > 1 || this.still[i] > 1) {
      const cur = this.dT[i] - this.d[i], round = this.going; f[fCUR] = cur; f[fWIDE] = 0; f[fKEEP] = t.two ? 0.8 : 1.6; f[fW2] = W2; let far = 5; if (round) far = this.detour(i, t, nn, link); else if (slip) far = 6; const H = RH + f[fWIDE]
      for (let k = -far; k <= far; k++) {
        const g = k === 0 ? 0 : k === -6 ? f[fGL] : k === 6 ? f[fGR] : k < 0 ? -(t.two ? OFF2 : OFF4)[-k] : (t.two ? OFF2 : OFF4)[k]; let c = k === 5 ? want : k === -5 ? cur : g; c = c < RL ? RL : c > H ? H : c
        if (c < bLo && c < 0 || c > bHi && c > 0) { if (k === 0) { /* must be allowed to stay */ } else continue }
        f[fLC] = c; if (slip) f[fLM] = m1; if (Math.abs(c) > 0.12 && !this.clear(nn)) continue
        let A = baseA, u = baseU; if (!(Math.abs(c) < 0.02)) { this.lead(t, nn); A = f[fLA]; u = f[fLU] } else this.who = lead0; let U = u - Math.abs(c) * (t.two ? 0.035 : 0.075) - Math.abs(c - want) * urge + (Math.abs(c - cur) < 0.15 ? 0.05 : 0); if (round || c > RH) { f[fU] = U; this.favour(lead0); U = f[fU] } if (slip && (k === 6 || k === -6) && this.who !== lead0) U += 0.2
        if (U > bestU) { bestU = U; best = c; bestA = A; bestWho = this.who }
      }
      this.wants[i] = 0; if (round && far === 6 && Math.abs(best) < 0.3) this.indicate(i); this.slip[i] = slip ? best > 0.12 ? 1 : best < -0.12 ? -1 : 0 : 0
    } else { best = want < bLo ? bLo : want > bHi ? bHi : want; this.wants[i] = 0 }
    f[fBEST] = best; this.dT[i] = this.d[i] + best; this.dLo[i] = this.d[i] + Math.min(0, bLo); this.dHi[i] = this.d[i] + Math.max(0, bHi)
    // While still partly behind something, that thing counts, but only as much as it really overlaps.
    let la = baseA, lw = lead0; if (Math.abs(best) > 0.12) { la = bestA; lw = bestWho; f[fLC] = 0; f[fLM] = tight; f[fLT] = f[fT] * 0.55; f[fLS] = 0.3; this.lead(t, nn); if (f[fLA] < la) { la = f[fLA]; lw = this.who } }
    if (la < f[fA]) { f[fA] = la; this.cause = this.mine(lw) ? WHY.PLAYER : lw >= 0 && la < 0.6 * t.a ? WHY.LEAD : WHY.FREE } this.whoBy[i] = this.by = lw
    f[fINSET] = patient < 6 ? 0.03 : Math.min(0.16, 0.03 + (patient - 6) * 0.02); const hit = this.bump(i, nn, t); if (hit >= 0) { f[fA] = -8; this.cause = this.mine(hit) ? WHY.PLAYER : WHY.LEAD; this.whoBy[i] = this.by = hit }
    if (this.me.state === 1 && !t.two) this.manners(i, t, nn); this.squeeze(i, t, nn); if (f[fOUT] < f[fA]) f[fA] = f[fOUT]; if (this.going && this.me.state) this.creep(t, nn)
  }
  /** Have I waited long enough to drive round the one who blocks me? Once under way I stay with it for a few seconds. */
  private resolve(i: number, t: VType, onLink: boolean) {
    const b = this.blockT[i], w = this.wary(i); if (onLink && b > w) this.goT[i] = t.big ? 9 : 6; else this.goT[i] = Math.max(0, this.goT[i] - this.f[fDT]); this.going = onLink && this.goT[i] > 0
    // guess, from the lead: nobody waits for ever. After 9 to 16 s they squeeze past with up to 0.3 m less room, two-wheelers first, buses last.
    const down = this.me.state === 2, at = (down ? w - 6 : w - 3.2) + (t.two ? 9 : t.key === 'auto' ? 11 : t.big ? 16 : 13); if (b > at) this.snug[i] = 1; else if (!this.going) this.snug[i] = 0; this.f[fSNUG] = this.snug[i] * (down ? 0.5 : 0.3) /* the box round somebody on the ground is larger than the body */
  }
  /** The places just beside the car that stands before me, for whoever goes up between the cars: a hand's breadth from its mirror. */
  private gaps(j: number, nn: number, W2: number) { const f = this.f; for (let k = 0; k < nn; k++) if (this.nI[k] === j) { if (this.nG[k] > 14) return false; const q = this.nB[k] + W2 + 0.14; f[fGL] = this.nE[k] - q; f[fGR] = this.nE[k] + q; return true } return false }
  /** Two-wheelers go up between standing cars. */ filter = true
  /** -1, 1: the side a two-wheeler wants to in a queue */ private slip: Int8Array
  /** passengers known to sit in an auto or cab: 0 to 3; 255 = nobody has asked, chance decides */ readonly fare: Uint8Array
  /** n people have got into auto or cab i at a stand: it leaves 2 to 4 s later. False if it does not wait at a stand. */
  board(i: number, n: number) { if (!this.on[i] || this.mode[i] !== MODE.DWELL || this.standOf[i] < 0) return false; this.fare[i] = Math.max(1, Math.min(3, n | 0)); this.until[i] = Math.min(this.until[i], this.time + 2 + 2 * this.seed[i]); return true }
  /** Level with the player's bike and held up by somebody in front: fall back behind the bike instead of riding along beside it; and move over until there is a metre between. */
  private manners(i: number, t: VType, nn: number) {
    const f = this.f; for (let k = 0; k < nn; k++) if (this.nI[k] === this.cap) {
      const V = this.nV[k], v = f[fV]; if (V < 1.2 || this.nG[k] > 0 || this.nR[k] > 0) return; const past = f[fNOSE] - this.nS[k] - this.nA[k]
      if (past < t.L * 0.5 && f[fA] < 0.3 && v < V + 0.8) { const a = Math.max(-2, (V - 1.6 - v) * 0.9); if (a < f[fA]) f[fA] = a }
      const need = 1 - (Math.abs(this.nE[k]) - (this.nB[k] - this.pad - 0.15) - t.W / 2); if (need > 0.05) { let c = f[fBEST] + (this.nE[k] > 0 ? -1 : 1) * Math.min(0.6, need); c = Math.max(f[fRL], f[fBLO], Math.min(f[fRH], f[fBHI], c)); f[fBEST] = c; this.dT[i] = this.d[i] + c } return
    }
  }
  /** Two more places to try: just past the one who blocks me, on either side. The longer blocked, the smaller the gap taken. */
  private detour(i: number, t: VType, nn: number, link: number) { const f = this.f; f[fKEEP] *= Math.max(0.5, 1 - (this.blockT[i] - 3) * 0.05); f[fWIDE] = this.net.flag[link] & 16 ? t.W + 0.7 : 0; return this.beside(i, t, nn) ? 6 : 5 }
  /** What a place is worth besides its speed: one past the blocker, the one I am heading for already; not the other side of the road. */
  private favour(lead0: number) {
    const f = this.f, c = f[fLC], cur = f[fCUR]; if (this.going) { if (Math.abs(c - cur) < 0.15 && Math.abs(cur) > 0.3) f[fU] += 0.25; if (this.who !== lead0) f[fU] += 0.25 } if (c > f[fRH] + 0.1) f[fU] -= 0.15
  }
  /** Still no way out: indicate to the side with the shorter way. */
  private indicate(i: number) {
    const f = this.f, l = f[fGL], h = f[fGR], okL = l >= f[fRL] && l < 0, okR = h <= f[fRH] + f[fWIDE] && h > 0, a = -l + (f[fBLO] < -0.05 ? 0 : 2), b = h + (f[fBHI] > 0.05 ? 0 : 2) /* a side where somebody stands counts as 2 m further */; this.wants[i] = okL && (!okR || a <= b) ? l : okR ? h : 0
  }
  /** Close past somebody on foot or on the ground: at walking speed. */
  private creep(t: VType, nn: number) {
    const f = this.f, me = this.cap; for (let k = 0; k < nn; k++) if (this.nI[k] === me) { if (this.nG[k] < 4 && this.nR[k] < 0.5 && Math.abs(this.nE[k]) < this.nB[k] + t.W / 2 + 0.75) { const a = (1.5 - f[fV]) * 1.5; if (a < f[fA]) f[fA] = a } return }
  }
  /** Seconds before I drive round whoever blocks me. Somebody lying in the road: everybody stops first. */
  private wary(i: number) { return this.me.state === 2 && this.mine(this.whoBy[i]) ? 12 : 3.2 }
  /** the one who thinks has waited long enough and is on the way round */ private going = false; /** seconds it still stays with that; content with little room */ private goT: Float32Array; private backAt: Float32Array; private snug: Uint8Array
  /** Where I would just get past the one who blocks me, left (fGL) and right (fGR); false if it is not among my neighbours. */
  private beside(i: number, t: VType, nn: number) {
    const m = this.f[fLM], by = this.whoBy[i], me = this.cap, f = this.f; if (by < 0) return false; for (let k = 0; k < nn; k++) if (this.nI[k] === by) { const q = this.nB[k] + t.W / 2 + Math.max(0.06, m + (this.mine(by) ? (this.me.state === 2 ? 0.35 : 0.25) : by > me ? 0.3 : 0) - f[fSNUG]) + 0.04; f[fGL] = this.nE[k] - q; f[fGR] = this.nE[k] + q; return true } return false
  }
  /** Something else than the vehicle in front holds me back. */
  private hold(a: number, why: number) { if (a < this.f[fA]) { this.f[fA] = a; this.cause = why } }
  /** 5. Stop lines, crossing traffic, stops on the way, the end of the road. */
  private rules(i: number, t: VType, link: number, onLink: boolean) {
    const f = this.f, D = f[fD], o = i * 4, sg = this.sg, dwell = this.stopSeg[i] === link; if (onLink && sg[o + 1] >= 0) this.gate(i, t, link); const c = onLink ? sg[o + 1] : link
    if (c >= 0 && this.tk[i]) { f[fPOS] = onLink ? -D : this.s[i]; this.cross(i, c, t); if (f[fOUT] < f[fA]) { f[fA] = f[fOUT]; this.cause = WHY.YIELD } }
    if (this.booms.size) { /* an arm may stand right behind the bend: look two pieces ahead */ let l = link, before = 0; for (let q = 0; q < 3 && l >= 0 && before - this.s[i] < 25; q++) { const bl = this.booms.get(l); if (bl) this.boom(i, t, bl, before); before += this.net.len[l]; l = this.sg[i * 4 + q + 1] } } if (dwell) this.halt(i, t); else if (this.ahead[i]) this.early(i, t, link, onLink)
    if (sg[o + 1] < 0 && D < f[fLOOK] && !(this.net.flag[link] & 2)) this.ending(i, t)
  }
  /** The line before a junction: ask to be let in, or stop there. */
  private gate(i: number, t: VType, link: number) {
    const f = this.f, D = f[fD], left = D - t.fo, v = f[fV]; if (!this.tk[i]) { if (left < 13 || left < 70 && v > 3 && this.late(i, t, left / v)) this.swap(i, link, t.W / 2); if (left < v * v / (2 * t.b) + v * 1.1 + 4) this.ask(i, t, link) }
    else if (v < 0.3 && left > 0.5) { this.held[i] += f[fDT]; if (this.held[i] > 2.5) { this.tk[i] = 0; this.held[i] = 0 } }
    else if (left > 1 && this.sig.ofLink[link] >= 0 && this.sig.state(link) === LIGHT.RED && this.net.turn[this.sg[i * 4 + 1]] !== TURN.LEFT && D > v * v / 9 && this.sig.left(link) > 2) this.tk[i] = 0
  }
  private ask(i: number, t: VType, link: number) {
    const f = this.f, D = f[fD], v = f[fV]; if (this.grant(i, this.sg[i * 4 + 1], D)) { this.tk[i] = this.ticket++; this.held[i] = 0; return }
    const line = D - t.fo + (this.sig.ofLink[link] < 0 || this.sig.state(link) === LIGHT.GREEN ? -0.3 : t.two ? t.fo - 0.15 - 1.1 * this.seed[i] : t.key === 'auto' ? -0.5 - this.seed[i] : -1.7 - 0.9 * this.seed[i]) // at a light the two-wheelers gather in front of the cars
    this.hold(this.idm(t, v, f[fV0], line, 0, 0.35, 0.3), WHY.LINE); if (v < 1 && D < 14) this.wait[i] += f[fDT]
  }
  /** A stand soon after the junction: slow down before it. */
  private early(i: number, t: VType, link: number, onLink: boolean) {
    const f = this.f, o = i * 4, st = this.stopSeg[i], d = this.net.len[link] - this.s[i] + this.stopS[i] + (onLink && this.sg[o + 2] === st ? this.net.len[this.sg[o + 1]] : !onLink && this.sg[o + 1] === st ? 0 : BIG); if (d < 60) this.hold(this.idm(t, f[fV], f[fV0], d, 0, 0.5, 0.3), WHY.STOP)
  }
  /** Bus stops, passengers, shelter from the rain. */
  private halt(i: number, t: VType) {
    const f = this.f, v = f[fV], g = this.stopS[i] - this.s[i]; if (g >= 60) return; this.hold(this.idm(t, v, f[fV0], Math.max(0.05, g + 0.35), 0, 0.5, 0.3), WHY.STOP)
    if (g < 1.6 && v < 0.25) { if (this.until[i] < 0) { this.mode[i] = MODE.SHELTER; this.until[i] = 0 } else { this.mode[i] = MODE.DWELL; this.until[i] = this.time + this.until[i] } } else if (g < -3) this.stopSeg[i] = this.standOf[i] = -1
  }
  /** Somebody hits vehicle i: it stops where it is, for so many seconds. False if it cannot (it comes the wrong way, or is at the end of its road). */
  stay(i: number, secs: number) { if (this.on[i] && this.kept[i]) return true; if (!this.on[i] || this.mode[i] === MODE.CONTRA || this.mode[i] === MODE.ENDED) return false; this.mode[i] = MODE.HELD; this.until[i] = this.time + secs; this.stopSeg[i] = this.standOf[i] = -1; return true }
  /** Lies on the road or has burnt out: stands where it is until upright() or gone(), whatever the player does. */
  keep(i: number) { if (!this.on[i]) return; if (this.mode[i] !== MODE.CONTRA && this.mode[i] !== MODE.ENDED) { this.mode[i] = MODE.HELD; this.until[i] = this.time + 1e7; this.stopSeg[i] = this.standOf[i] = -1 } this.kept[i] = 1 }
  upright(i: number) { this.kept[i] = 0; this.hw[i] = TYPES[this.type[i]].W / 2; if (this.mode[i] === MODE.HELD) this.until[i] = this.time + 60 }
  /** Takes it off the road. */ gone(i: number) { if (this.on[i]) this.drop(i) }
  /** It may go on. */
  release(i: number) { if (this.on[i] && !this.kept[i] && this.mode[i] === MODE.HELD) { this.mode[i] = MODE.DRIVE; this.stopSeg[i] = this.standOf[i] = -1; this.blockT[i] = 0 } }
  private ending(i: number, t: VType) { const f = this.f, D = f[fD], v = f[fV]; this.hold(this.idm(t, v, f[fV0], D - t.fo - 1, 0, 0.4, 0.3), WHY.END); if (D < 6 && v < 0.3) { this.mode[i] = MODE.ENDED; this.until[i] = this.time + 1e6 } }
  /** Standing at a stop, for a passenger or under a flyover; when to go on. */
  private rest(i: number, t: VType, link: number) {
    this.f[fA] = -3; this.cause = WHY.STOP
    if (this.mode[i] === MODE.HELD) { this.f[fA] = -6; if (this.time > this.until[i]) this.release(i); return }
    if (this.mode[i] === MODE.DWELL && this.standOf[i] >= 0 && this.queue(i, link)) return
    if (this.mode[i] === MODE.DWELL && this.time > this.until[i]) { this.mode[i] = MODE.DRIVE; this.stopSeg[i] = this.standOf[i] = -1; this.lane(i, link); if (t.key === 'auto') { this.load[i] = this.rng.chance(0.55) ? this.load[i] | 3 : this.load[i] & ~3; if (!(this.load[i] & 3) && this.rng.chance(0.5)) this.tag[i] |= TAG.CRAWL } } else if (this.mode[i] === MODE.SHELTER) { if (this.world.rain < 0.15) { if (!this.until[i]) this.until[i] = this.time + this.rng.range(2, 40); else if (this.time > this.until[i]) { this.mode[i] = MODE.DRIVE; this.stopSeg[i] = -1; this.lane(i, link) } } }
  }
  /** 6. Temper: how long blocked, and by whom. */
  private temper(i: number, t: VType, nn: number, onLink: boolean) {
    const f = this.f, v = f[fV], me = this.cap, why = this.cause, by = this.by, jam = why === WHY.LEAD || why === WHY.PLAYER; this.nudge[i] = v < 0.6 ? this.slip[i] * 0.3 : 0
    if (v < 0.6 && jam && (this.mine(by) || by >= 0 && by < me && (this.mode[by] !== MODE.DRIVE || this.blockT[by] > 8))) this.blockT[i] += f[fDT]; else if (v > 1.5 || !jam && (this.still[i] < 1 || why !== WHY.FREE)) this.blockT[i] = Math.max(0, this.blockT[i] - f[fDT] * 2)
    if (v > 1) { this.jamT[i] = 0; return } if (v < 0.6) this.tangle(i, t, nn, onLink)
  }
  /** Metres free behind me, at most `most`. */
  private behind(t: VType, nn: number, most: number) { const re = t.L - t.fo, W2 = t.W / 2; let room = most; for (let k = 0; k < nn; k++) if (this.nS[k] < -re * 0.4 && Math.abs(this.nE[k]) < W2 + this.nB[k] + 0.25) room = Math.min(room, this.nR[k] - 0.3); return room }
  /** Standing, or nearly. */
  private tangle(i: number, t: VType, nn: number, onLink: boolean) {
    const f = this.f, v = f[fV], me = this.cap, by = this.by, why = this.cause, bLo = f[fBLO], bHi = f[fBHI], RL = f[fRL], RH = f[fRH]
    // Too close behind a rider who does not move: back a little to get the angle for driving round.
    if (this.mine(by) && v < 0.1 && onLink && this.blockT[i] > this.wary(i) + (t.two ? 9 : 3) && this.back[i] <= 0 && this.time > this.backAt[i]) { const room = this.behind(t, nn, 2); if (room > 0.3) this.back[i] = room; this.backAt[i] = this.time + 7 }
    // Two noses in each other's way: the one with the lesser right backs up a little, if there is room behind. If that does not
    // help both shuffle sideways, as riders do with their feet and drivers with half a turn of the wheel.
    if (by >= 0 && by < me && f[fA] < 0.2) { this.foe[i] = by; this.foeT[i] = this.time } if (v >= 0.3) return
    // Blocked by a standing rider: half a turn of the wheel at a time, away from them, on the side with more room.
    if (this.mine(by) && onLink && (this.me.state === 2 ? this.going && (t.two || this.snug[i] === 1) : this.blockT[i] > 6)) for (let k = 0; k < nn; k++) if (this.nI[k] === by) { const e = this.nE[k], q = this.nB[k] + t.W / 2 + (this.snug[i] ? 0.08 : 0.35), okL = e - q > RL && bLo < -0.05, okR = e + q < RH && bHi > 0.05; this.nudge[i] = (okL && okR ? (e > 0 ? -1 : 1) : okR ? 1 : okL ? -1 : 0) * (t.two ? 0.3 : 0.16); break }
    const w = this.time - this.foeT[i] < 1.2 ? this.foe[i] : -1, mutual = w >= 0 && this.foe[w] === i && this.time - this.foeT[w] < 1.2; if (mutual || !onLink && (why === WHY.LEAD || why === WHY.YIELD)) this.jamT[i] += f[fDT]; else if (why === WHY.LINE || why === WHY.STOP) this.jamT[i] = 0
    if (mutual && this.jamT[i] > 2 && this.jamT[w] > 1 && this.back[i] <= 0 && this.back[w] <= 0 && this.lesser(i, w)) { const room = this.behind(t, nn, 3); if (room > 0.35) { this.back[i] = Math.min(room, 1.8); this.jamT[i] = 0 } }
    // Three or more in a ring: nobody blocks the one who blocks them, so whoever has the lesser right makes room.
    else if (!mutual && !onLink && this.jamT[i] > 12 && by >= 0 && by < me && this.still[by] > 8 && this.back[i] <= 0 && this.lesser(i, by)) { const room = this.behind(t, nn, 2.4); if (room > 0.35) { this.back[i] = room; this.jamT[i] = 4 } }
    // The one beside or in front of me cannot get past somebody and asks for room on my side: shuffle away.
    if (!mutual && by >= 0 && by < me && onLink && this.wants[by] !== 0 && this.still[i] > 2 && this.still[by] > 5) for (let k = 0; k < nn; k++) if (this.nI[k] === by) { const e = this.nE[k]; if (e * this.wants[by] < 0 && (e > 0 ? bLo < -0.05 && RL < -0.05 : bHi > 0.05 && RH > 0.05)) this.nudge[i] = (e > 0 ? -1 : 1) * (t.two ? 0.3 : 0.12); break }
    if (mutual && this.jamT[i] > 4) for (let k = 0; k < nn; k++) if (this.nI[k] === w) { const sd = this.nE[k] > 0 ? -1 : 1; if (sd < 0 ? bLo < -0.05 && RL < -0.05 : bHi > 0.05 && RH > 0.05) this.nudge[i] = sd * (t.two ? 0.3 : 0.12); break }
  }
  /** Horn and indicators. */
  private lamps(i: number, t: VType, nn: number, link: number, onLink: boolean) {
    const f = this.f, net = this.net, dt = f[fDT], D = f[fD], best = f[fBEST]; this.hornT[i] -= dt; if (this.hornIn[i] > 0) { this.hornIn[i] -= dt; if (this.hornIn[i] <= 0) this.honk(i, 0) } if (this.hornT[i] <= 0) this.toot(i, t, nn, link, onLink)
    const c = net.con[link] ? link : D < 38 ? this.sg[i * 4 + 1] : -1, tr = c >= 0 ? net.turn[c] : 0; this.ind[i] = this.mode[i] !== MODE.DRIVE ? (t.two ? 0 : 2) : tr === TURN.LEFT ? -1 : tr === TURN.RIGHT || tr === TURN.UTURN ? 1 : this.stopSeg[i] === link && this.stopS[i] - this.s[i] < 40 ? -1 : this.wants[i] ? (this.wants[i] < 0 ? -1 : 1) : !t.two && Math.abs(best) > 1.4 ? (best < 0 ? -1 : 1) : 0
  }
  private toot(i: number, t: VType, nn: number, link: number, onLink: boolean) {
    const f = this.f, v = f[fV], v0 = f[fV0], D = f[fD], why = this.cause, r = this.rng, jam = why === WHY.LEAD || why === WHY.PLAYER; let rate = 0; if (why === WHY.PLAYER && v0 - v > 2) rate = this.me.state === 2 ? 0.02 /* nobody hoots at somebody on the ground */ : this.blockT[i] > 1 ? 0.9 : 0.35; else if (why === WHY.LEAD && onLink && D < 45 && v < 1 && this.sig.state(link) === LIGHT.GREEN) rate = 0.12; else if (jam && v0 - v > 4 && !(this.sig.ofLink[link] >= 0 && D < 60)) rate = t.key === 'auto' ? 0.03 : 0.018; else if (t.two && v > 5 && nn > 4) rate = 0.012; else if (t.big && v > 4) rate = 0.02; else if (onLink && v > 3 && nn > 0) rate = t.two || t.key === 'auto' ? 0.006 : 0.003 /* a tap: I am here */
    if (rate && why !== WHY.PLAYER) rate *= this.urge
    if (rate && r.chance(rate * f[fDT])) { this.honk(i, this.blockT[i] > 4 ? 1 : 0); this.hornT[i] = r.range(1.2, 5) }
  }
  /** Of two that block each other, does i have to give way? Later into the junction first, then the lighter, then the higher number. */
  private lesser(i: number, j: number) {
    if (this.sg[i * 4] === this.sg[j * 4]) { const a = this.s[i] + this.types[this.type[i]].fo, b = this.s[j] + this.types[this.type[j]].fo; if (Math.abs(a - b) > 0.15) return a < b }
    const a = this.tail[i] >= 0 ? 0 : this.tk[i] || 1e9, b = this.tail[j] >= 0 ? 0 : this.tk[j] || 1e9; if (a !== b) return a > b; const p = this.types[this.type[i]].mass, q = this.types[this.type[j]].mass; return p !== q ? p < q : i > j }
  /** Horns a minute at the player's ear as docs/research/street/sound.md has them, and as they were; drivers are held back or let loose by the difference. */ earshot = 90; wantHorns = 20; heard = 0; private urge = 1;
  /** How many horns belong here at this hour. guess: places the dossier does not name get the value of the most similar one. */
  private quiet() {
    const { me, net } = this; let n = 0; for (const [x, z, r, w] of HORNS) if (hypot2(me.x - x, me.z - z) < r) { n = w; break }
    if (!n) { const q = net.g.nearest(me.x, me.z, 60, me.y), l = q && net.onLink(q.edge, 0, q.s) || q && net.onLink(q.edge, 1, q.s), r = l ? net.rank[l.link] : 0; n = !q || !l ? 2 : this.area[l.link] === AREA.BRIDGE ? 4.5 : net.g.edges[q.edge].bridge ? 3 : this.area[l.link] === AREA.CAMPUS ? 5 : SIGNALS.some(s => hypot2(s[0] - me.x, s[1] - me.z) < 70) ? r >= 5 ? 40 : 25 : r >= 5 ? 20 : r === 4 ? 14 : r === 3 ? 8 : 3 }
    this.wantHorns = n * Math.min(1, busyAt(this.world.hour) * 1.05)
  }
  private honk(i: number, how: number) { const dx = this.x[i] - this.me.x, dz = this.z[i] - this.me.z; if (dx * dx + dz * dz < this.earshot * this.earshot) this.heard += 60 / HEAR; if (this.nHorn < 64) { this.horns[this.nHorn] = i; this.hornHow[this.nHorn++] = how } }
  /** A horn or bell near here: autos and two-wheelers like to answer. */
  hear(x: number, z: number, byPlayer: boolean) { let n = 0; for (let i = 0; i < this.cap && n < 2; i++) if (this.on[i] && this.hornT[i] <= 0) { const d = hypot2(this.x[i] - x, this.z[i] - z), k = this.types[this.type[i]].key; if (d > 1.5 && d < 38 && this.rng.chance(k === 'auto' ? 0.45 : byPlayer ? 0.12 : 0.03)) { this.hornIn[i] = this.rng.range(0.35, 1.3); this.hornT[i] = 4; n++ } } }

  /** Collects neighbours into the scratch arrays; returns how many. */
  private gather(i: number, n: number, t: VType) {
    const f = this.f, st = f[fST], x0 = f[fX0] - 7, x1 = f[fX1] + 7, z0 = f[fZ0] - 7, z1 = f[fZ1] + 7, re = t.L - t.fo, v = f[fV], nose = f[fNOSE]; let k = 0; const { x, y, z, kx, kz, ktx, ktz } = this, J = this.net.con[this.sg[i * 4]] || this.tk[i] ? this.net.jn[this.net.con[this.sg[i * 4]] ? this.sg[i * 4] : this.sg[i * 4 + 1]] : -1
    const a0 = Math.floor(x0 / CELL), a1 = Math.floor(x1 / CELL), b0 = Math.floor(z0 / CELL), b1 = Math.floor(z1 / CELL), last = n - 1
    for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) for (let j = this.head[(Math.imul(a, 73856093) ^ Math.imul(b, 19349663)) & (HASH - 1)]; j >= 0; j = this.nxt[j]) {
      if (j === i || k >= NB) continue; const X = x[j], Z = z[j]; if (X < x0 - 6 || X > x1 + 6 || Z < z0 - 6 || Z > z1 + 6 || Math.floor(X / CELL) !== a || Math.floor(Z / CELL) !== b) continue
      let bd = BIG, bk = 0; for (let q = 0; q < n; q++) { const dx = X - kx[q], dz = Z - kz[q], d = dx * dx + dz * dz; if (d < bd) { bd = d; bk = q } }
      // The part of me ahead of the front axle does not bend with the road: measure what is beside it straight ahead.
      if (bk > 0 && bk * st < nose + 5) { const ux = X - kx[0], uz = Z - kz[0], e = ux * ktx[0] + uz * ktz[0], r = Math.abs(this.hx[j] * ktx[0] + this.hz[j] * ktz[0]) * this.hl[j] + Math.abs(this.hx[j] * -ktz[0] + this.hz[j] * ktx[0]) * this.hw[j]; if (e - r < nose + 0.35) bk = 0 }
      const cy = this.ky[bk] - y[j]; if (cy > 2.6 || cy < -2.6) continue
      const tx = ktx[bk], tz = ktz[bk], dx = X - kx[bk], dz = Z - kz[bk], S = bk * st + dx * tx + dz * tz, E = dx * -tz + dz * tx, c = this.hx[j] * tx + this.hz[j] * tz, s = this.hx[j] * -tz + this.hz[j] * tx, pd = j === this.cap ? this.pad : 0, A = Math.abs(c) * this.hl[j] + Math.abs(s) * this.hw[j] + pd, B = Math.abs(s) * this.hl[j] + Math.abs(c) * this.hw[j] + pd
      const G = S - A - nose, R = -(S + A) - re; if (R > 14 || Math.abs(E) > 7 + B || bk === last && S > last * st + 9) continue
      const V = this.vx[j] * tx + this.vz[j] * tz, U = this.vx[j] * -tz + this.vz[j] * tx; let lo = E - B, hi = E + B
      // Sweep of what moves across my way: where will it be when I get there?
      const thing = j >= this.cap, crossing = Math.abs(c) < 0.8 || thing; let tau = crossing ? Math.min(thing ? 1.6 : 2.2, Math.max(0, G) / Math.max(v, 1.5)) : 0.45
      // Somebody blocked indicates into my way: leave room, if gentle braking does it. Two-wheelers slip past, and nobody waits long.
      if (!thing && this.wants[j] && c > 0.8 && !t.two && G > v * v / (2 * t.b) + 1.5 && this.still[i] < 4) { if (this.wants[j] > 0) hi += this.wants[j]; else lo += this.wants[j] }
      if (crossing && !thing && J >= 0 && this.later(i, j, J)) { tau = 0; if (E - B > t.W / 2 || E + B < -t.W / 2) continue }
      if (U > 0) hi += U * tau; else lo += U * tau
      if (crossing && Math.abs(U) > 0.8 && G > 1) { const gone = U > 0 ? (t.W / 2 + 0.3 - (E - B)) / U : (E + B + t.W / 2 + 0.3) / -U; if (gone > 0 && gone < G / Math.max(v, 1) - 0.4) continue } // it will be past
      this.nI[k] = j; this.nS[k] = S; this.nA[k] = A; this.nE[k] = E; this.nB[k] = B; this.nV[k] = V; this.nU[k] = U; this.nL[k] = lo; this.nH[k] = hi; this.nC[k] = c; this.nG[k] = G; this.nR[k] = R; const rot = Math.abs(s) > 0.2 && Math.abs(c) > 0.05 && G < 14; this.nT[k] = rot ? 1 : 0; if (rot) { f[fS] = S; f[fE] = E; f[fCO] = c; f[fSI] = s; this.turned(k, j) } k++
    } this.nn = k; return k
  }
  /** In the same junction from another road, and let in after me? */
  private later(i: number, j: number, J: number) { const net = this.net, sg = this.sg, sj = sg[j * 4], cj = net.con[sj] ? sj : this.tk[j] ? sg[j * 4 + 1] : this.tail[j], mine = net.con[sg[i * 4]] ? sg[i * 4] : sg[i * 4 + 1]; return cj >= 0 && net.jn[cj] === J && this.tk[j] > this.tk[i] && net.cin[cj] !== net.cin[mine] }
  /** Corners of a neighbour that stands at an angle. */
  private turned(k: number, j: number) { const f = this.f, S = f[fS], E = f[fE], c = f[fCO], s = f[fSI], o = k * 8, pd = j === this.cap ? this.pad : 0, L = this.hl[j] + pd, W = this.hw[j] + pd, a1 = c * L, a2 = -s * W, e1 = s * L, e2 = c * W, Qa = this.nQ; Qa[o] = S + a1 + a2; Qa[o + 1] = E + e1 + e2; Qa[o + 2] = S + a1 - a2; Qa[o + 3] = E + e1 - e2; Qa[o + 4] = S - a1 - a2; Qa[o + 5] = E - e1 - e2; Qa[o + 6] = S - a1 + a2; Qa[o + 7] = E - e1 + e2 }
  /** Nearest distance along my way at which turned neighbour k reaches into the strip fCLO..fCHI across it (fCS; BIG if it does not), and how far it goes (fREACH). */
  private clip(k: number) {
    const lo = this.f[fCLO], hi = this.f[fCHI], Q = this.nQ, o = k * 8; let best = BIG, far = -BIG
    for (let q = 0; q < 4; q++) { const a = o + q * 2, b = o + (q + 1 & 3) * 2; let s0 = Q[a], e0 = Q[a + 1], s1 = Q[b], e1 = Q[b + 1]; if (e0 > e1) { const x = s0, y = e0; s0 = s1; e0 = e1; s1 = x; e1 = y } if (e1 < lo || e0 > hi) continue; const d = e1 - e0 || 1e-6; if (e0 < lo) { s0 += (s1 - s0) * (lo - e0) / d; e0 = lo } if (e1 > hi) s1 = s0 + (s1 - s0) * (hi - e0) / (e1 - e0 || 1e-6); if (s0 < best) best = s0; if (s1 < best) best = s1; if (s0 > far) far = s0; if (s1 > far) far = s1 } this.f[fREACH] = far; this.f[fCS] = best
  }
  /** What the traffic allows if I drive fLC metres to the right of where I am: acceleration (fLA) and attractiveness (fLU). */
  private lead(t: VType, nn: number) {
    const f = this.f, c = f[fLC], m = f[fLM], T = f[fLT], s0 = f[fLS], v = f[fV], v0 = f[fV0], fo = f[fNOSE], W = t.W / 2 + m, snug = f[fSNUG], me = this.cap, S0 = t.s0, state = this.me.state; let a = t.a * (1 - (v / v0) ** 4), u = 1; this.who = -1
    for (let k = 0; k < nn; k++) {
      const j = this.nI[k], ex0 = j === me ? (state === 2 ? (this.going ? 0.35 : 1.1) : s0 < S0 ? 0.08 : 0.25) - snug : j > me ? 0.3 - snug : 0, ex = snug > 0 && ex0 + m < 0.06 ? 0.06 - m : ex0; if (this.nR[k] > 0 || c <= this.nL[k] - W - ex || c >= this.nH[k] + W + ex) continue; let g = this.nG[k]; const V = this.nV[k]
      if (this.nT[k]) { const l = this.nE[k] - this.nB[k], h = this.nE[k] + this.nB[k], sl = this.nL[k] - l, sh = this.nH[k] - h; f[fCLO] = c - W - ex - sh; f[fCHI] = c + W + ex - sl; this.clip(k); if (f[fCS] === BIG) continue; g = f[fCS] - fo }
      if (g < 0) { if (this.past(k, j, t)) continue; g = 0.03 }
      const q = this.idm(t, v, v0, g, V, T, j === me && Math.abs(V) < 0.6 ? s0 + (s0 < S0 && (state !== 2 || this.going) ? 0 : state === 2 ? 2.6 : 2.4) : /* a car keeps more room behind one that stands by choice, to be able to swing out */ j > me ? s0 + 1.2 : s0); if (q < a) { a = q; this.who = j }
      const e = (Math.max(0, V) + Math.max(0, g - s0) / (t.two ? 2.2 : 3.2)) / v0 - (V < -0.5 ? 0.5 : 0); if (e < u) u = e
    } f[fLA] = a; f[fLU] = u
  }
  /** Neighbour k reaches back beside or behind my nose: is it out of my way all the same? */
  private past(k: number, j: number, t: VType) {
    const f = this.f, c = f[fLC], fo = f[fNOSE], W2 = t.W / 2; if (f[fLM] > 0.06 && (c <= this.nE[k] - this.nB[k] - W2 - 0.05 || c >= this.nE[k] + this.nB[k] + W2 + 0.05)) return true
    if (!this.nT[k] || j >= this.cap) { const e = this.nS[k] + this.nA[k] - fo; return e < -0.02 || e < 0.02 && j < this.self }
    if (f[fREACH] < fo + 0.05 || this.nV[k] > f[fV] + 0.3) return true; if (this.lesser(this.self, j)) return false; f[fCLO] = c - W2 + 0.1; f[fCHI] = c + W2 - 0.1; this.clip(k); return f[fCS] === BIG || f[fREACH] < fo + 0.05
  }
  private self = 0
  /** Is the way sideways free, also of those coming up from behind? */
  private clear(nn: number) {
    const c = this.f[fLC], v = this.f[fV], W2 = this.f[fW2], keep = this.f[fKEEP], rear = this.f[fREAR], lo = Math.min(0, c) - W2 - 0.12, hi = Math.max(0, c) + W2 + 0.12
    for (let k = 0; k < nn; k++) { const l = this.nE[k] - this.nB[k], h = this.nE[k] + this.nB[k]; if (h < lo || l > hi) continue; const G = this.nG[k], R = this.nR[k]; if (G >= 0 || R < 0 && this.nS[k] + this.nA[k] < rear) continue; if (R < 0) { if (this.nE[k] * c > 0) return false; continue } const dv = this.nV[k] - v; if (dv > 0 && R < dv * keep + 0.3 && this.nE[k] * c > 0) return false } return true
  }
  /** The last word: would my body be inside someone a moment from now, moving and turning as I do? Returns whom, or -1. */
  private bump(i: number, nn: number, t: VType) {
    const v = this.f[fV], hx = this.hx[i], hz = this.hz[i], w = t.W / 2 - this.f[fINSET], go = v * 0.32 + 0.1, back = t.L / 2 - t.fo, dv = this.dv[i]
    let ux = this.ktx[0] * v - this.ktz[0] * dv, uz = this.ktz[0] * v + this.ktx[0] * dv; const ul = Math.sqrt(ux * ux + uz * uz); if (ul > 0.2) { ux /= ul; uz /= ul } else { ux = this.ktx[0]; uz = this.ktz[0] }
    const sn = hx * uz - hz * ux, phi = Math.max(-0.5, Math.min(0.5, go * sn / t.wb)), c1 = 1 - phi * phi / 2, gx = hx * c1 - hz * phi, gz = hz * c1 + hx * phi, Fx = this.x[i] + hx * back, Fz = this.z[i] + hz * back, Gx = Fx + ux * go, Gz = Fz + uz * go, side = sn > 0 ? 1 : -1
    for (let k = 0; k < nn; k++) {
      if (this.nG[k] > go + 1.5 || this.nR[k] > 0.3) continue; const j = this.nI[k], ax = this.hx[j], az = this.hz[j], L = this.hl[j], W = this.hw[j], ox = this.x[j], oz = this.z[j], mx = this.vx[j] * 0.32, mz = this.vz[j] * 0.32
      for (let c = 0; c < 5; c++) {
        if (c > 2 && phi < 0.004 && phi > -0.004) break; const al = c < 3 ? t.fo : c === 3 ? -t.wb * 0.5 : -(t.L - t.fo) * 0.96, la = c < 3 ? (c - 1) * w : side * w
        const px = Gx + gx * al - gz * la - ox - mx, pz = Gz + gz * al + gx * la - oz - mz, a = px * ax + pz * az, b = -px * az + pz * ax; if (a > L || a < -L || b > W || b < -W) continue
        // Already touching and drawing apart? Then go on.
        const nx = Fx + hx * al - hz * la - ox, nz = Fz + hz * al + hx * la - oz, a0 = nx * ax + nz * az, b0 = -nx * az + nz * ax, was = Math.min(L - Math.abs(a0), W - Math.abs(b0)); if (was > 0 && Math.min(L - Math.abs(a), W - Math.abs(b)) < was + 0.012 || was > 0.06 && j < this.cap && !this.lesser(i, j)) continue; return j
      }
    } return -1
  }
  /** Slower between things that stand close on either side (fOUT). */
  private squeeze(i: number, t: VType, nn: number) {
    const f = this.f, c = f[fBEST], v = f[fV], W2 = t.W / 2, dv = this.dv[i], nose = f[fNOSE]
    // Side by side and drifting together: the one behind lets the other go first.
    let hard = BIG; for (let k = 0; k < nn; k++) if (this.nG[k] < 0.3 && this.nR[k] < 0) { const e = this.nE[k], side = e >= 0 ? 1 : -1, close = (dv - this.nU[k]) * side; if (close > 0.12 && Math.abs(e) - this.nB[k] - W2 - close * 0.7 < 0.05 && this.nS[k] + this.nA[k] > nose - 0.02) hard = -t.b * 1.2 }
    let vm = BIG; for (let k = 0; k < nn; k++) { if (this.nR[k] > 0 || this.nG[k] > 10) continue; const e = Math.abs(this.nE[k] - c) - this.nB[k] - W2; if (e < 0 || e > 0.75) continue; const q = Math.max(0, this.nV[k]) + (t.two ? 2.6 : 1.8) + e * 7; if (q < vm) vm = q } f[fOUT] = Math.min(hard, vm > 900 || v < vm ? BIG : Math.max(-t.b, (vm - v) / 0.7))
  }
  /** Inside a junction: wait before the path of anyone who was let in earlier and is not yet past (fOUT). */
  private cross(i: number, c: number, t: VType) {
    const f = this.f, pos = f[fPOS], v = f[fV], v0 = f[fV0], re = t.L - t.fo; f[fOUT] = BIG; const net = this.net, jn = net.jn[c], e = this.en, mine = this.tk[i], J = net.junctions[jn]; if (this.jamT[i] > 6) return; const row = (c - J.con0) * J.nCon * CF; let a = BIG
    for (let q = this.jHead[jn]; q >= 0; q = this.jNext[q]) {
      const o = q >> 1; if (o === i) continue; if (!(q & 1) && (!this.tk[o] || this.tk[o] > mine)) continue; this.entry(q, e); if (e.c < 0 || net.jn[e.c] !== jn || !J.conf[row + (e.c - J.con0) * CF] || !this.zone(i, c, o, e.c)) continue
      const to = this.types[this.type[o]], ro = to.L - to.fo; if (e.p - ro > this.f[fOE] || this.still[o] > 1.2) continue; const gap = this.f[fZS] - pos - t.fo; if (gap < -0.6) continue // whoever stands still is passed, if there is room
      const mi = this.eta(gap, v, t.a, Math.min(v0, 9)), oo = this.eta(this.f[fOE] - e.p + ro, this.v[o], to.a * 0.5, 7); if (mi > oo + 0.4 && this.v[o] > 0.5) continue
      // Through well before the other one arrives, who may have entered first but from much farther away.
      const ahead = this.f[fOS] - e.p - to.fo; if (ahead > 4 && this.eta(this.f[fZE] - pos + re, v, t.a, Math.min(v0, 9)) + 0.6 < this.eta(ahead, this.v[o], to.a, 9)) continue
      const l = this.idm(t, v, v0, gap, 0, 0.35, 0.35); if (l < a) a = l
    } f[fOUT] = a
  }

  // ---- moving ---------------------------------------------------------------------------------------------------------------------
  /** Metres driven past the end of a road that leaves the map, 0 anywhere else. */
  private beyond(i: number) { const l = this.sg[i * 4]; return this.net.flag[l] & 2 ? Math.max(0, this.s[i] - this.net.len[l]) : 0 }
  /** The border holds back the rider only: everybody else drives on, straight ahead and level, until nobody sees them (manage() takes them away). */
  private leave(i: number, over: number) {
    const dt = this.f[fDT], t = this.types[this.type[i]], l = this.sg[i * 4], v = this.v[i] = Math.min(Math.max(this.v[i], 3) + 1.5 * dt, 13), p = this.net.at(l, this.net.len[l], this.d[i], this.p), go = over + v * dt, L = hypot2(p.tx, p.tz) || 1, hx = p.tx / L, hz = p.tz / L, back = t.L / 2 - t.fo, k = Math.min(1, dt * 1.5)
    this.s[i] += v * dt; this.still[i] = 0; this.age[i] += dt; this.pitch[i] -= this.pitch[i] * k; this.rx[i] = p.x + hx * (go - t.wb); this.rz[i] = p.z + hz * (go - t.wb); this.x[i] = p.x + hx * (go - back); this.z[i] = p.z + hz * (go - back); this.hx[i] = hx; this.hz[i] = hz; this.vx[i] = hx * v; this.vz[i] = hz * v
  }
  private move(i: number) {
    const gone = this.beyond(i); if (gone > 0) { this.leave(i, gone); return }
    const dt = this.f[fDT], t = this.types[this.type[i]], net = this.net, want = this.at[i]; let ac = this.acc[i]; const up = 5 * dt, dn = (want < -4 ? 60 : 14) * dt; ac = want > ac + up ? ac + up : want < ac - dn ? ac - dn : want; this.acc[i] = ac
    if (this.back[i] > 0) { this.reverse(i, t); return }
    let v = this.v[i] + ac * dt; if (v < 0.02 && ac <= 0) v = 0; else if (v < 0) v = 0; this.v[i] = v; if (v === 0 && ac < 0) this.acc[i] = 0; this.age[i] += dt; if (v < 0.25) this.still[i] += dt; else this.still[i] = 0
    // Sideways speed follows forward speed: nothing slides sideways while standing.
    const lim = Math.min(t.vlat, v * (this.blockT[i] > 3 ? Math.max(t.tan, 0.7) : t.tan)); let u = (this.dT[i] - this.d[i]) * 1.5; u = u > lim ? lim : u < -lim ? -lim : u; const du = (t.two ? 5 : 2.6) * dt; let dv = this.dv[i]; dv = u > dv + du ? dv + du : u < dv - du ? dv - du : u; if (Math.abs(dv) > lim) dv = dv > 0 ? lim : -lim; if (v < 0.3 && this.nudge[i]) dv = this.nudge[i]
    let d = this.d[i] + dv * dt; if (dv > 0 && d > this.dHi[i]) { d = Math.max(this.d[i], this.dHi[i]); dv = 0 } else if (dv < 0 && d < this.dLo[i]) { d = Math.min(this.d[i], this.dLo[i]); dv = 0 } this.dv[i] = dv; this.d[i] = d
    if (v === 0 && !this.nudge[i] && this.still[i] > 3 && (this.tick + i & 3) === 0 && this.adj[i * ADJ] >= 0 && this.mode[i] === MODE.DRIVE) this.ease(i, dt * 4, t) // somebody's tail swings against me
    if (this.adj[i * ADJ] >= 0 && (v > 0 || dv)) { const f = this.f; f[fDD] = dv; f[fDN] = d; f[fVN] = v; if (!this.squash(i, t)) { this.pose(i, t); return } v = f[fVN] }
    this.s[i] += v * dt; let guard = 4; while (this.s[i] > net.len[this.sg[i * 4]] && guard--) if (!this.next(i)) { if (this.beyond(i) > 0) break; this.s[i] = net.len[this.sg[i * 4]]; this.v[i] = v = 0; this.mode[i] = MODE.ENDED; break }
    if (this.tail[i] >= 0 && this.s[i] > t.L - t.fo + 0.4) this.tail[i] = -1
    this.pose(i, t)
  }
  private reverse(i: number, t: VType) {
    const dt = this.f[fDT], q = Math.min(this.back[i], 0.8 * dt); if (this.adj[i * ADJ] >= 0 && !this.fits(i, Math.max(0.01, this.s[i] - q), this.d[i], t)) { this.back[i] = 0; this.v[i] = 0; return } this.back[i] -= q; if (this.s[i] - q < 0.01 && !this.prev(i)) this.back[i] = 0; this.s[i] = Math.max(0.01, this.s[i] - q); this.v[i] = this.acc[i] = 0; this.age[i] += dt; this.pose(i, t)
  }
  /** Somebody is close enough to touch: go only as far as there is room. False if I have to stay where I am (then fDT is 0: no time for the pose). */
  private squash(i: number, t: VType) {
    const f = this.f, dt = f[fDT], d = f[fDN], v = f[fVN]; if (this.fits(i, this.s[i] + v * dt, d, t)) return true
    const slow = v > 1.2 ? v * 0.6 : 0; this.v[i] = f[fVN] = slow; this.dv[i] = 0; if (slow !== 0 && this.fits(i, this.s[i] + slow * dt, d, t)) return true
    this.v[i] = this.acc[i] = f[fVN] = 0; this.d[i] = d - f[fDD] * dt; if (this.nudge[i] && this.fits(i, this.s[i], d, t)) { this.d[i] = d; return true }
    if (this.still[i] > 3) this.ease(i, dt, t); f[fDT] = 0; return false
  }
  /** Would my body, moved to (s, d), press deeper than a hand's width into anyone? Drawing apart is always allowed. */
  private fits(i: number, s: number, d: number, t: VType) { this.f[fTS] = s; this.f[fTD] = d; return this.room(i, t) }
  private room(i: number, t: VType) {
    const f = this.f, s = f[fTS], d = f[fTD], net = this.net, l = this.sg[i * 4]; if (s > net.len[l]) return true; const p = net.at(l, s, d, this.pa), dx = p.x - this.rx[i], dz = p.z - this.rz[i], L = Math.sqrt(dx * dx + dz * dz) || 1e-3, hx = dx / L, hz = dz / L, b = t.L / 2 - t.fo, x = p.x - hx * b, z = p.z - hz * b
    for (let q = i * ADJ, e = q + ADJ; q < e; q++) { const j = this.adj[q]; if (j < 0) break; if (j < this.cap && !this.on[j] || Math.abs(this.y[i] - this.y[j]) > 2) continue; const D = this.press(x, z, hx, hz, this.hl[i], this.hw[i], j); if (D > (j === this.cap ? 0.01 : 0.14) && D > this.press(this.x[i], this.z[i], this.hx[i], this.hz[i], this.hl[i], this.hw[i], j) + 0.00002) return false } return true
  }
  /** How much my body, moved to (s, d), presses into everybody close by. */
  private strain(i: number, s: number, d: number, t: VType) {
    const p = this.net.at(this.sg[i * 4], s, d, this.pa), dx = p.x - this.rx[i], dz = p.z - this.rz[i], L = Math.sqrt(dx * dx + dz * dz) || 1e-3, hx = dx / L, hz = dz / L, b = t.L / 2 - t.fo, x = p.x - hx * b, z = p.z - hz * b; let sum = 0
    for (let q = i * ADJ, e = q + ADJ; q < e; q++) { const j = this.adj[q]; if (j < 0) break; if (j < this.cap && !this.on[j] || Math.abs(this.y[i] - this.y[j]) > 2) continue; const D = this.press(x, z, hx, hz, this.hl[i], this.hw[i], j) - 0.03; if (D > 0) sum += D * (1 + D * 4) } return sum
  }
  /** Wedged in for a while: shuffle a little sideways or back, whichever eases it. */
  private ease(i: number, dt: number, t: VType) {
    const s = this.s[i], d = this.d[i], now = this.strain(i, s, d, t); if (now <= 0) return; const e = (t.two ? 0.3 : 0.14) * dt, b = 0.35 * dt, p = this.net.at(this.sg[i * 4], s, 0, this.pa), lo = Math.min(d, p.lo + t.W / 2 - 0.3), hi = Math.max(d, p.hi - t.W / 2 + 0.3); let bs = s, bd = d, best = now - 1e-6
    for (let k = 0; k < 5; k++) { const S = k > 1 ? s - b : s, D = k === 0 || k === 3 ? d + e : k === 1 || k === 4 ? d - e : d; if (S < 0.01 || D < lo || D > hi) continue; const u = this.strain(i, S, D, t); if (u < best) { best = u; bs = S; bd = D } }
    // Still wedged after some seconds: the rider walks the whole machine aside, rear wheel too.
    if (t.two && this.still[i] > 5 && best > now * 0.98) { const x = this.rx[i], z = this.rz[i], nx = -p.tz * e, nz = p.tx * e; let bx = x, bz = z; for (let k = -1; k < 2; k += 2) { const D = d + k * e; if (D < lo - 0.6 || D > hi + 0.6) continue; this.rx[i] = x + nx * k; this.rz[i] = z + nz * k; const u = this.strain(i, s, D, t); if (u < best) { best = u; bs = s; bd = D; bx = this.rx[i]; bz = this.rz[i] } } this.rx[i] = bx; this.rz[i] = bz }
    this.s[i] = bs; this.d[i] = bd
  }
  /** How deep a box reaches into the body of j. */
  private press(x: number, z: number, hx: number, hz: number, hl: number, hw: number, j: number) {
    const dx = this.x[j] - x, dz = this.z[j] - z, ax = this.hx[j], az = this.hz[j], L = this.hl[j], W = this.hw[j], c = Math.abs(hx * ax + hz * az), s = Math.abs(hx * az - hz * ax); let D = hl + c * L + s * W - Math.abs(dx * hx + dz * hz), e = hw + s * L + c * W - Math.abs(dz * hx - dx * hz); if (e < D) D = e; if (D <= 0) return 0
    e = L + c * hl + s * hw - Math.abs(dx * ax + dz * az); if (e < D) D = e; e = W + s * hl + c * hw - Math.abs(dz * ax - dx * az); return e < D ? e : D
  }
  /** Puts all wheels on the road: height, slope along and across from the four places where they stand. */
  private wheels(i: number, t: VType, hx: number, hz: number) {
    const net = this.net, q = net.q, p = this.p, w = t.two ? 0 : t.W * 0.42, s = this.s[i], d = this.d[i]; let e = this.sg[i * 4]
    q[0] = s; q[1] = d - w; net.level(e); const a = q[2]; let b = a; if (w) { q[1] = d + w; net.level(e); b = q[2] }
    let sr = s - t.wb * (hx * p.tx + hz * p.tz), dr = d - t.wb * (hz * p.tx - hx * p.tz); if (sr < 0) { const c = net.con[e] ? net.cin[e] : this.tail[i]; if (c >= 0) { dr += net.con[e] ? net.c0[e] : -net.c1[c]; sr += net.len[c]; e = c } }
    q[0] = sr; q[1] = dr - w; net.level(e); const f = q[2]; let g = f; if (w) { q[1] = dr + w; net.level(e); g = q[2] }
    const up = (a + b - f - g) / (2 * t.wb); this.pitch[i] = up; this.bank[i] = w ? (a + f - b - g) / (4 * w) : 0; this.y[i] = (a + b) / 2 - up * (t.L / 2 - t.fo)
  }
  private pose(i: number, t: VType) {
    const dt = this.f[fDT], p = this.net.at(this.sg[i * 4], this.s[i], this.d[i], this.p), dx = p.x - this.rx[i], dz = p.z - this.rz[i], L = Math.sqrt(dx * dx + dz * dz) || 1e-3, hx = dx / L, hz = dz / L; this.rx[i] = p.x - hx * t.wb; this.rz[i] = p.z - hz * t.wb
    const back = t.L / 2 - t.fo, k = dt > 0 ? Math.min(1, dt * Math.max(1, this.v[i]) / t.wb * 1.5) : 1; if (this.net.surface) this.wheels(i, t, hx, hz); else { this.pitch[i] += (p.slope - this.pitch[i]) * k; this.y[i] = p.y - this.pitch[i] * back }
    this.x[i] = p.x - hx * back; this.z[i] = p.z - hz * back; this.hx[i] = hx; this.hz[i] = hz; const v = this.v[i]; this.vx[i] = hx * v; this.vz[i] = hz * v
  }

  // ---- who is there ---------------------------------------------------------------------------------------------------------------
  private drop(i: number) { this.kept[i] = 0; if (this.mode[i] === MODE.CONTRA) this.contras--; this.on[i] = 0; this.count--; this.stats.retired++; this.standOf[i] = -1; for (let k = 0; k < 4; k++) this.sg[i * 4 + k] = -1; this.tail[i] = -1 }
  clear0() { for (let i = 0; i < this.cap; i++) if (this.on[i]) this.drop(i); this.nearT = -99; this.stats.freed = 0; this.contras = 0 }
  private plans() {
    this.quiet(); const { net, me } = this; this.nearT = this.time; this.nearX = me.x; this.nearZ = me.z; net.linksNear(me.x, me.z, this.radius, this.near, this.stamp, ++this.stampN); let sum = 0, n = 0, meters = 0; const p = this.p
    for (const l of this.near) {
      if (n >= 4095 || net.flag[l] & 1 || net.len[l] < 6) continue; net.at(l, net.len[l] / 2, 0, p); const D = Math.max(0, hypot2(p.x - me.x, p.z - me.z) - net.len[l] / 2); if (D > this.radius) continue
      const r = net.rank[l], w = net.wide[l], use = [0, 0.012, 0.045, 0.3, 0.62, 1, 1][r] * Math.min(net.len[l], 260) * Math.min(1.6, w / 7) * (1 - 0.7 * D / this.radius) * (this.inside[l] ? 14 * this.pull(false) : 1) * (D > 50 && (p.x - me.x) * me.hx + (p.z - me.z) * me.hz < -0.2 * D ? 0.5 : 1) * busyOn(this.world.hour, r); meters += use; this.near[n] = l; sum += use; this.nearW[n++] = sum
    } this.near.length = n; this.nearSum = sum; this.meters = meters
  }
  /** Makes the junctions round the player ready a few at a time. */
  private prepare(max: number) { const { net } = this; for (let k = 0; k < this.near.length && max > 0; k++) { const j = net.jn[this.near[k]]; if (j >= 0 && !net.junctions[j].built) { net.build(j); max-- } } }
  /** About one vehicle per 11 m of a busy 7 m carriageway; fewer when there is little road or it is late, also where the machine sets the limit. */
  private wanted() { const b = Math.max(0.2, busyAt(this.world.hour)); return Math.max(4, Math.round(Math.min(this.cap * b ** 0.8, this.meters * 0.13) * (1 - 0.15 * this.world.rain)) + 1) }
  private manage(dt: number) {
    const { me } = this; void dt; if (this.time - this.nearT > 6 || hypot2(me.x - this.nearX, me.z - this.nearZ) > 40) { this.plans(); if (this.stands.length) this.fillStands(false) } if (this.tick % 3 === 0) this.prepare(1)
    this.target = this.wanted()
    const start = this.tick % 8; let over = this.count - this.target
    for (let i = start; i < this.cap; i += 8) if (this.on[i] && !this.kept[i]) {
      const D = hypot2(this.x[i] - me.x, this.z[i] - me.z), hidden = D > 25 && !this.seen(this.x[i], this.y[i], this.z[i]); this.far[i] = D < 85 ? 0 : D < 160 ? 1 : 2; const ended = this.mode[i] === MODE.ENDED, stuck = this.still[i]
      const away = (this.x[i] - me.x) * this.hx[i] + (this.z[i] - me.z) * this.hz[i] > 0
      const past = this.beyond(i); if (D > this.radius + 45 || past > 140 || (hidden && (ended || past > 0 || (stuck > 38 && this.why[i] !== WHY.LINE && this.mode[i] === MODE.DRIVE && D > 40) || (this.mode[i] === MODE.CONTRA && (stuck > 4 || D > 180)) || stuck > 150 && this.standOf[i] < 0 || (D > 150 && over > 0 && away) || (D > 165 && away && this.rng.chance(0.4)))) || (ended && D > 110) || (D > 110 && stuck > 60 && this.why[i] !== WHY.LINE && this.mode[i] === MODE.DRIVE && this.standOf[i] < 0) /* two that wait for each other would hold up a street for good while somebody looks that way */) { if (stuck > 38 && !ended) this.stats.freed++; this.drop(i); over-- }
    }
    if (this.time > this.busT) { this.busT = this.time + 3; this.buses(false) } for (let k = 0; k < 6 && this.count < this.target; k++) this.spawn(false)
    if (this.time > this.contraAt) { this.contraAt = this.time + this.rng.range(25, 70); this.spawnContra() }
  }
  /** Fills the whole neighbourhood at once, also close by. Only when nobody is looking: at the start and after a jump. */
  populate() { this.clear0(); this.plans(); this.prepare(400); this.target = this.wanted(); this.index(); if (this.stands.length) { for (const q of this.stands) q.full = false; this.fillStands(true) } this.buses(true); for (let k = 0; k < this.target * 12 && this.count < this.target; k++) this.spawn(true) }
  /** The player starts or jumps here: the traffic settles round them as if they had been there all the time, then the 40 m behind them and the space around are free. */
  arrive() {
    this.beginPeople(); this.populate(); this.warm(5, 0.1); const { me } = this
    for (let i = 0; i < this.cap; i++) if (this.on[i]) { const dx = this.x[i] - me.x, dz = this.z[i] - me.z, a = dx * me.hx + dz * me.hz, e = Math.abs(dz * me.hx - dx * me.hz); if (Math.abs(this.y[i] - me.y) < 4 && (a < 6 && a > -42 - this.hl[i] && e < 2 + this.hw[i] || Math.abs(a) < 6 + this.hl[i] && e < 3 + this.hw[i])) this.drop(i); else this.born[i] = Math.min(this.born[i], this.time - 2) } this.nHorn = 0; this.heard = this.wantHorns
  }
  // ---- against the traffic ----------------------------------------------------------------------------------------------------------
  /** Now and then a two-wheeler comes the wrong way along the kerb of a one-way road: the most booked offence here. */
  private spawnContra() {
    const { net, me, rng } = this; if (this.contras >= 2 || busyAt(this.world.hour) < 0.3) return; let i = -1; for (let k = this.cap - 1; k >= 0; k--) if (!this.on[k]) { i = k; break } if (i < 0) return
    for (let tries = 0; tries < 12; tries++) {
      const l = this.near[Math.floor(rng.next() * this.near.length)], L = net.len[l], p = this.p; if (net.flag[l] & (1 | 8 | 16) || net.rank[l] < 4 || L < 70 || net.wide[l] < 6.5) continue; const s = L - rng.range(3, 12); net.at(l, s, 0, p); const D = hypot2(p.x - me.x, p.z - me.z); if (D < 60 || D > 230 || this.seen(p.x, p.y + 1, p.z)) continue
      const ty = rng.chance(0.55) ? K.SCOOTER : K.BIKE, t = this.types[ty], d = p.lo + this.kerb[l] + t.W / 2 + 0.35; net.at(l, s, d, p); let free = true; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let j = this.head[cell(p.x + a * CELL, p.z + b * CELL)]; j >= 0; j = this.nxt[j]) if (hypot2(this.x[j] - p.x, this.z[j] - p.z) < 5 + this.hl[j]) free = false; if (!free) continue
      const o = i * 4; this.sg[o] = l; this.sg[o + 1] = this.sg[o + 2] = this.sg[o + 3] = -1; this.type[i] = ty; this.seed[i] = rng.next(); this.load[i] = Math.floor(rng.next() * 256); this.tag[i] = 0; this.s[i] = s; this.d[i] = d; this.v[i] = 2; this.acc[i] = this.at[i] = this.dv[i] = this.still[i] = this.wait[i] = this.held[i] = this.age[i] = this.blockT[i] = this.jamT[i] = this.back[i] = this.hornIn[i] = this.nudge[i] = 0; this.hornT[i] = 9; this.keen[i] = rng.range(2.8, 4.2); this.tk[i] = 0; this.tail[i] = -1; this.mode[i] = MODE.CONTRA; this.why[i] = 0; this.whoBy[i] = this.foe[i] = -1; this.adj[i * ADJ] = -1; this.ind[i] = 0; this.stopSeg[i] = -1; this.born[i] = this.time; this.far[i] = 0
      this.pitch[i] = -p.slope; this.hl[i] = t.L / 2; this.hw[i] = t.W / 2; this.on[i] = 1; this.count++; this.contras++; this.stats.spawned++; this.poseContra(i, p); this.put(i); return
    }
  }
  private poseContra(i: number, p: Pt) { this.x[i] = p.x; this.z[i] = p.z; this.y[i] = p.y; this.hx[i] = -p.tx; this.hz[i] = -p.tz; this.pitch[i] = -p.slope; this.vx[i] = -p.tx * this.v[i]; this.vz[i] = -p.tz * this.v[i]; this.rx[i] = p.x + p.tx * 0.6; this.rz[i] = p.z + p.tz * 0.6 }
  private contra(i: number, dt: number) {
    const net = this.net, l = this.sg[i * 4], t = this.types[this.type[i]], p = net.at(l, this.s[i], this.d[i], this.p), hx = -p.tx, hz = -p.tz; let gap = this.s[i] - 2; if (gap < 0.5 && this.still[i] > 0) this.stopSeg[i] = -2
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let j = this.head[cell(this.x[i] + a * CELL, this.z[i] + b * CELL)]; j >= 0; j = this.nxt[j]) {
      if (j === i || Math.abs(this.y[j] - this.y[i]) > 2.5) continue; const dx = this.x[j] - this.x[i], dz = this.z[j] - this.z[i], al = dx * hx + dz * hz, ac = Math.abs(dx * -hz + dz * hx), c = Math.abs(this.hx[j] * hx + this.hz[j] * hz), s = Math.abs(this.hx[j] * hz - this.hz[j] * hx); if (al < 0 || ac > c * this.hw[j] + s * this.hl[j] + t.W / 2 + 0.12) continue; const close = Math.max(0, -(this.vx[j] * hx + this.vz[j] * hz)); const g = al - c * this.hl[j] - s * this.hw[j] - t.L / 2 - close * 1.2; if (g < gap) gap = g }
    let v = this.v[i]; const want = Math.min(this.keen[i], Math.sqrt(Math.max(0, gap - 0.7) * 2 * 1.6)); v += Math.max(-4 * dt, Math.min(1.1 * dt, want - v)); if (v < 0.02) v = 0; this.at[i] = this.acc[i] = (v - this.v[i]) / dt; this.v[i] = v; this.age[i] += dt; if (v < 0.25) this.still[i] += dt; else this.still[i] = 0; this.why[i] = v < 0.3 ? WHY.STOP : WHY.FREE
    this.s[i] = Math.max(0.5, this.s[i] - v * dt); const q = net.at(l, this.s[i], this.d[i], p), W = q.lo + this.kerb[l] + t.W / 2 + 0.35; this.d[i] += Math.max(-0.4 * dt, Math.min(0.4 * dt, W - this.d[i])) * Math.min(1, v); this.poseContra(i, q)
  }
  private spawn(anywhere: boolean, only = -1) {
    const { net, me, rng } = this; if (!this.near.length) return false; let i = -1; for (let k = 0; k < this.cap; k++) { const q = (this.free + k) % this.cap; if (!this.on[q]) { i = q; this.free = q + 1; break } } if (i < 0) return false
    const r = rng.next() * this.nearSum; let lo = 0, hi = this.near.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (this.nearW[m] < r) lo = m + 1; else hi = m } const l = this.near[lo], L = net.len[l], p = this.p; if (L < 12 || only >= 0 && (this.busTo[l] > 450 || net.rank[l] < 3)) return false
    const s = rng.range(5, L - 5); net.at(l, s, 0, p); const D = hypot2(p.x - me.x, p.z - me.z), X = p.x, Y = p.y, Z = p.z; if (D > this.radius) return false
    if (!anywhere) { if (D < (this.inside[l] ? 45 : 120)) return false; /* behind walls and buildings it may be nearer */ if (((me.x - X) * p.tx + (me.z - Z) * p.tz) < 0 && rng.chance(0.9) || D > 185 && rng.chance(0.65)) return false; if (this.seen(X, Y + 1, Z)) return false } else if (D < 9) return false
    const cabs = mixAt(this.world.hour, this.mix, this.area[l]) + this.cabby; let sum = 0; for (let k = 0; k < this.types.length; k++) { const t = this.types[k]; if (t.big && net.rank[l] < 3 || net.wide[l] < t.W + 0.6 || t.key === 'truck' && net.wide[l] < 6 || net.tight[l] && !t.two) this.mix[k] = 0; sum += this.mix[k] } if (sum <= 0) return false
    let q = rng.next() * sum, ty = 0; if (only >= 0) ty = this.mix[only] > 0 ? only : -1; else for (; ty < this.types.length - 1; ty++) { q -= this.mix[ty]; if (q <= 0) break } if (ty < 0) return false; const t = this.types[ty]; if (s < t.L || s > L - 3) return false
    this.type[i] = ty; this.seed[i] = rng.next(); this.load[i] = Math.floor(rng.next() * 256); this.tag[i] = (t.car && rng.chance(Math.min(0.9, cabs * (t.key === 'sedan' ? 1.9 : t.key === 'hatch' ? 0.85 : 0.35))) ? TAG.CAB : 0) | (rng.chance(t.two ? 0.09 : t.key === 'auto' ? 0.08 : t.key === 'bus' ? 0.45 : t.big || t.key === 'lcv' ? 0 : 0.07) ? TAG.ELECTRIC : 0) | (t.key === 'auto' && !(this.load[i] & 3) && rng.chance(0.5) ? TAG.CRAWL : 0); this.lane(i, l); this.d[i] = p.lo + this.kerb[l] + t.W / 2 + this.pref[i] * Math.max(0, p.hi - p.lo - this.kerb[l] - t.W)
    const keen = this.keen[i] = rng.range(0.82, 1.2); let v = Math.min(net.vmax[l] * keen, t.v) * (anywhere ? 0.5 : 0.7); net.at(l, s, this.d[i], p); const cx = p.x, cz = p.z
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let j = this.head[cell(cx + a * CELL, cz + b * CELL)]; j >= 0; j = this.nxt[j]) { const dx = this.x[j] - cx, dz = this.z[j] - cz, al = dx * p.tx + dz * p.tz, ac = Math.abs(dx * -p.tz + dz * p.tx); const cs = Math.abs(this.hx[j] * p.tx + this.hz[j] * p.tz), sn = Math.abs(this.hx[j] * -p.tz + this.hz[j] * p.tx), la = cs * this.hl[j] + sn * this.hw[j]; if (Math.abs(this.y[j] - p.y) > 3 || ac > cs * this.hw[j] + sn * this.hl[j] + t.W / 2 + 0.3) continue; const g = al > 0 ? al - la - t.fo : -al - la - (t.L - t.fo); if (g < 1.2) return false; if (al > 0) v = Math.min(v, this.v[j < this.cap ? j : i] + g * 0.4) }
    this.enter(i, l, s, v, t, D, p); this.route(i); this.plan(i, l); this.f[fDT] = 0; this.pose(i, t); this.put(i); return true
  }
  /** All that is the same for everybody who comes into the world: at s on link l, at place p. */
  private enter(i: number, l: number, s: number, v: number, t: VType, D: number, p: Pt) { this.saw[i] = this.aid[i] = this.ahead[i] = 0;
    const o = i * 4; this.fare[i] = 255; this.sg[o] = l; this.sg[o + 1] = this.sg[o + 2] = this.sg[o + 3] = -1; this.s[i] = s; this.v[i] = v; this.acc[i] = this.at[i] = this.dv[i] = this.still[i] = this.wait[i] = this.held[i] = this.age[i] = this.blockT[i] = this.goT[i] = this.backAt[i] = this.snug[i] = this.jamT[i] = this.back[i] = this.pitch[i] = this.hornIn[i] = this.nudge[i] = 0; this.foe[i] = -1; this.adj[i * ADJ] = -1; this.hornT[i] = this.rng.range(0.5, 6); this.tk[i] = 0; this.tail[i] = -1; this.mode[i] = MODE.DRIVE; this.why[i] = 0; this.whoBy[i] = -1; this.ind[i] = 0; this.stopSeg[i] = -1; this.dT[i] = this.d[i]; this.dLo[i] = -BIG; this.dHi[i] = BIG; this.far[i] = D < 85 ? 0 : D < 160 ? 1 : 2; this.born[i] = this.time
    this.rx[i] = p.x - p.tx * t.wb; this.rz[i] = p.z - p.tz * t.wb; this.pitch[i] = p.slope; this.hl[i] = t.L / 2; this.hw[i] = t.W / 2; this.on[i] = 1; this.count++; this.stats.spawned++
  }
}
const OFF2 = [0, 0.4, 0.85, 1.45, 2.3, 0], OFF4 = [0, 0.5, 1.2, 2.2, 3.3, 0]
export { K }
