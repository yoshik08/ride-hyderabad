// Two-wheeler physics: bicycle, 110 cc scooter, 350 cc motorcycle. Pure TypeScript, no three.js, no DOM.
//
// Model. A single-track vehicle with 11 degrees of freedom: position, heading, lean, steer, two wheel spins, heave, pitch
// and the height of each wheel. Tyres carry load on radial springs and push sideways through a carcass spring (relaxation
// length) with a combined friction limit. Lean is an inverted pendulum: the only thing that holds the machine up above
// walking pace is the sideways force of the tyres, so it has to steer left to lean right. A rider model turns the wish
// "left / right" into a lean, the lean into handlebar torque. Below about 3 m/s the rider's body and feet help, blended in.
//
// Conventions (docs/CONTRACTS.md). x east, y up, z south. Heading 0 = north (-z), clockwise. Lean and steer positive to the
// right, pitch positive nose up. Everything in SI units and radians. Numbers and their sources: docs/research/physics.md.
import { G, RHO, VEHICLES, forGame, type BicycleDrive, type CvtDrive, type GearedDrive, type VehicleId, type VehicleParams } from './params.ts'
import { SURFACES } from '../core/surfaces.ts'

// ---------------------------------------------------------------- what the world must offer (Ground, Solids, Movers, RoadGraph fit)
export interface GroundHit { y: number; nx: number; ny: number; nz: number; surface: number; deck: number }
export interface GroundLike { at(x: number, z: number, yHint?: number): GroundHit; lakeY?: number; waterAt?(x:number,z:number,surface?:number):number }
export interface SolidsLike { query(x: number, z: number, r: number): { n: number; idx: Int32Array }; readonly data: Float32Array; ray(x: number, y: number, z: number, dx: number, dz: number, max: number): number }
export interface MoversLike { readonly d: Float32Array; readonly stride: number; n: number }
export interface RoadsLike { nearest(x: number, z: number, r?: number, yHint?: number, ok?: (e: any) => boolean): { edge: number; side: number; x: number; y: number; z: number; heading: number } | null; edges: { w: number; oneway: boolean; cls: string }[] }
export interface World {
  ground: GroundLike; solids?: SolidsLike | null; movers?: MoversLike | null; roads?: RoadsLike | null; bumps?: Bumps | null
  /** seconds since the movers were written; their boxes are moved on by velocity * age */ moverAge?: number
  /** 0 dry .. 1 wet */ wet: number
  /** wind velocity, m/s */ windX?: number; windZ?: number
}

/**
 * Speed breakers from public/world/bumps.json: [x, z, heading, length, width, height]. `heading` (degrees) is the way the
 * traffic goes, `length` lies across the road, `width` along it. Up to 4.2 m wide the profile is a parabola; wider ones
 * are tables with a flat top and 1.5 m ramps. The ends run out over 0.3 m.
 */
export class Bumps {
  private d: Float64Array; private grid = new Map<number, number[]>(); readonly count: number
  constructor(list: number[][]) {
    this.count = list.length; this.d = new Float64Array(list.length * 7)
    list.forEach((b, i) => {
      const a = b[2] * Math.PI / 180, o = i * 7; this.d.set([b[0], b[1], Math.sin(a), Math.cos(a), b[3] / 2, b[4] / 2, b[5]], o); const r = Math.hypot(b[3], b[4]) / 2
      for (let x = Math.floor((b[0] - r) / 16); x <= Math.floor((b[0] + r) / 16); x++) for (let z = Math.floor((b[1] - r) / 16); z <= Math.floor((b[1] + r) / 16); z++) { const k = (x + 8192) * 16384 + z + 8192, l = this.grid.get(k); if (l) l.push(o); else this.grid.set(k, [o]) }
    })
  }
  /** Height of the bump at a point, 0 beside it. */
  at(x: number, z: number) {
    const l = this.grid.get((Math.floor(x / 16) + 8192) * 16384 + Math.floor(z / 16) + 8192); if (l === undefined) return 0
    const d = this.d; let y = 0
    for (let i = 0; i < l.length; i++) {
      const o = l[i], ex = x - d[o], ez = z - d[o + 1], s = Math.abs(ex * d[o + 2] - ez * d[o + 3]), w = d[o + 5]; if (s >= w) continue
      const c = d[o + 4] - Math.abs(ex * d[o + 3] + ez * d[o + 2]); if (c <= 0) continue
      const p = w > 2.1 ? Math.min(1, (w - s) / 1.5) : 1 - s * s / (w * w), q = d[o + 6] * p * Math.min(1, c / 0.3); if (q > y) y = q
    }
    return y
  }
}

export class BikeInput {
  /** right hand or legs, 0..1 */ throttle = 0
  /** both brakes, shared out by the rider, 0..1 */ brake = 0
  /** raw levers, 0..1, no help: these lock wheels and lift the back */ brakeF = 0; brakeR = 0
  /** -1 left .. 1 right */ steer = 0
  /** bicycle only: stand up and sprint, 0..1 */ sprint = 0
  hop = false; horn = false; reverse = false
  /** true for stick, touch or test values: skips the keyboard ramps */ analogue = false
  /** 1: the rider never asks for more than the tyres have. 0: full lean and full lever whatever the road */ assist = 1
  /** from the settings, 0.5 to 2: how quickly the bars and how hard the brakes answer. The tyres stay the limit */ agile = 1; bite = 1
  /** motorcycle: true to shift by hand with gearUp / gearDown (pulses) */ manual = false; gearUp = false; gearDown = false
}

export const EV = { SKID: 1, LAND: 2, HIT: 3, CRASH: 4, KERB: 5, HOP: 6, SHIFT: 7, FOOT: 8, RECOVER: 9, SCRAPE: 10, SPLASH: 11, HORN: 12 } as const
export const MODE = { RIDE: 0, CRASH: 1 } as const
export const CAUSE = { NONE: 0, WALL: 1, MOVER: 2, LOWSIDE: 3, FLIP: 4, KERB: 5, LANDING: 6, WATER: 7 } as const
/**
 * v is the strength in m/s (hit, landing, kerb, skid). a, b:
 * SKID wheel (0 front, 1 rear), surface. LAND seconds in the air, 1 if it is the thrown rider. HIT mover id or -1, solid or mover kind
 * (99 = ground step). CRASH cause, -. KERB wheel, step height. SHIFT +1/-1 (v = new gear). FOOT side (v = 1 down, 0 up). SCRAPE side.
 */
export interface BikeEvent { type: number; v: number; a: number; b: number; x: number; y: number; z: number; nx: number; nz: number }

/** Everything the renderer and the sound need. One object, rewritten every step. */
export class BikeOut {
  mode = 0; vehicle: VehicleId = 'cycle'
  /** ground point under the middle of the frame, between the tyres at rest */ x = 0; y = 0; z = 0
  /** radians */ heading = 0; pitch = 0; roll = 0; qx = 0; qy = 0; qz = 0; qw = 1
  /** along the heading, m/s; negative when pushed back */ speed = 0
  vx = 0; vy = 0; vz = 0; yawRate = 0; rollRate = 0
  steer = 0; steerTorque = 0; spinF = 0; spinR = 0
  /** suspension from its resting point, + compressed, m */ suspF = 0; suspR = 0
  /** world height of the wheel centres, machine upright */ wheelFy = 0; wheelRy = 0
  groundF = true; groundR = true; /** seconds in the air */ air = 0
  /** share of the grip used: 1 = at the peak, above = sliding */ slipF = 0; slipR = 0
  /** skid loudness 0..1 */ skidF = 0; skidR = 0; /** N */ loadF = 0; loadR = 0
  surfF = 1; surfR = 1; deck = -1
  rpm = 0; gear = 1; /** crank rad/s and angle */ cadence = 0; crank = 0; pedalling = false
  /** power at the rear wheel, W */ power = 0; /** 1 fresh .. 0 spent */ stamina = 1; throttle = 0; brake = 0
  gLong = 0; gLat = 0; gVert = 1
  /** -1 left foot down, 1 right, 0 none; blend 0..1 */ foot = 0; footBlend = 0
  /** bicycle: rider's body against the frame, up m, pitch rad */ bob = 0; riderPitch = 0
  /** 0..1 metal on the road */ scrape = 0; airSpeed = 0; steerWish = 0; leanWish = 0
  /** rider thrown off: body centre, tumble angle */ riderOff = false; riderX = 0; riderY = 0; riderZ = 0; riderSpin = 0; crashTime = 0; cause = 0
  events: BikeEvent[] = Array.from({ length: 24 }, () => ({ type: 0, v: 0, a: 0, b: 0, x: 0, y: 0, z: 0, nx: 0, nz: 0 })); eventCount = 0
}

class Wheel {
  R = 0.34; I = 0.15; mu0 = 6; k = 1e4; c = 600; bump = 0.1; fs0 = 400; ns = 440
  y = 0; vy = 0; w = 0; spin = 0; dx = 0; dz = 0; N = 0; fs = 0; /** N: pull of the tread, its forward and upward parts, sideways force */ T = 0; Fx = 0; Fv = 0; Fy = 0; rho = 0; slide = 0; trav = 0
  e = 0; sl = 0; sc = 0; surf = 1; deck = -1; mu = 0.85; crr = 0.012
  /** distance to a step too high to climb, or 9 */ block = 9; /** the step the wheel is climbing: distance (9 none), height */ edgeS = 9; edgeH = 0; kerbT = 0; skidT = 0
  /** share of a blow the spring gives back, and the present value of that (1 going in) */ give = 0.5; back = 1; /** N, more than this and arms or legs fold */ hold = 1e9
}

const SUB = 4, CT = 1.4, PI2 = Math.PI * 2
const SURF_N = 256, S_DRY = new Float64Array(SURF_N).fill(0.8), S_WET = new Float64Array(SURF_N).fill(0.55), S_ROLL = new Float64Array(SURF_N).fill(0.015), S_ROUGH = new Float64Array(SURF_N).fill(0.002), S_LAM = new Float64Array(SURF_N).fill(2), S_FLAT = new Uint8Array(SURF_N).fill(1)
for (const s of SURFACES) { S_DRY[s.id] = s.grip; S_WET[s.id] = s.wetGrip; S_ROLL[s.id] = s.rolling; S_ROUGH[s.id] = s.rough; S_LAM[s.id] = s.wavelength; S_FLAT[s.id] = s.raise > 0 ? 0 : 1 }
const WATER = SURFACES.find(s => s.key === 'water')?.id ?? 19
const BF = [1, -1, -1, 1], BR = [1, 1, -1, -1]

const clamp = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
const wrap = (a: number) => a > Math.PI ? a - PI2 : a < -Math.PI ? a + PI2 : a
const to = (a: number, b: number, up: number, down: number) => a < b ? Math.min(b, a + up) : Math.max(b, a - down)
/** Repeatable noise in -1..1 for whole numbers. */
const hash = (n: number) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 15), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1 }
const noise = (u: number) => { const i = Math.floor(u), f = u - i, a = hash(i); return a + (hash(i + 1) - a) * f * f * (3 - 2 * f) }
const curve = (xs: number[], ys: number[], x: number) => { if (x <= xs[0]) return ys[0]; for (let i = 1; i < xs.length; i++) if (x < xs[i]) return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / (xs[i] - xs[i - 1]); return ys[ys.length - 1] }

// ------------------------------------------------------------------------------------------------------------ the rider's skill
/** Speeds the gains are made for (m/s), number of states. */
/** walking the machine backwards, m/s: brisk steps, 6.8 km/h */
const BACK = 1.9
const V0 = 2.5, DV = 1.5, NV = 24, NS = 8, ARM = 52
const GAINS = new Map<string, Float64Array>()
/**
 * What a good rider has learned about the machine: the handlebar angle to add for every deviation from the wanted bend.
 * Linear-quadratic regulator on the straight-running model with the states lean, roll rate, sideways speed, yaw rate, front
 * and rear slip angle (behind their relaxation lengths), handlebar angle and its rate (arms). Solved once per vehicle by the
 * doubling algorithm for the discrete Riccati equation, 15 ms for the first vehicle, before the JIT is warm, then 1 to 2 ms each; kept afterwards.
 */
export function riderGains(P: VehicleParams): Float64Array {
  const old = GAINS.get(P.id); if (old) return old
  const n = NS, nn = n * n, K = new Float64Array(NV * n), a = P.L - P.b, b = P.b, m = P.mass, Nf = m * G * b / P.L, Nr = m * G * a / P.L, T = 1 / 240, M = Array.from({ length: 12 }, () => new Float64Array(nn)), aug = new Float64Array(nn * 2), B = new Float64Array(n), BX = new Float64Array(n)
  let [A, Ad, S, term, X, Gm, Ak, W, t1, t2, t3, At] = M
  for (let s = 0; s < NV; s++) {
    const u = V0 + s * DV, H = (P.Iwf / P.Rf + P.Iwr / P.Rr) * u, k = u / P.relax, fl = Nf * P.Cg, rl = Nr * P.Cg, fa = Nf * P.Ca, ra = Nr * P.Ca; A.fill(0)
    // rows: lean, roll rate, sideways speed, yaw rate, front slip, rear slip, handlebar, its rate
    A[1] = 1; A[8] = (m * G * P.h - P.h * (fl + rl)) / P.Ix; A[11] = -H / P.Ix; A[12] = -P.h * fa / P.Ix; A[13] = -P.h * ra / P.Ix
    A[16] = (fl + rl) / m; A[19] = -u; A[20] = fa / m; A[21] = ra / m; A[24] = (a * fl - b * rl) / P.Iz; A[25] = H / P.Iz; A[28] = a * fa / P.Iz; A[29] = -b * ra / P.Iz
    A[33] = k * P.h / u; A[34] = -k / u; A[35] = -k * a / u; A[36] = -k; A[38] = k; A[41] = k * P.h / u; A[42] = -k / u; A[43] = k * b / u; A[45] = -k; A[55] = 1; A[62] = -ARM * ARM; A[63] = -1.6 * ARM
    // step matrix by Taylor series, input through the arms
    Ad.fill(0); S.fill(0); term.fill(0); for (let i = 0; i < n; i++) { Ad[i * 9] = 1; S[i * 9] = T; term[i * 9] = 1 }
    for (let q = 1; q < 12; q++) { mul(term, A, t1); for (let i = 0; i < nn; i++) { const v = t1[i] * T / q; term[i] = v; Ad[i] += v; S[i] += v * T / (q + 1) } }
    for (let i = 0; i < n; i++) B[i] = S[i * n + 7] * ARM * ARM
    // what matters: lean and roll rate; a steer angle costs as much as the lean it would hold in a steady bend
    const unit = P.L * G / (u * u), R = P.effort * P.effort / (unit * unit); X.fill(0); X[0] = 1; X[9] = 0.012; X[27] = 0.004; X[63] = 4e-6 / (unit * unit); Ak.set(Ad); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) Gm[i * n + j] = B[i] * B[j] / R
    for (let q = 0; q < 12; q++) {
      mul(Gm, X, t1); for (let i = 0; i < n; i++) t1[i * 9] += 1; invert(t1, W, aug); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) At[j * n + i] = Ak[i * n + j]
      mul(W, Ak, t1); mul(X, t1, t2); mul(At, t2, t3); mul(Ak, W, t1); for (let i = 0; i < nn; i++) X[i] += t3[i]
      mul(Gm, At, t2); mul(t1, t2, t3); for (let i = 0; i < nn; i++) Gm[i] += t3[i]; mul(t1, Ak, t2); const c = Ak; Ak = t2; t2 = c
    }
    let den = R; for (let j = 0; j < n; j++) { let v = 0; for (let i = 0; i < n; i++) v += B[i] * X[i * n + j]; BX[j] = v; den += v * B[j] }
    for (let j = 0; j < n; j++) { let v = 0; for (let i = 0; i < n; i++) v += BX[i] * Ad[i * n + j]; K[s * n + j] = v / den }
  }
  GAINS.set(P.id, K); return K
}
function mul(x: Float64Array, y: Float64Array, r: Float64Array) { for (let i = 0; i < 64; i += 8) for (let j = 0; j < 8; j++) r[i + j] = x[i] * y[j] + x[i + 1] * y[8 + j] + x[i + 2] * y[16 + j] + x[i + 3] * y[24 + j] + x[i + 4] * y[32 + j] + x[i + 5] * y[40 + j] + x[i + 6] * y[48 + j] + x[i + 7] * y[56 + j] }
/** Gauss-Jordan with row pivots, 8 x 8. */
function invert(x: Float64Array, r: Float64Array, w: Float64Array) {
  const n = 8, c = 16; w.fill(0); for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) w[i * c + j] = x[i * n + j]; w[i * c + n + i] = 1 }
  for (let k = 0; k < n; k++) {
    let p = k; for (let i = k + 1; i < n; i++) if (Math.abs(w[i * c + k]) > Math.abs(w[p * c + k])) p = i; if (p !== k) for (let j = 0; j < c; j++) { const t = w[k * c + j]; w[k * c + j] = w[p * c + j]; w[p * c + j] = t }
    const d = 1 / w[k * c + k]; for (let j = 0; j < c; j++) w[k * c + j] *= d; for (let i = 0; i < n; i++) if (i !== k) { const f = w[i * c + k]; if (f !== 0) for (let j = 0; j < c; j++) w[i * c + j] -= f * w[k * c + j] }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) r[i * n + j] = w[i * c + n + j]
}

const MAXC = 96, CF = 8, MAXM = 24, MF = 11
export class Bike {
  readonly input = new BikeInput(); readonly out = new BikeOut()
  P: VehicleParams = VEHICLES.cycle
  /** W; set to 250 for an e-assist bicycle (motor stops at 25 km/h) */ motor = 0
  /** NaN guards that fired; must stay 0 */ faults = 0

  // state
  private mode = 0; private x = 0; private z = 0; private vx = 0; private vz = 0; private hd = 0; private r = 0
  private ph = 0; private p = 0; private st = 0; private sv = 0; private ys = 0; private vy = 0; private th = 0; private q = 0
  private F = new Wheel(); private R = new Wheel(); private as = 0.6; private bs = 0.44; private ms = 70
  // rider
  private wish = 0; private thr = 0; private brk = 0; private kap = 0; private pr = 0; private ppr = 0; private rdyn = 0; private shift = 0; private rl = 1; private K = riderGains(VEHICLES.cycle); private time = 0
  private foot = 0; private footB = 0; private still = 0; private rev = false; private brkWas = false; private hold = false
  private hopWas = false; private tuck = 0; private hopCool = 0; private air = 0; private fallV = 0; private wallT = 0; private wallSide = 0; private clrL = 9; private clrR = 9
  private scr = 0; private hornWas = false; private dist = 0; private hitCool = 0; private hsub = 1 / 480; private offX = 0; private offZ = 0; private offD = 0; private trap = 0; private axw = 0; private ayw = 0; private torque = 0
  // drive
  private Td = 0; private Ie = 0; private grab = 0; private gear = 0; private gearT = 0; private rpm = 0; private rpmS = 0; private ratio = 0; private crank = 0; private cad = 0; private pw = 0; private wBal = 0; private pedal = false; private upWas = false; private downWas = false; private power = 0
  // crash
  private ct = 0; private cause = 0; private rx = 0; private ry = 0; private rz = 0; private rvx = 0; private rvy = 0; private rvz = 0; private rs = 0; private rr = 0; private rGround = false; private fallSide = 1; private stuckT = 0; private lastVx = 0; private lastVz = 0
  private safeX = 0; private safeY = 0; private safeZ = 0; private safeH = 0; private safeT = 0
  // what is near: type ax az bx bz r kind -; movers: x z sin cos hl hw vx vz mass id kind
  private cd = new Float64Array(MAXC * CF); private cn = 0; private md = new Float64Array(MAXM * MF); private mn = 0
  private gy = new Float64Array(7); private world!: World
  // results of closest() and facing()
  private hx = 0; private hz = 0; private hd2 = 0; private hs = 0
  private prev = new Float64Array(15); private cur = new Float64Array(15)

  /** `game`: quicker hands and more grip than a real machine (params.ts, forGame) */
  constructor(id: VehicleId = 'cycle', game = false) { this.game = game; this.setVehicle(id) } private game = false

  setVehicle(id: VehicleId) {
    const P = this.P = this.game ? forGame(VEHICLES[id]) : VEHICLES[id], F = this.F, R = this.R, D = P.drive; this.out.vehicle = id; this.K = riderGains(P)
    this.ms = P.mass - P.muf - P.mur; F.R = P.Rf; R.R = P.Rr; F.I = P.Iwf; R.I = P.Iwr; F.mu0 = P.muf; R.mu0 = P.mur; F.k = P.kf; R.k = P.kr; F.c = P.cf; R.c = P.cr; F.bump = P.travF; R.bump = P.travR; F.give = R.give = P.rigid ? 0.2 : 0.4; F.hold = P.rigid ? 1800 : 1e9; R.hold = P.rigid ? 2000 : 1e9
    F.ns = P.mass * G * P.b / P.L; R.ns = P.mass * G - F.ns; F.fs0 = F.ns - P.muf * G; R.fs0 = R.ns - P.mur * G; this.as = P.L * R.fs0 / (F.fs0 + R.fs0); this.bs = P.L - this.as
    this.gear = 0; this.ratio = D.type === 'cvt' ? D.low : D.gears[0]; this.wBal = D.type === 'pedal' ? D.wPrime : 0; this.rpm = this.rpmS = D.type === 'pedal' ? 0 : D.idle; this.motor = D.type === 'pedal' ? D.motor : 0
  }

  /** Put the bike upright on the ground at a place, moved out of walls if need be. Heading in radians, speed in m/s. */
  reset(world: World, x: number, z: number, heading: number, yHint = 1e9, speed = 0) {
    this.world = world; const P = this.P, D = P.drive; let gy = world.ground.at(x, z, yHint).y
    if (!this.free(x, z, gy, heading)) search: for (let q = 1; q <= 24; q++) for (let k = 0; k < 12; k++) { const a = heading + k * Math.PI / 6, d = q * 0.5, nx = x + Math.sin(a) * d, nz = z - Math.cos(a) * d, ny = world.ground.at(nx, nz, gy).y; if (Math.abs(ny - gy) < 1.5 && this.free(nx, nz, ny, heading)) { x = nx; z = nz; gy = ny; break search } }
    const s = Math.sin(heading), c = Math.cos(heading), fy = this.height(x + s * (P.L - P.b), z - c * (P.L - P.b), gy), ry = this.height(x - s * P.b, z + c * P.b, gy)
    this.mode = 0; this.x = x; this.z = z; this.hd = wrap(heading % PI2); this.vx = s * speed; this.vz = -c * speed; this.r = this.ph = this.p = this.st = this.sv = this.vy = this.q = 0
    this.place(this.F, fy, speed); this.place(this.R, ry, speed)
    this.rl = 1; this.th = Math.atan2(fy - ry, P.L); this.ys = ry + (fy - ry) * P.b / P.L
    this.wish = this.thr = this.brk = this.kap = this.pr = this.ppr = this.rdyn = this.shift = this.air = this.fallV = this.tuck = this.hopCool = this.wallT = this.still = this.hitCool = this.scr = this.ct = this.stuckT = this.offD = this.trap = this.grab = this.Ie = this.pw = this.gearT = this.axw = this.ayw = this.torque = 0
    this.time = this.dist = this.crank = this.cad = 0; this.F.spin = this.R.spin = 0; this.rev = this.hold = this.brkWas = this.hopWas = this.upWas = this.downWas = this.pedal = false; this.rpm = this.rpmS = D.type === 'pedal' ? 0 : D.idle; if (D.type === 'pedal') this.wBal = D.wPrime; this.cause = 0; this.foot = speed < 0.5 ? -1 : 0; this.footB = speed < 0.5 ? 1 : 0; this.gear = 0
    if (D.type === 'cvt') this.ratio = clamp(D.holdLo / Math.max(1, speed / P.Rr * 9.55), D.high, D.low)
    else { const g = D.gears, w = speed / P.Rr; while (this.gear < g.length - 1 && (D.type === 'gears' ? w * g[this.gear] * 9.55 > 4200 : w / g[this.gear] > 8.5)) this.gear++; this.ratio = g[this.gear] }
    this.safeX = x; this.safeY = this.ys; this.safeZ = z; this.safeH = this.hd; this.safeT = 0
    this.out.eventCount = 0; this.emit(); this.prev.set(this.cur)
  }
  private place(W: Wheel, y: number, speed: number) { W.y = W.e = y; W.vy = 0; W.w = speed / W.R; W.dx = W.dz = 0; W.N = W.ns; W.fs = W.fs0; W.trav = 0; W.back = 1; W.block = W.edgeS = 9; W.kerbT = W.skidT = W.rho = W.slide = W.T = W.Fx = W.Fv = W.Fy = 0 }

  /** Advance by dt (1/120 s). Events collect until clearEvents(). */
  step(dt: number, world: World) {
    this.world = world; this.prev.set(this.cur); this.time += dt
    this.gather(dt); this.readInput(dt)
    const h = dt / SUB, vx0 = this.vx, vz0 = this.vz; this.hsub = h
    if (this.mode === 0) { this.driveline(dt); for (let i = 0; i < SUB && this.mode === 0; i++) this.ride(h) }
    if (this.mode === 1) { for (let i = 0; i < SUB; i++) this.tumble(h); this.afterCrash(dt) }
    if (this.trap > 1.5) this.recover() // no way off the wall
    if (!Number.isFinite(this.x + this.z + this.vx + this.vz + this.hd + this.r + this.ph + this.p + this.st + this.ys + this.vy + this.th + this.F.y + this.R.y + this.F.w + this.R.w)) { this.faults++; this.reset(world, this.safeX, this.safeZ, this.safeH, this.safeY) }
    this.axw += ((this.vx - vx0) / dt - this.axw) * 0.25; this.ayw += ((this.vz - vz0) / dt - this.ayw) * 0.25
    this.emit()
  }
  clearEvents() { this.out.eventCount = 0 }

  /** Pose between the last two steps for drawing, alpha 0..1. Writes position, angles and wheel turns into `t`. */
  pose(alpha: number, t: { x: number; y: number; z: number; heading: number; pitch: number; roll: number; steer: number; spinF: number; spinR: number; suspF: number; suspR: number; wheelFy: number; wheelRy: number; crank: number; bob: number; qx: number; qy: number; qz: number; qw: number }) {
    const a = this.prev, b = this.cur, k = 1 - alpha
    t.x = a[0] * k + b[0] * alpha; t.y = a[1] * k + b[1] * alpha; t.z = a[2] * k + b[2] * alpha; t.heading = a[3] + wrap(b[3] - a[3]) * alpha; t.pitch = a[4] * k + b[4] * alpha; t.roll = a[5] * k + b[5] * alpha; t.steer = a[6] * k + b[6] * alpha
    t.spinF = a[7] * k + b[7] * alpha; t.spinR = a[8] * k + b[8] * alpha; t.suspF = a[9] * k + b[9] * alpha; t.suspR = a[10] * k + b[10] * alpha; t.wheelFy = a[11] * k + b[11] * alpha; t.wheelRy = a[12] * k + b[12] * alpha; t.crank = a[13] * k + b[13] * alpha; t.bob = a[14] * k + b[14] * alpha
    quat(t.heading, t.pitch, t.roll, t); return t
  }
  /** Numbers that decide the future, for replays and determinism tests. */
  state(): number[] { const F = this.F, R = this.R; return [this.mode, this.x, this.z, this.vx, this.vz, this.hd, this.r, this.ph, this.p, this.st, this.sv, this.ys, this.vy, this.th, this.q, F.y, F.vy, F.w, F.dx, F.dz, R.y, R.vy, R.w, R.dx, R.dz, this.rpm, this.gear, this.wBal, this.wish, this.pr] }
  /** Kinetic and potential energy of the whole machine, J (tests). */
  energy() {
    const P = this.P, F = this.F, R = this.R
    return 0.5 * P.mass * (this.vx * this.vx + this.vz * this.vz) + 0.5 * this.ms * this.vy * this.vy + 0.5 * (F.mu0 * F.vy * F.vy + R.mu0 * R.vy * R.vy) + 0.5 * (F.I * F.w * F.w + R.I * R.w * R.w) + 0.5 * (P.Ix * this.p * this.p + P.Iz * this.r * this.r + P.Iy * this.q * this.q) + P.mass * G * (this.ys + P.h * Math.cos(this.ph))
  }

  // -------------------------------------------------------------------------------------------------------------- input
  private readInput(dt: number) {
    const I = this.input, v = Math.abs(this.out.speed); let s = clamp(I.steer || 0, -1, 1); const t = clamp(I.throttle || 0, 0, 1), b = clamp(I.brake || 0, 0, 1)
    const ag = clamp(I.agile, 0.25, 3), bi = clamp(I.bite, 0.25, 3)
    if (I.analogue) {
      s = clamp(s * (0.65 + 0.35 * Math.abs(s)) * ag, -1, 1)
      // At speed a small correction can reverse before the rider has finished leaning.
      // Ease the centre of the stick on the two most responsive bikes. Preserve full lock.
      const soften = this.P.id === 'bullet' ? 0.25 * smooth(8, 12, v) : this.P.id === 'cycle' ? 0.38 * smooth(4, 6, v) : 0
      s *= 1 - soften * clamp(I.assist, 0, 1) * (1 - s * s)
      this.wish = to(this.wish, s, 14 * ag * dt, 14 * ag * dt)
      this.thr = to(this.thr, t, 9 * dt, 14 * dt)
      this.brk = to(this.brk, Math.min(1, b * bi), 16 * bi * dt, 16 * dt)
    } else {
      // A key is all or nothing. The faster you go the longer it takes to reach full lean, so a tap stays a small correction.
      const back = s === 0 || s * this.wish < 0, k = dt * ag / ((back ? 0.06 + 0.004 * v : 0.06 + 0.008 * v) * (this.game ? .4 : 1))
      this.wish = to(this.wish, s * Math.min(1, 0.5 + 0.5 * ag), k, k); this.thr = to(this.thr, t, 5 * dt, 9 * dt); this.brk = to(this.brk, b * Math.min(1, 0.3 + 0.7 * bi), 16 * bi * dt, 14 * dt)
    }
    // both hands at once: the brake wins
    if (I.assist > 0 && this.brk > 0.1 && v > 1) this.thr = Math.min(this.thr, Math.max(0, 1 - 2 * this.brk))
    // standing still: a foot goes down; brake let go and pulled again means walk backwards
    const slow = v < 0.3; this.still = slow ? this.still + dt : 0
    if (b > 0.5 && !this.brkWas && this.still > 0.2) this.rev = true; if (b <= 0.5 || t > 0.1) this.rev = false; this.brkWas = b > 0.5
    const back = (this.rev || I.reverse) && t < 0.1 && this.mode === 0; if (back) this.brk = 0
    this.hold = !back && slow && this.still > 0.1 && this.thr < 0.03
    if (this.mode === 0) {
      if (this.foot === 0 && v < 0.55 && this.thr < 0.05 && this.air === 0) { this.foot = this.ph > 0.02 ? 1 : -1; this.event(EV.FOOT, 1, this.foot, 0) }
      else if (this.foot !== 0 && !back && (v > 1.1 || (this.thr > 0.05 && v > 0.45))) { this.event(EV.FOOT, 0, this.foot, 0); this.foot = 0 }
    }
    this.footB += (Math.abs(this.foot) - this.footB) * Math.min(1, dt * 9)
    if (I.horn && !this.hornWas) this.event(EV.HORN, 1, 0, 0); this.hornWas = I.horn
    // hop: spring up, then pull the wheels in
    this.hopCool -= dt; this.tuck = Math.max(0, this.tuck - dt)
    if (I.hop && !this.hopWas && this.hopCool <= 0 && this.mode === 0 && this.P.hop > 0 && this.air === 0) { this.vy += this.P.hop; this.q += 1.1; this.tuck = 0.42; this.hopCool = 0.7; this.event(EV.HOP, this.P.hop, 0, 0) }
    this.hopWas = I.hop
    if (this.wallT > 0) this.wallT -= dt; if (this.hitCool > 0) this.hitCool -= dt
  }

  // ---------------------------------------------------------------------------------------------------------- driveline
  private driveline(dt: number) {
    const D = this.P.drive; this.Ie = 0
    if (D.type === 'pedal') this.pedals(D, dt); else if (D.type === 'cvt') this.cvt(D, dt); else this.gearbox(D, dt)
    this.power = this.Td * this.R.w; this.rpmS += (this.rpm - this.rpmS) * Math.min(1, dt * 22)
  }
  private pedals(D: BicycleDrive, dt: number) {
    const w = Math.max(0, this.R.w), v = w * this.R.R, sprint = this.brk > 0.05 ? 0 : clamp(this.input.sprint || 0, 0, 1), thr = Math.max(this.thr, sprint)
    this.pedal = thr > 0.02 && this.brk < 0.05 && Math.abs(this.ph) < this.P.leanPedal
    const fresh = this.wBal / D.wPrime, want = this.pedal ? thr * D.cp + D.start * thr * clamp(1 - v / 5.5, 0, 1) * Math.min(1, fresh * 3) + sprint * (D.sprint - D.cp) * Math.min(1, fresh / 0.6) : 0
    this.pw += clamp(want - this.pw, -dt * 2600, dt * 1500)
    const g = D.gears; let c = w / g[this.gear]; this.gearT -= dt
    if (this.gearT <= 0 && this.pedal) { const up = 8.6 + 2.2 * sprint, down = 6.1 + 1.6 * sprint; if (c > up && this.gear < g.length - 1) { this.gear++; this.gearT = 0.35 } else if (c < down && this.gear > 0) { this.gear--; this.gearT = 0.18 } c = w / g[this.gear] }
    const lim = Math.min(D.torque, 1.66 * D.torque * (1 - c / 22)) * clamp((D.cadMax - c) / 1.5, 0, 1), ripple = 1 - 0.4 * Math.cos(2 * this.crank)
    const T = this.pw > 1 ? Math.min(this.pw / Math.max(c, 1.2), lim) : 0; this.Td = T * ripple / g[this.gear] * D.eff
    const real = T * c; if (real > D.cp) this.wBal = Math.max(0, this.wBal - (real - D.cp) * dt); else this.wBal = Math.min(D.wPrime, this.wBal + (D.cp - real) * 0.55 * dt)
    if (this.motor > 0 && this.pedal) this.Td += this.motor * Math.min(1, thr * 1.4) * clamp((D.motorCut - v) / 0.8, 0, 1) / Math.max(w, 4)
    if (v > D.vmax - 0.04) this.Td -= Math.min(70, (v - D.vmax + 0.04) * 400) // a hand on the rear brake: never beyond vmax
    const spin = this.pedal && this.pw > 1 ? c : 0; this.cad += (spin - this.cad) * Math.min(1, dt * 10); this.crank = (this.crank + this.cad * dt) % PI2
    // coasting: cranks level
    if (!this.pedal && this.cad < 1.5) { const lvl = Math.round((this.crank - Math.PI / 2) / Math.PI) * Math.PI + Math.PI / 2; this.crank += (lvl - this.crank) * Math.min(1, dt * 4) }
    this.rpm = this.cad * 9.549
  }
  /** The clutch closes to `grab` (0..1). An engine that turns slower than the wheel slows the wheel: closing it never adds energy. */
  private clutch(grab: number, Je: number, wEng: number) {
    const R = this.R, d = (grab - this.grab) * Je; if (d > 0 && R.w > wEng) R.w -= (R.w - wEng) * d / (R.I + grab * Je); this.grab = grab; this.Ie = grab * Je
  }
  private cvt(D: CvtDrive, dt: number) {
    const n = Math.max(0, this.R.w) * 9.549, t = this.thr, hold = D.holdLo + (D.holdHi - D.holdLo) * t, want = clamp(hold / Math.max(n, 1), D.high, D.low); this.ratio += clamp(want - this.ratio, -30 * dt, 30 * dt)
    const locked = n * this.ratio, grab = smooth(0.62, 0.8, locked / D.clutch); this.rpm = Math.max(locked, D.idle + t * (D.clutch * 1.25 - D.idle), D.idle)
    const eng = this.rpm > D.max ? -D.drag : t * curve(D.rpm, D.torque, this.rpm) - (1 - t) * D.drag * (locked / 6000) * grab
    this.Td = eng * this.ratio * D.eff; this.clutch(grab, D.Ie * this.ratio * this.ratio, (D.idle + t * (D.clutch * 1.25 - D.idle)) / this.ratio / 9.549)
  }
  private gearbox(D: GearedDrive, dt: number) {
    const w = Math.max(0, this.R.w), t = this.thr, g = D.gears, I = this.input; let ratio = g[this.gear], n = w * ratio * 9.549
    if (this.gearT > 0) this.gearT -= dt
    const up = I.gearUp && !this.upWas, down = I.gearDown && !this.downWas; this.upWas = I.gearUp; this.downWas = I.gearDown
    if (this.gearT <= 0) {
      let d = 0
      if (I.manual) d = up && this.gear < g.length - 1 ? 1 : down && this.gear > 0 && w * g[this.gear - 1] * 9.549 < D.max ? -1 : 0
      else if (n > D.upLo + (D.upHi - D.upLo) * t && this.gear < g.length - 1 && t > 0.02) d = 1
      else if (this.gear > 0 && n < D.downLo + (D.downHi - D.downLo) * t * t && w * g[this.gear - 1] * 9.549 < D.upHi * 0.93) d = -1
      if (d) { this.gear += d; this.gearT = D.shift; this.event(EV.SHIFT, this.gear + 1, d, 0); ratio = g[this.gear]; n = w * ratio * 9.549 }
    }
    const free = this.gearT > 0, target = Math.max(n, D.idle + t * (D.clutch * 1.3 - D.idle), D.idle), grab = smooth(1.05, 1.35, n / D.idle); this.rpm += (target - this.rpm) * Math.min(1, dt * (free ? 14 : 60))
    const eng = this.rpm > D.max ? -D.drag : t * curve(D.rpm, D.torque, this.rpm) - (1 - t) * D.drag * (0.35 + 0.65 * n / 6000) * grab
    // the clutch lets go for the change and comes back over the last third
    const bite = free ? 1 - smooth(0, D.shift * 0.35, this.gearT) : 1; this.Td = eng * ratio * D.eff * bite; this.clutch(grab, D.Ie * ratio * ratio, (D.idle + t * (D.clutch * 1.3 - D.idle)) / ratio / 9.549); this.Ie *= bite; this.ratio = ratio
  }

  // ------------------------------------------------------------------------------------------------------------- ground
  /** Ground with speed breakers. */
  private height(x: number, z: number, hint: number) { const h = this.world.ground.at(x, z, hint), B = this.world.bumps; return B && h.deck < 0 && S_FLAT[h.surface] ? h.y + B.at(x, z) : h.y }
  /** Height, slope and grip under one wheel. A wheel is round: it meets a kerb before its lowest point is there. */
  private sense(W: Wheel, px: number, pz: number, dx: number, dz: number, along: number, h: number) {
    const R = W.R, gy = this.gy, st = R / 3, climb = this.P.climb, yb = W.y
    W.block = W.edgeS = 9
    const g = this.world.ground.at(px, pz, yb), s = g.surface, inv = 1 / (g.ny || 1); let y0 = g.y, sc = (g.nx * dz - g.nz * dx) * inv; W.deck = g.deck
    const B = this.world.bumps; if (B && g.deck < 0 && S_FLAT[s]) y0 += B.at(px, pz)
    const inside = y0 - yb > climb; if (inside) { y0 = W.e; sc = 0 }
    gy[3] = y0; let rough = false
    for (let j = 0; j < 7; j++) if (j !== 3) { const q = (j - 3) * st; gy[j] = this.height(px + dx * q, pz + dz * q, yb) }
    for (let j = 0; j < 6; j++) if (Math.abs(gy[j + 1] - gy[j]) > 0.024) rough = true
    let e = y0, sl = (gy[4] - gy[2]) / (2 * st)
    if (rough) {
      let clean = true
      for (let j = 0; j < 6; j++) {
        let a = gy[j], b = gy[j + 1]; if (Math.abs(b - a) <= 0.024) continue
        // home in on the step; a mere slope shrinks away while doing so
        let sa = (j - 3) * st, sb = sa + st; for (let k = 0; k < 5; k++) { const m = (sa + sb) * 0.5, y = this.height(px + dx * m, pz + dz * m, yb); if (Math.abs(y - a) < Math.abs(y - b)) { sa = m; a = y } else { sb = m; b = y } }
        if (Math.abs(b - a) < 0.018) continue
        if (j === 2 || j === 3) clean = false
        const top = a > b ? a : b, se = a > b ? sa : sb, up = top - yb
        if (up > climb) { if (Math.abs(se) < Math.abs(W.block)) W.block = se; continue }
        const c = Math.min(Math.abs(se), 0.985 * R), root = Math.sqrt(R * R - c * c), y = top - (R - root)
        if (y > e) { e = y; W.edgeS = se; W.edgeH = up }
      }
      if (W.edgeS !== 9) { const c = Math.min(Math.abs(W.edgeS), 0.985 * R); sl = Math.sign(W.edgeS) * c / Math.sqrt(R * R - c * c) } else if (!clean) sl = 0
    }
    if (inside && W.block === 9) W.block = along < 0 ? -0.01 : 0.01
    // small bumps of the surface, the same on every ride
    const amp = S_ROUGH[s]; if (amp > 0 && W.edgeS === 9) { const k = 1 / S_LAM[s], u = this.dist2 * k, d = 0.02 * k, y = 1.6 * amp * (noise(u) + 0.22 * noise(u * 3.7 + 11.3)); e += y; sl += (1.6 * amp * (noise(u + d) + 0.22 * noise((u + d) * 3.7 + 11.3)) - y) / 0.02 }
    W.e = e; W.sl = sl; W.sc = clamp(sc, -1, 1); W.surf = s; const wet = clamp(this.world.wet, 0, 1); W.mu = (S_DRY[s] + (S_WET[s] - S_DRY[s]) * wet) * (1 + (this.P.grip - 1) * (1 - 0.6 * wet)); // good rubber helps less in the wet
    W.crr = s === WATER ? Math.min(S_ROLL[s], 0.3 * W.mu) : S_ROLL[s]
    if (W.kerbT > 0) W.kerbT -= h
  }
  private dist2 = 0
  /** Suspension and tyre load. u, w: speed of the contact along and across the wheel. */
  private load(W: Wheel, yAtt: number, vAtt: number, u: number, w: number) {
    const P = this.P; W.trav = W.y - yAtt; const tv = W.vy - vAtt, sag = W.fs0 / W.k
    // Arms, legs and rubber stops take a blow and give little of it back; steel springs give back more. Without this a kerb throws the
    // machine into the air. The share follows the movement with a short delay, or it would chatter.
    W.back += ((tv < 0 ? Math.max(0, 1 + tv / 0.5) : 1) - W.back) * 0.2; const back = W.give + (1 - W.give) * W.back
    let f = W.fs0 + W.k * (W.trav > 0 ? W.trav * back : W.trav); if (f < 0) f = 0; f += W.c * tv * (tv < 0 ? 1.25 : 0.8); if (f > W.hold) f = W.hold
    if (this.tuck > 0 && this.air > 0) f = W.k * 0.5 * (W.trav - 0.1) + W.c * 0.5 * tv
    if (W.trav > W.bump) f += (W.trav - W.bump) * W.k * 9 * (0.2 + 0.8 * W.back); else if (W.trav < -sag) f += (W.trav + sag) * W.k * 5
    W.fs = clamp(f, -20 * W.fs0, 30 * W.fs0)
    // the spring of the tyre points at the wheel centre, which leans back on a kerb edge
    const pen = W.e - W.y, k = 1 / (1 + W.sl * W.sl), shut = W.sl * u + W.sc * w - W.vy; let N = W.ns + (P.kt * pen * (W.edgeS !== 9 ? clamp(0.8 + 0.6 * shut, 0.4, 1) : 1) + P.ct * shut) * k
    // squashed to the rim: stiff on the way in, gives back a quarter on the way out
    if (pen > 0.025) N += (pen - 0.025) * P.kt * 4 * k * clamp(0.6 + 0.8 * shut, 0.25, 1)
    W.N = N < 0 || pen < -0.03 ? 0 : Math.min(N, 40 * W.ns)
  }
  /** Tyre force from carcass deflection with a combined friction limit. */
  private tyre(W: Wheel, u: number, w: number, lean: number, h: number) {
    if (W.N <= 0) { W.dx = W.dz = W.T = W.Fx = W.Fv = W.Fy = W.rho = W.slide = 0; return }
    // on a kerb edge the tread runs along the tangent there: part forward, part up
    const edge = W.edgeS !== 9, cs = edge ? 1 / Math.sqrt(1 + W.sl * W.sl) : 1, sn = edge ? W.sl * cs : 0
    const P = this.P, au = Math.abs(u), k = 1 / P.relax, vs = u * cs + W.vy * sn - W.w * W.R, den = 1 / (1 + h * au * k), damp = 1 / (1 + au)
    W.dx = (W.dx + h * vs) * den; W.dz = (W.dz + h * w) * den
    const sx = -P.Ck * k * W.dx - 0.35 * damp * vs, sy = -P.Ca * k * W.dz - 0.5 * damp * w + P.Cg * Math.tan(clamp(lean + W.sc, -1.2, 1.2)) * Math.min(1, au)
    const rho = Math.sqrt(sx * sx + sy * sy) / W.mu; if (rho > 7) { const q = 7 / rho; W.dx *= q; W.dz *= q }
    const f = rho > 1e-6 ? Math.sin(CT * Math.atan(rho / CT)) / rho : 1
    W.T = W.N / cs * sx * f; W.Fx = W.T * cs; W.Fv = W.T * sn; W.Fy = W.N * sy * f; W.rho = rho / 2.9; W.slide = Math.sqrt(vs * vs + w * w)
  }

  // --------------------------------------------------------------------------------------------------------------- ride
  private ride(h: number) {
    const P = this.P, F = this.F, R = this.R, a = P.L - P.b, b = P.b, m = P.mass, I = this.input
    const sh = Math.sin(this.hd), ch = Math.cos(this.hd), sp = Math.sin(this.ph), cp = Math.cos(this.ph), hs = P.h * sp, hc = P.h * cp
    // forward (sh, -ch), right (ch, sh). The reference point is on the wheel line under the centre of gravity.
    const u = this.vx * sh - this.vz * ch + this.r * hs, w = this.vx * ch + this.vz * sh - this.p * hc, au = Math.abs(u)
    const dg = Math.atan(Math.tan(this.st) * Math.cos(P.caster) / Math.max(0.35, cp)), sd = Math.sin(dg), cd = Math.cos(dg)
    this.dist += u * h
    this.dist2 = this.dist; this.sense(F, this.x + sh * a, this.z - ch * a, sh * cd + ch * sd, -ch * cd + sh * sd, u, h); this.dist2 = this.dist - P.L; this.sense(R, this.x - sh * b, this.z + ch * b, sh, -ch, u, h)
    const wf = w + a * this.r, uF = u * cd + wf * sd, wF = -u * sd + wf * cd, wR = w - b * this.r
    // under braking the rider moves back, which keeps the rear wheel down
    this.shift += ((flying0(F, R) ? 0 : this.brk * P.shift) - this.shift) * Math.min(1, h * 9)
    const sT = Math.sin(this.th), cT = Math.cos(this.th), lift = P.h * (1 - cT), as = this.as + this.shift, bs = this.bs - this.shift
    this.load(F, this.ys + as * sT + lift, this.vy + as * this.q * cT, uF, wF); this.load(R, this.ys - bs * sT + lift, this.vy - bs * this.q * cT, u, wR)
    const N = F.N + R.N, flying = N <= 0
    this.tyre(F, uF, wF, this.ph, h); this.tyre(R, u, wR, this.ph, h)

    // The rider decides how much to turn. At walking pace that is an angle of the handlebar, later a lean.
    const help = clamp(I.assist, 0, 1), mu = Math.min(F.mu, R.mu), body = 1 - smooth(2, 4, au), Itot = P.Ix + m * hc * hc
    const ax = Math.abs(this.axw * sh - this.ayw * ch) / G, room = Math.sqrt(Math.max(0.02, 0.56 * mu * mu - ax * ax)), tanMax = Math.min(Math.tan(P.leanStrike), help * room + (1 - help) * 1.15 * mu)
    const k0 = 1 / (P.rMin + P.rGrow * au), k1 = G * tanMax / Math.max(au * au, 0.05), kLim = k0 * k1 / Math.sqrt(k0 * k0 + k1 * k1)
    let wish = this.wish; if (this.wallT > 0) wish = clamp(wish - this.wallSide * 0.5 * Math.min(1, this.wallT * 5), -1, 1)
    // nobody rides dead straight at walking pace
    const kapT = wish * kLim + 0.055 * smooth(0.4, 1.0, au) * (1 - smooth(1.4, 3.2, au)) * noise(this.time * 1.7)
    const H = F.I * F.w + R.I * R.w
    let leanT = Math.atan(au * au * kapT / G * (1 + H / (m * P.h * Math.max(au, 1))))
    if (this.clrR < 1.3) leanT = Math.min(leanT, Math.asin(clamp((this.clrR - 0.1) / 1.45, 0.06, 1))); if (this.clrL < 1.3) leanT = Math.max(leanT, -Math.asin(clamp((this.clrL - 0.1) / 1.45, 0.06, 1)))
    if (this.foot !== 0) leanT = this.foot * (P.rigid ? 0.13 : 0.07) * this.footB
    if (flying) leanT = 0
    // reference lean: critically damped, roll rate limited
    const ag = clamp(Math.sqrt(I.agile), 0.5, 1.2), wr = P.wRef * ag, p0 = this.ppr, quick = clamp(room / 0.62, 0.35, 1) * clamp(1.4 - 5 * Math.abs(this.ph - this.pr), 0.4, 1), pm = P.pMax * quick * ag, am = P.aMax * quick * ag * ag; this.ppr = clamp(p0 + clamp(wr * wr * (leanT - this.pr) - 2 * wr * p0, -am, am) * h, -pm, pm); this.pr += this.ppr * h
    this.kap += (kapT - this.kap) * Math.min(1, h * 9)
    // A real machine has to lean before it turns, half a second in which a player thinks that nothing happens. In the game the whole machine is turned meanwhile, heading and velocity together, by what is missing to the
    // turn that was asked for: seen from the machine nothing has changed, so tyres and lean do not notice, and the help ends by itself when the lean is there.
    if (this.game && !flying && this.mode === 0 && u > 1.5) { const e = clamp((u * kapT - this.r) * .85 * smooth(1.5, 4, u), -1.5, 1.5) * h, c = Math.cos(e), q = Math.sin(e), vx = this.vx, vz = this.vz; this.hd += e; this.vx = vx * c - vz * q; this.vz = vx * q + vz * c }
    const kw = P.wCtl, pdd = (this.ppr - p0) / h + kw * kw * (this.pr - this.ph) + 1.9 * kw * (this.ppr - this.p)
    // Sideways acceleration of the wheel line that rolls the machine that way, then the yaw rate and steer that give it.
    // To roll right the wheels must first move left: countersteer comes out of this by itself.
    const need = clamp((m * G * hs - Itot * pdd - H * this.r * cp) / (m * hc) + this.p * this.p * hs, -1.25 * mu * G, 1.25 * mu * G)
    this.rdyn += (need - u * this.rdyn) * h / b; const rl = Math.min(1.3 * mu * G / Math.max(au, 1), 3.5); this.rdyn = body > 0.95 ? u * this.kap : clamp(this.rdyn, -rl, rl)
    const kmax = Math.tan(P.steerStop) / P.L, kd = this.rdyn / Math.max(au, 1.5) * (u < 0 ? -1 : 1), kc = clamp(kd + (this.kap - kd) * body, -kmax, kmax); let turn = Math.atan(kc * P.L)
    // At speed the tyres lag behind the handlebar. There the rider knows the machine: gains from riderGains(), scheduled by
    // speed, act on the difference to the steady bend that belongs to the reference lean.
    const fast = smooth(2.6, 4, u)
    if (fast > 0) {
      const K = this.K, gi = clamp((u - V0) / DV, 0, NV - 1.001), i0 = Math.floor(gi), f = gi - i0, o = i0 * NS, tr = Math.tan(this.pr), rr = m * P.h * G * tr / (m * P.h * u + H), ty = u * rr / G
      const lin = mu * CT * Math.tan(Math.asin(clamp(ty / mu, -0.96, 0.96)) / CT), al = (lin - P.Cg * tr) / P.Ca, wr0 = b * rr - u * al, dr = al + (wr0 + a * rr) / u, kk = 1 / P.relax, V = w + this.p * hc, dgv = this.sv * Math.cos(P.caster) / Math.max(0.35, cp)
      const e0 = sp / Math.max(0.3, cp) - tr, e1 = this.p / Math.max(0.1, cp * cp) - this.ppr * (1 + tr * tr), e2 = V - wr0 - this.ppr * hc, e3 = this.r - rr, e4 = -F.dz * kk - al, e5 = -R.dz * kk - al, e6 = dg - dr, e7 = dgv
      const d0 = K[o] * e0 + K[o + 1] * e1 + K[o + 2] * e2 + K[o + 3] * e3 + K[o + 4] * e4 + K[o + 5] * e5 + K[o + 6] * e6 + K[o + 7] * e7, q = o + NS, d1 = K[q] * e0 + K[q + 1] * e1 + K[q + 2] * e2 + K[q + 3] * e3 + K[q + 4] * e4 + K[q + 5] * e5 + K[q + 6] * e6 + K[q + 7] * e7
      turn += (dr - clamp(d0 + (d1 - d0) * f, -0.5, 0.5) - turn) * fast
    }
    // turning the bar past the peak of the front tyre only makes it slide: feel for the peak and stay there
    if (u > 3) { const dir = Math.atan(wf / u), cam = P.Cg * Math.tan(clamp(this.ph + F.sc, -1.2, 1.2)), top = 2.1 * F.mu, k = smooth(3, 4.5, u); turn += (clamp(turn, dir + (-top - cam) / P.Ca, dir + (top - cam) / P.Ca) - turn) * k * help }
    const want = flying ? 0 : Math.atan(Math.tan(turn) * cp / Math.cos(P.caster))
    // Arms on the handlebar. Trail straightens the wheel, gyroscopic torque turns it into the fall.
    const road = -P.trail * (F.Fy * cp - F.N * sp) + F.I * F.w * this.p, Tr = clamp(P.Is * (ARM * ARM * (want - this.st) - 1.6 * ARM * this.sv) - 0.85 * road, -P.steerTorque, P.steerTorque)
    this.torque = Tr; this.sv += (Tr + road) / P.Is * h; this.st += this.sv * h; if (this.st > P.steerStop) { this.st = P.steerStop; if (this.sv > 0) this.sv = 0 } else if (this.st < -P.steerStop) { this.st = -P.steerStop; if (this.sv < 0) this.sv = 0 }

    // Brakes: the rider shares them by load and eases off before a wheel locks; the raw levers do what they are told.
    const Ir = R.I + this.Ie, w0 = F.I * F.w + Ir * R.w, tl = Math.abs(Math.tan(clamp(this.ph, -1.2, 1.2))) + 1.3 * Math.abs(this.ph - this.pr) + 0.12 * Math.abs(this.p), left = Math.sqrt(Math.max(0.01, 0.88 * mu * mu - tl * tl)) * G
    const full = Math.min(P.decel, help > 0 ? Math.min(left, 0.93 * G * (a + P.shift) / P.h) : 99), ab = this.brk * full * (0.5 + 0.5 * Math.min(1, au / 1.5)) * m / Math.max(N, 0.2 * m * G)
    let bf = ab * F.N * F.R, br = ab * R.N * R.R; const vd = Math.max(1.2, au)
    if (help > 0) { bf *= clamp(1 + ((F.w * F.R - uF) / vd + 0.1) / 0.06, 0.05, 1); br *= clamp(1 + ((R.w * R.R - u) / vd + 0.1) / 0.06, 0.05, 1); this.rl = this.brk > 0.05 ? clamp(this.rl + (R.N / R.ns - 0.1) * (R.N < 0.1 * R.ns ? 30 : 5) * h, 0.3, 1) : 1; bf *= this.rl }
    bf += clamp(I.brakeF, 0, 1) * P.brakeF; br += clamp(I.brakeR, 0, 1) * P.brakeR
    if (this.hold) { bf = Math.max(bf, 0.5 * m * G * F.R); br = Math.max(br, 0.5 * m * G * R.R) }
    let push = 0
    if (I.reverse || this.rev) {
      // Walking back with the bars turned scrubs the front tyre. Push a
      // little harder at full lock and on an uphill reverse, at the same pace.
      const extra = help * (0.48 * Math.abs(sd) + clamp(-G * sT, 0, 0.7))
      push = m * clamp((-BACK - u) * 3, -1.3 - extra, 2.4)
    }
    // in shallow water the wheels find no hold: the rider wades and pushes
    else if ((F.surf === WATER || R.surf === WATER) && this.thr > 0.05 && !flying) push = m * clamp((1.1 - u) * 5, 0, 3.4) * this.thr
    // a bank too steep or too soft to pedal up from standstill: get off and push, at walking pace
    else if (P.rigid && this.thr > 0.3 && !flying && u < 0.9 && Math.sin(this.th) + R.crr > 0.1) push = m * clamp((0.9 - u) * 5, 0, 2) * this.thr
    let Td = this.Td; if (help > 0 && Td > 0) { const tq = Math.tan(clamp(this.ph + R.sc, -1.2, 1.2)); Td = Math.min(Td, R.R * Math.max(R.N, 0.3 * R.ns) * (Math.sqrt(Math.max(0.01, 0.85 * R.mu * R.mu - tq * tq)) + (1 - help))); if (R.w * R.R - u > 0.12 * Math.max(au, 2)) Td *= 0.3; const light = 0.3 + 0.8 * Math.min(0.4, Math.abs(this.ph) + 0.15 * Math.abs(this.p)); if (F.N < light * F.ns) Td *= clamp((F.N / F.ns - 0.1) / (light - 0.1), 0, 1) }
    spin(F, 0, bf + F.crr * P.crr * F.N * F.R, F.I, h); spin(R, Td, br + R.crr * P.crr * R.N * R.R, Ir, h)
    const dH = (F.I * F.w + Ir * R.w - w0) / h

    // Forces in the frame of the heading. At walking pace no thrust gets a small wheel over a
    // kerb: the rider pulls it up, which takes off half of the shove back. From 3 m/s on momentum has to do it.
    const pull = 0.5 + 0.5 * smooth(1.6, 3.2, au), pullF = F.edgeS !== 9 ? pull : 1, pullR = R.edgeS !== 9 ? pull : 1
    const fx = F.Fx - F.N * F.sl * pullF, fy = F.Fy - F.N * F.sc, gx = R.Fx - R.N * R.sl * pullR, gz = R.Fy - R.N * R.sc
    const Fyf = fx * sd + fy * cd, Fx = fx * cd - fy * sd + gx + push, Fy = Fyf + gz
    const wx = this.vx - (this.world.windX ?? 0), wz = this.vz - (this.world.windZ ?? 0), kD = 0.5 * RHO * P.CdA * Math.sqrt(wx * wx + wz * wz) / m
    this.vx += ((Fx * sh + Fy * ch) / m - kD * wx) * h; this.vz += ((-Fx * ch + Fy * sh) / m - kD * wz) * h
    this.r += (a * Fyf - b * gz + hs * Fx + H * this.p * cp) / (P.Iz * cp * cp + P.Iy * sp * sp) * h
    // body weight moved sideways; with help on, a foot or knee saves what is about to fall
    // Beyond the lean where metal touches, or 14 degrees more than wanted (a kerb taken in a bend), knee and foot hold the machine up (owner's wish: falling is rare). Spring 180 1/s2, damping 14 1/s on machine and rider together: some 5 degrees further at most
    const past = Math.abs(this.ph) - Math.min(P.leanStrike, 0.24 + Math.abs(this.pr)), side = Math.sign(this.ph), save = past > 0 && this.air < 0.3 ? help * side * Itot / P.Ix * (180 * past + 14 * Math.max(0, this.p * side)) : 0
    const Mr = N * hs - Fy * hc - H * this.r * cp, err = Math.abs(this.ph - this.pr), top = P.body * (1 + 3 * help * smooth(0.12, 0.3, err)), lazy = clamp(P.body * (9 * (this.pr - this.ph) + 1.5 * (this.ppr - this.p)), -top, top), pd = (Mr + (flying ? P.Ix * (-20 * this.ph - 7 * this.p) : body * (P.Ix * pdd - Mr) + (1 - body) * lazy)) / P.Ix - save; this.p += pd * h
    this.vy += ((F.fs + R.fs) / this.ms - G + clamp(P.h * (sp * pd + cp * this.p * this.p), -12, 12)) * h
    // pitch: springs, forces at road level, wheels speeding up or slowing down; in the air the rider levels the machine
    let Mq = F.fs * (as * cT + P.h * sT) + R.fs * (-bs * cT + P.h * sT) + (Fx - push) * hc + dH
    if (flying) Mq += P.Iy * (14 * (clamp(this.vy / Math.max(au, 3), -0.35, 0.35) - this.th) - 5 * this.q); else if (help > 0 && (F.N <= 0 || R.N <= 0)) { Mq -= P.Iy * help * 5 * this.q; const over = Math.abs(this.th) - 0.4, way = Math.sign(this.th); if (over > 0) Mq -= P.Iy * help * way * (110 * over + 10 * Math.max(0, this.q * way)) } // one wheel up: the rider throws the weight back against it
    this.q += Mq / P.Iy * h
    F.vy += ((F.N + F.Fv - F.fs) / F.mu0 - G) * h; R.vy += ((R.N + R.Fv - R.fs) / R.mu0 - G) * h

    // move
    this.r = clamp(this.r, -12, 12); this.p = clamp(this.p, -12, 12); this.q = clamp(this.q, -10, 10)
    const ox = this.x, oz = this.z, oh = this.hd
    this.hd = wrap(this.hd + this.r * h); this.ph += this.p * h; this.th += this.q * h; this.ys += this.vy * h; const dE = lift1(F, h) + lift1(R, h)
    // a wheel pushed up by a hard edge presses its spring together: the forward speed pays for that
    if (dE > 0) { const v2 = this.vx * this.vx + this.vz * this.vz, k = Math.sqrt(Math.max(0, 1 - 2 * dE / (m * Math.max(v2, 1e-6)))); this.vx *= k; this.vz *= k }
    { const s = Math.sin(this.hd), c = Math.cos(this.hd), u2 = this.vx * s - this.vz * c + this.r * P.h * Math.sin(this.ph), w2 = this.vx * c + this.vz * s - this.p * P.h * Math.cos(this.ph); this.x += (u2 * s + w2 * c) * h; this.z += (-u2 * c + w2 * s) * h }
    this.collide(ox, oz, oh, true)
    if (this.mode === 0) this.judge(h, u, flying)
  }

  /** Falls, landings, kerbs, skids, water. */
  private judge(h: number, u: number, flying: boolean) {
    const P = this.P, F = this.F, R = this.R, au = Math.abs(u), sh = Math.sin(this.hd), ch = Math.cos(this.hd)
    if (flying) { this.air += h; if (this.vy < this.fallV) this.fallV = this.vy } else if (this.air > 0) {
      const v = -this.fallV, side = Math.abs(this.vx * ch + this.vz * sh); if (this.air > 0.06 && v > 0.4) this.event(EV.LAND, v, this.air, 0); this.air = 0; this.fallV = 0
      if (v > P.landCrash) return this.fall(CAUSE.LANDING, v); if (side > 7 && v > 1) return this.fall(CAUSE.LANDING, side)
    }
    for (let i = 0; i < 2; i++) {
      const W = i ? R : F
      if (W.edgeS !== 9 && W.edgeH > 0.05 && W.N > 0 && W.kerbT <= 0) {
        W.kerbT = 0.3; const f = i ? -P.b : P.L - P.b; this.facing(this.x + sh * f, this.z - ch * f, W.y, Math.abs(W.edgeS) + 0.05)
        const c = this.hd2 > 0 ? Math.max(0.25, Math.abs(this.hx * sh - this.hz * ch)) : 1, v = au * Math.min(1, Math.abs(W.edgeS) / W.R) * c; this.event(EV.KERB, v, i, W.edgeH)
        if (v > P.kerbCrash * (i ? 1.35 : 1)) return this.fall(CAUSE.KERB, v)
      }
      const k = W.N > 0.25 * W.ns && W.rho > 1 && W.slide > 0.7; if (k && W.skidT <= 0) this.event(EV.SKID, W.slide, i, W.surf); W.skidT = k ? 0.15 : W.skidT - h
    }
    const over = Math.abs(this.ph) - P.leanStrike; if (over > 0 && !flying) { if (this.scr <= 0) this.event(EV.SCRAPE, over, Math.sign(this.ph), 0); this.scr = Math.min(1, over * 8 + 0.2) } else this.scr = Math.max(0, this.scr - h * 6)
    if (Math.abs(this.ph) > P.leanCrash && !flying) return this.fall(CAUSE.LOWSIDE, au)
    if (Math.abs(this.th) > 1.05) return this.fall(CAUSE.FLIP, au)
    if (F.surf === WATER) { const ground = this.world.ground, lake = ground.waterAt?.(this.x+sh*(P.L-P.b),this.z-ch*(P.L-P.b),F.surf) ?? ground.lakeY; if (lake !== undefined && lake - F.e > 0.45 && F.y < lake - 0.4) { this.event(EV.SPLASH, au, 0, 0); return this.fall(CAUSE.WATER, au) } }
    // remember a good place to come back to
    this.safeT += h; if (this.safeT > 0.5 && this.air === 0 && Math.abs(this.ph) < 0.35 && F.surf >= 1 && F.surf <= 14 && this.clrL > 0.5 && this.clrR > 0.5 && this.hitCool <= 0) { this.safeT = 0; this.safeX = this.x; this.safeY = this.ys; this.safeZ = this.z; this.safeH = this.hd }
  }

  // --------------------------------------------------------------------------------------------------------- collisions
  /** Copy what is near into flat arrays once per step. */
  private gather(dt: number) {
    const S = this.world.solids, M = this.world.movers, v = Math.sqrt(this.vx * this.vx + this.vz * this.vz), P = this.P, y0 = Math.min(this.ys, this.F.y, this.R.y) + P.climb, y1 = this.ys + P.height, reach = P.L + 1.6 + v * dt * 1.5; this.cn = 0; this.mn = 0; this.clrL = this.clrR = 9
    const mx = this.x, mz = this.z, sh = Math.sin(this.hd), ch = Math.cos(this.hd)
    if (S) {
      const near = S.query(mx, mz, reach), d = S.data, c = this.cd
      for (let i = 0; i < near.n && this.cn < MAXC; i++) {
        const o = near.idx[i] * 10; if (d[o + 7] < y0 || d[o + 6] > y1) continue
        const ax = d[o + 1], az = d[o + 2], bx = d[o + 3] - ax, bz = d[o + 4] - az, L2 = bx * bx + bz * bz, t = L2 > 1e-9 ? clamp(((mx - ax) * bx + (mz - az) * bz) / L2, 0, 1) : 0, ex = ax + bx * t - mx, ez = az + bz * t - mz; if (Math.sqrt(ex * ex + ez * ez) - d[o + 5] > reach) continue
        const q = this.cn++ * CF; c[q] = d[o]; c[q + 1] = ax; c[q + 2] = az; c[q + 3] = d[o + 3]; c[q + 4] = d[o + 4]; c[q + 5] = d[o] === 1 ? d[o + 5] : 0; c[q + 6] = d[o + 8]
        // free width to the left and right, so the rider does not lean into a wall
        const f = ex * sh - ez * ch, s = ex * ch + ez * sh; if (f > -P.L && f < P.L + 0.8) { const k = Math.abs(s) - c[q + 5]; if (s > 0) { if (k < this.clrR) this.clrR = k } else if (k < this.clrL) this.clrL = k }
      }
    }
    if (M && M.n > 0) {
      const d = M.d, st = M.stride, age = this.world.moverAge ?? 0, out = this.md
      for (let i = 0, o = 0; i < M.n && this.mn < MAXM; i++, o += st) {
        const hl = d[o + 4], hw = d[o + 5], x = d[o] + d[o + 7] * age, z = d[o + 2] + d[o + 8] * age, ex = x - mx, ez = z - mz, q = hl + hw + reach + (Math.abs(d[o + 7]) + Math.abs(d[o + 8])) * dt; if (ex * ex + ez * ez > q * q || d[o + 1] > y1 || d[o + 1] + d[o + 6] < y0) continue
        const p = this.mn++ * MF; out[p] = x; out[p + 1] = z; out[p + 2] = Math.sin(d[o + 3]); out[p + 3] = Math.cos(d[o + 3]); out[p + 4] = hl; out[p + 5] = hw; out[p + 6] = d[o + 7]; out[p + 7] = d[o + 8]; out[p + 8] = Math.max(1, d[o + 10]); out[p + 9] = d[o + 11]; out[p + 10] = d[o + 9]
      }
    }
  }
  /** Nearest points between the axis (x0,z0)-(x1,z1) and a segment. Leaves the normal in hx, hz, the distance in hd2, the place on the axis in hs. */
  private closest(x0: number, z0: number, x1: number, z1: number, ax: number, az: number, bx: number, bz: number) {
    const dx = x1 - x0, dz = z1 - z0, ex = bx - ax, ez = bz - az, rx = x0 - ax, rz = z0 - az, A = dx * dx + dz * dz, E = ex * ex + ez * ez, f = ex * rx + ez * rz, c = dx * rx + dz * rz; let s = 0, t = 0
    if (E < 1e-10) s = A > 1e-10 ? clamp(-c / A, 0, 1) : 0
    else if (A < 1e-10) t = clamp(f / E, 0, 1)
    else { const B = dx * ex + dz * ez, den = A * E - B * B; s = den > 1e-9 * A * E ? clamp((B * f - c * E) / den, 0, 1) : 0.5; t = (B * s + f) / E; if (t < 0) { t = 0; s = clamp(-c / A, 0, 1) } else if (t > 1) { t = 1; s = clamp((B - c) / A, 0, 1) } }
    const nx = x0 + dx * s - ax - ex * t, nz = z0 + dz * s - az - ez * t, d = Math.sqrt(nx * nx + nz * nz); this.hs = s; this.hd2 = d
    if (d > 1e-7) { this.hx = nx / d; this.hz = nz / d } else { const l = Math.sqrt(E) || 1; this.hx = -ez / l; this.hz = ex / l || (E ? 0 : 1); if (this.vx * this.hx + this.vz * this.hz > 0) { this.hx = -this.hx; this.hz = -this.hz } }
  }
  /** Which way a ground step faces: away from the high side, in hx, hz. hd2 = 0 if none. */
  private facing(px: number, pz: number, y: number, r: number) {
    const low = Math.min(this.height(px, pz, y), y); let sx = 0, sz = 0
    for (let k = 0; k < 16; k++) { const a = k * PI2 / 16, c = Math.cos(a), s = Math.sin(a); if (this.height(px + c * r, pz + s * r, y) - low > 0.05) { sx -= c; sz -= s } }
    const l = Math.sqrt(sx * sx + sz * sz); this.hd2 = l > 0.3 ? 1 : 0; if (l > 0.3) { this.hx = sx / l; this.hz = sz / l }
  }
  private collide(ox: number, oz: number, oh: number, riding: boolean) {
    const P = this.P, rc = P.rc, front = P.L - P.b + P.Rf - rc, back = -(P.b + P.Rr - rc), F = this.F, R = this.R
    if (this.cn === 0 && this.mn === 0 && F.block === 9 && R.block === 9) return
    // moving boxes first, walls last: nothing may push the bike into a wall
    for (let it = 0; it < 3; it++) {
      let worst = 0
      for (let i = 0; i < this.mn; i++) {
        const o = i * MF, d = this.md, s = Math.sin(this.hd), c = Math.cos(this.hd), x0 = this.x + s * back, z0 = this.z - c * back, x1 = this.x + s * front, z1 = this.z - c * front, cx = d[o], cz = d[o + 1], sn = d[o + 2], cs = d[o + 3], hl = d[o + 4], hw = d[o + 5]
        // box frame: forward (sn, -cs), right (cs, sn)
        const mx = (x0 + x1) * 0.5 - cx, mz = (z0 + z1) * 0.5 - cz, lf = mx * sn - mz * cs, lr = mx * cs + mz * sn; let bd = 1e9, nx = 0, nz = 0, at = 0.5
        if (Math.abs(lf) < hl && Math.abs(lr) < hw) { const pf = hl - Math.abs(lf), pr = hw - Math.abs(lr); if (pf < pr) { const q = lf < 0 ? -1 : 1; nx = sn * q; nz = -cs * q; bd = -pf } else { const q = lr < 0 ? -1 : 1; nx = cs * q; nz = sn * q; bd = -pr } }
        else for (let e = 0; e < 4; e++) {
          const f0 = BF[e] * hl, r0 = BR[e] * hw, f1 = BF[(e + 1) & 3] * hl, r1 = BR[(e + 1) & 3] * hw; this.closest(x0, z0, x1, z1, cx + sn * f0 + cs * r0, cz - cs * f0 + sn * r0, cx + sn * f1 + cs * r1, cz - cs * f1 + sn * r1); if (this.hd2 >= bd) continue
          bd = this.hd2; at = this.hs; if (bd > 1e-6) { nx = this.hx; nz = this.hz } else { const q = e === 0 ? 1 : e === 2 ? -1 : 0, k = e === 1 ? -1 : e === 3 ? 1 : 0; nx = cs * q + sn * k; nz = sn * q - cs * k }
        }
        if (bd < rc) this.bounce(x0 + (x1 - x0) * at - nx * rc, z0 + (z1 - z0) * at - nz * rc, nx, nz, rc - bd, d[o + 6], d[o + 7], d[o + 8], riding, CAUSE.MOVER, d[o + 9], d[o + 10])
      }
      if (it === 0) for (let i = 0; i < 2; i++) {
        const W = i ? R : F; if (Math.abs(W.block) > W.R * 0.95) continue
        const f = i ? -P.b : P.L - P.b, px = this.x + Math.sin(this.hd) * f, pz = this.z - Math.cos(this.hd) * f; this.facing(px, pz, W.y, W.R * 0.95); if (this.hd2 === 0) { const q = W.block > 0 ? -1 : 1; this.hx = Math.sin(this.hd) * q; this.hz = -Math.cos(this.hd) * q }
        const nx = this.hx, nz = this.hz; this.bounce(px - nx * W.R, pz - nz * W.R, nx, nz, Math.min(W.R * 0.95 - Math.abs(W.block), Math.max(2.4, 1.3 * Math.sqrt(this.vx * this.vx + this.vz * this.vz) + 2 * Math.abs(this.r)) * this.hsub), 0, 0, 1e9, riding, CAUSE.WALL, -1, 99)
      }
      for (let i = 0; i < this.cn; i++) {
        const o = i * CF, d = this.cd, s = Math.sin(this.hd), c = Math.cos(this.hd), x0 = this.x + s * back, z0 = this.z - c * back, x1 = this.x + s * front, z1 = this.z - c * front
        this.closest(x0, z0, x1, z1, d[o + 1], d[o + 2], d[o + 3], d[o + 4]); const pen = rc + d[o + 5] - this.hd2; if (pen <= 0) continue
        if (pen > 0.0125 && this.inside(o, ox, oz, oh) > 0.0125) continue // it came down on this wall from above: slideOff() below
        if (pen > worst) worst = pen; const nx = this.hx, nz = this.hz, t = this.hs; this.bounce(x0 + (x1 - x0) * t - nx * rc, z0 + (z1 - z0) * t - nz * rc, nx, nz, pen, 0, 0, 1e9, riding, CAUSE.WALL, -1, d[o + 6])
      }
      if (worst < 0.002) break
    }
    // Last word: a place that crosses a wall or sits deep in one is refused, and the bike stays where it was.
    if (this.cn > 0) {
      const deep = this.depth(this.x, this.z, this.hd), jump = this.crossed(ox, oz, this.x, this.z)
      if (deep > 0.012 || jump) { const was = this.depth(ox, oz, oh); if (was > 0.0125) this.slideOff(ox, oz, oh, was, riding); else { this.x = ox; this.z = oz; this.hd = oh; this.r = 0; this.vx *= 0.6; this.vz *= 0.6; this.offD = 0 } } else { this.offD = 0; this.trap = 0 }
    }
  }
  /** The bike came down on a wall and sits astride it. It slides off at 2.4 m/s by the shortest way that leads out of all walls. */
  private slideOff(ox: number, oz: number, oh: number, was: number, riding: boolean) {
    const h = this.hsub, v = Math.sqrt(this.vx * this.vx + this.vz * this.vz); this.trap += h
    if (this.offD <= 0) {
      let best = 9; this.offX = this.offZ = 0
      for (let k = 0; k < 16; k++) {
        const a = k * PI2 / 16 + oh, dx = Math.sin(a), dz = -Math.cos(a), bias = v > 0.1 ? 0.15 * (dx * this.vx + dz * this.vz) / Math.max(v, 1) : 0
        for (let d = 0.04; d < 1.7 && d - bias < best; d += 0.04) {
          if (this.depth(ox + dx * d, oz + dz * d, oh) > 0.004) continue
          // not into a bank, and rather onto the road than over the edge
          const g = this.world.ground.at(ox + dx * d, oz + dz * d, this.ys).y, c = d - bias + (g < this.ys - 2.2 ? 1 : 0); if (g - this.ys < this.P.climb && c < best) { best = c; this.offX = dx; this.offZ = dz; this.offD = d + 0.01 }
          break
        }
      }
    }
    const k = 2.4 * h, nx = ox + this.vx * h + this.offX * k, nz = oz + this.vz * h + this.offZ * k
    // along the top it scrapes on, but not into the next wall
    if (was < this.P.rc * 0.9 && this.depth(nx, nz, oh) <= was && !this.crossed(ox, oz, nx, nz)) { this.x = nx; this.z = nz } else { this.x = ox + this.offX * k; this.z = oz + this.offZ * k }
    this.offD -= k; this.hd = oh; this.r = 0; const q = Math.max(0, 1 - 12 * h); this.vx *= q; this.vz *= q
    if (riding && this.mode === 0 && v > this.P.hitCrash) this.fall(CAUSE.WALL, v)
  }
  /** How deep a pose is in one solid. Changes hx, hz, hs, hd2 back to the present contact. */
  private inside(o: number, x: number, z: number, hd: number) {
    const P = this.P, d = this.cd, f = P.L - P.b + P.Rf - P.rc, b = -(P.b + P.Rr - P.rc), s = Math.sin(hd), c = Math.cos(hd), hx = this.hx, hz = this.hz, hs = this.hs, h2 = this.hd2
    this.closest(x + s * b, z - c * b, x + s * f, z - c * f, d[o + 1], d[o + 2], d[o + 3], d[o + 4]); const p = P.rc + d[o + 5] - this.hd2; this.hx = hx; this.hz = hz; this.hs = hs; this.hd2 = h2; return p
  }
  /** Deepest overlap of the bike with the solids near it. */
  private depth(x: number, z: number, hd: number) {
    const P = this.P, rc = P.rc, f = P.L - P.b + P.Rf - rc, b = -(P.b + P.Rr - rc), s = Math.sin(hd), c = Math.cos(hd), d = this.cd; let m = 0
    for (let i = 0; i < this.cn; i++) { const o = i * CF; this.closest(x + s * b, z - c * b, x + s * f, z - c * f, d[o + 1], d[o + 2], d[o + 3], d[o + 4]); const p = rc + d[o + 5] - this.hd2; if (p > m) m = p }
    return m
  }
  /** Does the way from one point to another cross a wall? */
  private crossed(x0: number, z0: number, x1: number, z1: number) {
    const d = this.cd, dx = x1 - x0, dz = z1 - z0; if (dx * dx + dz * dz < 1e-12) return false
    for (let i = 0; i < this.cn; i++) { const o = i * CF; if (d[o] !== 0) continue; const ax = d[o + 1] - x0, az = d[o + 2] - z0, ex = d[o + 3] - d[o + 1], ez = d[o + 4] - d[o + 2], den = dx * ez - dz * ex; if (Math.abs(den) < 1e-12) continue; const t = (ax * ez - az * ex) / den, k = (ax * dz - az * dx) / den; if (t >= 0 && t <= 1 && k >= 0 && k <= 1) return true }
    return false
  }
  /** One contact at (cx, cz) with normal n away from the obstacle, which moves at (ox, oz) and weighs M. */
  private bounce(cx: number, cz: number, nx: number, nz: number, pen: number, ox: number, oz: number, M: number, riding: boolean, cause: number, id: number, kind: number) {
    const P = this.P, m = P.mass, Iz = P.Iz * (riding ? 2.5 : 1), dx = cx - this.x, dz = cz - this.z
    this.x += nx * pen; this.z += nz * pen
    const vx = this.vx - this.r * dz - ox, vz = this.vz + this.r * dx - oz, vn = vx * nx + vz * nz; if (vn >= 0) return
    const arm = dx * nz - dz * nx, j = -(vn < -1 ? 1.12 : 1) * vn / (1 / m + 1 / M + arm * arm / Iz), tx = -nz, tz = nx, vt = vx * tx + vz * tz, armT = dx * tz - dz * tx, jt = clamp(-vt / (1 / m + 1 / M + armT * armT / Iz), -0.22 * j, 0.22 * j)
    const ix = nx * j + tx * jt, iz = nz * j + tz * jt; this.vx += ix / m; this.vz += iz / m; this.r += (dx * iz - dz * ix) / Iz
    const hit = -vn * (M > 1e8 ? 1 : M / (M + m))
    if (hit > 0.35 && this.hitCool <= 0) { this.event(EV.HIT, hit, id, kind, cx, cz, nx, nz); this.hitCool = 0.12 }
    if (!riding || this.mode !== 0) return
    if (hit > P.hitCrash) { this.fall(cause, hit); return }
    // a glancing touch: the rider steers away for a moment
    const side = nx * Math.cos(this.hd) + nz * Math.sin(this.hd); if (Math.abs(side) > 0.3) { this.wallSide = side > 0 ? -1 : 1; this.wallT = 0.35 }
  }
  /** Is there room here and for 8 m ahead, without a step too high to climb? */
  private wayOn(x: number, z: number, y: number, hd: number) {
    for (let k = 0; k <= 8; k++) { if (!this.free(x, z, y, hd)) return false; x += Math.sin(hd); z -= Math.cos(hd); const g = this.world.ground.at(x, z, y); if (Math.abs(g.y - y) > this.P.climb || g.surface === WATER) return false; y = g.y }
    return true
  }
  private free(x: number, z: number, y: number, hd: number) {
    const S = this.world.solids; if (!S) return true; const P = this.P, near = S.query(x, z, 3), d = S.data, s = Math.sin(hd), c = Math.cos(hd), f = P.L - P.b + P.Rf - P.rc, b = -(P.b + P.Rr - P.rc)
    for (let i = 0; i < near.n; i++) { const o = near.idx[i] * 10; if (d[o + 7] < y + P.climb || d[o + 6] > y + P.height) continue; this.closest(x + s * b, z - c * b, x + s * f, z - c * f, d[o + 1], d[o + 2], d[o + 3], d[o + 4]); if (this.hd2 < P.rc + 0.12 + (d[o] === 1 ? d[o + 5] : 0)) return false }
    return true
  }

  // -------------------------------------------------------------------------------------------------------------- crash
  /** A shock wave from outside takes machine and rider: m/s east and south. */
  throw(vx: number, vz: number) { if (this.mode !== 0) return; this.vx += vx * .5; this.vz += vz * .5; this.lastVx = this.vx + vx * .5; this.lastVz = this.vz + vz * .5; this.fall(CAUSE.MOVER, Math.hypot(vx, vz)) }
  private fall(cause: number, v: number) {
    if (this.mode !== 0) return; const P = this.P, s = Math.sin(this.hd), c = Math.cos(this.hd), hs = P.h * Math.sin(this.ph)
    this.mode = 1; this.ct = 0; this.stuckT = 0; this.cause = cause; this.fallSide = Math.abs(this.ph) > 0.03 ? Math.sign(this.ph) : this.r > 0 ? -1 : 1; this.air = this.fallV = 0
    // the rider keeps most of the speed from before the hit; into a wall the body meets it as well
    const k = cause === CAUSE.WALL ? 0.35 : cause === CAUSE.LOWSIDE ? 0.95 : 0.8
    this.rx = this.x + c * hs; this.rz = this.z + s * hs; this.ry = this.ys + P.h * Math.cos(this.ph) + 0.1; this.rvx = this.vx + (this.lastVx - this.vx) * k; this.rvz = this.vz + (this.lastVz - this.vz) * k
    this.rvy = cause === CAUSE.LOWSIDE ? 0.3 : clamp(v * 0.28, 0.6, 3.2); this.rs = 0; this.rr = clamp(v * 0.9, 1.5, 7); this.rGround = false
    this.F.dx = this.F.dz = this.R.dx = this.R.dz = 0; this.event(EV.CRASH, v, cause, 0)
  }
  /** The machine slides on its side, the rider tumbles; both keep colliding. */
  private tumble(h: number) {
    const P = this.P, F = this.F, R = this.R, g = this.world.ground; this.ct += h; F.block = R.block = 9
    const hit = g.at(this.x, this.z, this.ys + 0.15), nX = hit.nx / (hit.ny || 1), nZ = hit.nz / (hit.ny || 1), mu = 0.52 * (1 - 0.35 * clamp(this.world.wet, 0, 1)) + 0.5 * S_ROLL[hit.surface]; let gy = hit.y; if (gy - this.ys > 0.5) gy = this.ys
    this.vy -= G * h
    // what slides follows the ground, downhill too: compare with the climb rate of the slope, not with zero, or it would hop along without friction
    let run = -(nX * this.vx + nZ * this.vz)
    if (this.ys <= gy + 0.02 && this.vy < run + 0.3) {
      // friction follows what the ground pushes back: the weight while sliding, much more in a landing
      const was = this.vy; if (was < run) { const d = was - run; this.vy = d < -1.2 ? run - 0.25 * d : run } if (this.ys > gy) this.ys += (gy - this.ys) * 8 * h
      const pull = G * h / (1 + nX * nX + nZ * nZ); this.vx += nX * pull; this.vz += nZ * pull
      const v = Math.sqrt(this.vx * this.vx + this.vz * this.vz), d = mu * (this.vy - was); if (v <= d) this.vx = this.vz = 0; else { this.vx -= this.vx / v * d; this.vz -= this.vz / v * d } this.r *= 1 - Math.min(1, (v < 0.3 ? 11 : 2.2) * h)
    }
    // lie down
    const lie = this.fallSide * 1.36; this.p += this.fallSide * Math.max(0.35, Math.abs(Math.sin(this.ph))) * G / (P.h * 1.25) * h; this.ph += this.p * h; if (this.ph * this.fallSide > 1.36) { this.ph = lie; this.p *= -0.22; if (Math.abs(this.p) < 0.3) this.p = 0 }
    this.q += (-30 * this.th - 7 * this.q) * h; this.th += this.q * h; this.sv += ((this.fallSide * 0.5 - this.st) * 60 - 9 * this.sv) * h; this.st += this.sv * h
    F.w *= 1 - 0.9 * h; R.w *= 1 - 1.4 * h; F.spin = (F.spin + F.w * h) % PI2; R.spin = (R.spin + R.w * h) % PI2; this.rpm += ((P.drive.type === 'pedal' ? 0 : P.drive.idle) - this.rpm) * h * 3; this.rpmS = this.rpm; this.cad *= 1 - 3 * h
    const ox = this.x, oz = this.z, oh = this.hd; this.hd = wrap(this.hd + this.r * h); this.x += this.vx * h; this.z += this.vz * h; this.ys += this.vy * h; if (this.ys < gy) this.ys = gy
    // a bank too high to climb stops the slide
    if (g.at(this.x, this.z, this.ys + 0.15).y - this.ys > P.climb + 0.1) { this.x = ox; this.z = oz; this.vx *= -0.2; this.vz *= -0.2 }
    F.y = R.y = F.e = R.e = this.ys; this.collide(ox, oz, oh, false)
    // rider
    const rb = 0.24, bx = this.rx, bz = this.rz; this.rvy -= G * h; this.rx += this.rvx * h; this.rz += this.rvz * h; this.ry += this.rvy * h; this.rs += this.rr * h
    const under = g.at(this.rx, this.rz, this.ry - rb), ry = under.y, rX = under.nx / (under.ny || 1), rZ = under.nz / (under.ny || 1); run = -(rX * this.rvx + rZ * this.rvz)
    if (ry - (this.ry - rb) > 0.6) { this.rx = bx; this.rz = bz; this.rvx *= -0.2; this.rvz *= -0.2 } else if (this.ry - rb < ry + 0.02 && this.rvy < run + 0.3) {
      this.ry = this.ry - rb < ry ? ry + rb : this.ry + (ry + rb - this.ry) * 8 * h; if (!this.rGround) { this.rGround = true; this.event(EV.LAND, Math.max(0, run - this.rvy), 0, 1, this.rx, this.rz) } const was = this.rvy; if (was < run) { const d = was - run; this.rvy = d < -1 ? run - 0.28 * d : run }
      const pull = G * h / (1 + rX * rX + rZ * rZ); this.rvx += rX * pull; this.rvz += rZ * pull
      const v = Math.sqrt(this.rvx * this.rvx + this.rvz * this.rvz), d = 0.68 * (this.rvy - was); if (v <= d) this.rvx = this.rvz = 0; else { this.rvx -= this.rvx / v * d; this.rvz -= this.rvz / v * d }
      this.rr += (clamp(v / 0.45, 0, 9) - this.rr) * h * 9; if (v < 0.4) { this.rs += (Math.round(this.rs / Math.PI) * Math.PI - this.rs) * Math.min(1, h * 6); this.rr *= 1 - Math.min(1, h * 9) }
    }
    for (let i = 0; i < this.cn; i++) { const o = i * CF, d = this.cd; this.closest(this.rx, this.rz, this.rx, this.rz, d[o + 1], d[o + 2], d[o + 3], d[o + 4]); const p = 0.28 + d[o + 5] - this.hd2; if (p > 0) { this.rx += this.hx * p; this.rz += this.hz * p; const v = this.rvx * this.hx + this.rvz * this.hz; if (v < 0) { this.rvx -= 1.2 * v * this.hx; this.rvz -= 1.2 * v * this.hz } } }
    if (this.crossed(bx, bz, this.rx, this.rz)) { this.rx = bx; this.rz = bz; this.rvx = this.rvz = 0 }
  }
  private afterCrash(dt: number) {
    const v = Math.abs(this.vx) + Math.abs(this.vz) + Math.abs(this.vy), rv = Math.abs(this.rvx) + Math.abs(this.rvz); this.stuckT = v < 0.5 && rv < 0.6 ? this.stuckT + dt : 0
    if ((this.stuckT > 0.7 && this.ct > 1.9) || this.ct > 6 || (this.cause === CAUSE.WATER && this.ct > 1.6)) this.recover()
  }
  /** Back on the bike: on the nearest road, on the left, facing the way it was going. Also the "get me out of here" button. */
  recover() {
    const W = this.world, h0 = this.hd; let x = this.safeX, z = this.safeZ, hd = this.safeH, y = this.safeY + 0.1; const near = W.roads?.nearest(this.x, this.z, 80, this.ys, NOT_FOOT)
    let ok = false
    if (near) {
      // the nearest road, then places up and down that road, until there is one with a free way on
      const e = W.roads!.edges[near.edge], turn = !e.oneway && Math.cos(near.heading - h0) < 0 ? Math.PI : 0, side = -Math.max(0, Math.min(e.w / 4, e.w / 2 - 0.8)), nX = near.x, nZ = near.z, nY = near.y, dx = Math.sin(near.heading), dz = -Math.cos(near.heading), id = near.edge; let found = false
      for (let k = 0; k < 13 && !found; k++) {
        const d = (k + 1 >> 1) * (k & 1 ? -6 : 6), q = k === 0 ? near : W.roads!.nearest(nX + dx * d, nZ + dz * d, 12, nY, NOT_FOOT); if (!q || (k > 0 && q.edge === id && Math.hypot(q.x - nX, q.z - nZ) < 1)) continue
        const h = q.heading + turn, nx = q.x + Math.cos(h) * side, nz = q.z + Math.sin(h) * side, ny = W.ground.at(nx, nz, q.y + 0.3).y; if (Math.abs(ny - q.y) >= 1.5) continue
        if (k === 0) { x = nx; z = nz; hd = h; y = q.y + 0.3 } if (this.wayOn(nx, nz, ny, h)) { x = nx; z = nz; hd = h; y = ny + 0.1; found = true }
      }
      ok = found
    }
    // no road that is free: where it last rode well, turned until there is a way on, so not back into the lake
    for (let k = 0; k < 8 && !ok; k++) { const h = this.safeH + (k + 1 >> 1) * (k & 1 ? 1 : -1) * Math.PI / 4; if (this.wayOn(this.safeX, this.safeZ, this.safeY, h)) { x = this.safeX; z = this.safeZ; hd = h; y = this.safeY + 0.1; ok = true } }
    const n = this.out.eventCount, tired = this.wBal; this.reset(W, x, z, hd, y); this.wBal = tired; this.out.eventCount = n; this.event(EV.RECOVER, 0, 0, 0)
  }

  // ------------------------------------------------------------------------------------------------------------- output
  private event(type: number, v: number, a: number, b: number, x = this.x, z = this.z, nx = 0, nz = 0) {
    const o = this.out; if (o.eventCount >= o.events.length) return; const e = o.events[o.eventCount++]; e.type = type; e.v = v; e.a = a; e.b = b; e.x = x; e.y = this.ys; e.z = z; e.nx = nx; e.nz = nz
  }
  private emit() {
    const o = this.out, P = this.P, F = this.F, R = this.R, sh = Math.sin(this.hd), ch = Math.cos(this.hd), up = this.mode === 0; this.lastVx = this.vx; this.lastVz = this.vz
    const frameY = P.rigid ? R.y + (F.y - R.y) * P.b / P.L : this.ys, frameP = P.rigid && up ? Math.atan2(F.y - R.y, P.L) : this.th, mid = P.L / 2 - P.b
    o.mode = this.mode; o.x = this.x + sh * mid; o.z = this.z - ch * mid; o.y = frameY + Math.tan(clamp(frameP, -1.2, 1.2)) * mid + P.crown * (1 - Math.cos(this.ph)); o.heading = this.hd; o.pitch = frameP; o.roll = this.ph; quat(this.hd, frameP, this.ph, o)
    o.speed = this.vx * sh - this.vz * ch + this.r * P.h * Math.sin(this.ph); o.vx = this.vx; o.vy = this.vy; o.vz = this.vz; o.yawRate = this.r; o.rollRate = this.p; o.steer = this.st; o.steerTorque = this.torque; o.spinF = F.spin; o.spinR = R.spin
    // in a bend the springs carry more than the weight
    const turn = up ? 1 / Math.max(0.5, Math.cos(this.ph)) - 1 : 0; o.suspF = P.rigid ? 0 : F.trav + turn * F.fs0 / F.k; o.suspR = P.rigid ? 0 : R.trav + turn * R.fs0 / R.k; o.bob = P.rigid ? this.ys - frameY - turn * 0.03 : 0; o.riderPitch = P.rigid ? this.th - frameP : 0
    o.wheelFy = F.y + F.R; o.wheelRy = R.y + R.R; o.groundF = F.N > 0; o.groundR = R.N > 0; o.air = this.air; o.slipF = F.rho; o.slipR = R.rho
    o.skidF = up && F.N > 0 ? clamp((F.rho - 0.9) * 1.2, 0, 1) * clamp(F.slide / 3, 0, 1) : 0; o.skidR = up && R.N > 0 ? clamp((R.rho - 0.9) * 1.2, 0, 1) * clamp(R.slide / 3, 0, 1) : 0
    o.loadF = F.N; o.loadR = R.N; o.surfF = F.surf; o.surfR = R.surf; o.deck = R.deck; o.rpm = this.rpmS; o.gear = this.gear + 1; o.cadence = this.cad; o.crank = this.crank; o.pedalling = this.pedal; o.power = this.power; o.stamina = P.drive.type === 'pedal' ? this.wBal / P.drive.wPrime : 1; o.throttle = this.thr; o.brake = Math.max(this.brk, this.input.brakeF, this.input.brakeR)
    o.gLong = (this.axw * sh - this.ayw * ch) / G; o.gLat = (this.axw * ch + this.ayw * sh) / G; o.gVert = up ? o.gVert + ((F.fs + R.fs) / (this.ms * G) - o.gVert) * 0.4 : 1
    o.foot = this.foot; o.footBlend = this.footB; o.scrape = up ? this.scr : 0; const wx = this.vx - (this.world.windX ?? 0), wz = this.vz - (this.world.windZ ?? 0); o.airSpeed = Math.sqrt(wx * wx + wz * wz); o.steerWish = this.wish; o.leanWish = this.pr
    o.riderOff = !up; o.riderX = this.rx; o.riderY = this.ry; o.riderZ = this.rz; o.riderSpin = this.rs; o.crashTime = this.ct; o.cause = this.cause
    const c = this.cur, p = this.prev; c[0] = o.x; c[1] = o.y; c[2] = o.z; c[3] = o.heading; c[4] = o.pitch; c[5] = o.roll; c[6] = o.steer; c[9] = o.suspF; c[10] = o.suspR; c[11] = o.wheelFy; c[12] = o.wheelRy; c[14] = o.bob
    // angles that wrap: keep them continuous for pose()
    c[7] = p[7] + wrap((F.spin - p[7]) % PI2); c[8] = p[8] + wrap((R.spin - p[8]) % PI2); c[13] = p[13] + wrap((this.crank - p[13]) % PI2)
  }
}
/** Wheel spin: drive and tyre torque, then friction torque that can stop the wheel but not turn it back. */
function spin(W: Wheel, Td: number, Tb: number, I: number, h: number) { const s = W.w + (Td - W.T * W.R) / I * h, d = Tb / I * h; W.w = Math.abs(s) <= d ? 0 : s - Math.sign(s) * d }
/** Wheel height and turn; a tyre can be squashed 5 cm, then the rim is on the ground. */
/** Moves a wheel. The tyre never squashes past 5 cm; returns the work that keeping it there took, J. */
function lift1(W: Wheel, h: number) {
  W.y += W.vy * h; W.spin = (W.spin + W.w * h) % PI2; const d = W.e - 0.05 - W.y
  if (W.N <= 0 || d <= 0) return 0
  W.y += d; if (W.vy < 0) W.vy = 0; return Math.max(0, W.fs + W.mu0 * G) * d
}
const flying0 = (F: Wheel, R: Wheel) => F.N <= 0 && R.N <= 0
const NOT_FOOT = (e: { cls: string }) => e.cls !== 'foot'
/** Heading, then pitch, then roll: the same as three.js Euler order YXZ with (pitch, -heading, -roll). */
export function quat(heading: number, pitch: number, roll: number, o: { qx: number; qy: number; qz: number; qw: number }) {
  const c1 = Math.cos(pitch / 2), s1 = Math.sin(pitch / 2), c2 = Math.cos(-heading / 2), s2 = Math.sin(-heading / 2), c3 = Math.cos(-roll / 2), s3 = Math.sin(-roll / 2)
  o.qx = s1 * c2 * c3 + c1 * s2 * s3; o.qy = c1 * s2 * c3 - s1 * c2 * s3; o.qz = c1 * c2 * s3 - s1 * s2 * c3; o.qw = c1 * c2 * c3 + s1 * s2 * s3
}
