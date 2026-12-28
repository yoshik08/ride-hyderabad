// People who are hit go limp: sixteen points held together by sticks (Verlet), started from the very pose and speed they had, knocked where the
// blow landed. Nothing pulls them anywhere: kerbs, walls, posts and cars stop them. Then they lie as they came down and get up from there
// (bike/getup.ts). Pure numbers, no three.js: tested in node. No blood, and never a child: sim.ts asks before it calls.
// The points are those of bike/ragdoll.ts plus a waist, so that the back folds; there a thrown rider follows a body that physics.ts moves.
// guess: strength of a blow, of muscles and friction are what looks right, not measurements. Shares of body mass follow the usual anatomical tables, rounded.
import { ARM, B, LEG, NB, PARENT, Rig } from '../bike/rig.ts'
import { GetUp, type Lie } from '../bike/getup.ts'
import type { GroundLike } from '../bike/physics.ts'
import { hypot2, hypot3 } from '../core/hypot.ts'
export const DOLLS = 8
/** Where a blow lands (world), which way it goes (length 1), and how hard: 1 = a full swing of a bat. */
export interface Blow { x: number; y: number; z: number; dx: number; dy: number; dz: number; power: number }
export interface Bones { row0: number; rest: ArrayLike<number> }
/** What stands around: ground, thin walls and posts (rows of 10, core/solids), vehicles (core/movers, kind 0). */
export interface Around { ground: GroundLike; solids?: { query(x: number, z: number, r: number): { n: number; idx: ArrayLike<number> }; readonly data: ArrayLike<number> }; movers?: { d: ArrayLike<number>; stride: number; n: number } }

const N = 16, HIP = 0, WAIST = 1, NECK = 2, HEAD = 3, SH = 4, EL = 6, HA = 8, TH = 10, KN = 12, FT = 14
const JOINT = [B.hips, B.spine2, B.neck, B.head, B.uparm, B.uparm + ARM, B.fore, B.fore + ARM, B.hand, B.hand + ARM, B.thigh, B.thigh + LEG, B.shin, B.shin + LEG, B.foot, B.foot + LEG]
const RAD = [.12, .115, .10, .105, .07, .07, .045, .045, .045, .045, .10, .10, .06, .06, .055, .055]
/** share of the body's mass; the trunk hangs on several points */ const MASS = [.14, .19, .12, .08, .05, .05, .03, .03, .022, .022, .10, .10, .065, .065, .034, .034], INV = MASS.map(m => .06 / m)
const STICK: readonly (readonly [number, number])[] = [[HIP, WAIST], [WAIST, NECK], [NECK, HEAD], [NECK, SH], [NECK, SH + 1], [SH, SH + 1], [WAIST, SH], [WAIST, SH + 1], [HIP, TH], [HIP, TH + 1], [TH, TH + 1], [WAIST, TH], [WAIST, TH + 1], [SH, EL], [SH + 1, EL + 1], [EL, HA], [EL + 1, HA + 1], [TH, KN], [TH + 1, KN + 1], [KN, FT], [KN + 1, FT + 1]]
/** least distances, m for a body of 1.74 m: joints that do not fold flat, limbs that do not lie in each other */
const APART: readonly (readonly [number, number, number])[] = [[HIP, NECK, .47], [WAIST, HEAD, .44], [HEAD, SH, .215], [HEAD, SH + 1, .215], [SH, HA, .20], [SH + 1, HA + 1, .20], [TH, FT, .34], [TH + 1, FT + 1, .34], [WAIST, KN, .34], [WAIST, KN + 1, .34], [KN, KN + 1, .13], [FT, FT + 1, .11], [KN, FT + 1, .11], [KN + 1, FT, .11], [HEAD, HA, .16], [HEAD, HA + 1, .16], [WAIST, HA, .17], [WAIST, HA + 1, .17], [HIP, HA, .16], [HIP, HA + 1, .16], [WAIST, EL, .16], [WAIST, EL + 1, .16]]
/** what muscles hold for a moment: these distances stay as they were at the blow, less and less */
const TONE: readonly (readonly [number, number])[] = [[HIP, NECK], [TH, FT], [TH + 1, FT + 1], [WAIST, KN], [WAIST, KN + 1], [SH, HA], [SH + 1, HA + 1], [WAIST, EL], [WAIST, EL + 1], [WAIST, HEAD], [KN, KN + 1], [FT, FT + 1]]
const DT = 1 / 120, HELD = .6, ITER = 10
const clamp = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v, ease = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t) }
const LIMP = 1, UP = 2, OUT = 3
/** a car seen from the side: how high its body is, as a share of its height, from nose (-1) to tail (1) */ const TOP = [.60, .64, .70, .98, 1, 1, .92, .72]

const halves = (v: number) => { const s = v & 0x8000 ? -1 : 1, e = v >> 10 & 31, m = v & 1023; return s * (e ? 2 ** (e - 15) * (1 + m / 1024) : m * 2 ** -24) }
const sum = new Float64Array(8)
/** One bone of the animation texture between two clips: rotation and dual part, blended as the shader does it. */
function bone(anim: Uint16Array, b: number, rows: readonly (readonly [number, number])[], out: Float64Array) {
  out.fill(0, 0, 8); let rx = 0, ry = 0, rz = 0, rw = 0, first = true
  for (const [row, w] of rows) { if (w <= 0) continue; const o = row * 256 + b * 8; for (let k = 0; k < 8; k++) sum[k] = halves(anim[o + k]); if (first) { rx = sum[0]; ry = sum[1]; rz = sum[2]; rw = sum[3]; first = false } const s = rx * sum[0] + ry * sum[1] + rz * sum[2] + rw * sum[3] < 0 ? -w : w; for (let k = 0; k < 8; k++) out[k] += sum[k] * s }
  const l = 1 / (Math.hypot(out[0], out[1], out[2], out[3]) || 1); for (let k = 0; k < 8; k++) out[k] *= l
}
const V = new Float64Array(4)
/** V = a * b */
function mul(ax: number, ay: number, az: number, aw: number, bx: number, by: number, bz: number, bw: number) { V[0] = aw * bx + ax * bw + ay * bz - az * by; V[1] = aw * by - ax * bz + ay * bw + az * bx; V[2] = aw * bz + ax * by - ay * bx + az * bw; V[3] = aw * bw - ax * bx - ay * by - az * bz }

/** One body. World coordinates; `rig` holds its pose in a frame with the world's axes that stands at (bx, by, bz). */
class Doll {
  stage = 0; who = -1; serial = -1; /** seconds since the blow; since it lies still */ t = 0; lain = 0; rest = 1.5; asleep = false; /** the order in which they were hit */ no = 0
  /** what the person's own numbers become: ground under the hips, heading */ x = 0; y = 0; z = 0; h = 0; size = 1; /** in a saree, lungi or abaya: the cloth keeps the legs together */ wrapped = false; /** how far the pose of the clip has taken over again */ out = 0
  readonly p = new Float64Array(N * 3); private q = new Float64Array(N * 3); private o = new Float64Array(N * 3); private len = new Float64Array(STICK.length); private held = new Float64Array(TONE.length)
  private hit = new Float64Array(N); private floor = new Float64Array(N); /** last place of each point that was not inside a kerb */ private free = new Float64Array(N * 2); private car = new Uint8Array(N); private late = 0; private k = 1; private toes = [.5, .5]
  private rig = new Rig(); private big = new Rig(); private f = 1; private rest0: ArrayLike<number> = this.rig.R; private up = new GetUp(); private prone = false; private was: Lie = { x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0 }
  /** how the pose of the first moment differs from what the points say: hands, feet, clothes. Fades. */ private C = new Float64Array(NB * 4); private d0 = [0, 0, 0]
  private boxes = new Float64Array(6 * 9); private nb = 0; private inside: number[] = []; private walls: number[] = []; private level = NaN
  private g: GroundLike = { at: (x, z, y) => { const h = this.W.ground.at(this.x0 + x / this.f, this.z0 + z / this.f, this.y0 + (y ?? 0) / this.f); this.flat.y = ((this.level === this.level ? this.level : h.y) - this.y0) * this.f; return this.flat as never } }; private flat = { y: 0 }; private x0 = 0; private y0 = 0; private z0 = 0
  private W: Around
  constructor(w: Around) { this.W = w }
  private ground(x: number, z: number, y: number) { return this.level === this.level ? this.level : this.W.ground.at(x, z, y).y }

  /** Takes a person's pose as it is drawn now. rows: rows of the texture with their weights; seat: pitch and roll of whoever sits. */
  begin(anim: Uint16Array, sk: Bones, size: number, rows: readonly (readonly [number, number])[], yaw: number, x: number, y: number, z: number, h: number, seat?: { pitch: number; roll: number }, floor = NaN) {
    const R = new Float64Array(NB * 3), U = new Float64Array(NB * 3), hip = sk.rest[1] * size; this.rest0 = sk.rest; this.size = size; this.f = .95 / hip; this.k = hip / .95; this.level = floor
    for (let i = 0; i < NB * 3; i++) { R[i] = sk.rest[i] * size; U[i] = R[i] * this.f } const g = this.rig = new Rig(R); this.big = new Rig(U); const P = g.P, Q = g.Q
    for (let b = 0; b < NB; b++) {
      bone(anim, b, rows, D); const [a, c, d, w, e, f, i, j] = D, o = b * 3; Q[b * 4] = a; Q[b * 4 + 1] = c; Q[b * 4 + 2] = d; Q[b * 4 + 3] = w
      const X = R[o], Y = R[o + 1], Z = R[o + 2], tx = 2 * (c * Z - d * Y), ty = 2 * (d * X - a * Z), tz = 2 * (a * Y - c * X)
      P[o] = X + w * tx + c * tz - d * ty + 2 * size * (e * w - a * j + c * i - d * f); P[o + 1] = Y + w * ty + d * tx - a * tz + 2 * size * (f * w - c * j + d * e - a * i); P[o + 2] = Z + w * tz + a * ty - c * tx + 2 * size * (i * w - d * j + a * f - c * e)
    }
    if (yaw) for (const [b, k] of [[5, 1], [4, .45]]) { const u = -yaw * k / 2, s = Math.sin(u), c = Math.cos(u), i = b * 4; mul(0, s, 0, c, Q[i], Q[i + 1], Q[i + 2], Q[i + 3]); Q.set(V, i) }
    if (seat && (seat.pitch || seat.roll)) { g.into(0, 0, 0, 0, 0, Math.sin(seat.roll / 2), Math.cos(seat.roll / 2)); g.into(0, 0, 0, -Math.sin(seat.pitch / 2), 0, 0, Math.cos(seat.pitch / 2)) }
    g.into(0, 0, 0, 0, Math.sin(h / 2), 0, Math.cos(h / 2)); this.seed(x, y, z, h)
  }
  /** From `rig`, which stands at (x, y, z): points, distances, and what the points leave out. */
  private seed(x: number, y: number, z: number, h: number) {
    const g = this.rig, P = g.P, p = this.p, R = g.R
    for (let i = 0; i < N; i++) { const o = JOINT[i] * 3; p[i * 3] = P[o] + x; p[i * 3 + 1] = P[o + 1] + y; p[i * 3 + 2] = P[o + 2] + z } this.crown(g, P, D); for (let c = 0; c < 3; c++) p[HEAD * 3 + c] = D[c] + (c === 0 ? x : c === 1 ? y : z)
    const at = (i: number, c: number) => R[JOINT[i] * 3 + c] + (i === HEAD ? c === 1 ? .085 * this.k : c === 2 ? -.015 * this.k : 0 : 0); STICK.forEach(([a, b], i) => { this.len[i] = hypot3(at(a, 0) - at(b, 0), at(a, 1) - at(b, 1), at(a, 2) - at(b, 2)) })
    this.q.set(p); this.floor.fill(-1e9); for (let n = 0; n < 12; n++) this.hold(0); TONE.forEach(([a, b], i) => { this.held[i] = this.dist(a, b) }); this.q.set(p); this.o.set(p)
    // the pose the points give, and the difference to the real one
    const real = g.Q.slice(), rp = P.slice(); this.x = x; this.y = y; this.z = z; this.h = h; this.toes[0] = this.toes[1] = 0; this.points(1); const Q = g.Q
    for (let b = 0; b < NB; b++) { const i = b * 4; mul(-Q[i], -Q[i + 1], -Q[i + 2], Q[i + 3], real[i], real[i + 1], real[i + 2], real[i + 3]); const s = V[3] < 0 ? -1 : 1; for (let k = 0; k < 4; k++) this.C[i + k] = V[k] * s } for (let c = 0; c < 3; c++) this.d0[c] = rp[c] - P[c]
    this.stage = LIMP; this.t = this.lain = this.late = this.out = 0; this.asleep = false; this.car.fill(0); this.near(true); for (let i = 0; i < N; i++) { this.free[i * 2] = p[i * 3]; this.free[i * 2 + 1] = p[i * 3 + 2]; this.floor[i] = this.ground(p[i * 3], p[i * 3 + 2], Math.max(p[1], p[i * 3 + 1]) + .4) + RAD[i] * this.k } P.set(rp); Q.set(real)
  }
  /** middle of the head: a little above its joint */
  private crown(g: Rig, P: Float64Array, to: Float64Array) { const o = B.head * 3, i = B.head * 4, q = g.Q, y = .085 * this.k, z = -.015 * this.k, a = q[i], b = q[i + 1], c = q[i + 2], w = q[i + 3], tx = 2 * (b * z - c * y), ty = 2 * -a * z, tz = 2 * a * y; to[0] = P[o] + w * tx + b * tz - c * ty; to[1] = P[o + 1] + y + w * ty + c * tx - a * tz; to[2] = P[o + 2] + z + w * tz + a * ty - b * tx }
  speed(vx: number, vy: number, vz: number) { const q = this.q, p = this.p; for (let k = 0; k < N * 3; k += 3) { q[k] = p[k] - vx * DT; q[k + 1] = p[k + 1] - vy * DT; q[k + 2] = p[k + 2] - vz * DT } }
  /** Most of it goes into what is near the place, the rest of the body gets a little; feet stay behind. */
  blow(b: Blow) {
    if (this.stage !== LIMP) this.again(); const p = this.p, q = this.q, down = this.lain > 0 || this.asleep
    for (let i = 0; i < N; i++) { const k = i * 3, d = hypot3(p[k] - b.x, p[k + 1] - b.y, p[k + 2] - b.z) / (.27 * this.k), foot = down ? 1 : i >= FT ? .1 : i >= KN ? .45 : 1, v = b.power * (1.5 * foot + 4.4 * Math.exp(-d * d)) * (down ? .55 : 1); q[k] -= b.dx * v * DT; q[k + 1] -= (b.dy * v + (down ? .5 : .06) * b.power * foot) * DT; q[k + 2] -= b.dz * v * DT }
    this.asleep = false; this.lain = 0
  }
  /** Hit while getting up: limp again from there. */
  private again() { const g = this.rig, u = this.big, f = this.f; for (let i = 0; i < NB * 3; i++) g.P[i] = u.P[i] / f; g.Q.set(u.Q); g.into(0, 0, 0, 0, Math.sin(this.h / 2), 0, Math.cos(this.h / 2)); this.seed(this.x, this.y, this.z, this.h) }

  // ---- what is around, once a frame
  private near(first = false) {
    const W = this.W, p = this.p, cx = p[0], cy = p[1], cz = p[2], b = this.boxes; this.walls.length = 0; this.nb = 0; if (first) this.inside.length = 0
    if (W.solids) { const q = W.solids.query(cx, cz, 2.2), d = W.solids.data; for (let n = 0; n < q.n; n++) { const o = q.idx[n] * 10; if (d[o + 6] < cy + 1.5 && d[o + 7] > cy - 1.6) this.walls.push(o) } }
    if (W.movers) { const d = W.movers.d, F = W.movers.stride; for (let i = 0, o = 0; i < W.movers.n && this.nb < 6; i++, o += F) { if (d[o + 9] !== 0 || Math.abs(d[o + 1] - cy) > 3) continue; const x = d[o] - cx, z = d[o + 2] - cz, r = d[o + 4] + 1.6; if (x * x + z * z > r * r) continue; const e = this.nb++ * 9; for (let k = 0; k < 6; k++) b[e + k] = d[o + k]; b[e + 6] = d[o + 6]; b[e + 7] = d[o + 11]; b[e + 8] = 0
      let n = 0; for (let j = 0; j < N; j++) if (this.box(e, j, 0, false)) n++; const at = this.inside.indexOf(b[e + 7]); if (first && n && at < 0) this.inside.push(b[e + 7]); else if (!first && !n && at >= 0) this.inside.splice(at, 1); b[e + 8] = this.inside.includes(b[e + 7]) ? 1 : 0 } }
  }
  /** Point j against a vehicle: out by the shortest way, at most `most` metres. Its roof line is that of a car if it is one. */
  private box(e: number, j: number, most: number, act = true) {
    const b = this.boxes, p = this.p, k = j * 3, s = Math.sin(b[e + 3]), c = -Math.cos(b[e + 3]), dx = p[k] - b[e], dz = p[k + 2] - b[e + 2], a = dx * s + dz * c, l = -dx * c + dz * s, r = RAD[j] * this.k, hl = b[e + 4], hw = b[e + 5], H = b[e + 6], pa = hl + r - Math.abs(a), pl = hw + r - Math.abs(l); if (pa <= 0 || pl <= 0) return false
    const two = hw < .5, van = H > 2.05 || hl < 1.6, u = clamp((1 - a / hl) * 4 - .5, 0, 7), i = Math.min(6, Math.floor(u)), top = b[e + 1] + H * (two ? .72 : van ? 1 : TOP[i] + (TOP[i + 1] - TOP[i]) * (u - i)), pt = top + r - p[k + 1]; if (pt <= 0 || p[k + 1] < b[e + 1] - .1) return false; if (!act) return true
    if (pt < pa && pt < pl && pt < .4) { p[k + 1] += Math.min(pt, most); this.hit[j] += Math.min(pt, most); this.car[j] = l < 0 ? 1 : 2; return true }
    if (pl <= pa) { const m = Math.min(pl, most) * (l < 0 ? -1 : 1); p[k] += -c * m; p[k + 2] += s * m } else { const m = Math.min(pa, most) * (a < 0 ? -1 : 1); p[k] += s * m; p[k + 2] += c * m } return true
  }
  private wall(o: number, j: number) {
    const d = this.W.solids!.data, p = this.p, k = j * 3, r = RAD[j] * this.k, y = p[k + 1]; if (y < d[o + 6] - .05 || y > d[o + 7]) return
    if (d[o] === 1) { const x = p[k] - d[o + 1], z = p[k + 2] - d[o + 2], l = hypot2(x, z) || 1e-6, m = d[o + 5] + r - l; if (m > 0) { p[k] += x / l * m; p[k + 2] += z / l * m } return }
    const ax = d[o + 1], az = d[o + 2], ex = d[o + 3] - ax, ez = d[o + 4] - az, L = hypot2(ex, ez); if (L < 1e-4) return; const nx = -ez / L, nz = ex / L, x = p[k] - ax, z = p[k + 2] - az, u = (x * ex + z * ez) / (L * L); if (u < 0 || u > 1) return
    const s = (this.o[k] - ax) * nx + (this.o[k + 2] - az) * nz < 0 ? -1 : 1, m = r - (x * nx + z * nz) * s; if (m <= 0 || m > r + .35) return; p[k] += nx * s * m; p[k + 2] += nz * s * m
  }

  // ---- sticks and joints
  private dist(a: number, b: number) { const p = this.p, i = a * 3, j = b * 3; return hypot3(p[i] - p[j], p[i + 1] - p[j + 1], p[i + 2] - p[j + 2]) }
  private pull(a: number, b: number, L: number, least: boolean, k = 1) {
    const p = this.p, i = a * 3, j = b * 3, x = p[j] - p[i], y = p[j + 1] - p[i + 1], z = p[j + 2] - p[i + 2], d = Math.sqrt(x * x + y * y + z * z) || 1e-6; if (least && d >= L) return
    const wa = INV[a], wb = INV[b], m = (d - L) / d / (wa + wb) * k, u = m * wa, v = m * wb; p[i] += x * u; p[i + 1] += y * u; p[i + 2] += z * u; p[j] -= x * v; p[j + 1] -= y * v; p[j + 2] -= z * v
  }
  /** The middle joint of a -> m -> e stays on one side of the straight line, seen along the way from point l to point r: sign +1 for knees (in front) and the waist (behind, as the back points up), -1 for elbows. */
  private hinge(a: number, m: number, e: number, l: number, r: number, sign: number, least: number) {
    const p = this.p, i = a * 3, j = m * 3, k = e * 3, rx = p[r * 3] - p[l * 3], ry = p[r * 3 + 1] - p[l * 3 + 1], rz = p[r * 3 + 2] - p[l * 3 + 2], ax = p[k] - p[i], ay = p[k + 1] - p[i + 1], az = p[k + 2] - p[i + 2]
    let nx = ry * az - rz * ay, ny = rz * ax - rx * az, nz = rx * ay - ry * ax; const n = hypot3(nx, ny, nz), full = hypot3(rx, ry, rz) * hypot3(ax, ay, az), sure = clamp(n / (full || 1) * 3 - .9, 0, 1); if (!sure) return; nx *= sign / n; ny *= sign / n; nz *= sign / n
    const d = (p[j] - (p[i] + p[k]) / 2) * nx + (p[j + 1] - (p[i + 1] + p[k + 1]) / 2) * ny + (p[j + 2] - (p[i + 2] + p[k + 2]) / 2) * nz, w = (least - d) * sure; if (w <= 0) return
    const c = w * .5 / (INV[m] + (INV[a] + INV[e]) / 4), u = c * INV[m], v = c * INV[a] / 2, x = c * INV[e] / 2; p[j] += nx * u; p[j + 1] += ny * u; p[j + 2] += nz * u; p[i] -= nx * v; p[i + 1] -= ny * v; p[i + 2] -= nz * v; p[k] -= nx * x; p[k + 1] -= ny * x; p[k + 2] -= nz * x
  }
  /** Shoulders turn against the hips by some 45 degrees, no more. */
  private twist() {
    const p = this.p, a = HIP * 3, b = NECK * 3, s = SH * 3, h = TH * 3; let ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2]; const l = 1 / (hypot3(ux, uy, uz) || 1); ux *= l; uy *= l; uz *= l
    let x = p[s + 3] - p[s], y = p[s + 4] - p[s + 1], z = p[s + 5] - p[s + 2], X = p[h + 3] - p[h], Y = p[h + 4] - p[h + 1], Z = p[h + 5] - p[h + 2]; let d = x * ux + y * uy + z * uz; x -= ux * d; y -= uy * d; z -= uz * d; d = X * ux + Y * uy + Z * uz; X -= ux * d; Y -= uy * d; Z -= uz * d
    const cx = Y * z - Z * y, cy = Z * x - X * z, cz = X * y - Y * x, an = Math.atan2(cx * ux + cy * uy + cz * uz, X * x + Y * y + Z * z), over = Math.abs(an) - .8; if (over <= 0) return; const t = Math.sign(an) * Math.min(over, .3) * .25
    // turn both pairs about the back, towards each other
    const sx = (uy * z - uz * y) * t, sy = (uz * x - ux * z) * t, sz = (ux * y - uy * x) * t, hx = (uy * Z - uz * Y) * t, hy = (uz * X - ux * Z) * t, hz = (ux * Y - uy * X) * t
    p[s] += sx / 2; p[s + 1] += sy / 2; p[s + 2] += sz / 2; p[s + 3] -= sx / 2; p[s + 4] -= sy / 2; p[s + 5] -= sz / 2; p[h] -= hx / 2; p[h + 1] -= hy / 2; p[h + 2] -= hz / 2; p[h + 3] += hx / 2; p[h + 4] += hy / 2; p[h + 5] += hz / 2
  }
  /** Arms go behind the back only so far, and the head neither onto the back nor through the chest. */
  private reach() {
    const p = this.p, a = SH * 3, b = NECK * 3, c = WAIST * 3, k = this.k, x = p[a + 3] - p[a], y = p[a + 4] - p[a + 1], z = p[a + 5] - p[a + 2], u = p[b] - p[c], v = p[b + 1] - p[c + 1], w = p[b + 2] - p[c + 2]; let nx = y * w - z * v, ny = z * u - x * w, nz = x * v - y * u; const l = 1 / (hypot3(nx, ny, nz) || 1); nx *= l; ny *= l; nz *= l
    for (let s = 0; s < 2; s++) { this.back(EL + s, SH + s, nx, ny, nz, .15 * k); this.back(HA + s, SH + s, nx, ny, nz, .17 * k) } this.back(HEAD, NECK, nx, ny, nz, .045 * k); this.back(HEAD, NECK, -nx, -ny, -nz, .15 * k)
  }
  private back(j: number, o: number, nx: number, ny: number, nz: number, most: number) { const p = this.p, a = j * 3, b = o * 3, d = (p[a] - p[b]) * nx + (p[a + 1] - p[b + 1]) * ny + (p[a + 2] - p[b + 2]) * nz - most; if (d <= 0) return; const k = .4 * d / (INV[j] + INV[o]), u = k * INV[j], v = k * INV[o]; p[a] -= nx * u; p[a + 1] -= ny * u; p[a + 2] -= nz * u; p[b] += nx * v; p[b + 1] += ny * v; p[b + 2] += nz * v }
  private hold(tone: number) {
    const k = this.k; for (let i = 0; i < STICK.length; i++) this.pull(STICK[i][0], STICK[i][1], this.len[i], false)
    if (tone > 0) for (let i = 0, give = Math.min(1, this.t / .4) /* knees give way, the back bends */; i < TONE.length; i++) this.pull(TONE[i][0], TONE[i][1], this.held[i] * (i < 1 ? 1 - .05 * give : i < 3 ? 1 - .2 * give : 1), false, tone)
    for (let i = 0; i < APART.length; i++) this.pull(APART[i][0], APART[i][1], APART[i][2] * k, true, .7)
    for (let s = 0; s < 2; s++) { this.hinge(TH + s, KN + s, FT + s, TH, TH + 1, 1, .012 * k); this.hinge(SH + s, EL + s, HA + s, SH, SH + 1, -1, .006 * k) } this.hinge(HIP, WAIST, NECK, TH, TH + 1, 1, -.035 * k); this.twist(); this.reach()
    if (this.wrapped) { const most = (.34 + .5 * Math.max(0, 1 - this.t / .5)) * k; for (const a of LEGS) if (this.dist(a, a + 1) > most) this.pull(a, a + 1, most, false, .8); const least = Math.min(1, this.t / .5) * k; for (let s = 0; s < 2; s++) { this.pull(TH + s, FT + s, .62 * least, true, .7); this.pull(WAIST, KN + s, .47 * least, true, .7) } }
  }
  private step() {
    const p = this.p, q = this.q, o = this.o, dt = DT, r0 = this.k, hit = this.hit; this.t += dt; const low = this.lain > 0 ? 1 : 0, damp = Math.exp(-dt * (.25 + low * 2.5)), most = 14 * dt; hit.fill(0); this.car.fill(0); let e0 = 0, e1 = 0, shoved = false
    for (let k = 0; k < N * 3; k += 3) { let x = (p[k] - q[k]) * damp, y = (p[k + 1] - q[k + 1]) * damp, z = (p[k + 2] - q[k + 2]) * damp; const v = hypot3(x, y, z); if (v > most) { const c = most / v; x *= c; y *= c; z *= c } o[k] = q[k] = p[k]; o[k + 1] = q[k + 1] = p[k + 1]; o[k + 2] = q[k + 2] = p[k + 2]; y -= 9.81 * dt * dt; e0 += MASS[k / 3] * (x * x + y * y + z * z); p[k] += x; p[k + 1] += y; p[k + 2] += z }
    const cy = p[1]; for (let i = 0; i < N; i++) { // the face of a kerb stops a foot, it does not lift it
      const k = i * 3, h = this.ground(p[k], p[k + 2], Math.max(cy, p[k + 1]) + .4) + RAD[i] * r0; if (h - this.floor[i] > .06 && p[k + 1] < h - .05) { p[k] = this.free[i * 2]; p[k + 2] = this.free[i * 2 + 1] } else { this.floor[i] = h; this.free[i * 2] = p[k]; this.free[i * 2 + 1] = p[k + 2] }
    }
    const tone = this.t < HELD ? .24 * Math.min(1, 1.35 * (1 - this.t / HELD)) ** 1.5 : 0
    for (let it = 0; it < ITER; it++) {
      this.hold(tone); if (it < ITER - 1 && it & 1) continue
      for (let i = 0; i < N; i++) {
        const k = i * 3; for (let n = 0; n < this.walls.length; n++) this.wall(this.walls[n], i); for (let n = 0; n < this.nb; n++) { const e = n * 9, own = this.boxes[e + 8]; if (!own) { if (this.box(e, i, .06)) shoved = true } else if (this.t > .45) this.box(e, i, 1.1 * dt) }
        const d = this.floor[i] - p[k + 1]; if (d > 0 && d < 1.2) { p[k + 1] += d; hit[i] += d }
      }
    }
    // friction, and no bounce
    let s = 0; for (let i = 0; i < N; i++) {
      const k = i * 3; let x = p[k] - q[k], y = p[k + 1] - q[k + 1], z = p[k + 2] - q[k + 2]
      if (hit[i] > 0) { if (y > 0) y -= Math.min(y, hit[i]); const c = this.car[i], t = hypot2(x, z), mu = c ? .12 : i >= FT && this.t < HELD ? .95 : .62, f = t > 1e-9 ? Math.max(0, 1 - mu * Math.min(hit[i], .03) / t) : 0; x *= f; z *= f
        if (c) for (let n = 0; n < this.nb; n++) { const e = n * 9, h = this.boxes[e + 3], w = (c === 1 ? -1 : 1) * 2.6 * dt * dt; x += Math.cos(h) * w; z += Math.sin(h) * w; break } } // off a bonnet or a roof it slides to the nearer side
      q[k] = p[k] - x; q[k + 1] = p[k + 1] - y; q[k + 2] = p[k + 2] - z; e1 += MASS[i] * (x * x + y * y + z * z); s += x * x + y * y + z * z
    }
    if (e1 > e0 && !shoved) { const f = Math.sqrt(e0 / e1); s *= f * f; for (let k = 0; k < N * 3; k++) q[k] = p[k] - (p[k] - q[k]) * f } // joints that push against each other give no energy
    const still = Math.sqrt(s / N) / dt; let on = 0; for (let i = 0; i < TH + 2; i++) if (hit[i] > 0) on++; if (on > 1 && still < .45 && this.t > .5) { this.lain += dt; if (still < .07 && this.lain > .15 || this.lain > 1.1) { this.asleep = true; this.o.set(p); this.q.set(p) } } else if (still > .8) this.lain = 0
  }
  /** Seconds of the game. True once on their feet, with the clip ready to take over (then `out` runs to 1). */
  update(dt: number) {
    if (this.stage === LIMP) {
      this.near(); this.late = Math.min(this.late + dt, .07); if (this.asleep) { this.lain += dt; this.late = 0; for (let n = 0; n < this.nb && this.asleep; n++) if (!this.boxes[n * 9 + 8]) for (let j = 0; j < N; j++) if (this.box(n * 9, j, 0, false) && this.boxes[n * 9 + 5] >= .5) { this.asleep = false; this.lain = .02; break } } // a car pushes them on
      while (this.late >= DT && !this.asleep) { this.step(); this.late -= DT } const a = this.asleep ? 1 : clamp(this.late / DT, 0, 1), p = this.p, o = this.o; this.x = o[0] + (p[0] - o[0]) * a; this.z = o[2] + (p[2] - o[2]) * a; const g = this.ground(this.x, this.z, p[1] + .4); this.y = p[1] - g < 2.5 ? this.y + (g - this.y) * (Math.abs(g - this.y) > .6 ? 1 : Math.min(1, dt * 20)) : p[1] - .9
      this.points(a); if (this.asleep && this.lain > this.rest || this.t > 7 && this.lain > 0 || this.t > 10) this.rise(); return false
    }
    if (this.stage === UP) { this.up.rate = .86; this.up.step(dt, this.was, this.g); this.stand(); if (this.up.t < 1) return false; this.stage = OUT; this.out = 0; return true }
    return false
  }
  /** Out of what they stand in while they get up (sim.ts says where to), at a walking pace. */
  shift(x: number, z: number) { if (this.stage !== UP) return; this.x0 += x; this.z0 += z; this.x += x; this.z += z }
  private rise() {
    const u = this.big, g = this.rig, f = this.f; for (let i = 0; i < NB * 3; i++) u.P[i] = g.P[i] * f; u.Q.set(g.Q); this.x0 = this.x; this.y0 = this.y; this.z0 = this.z; const w = this.was; w.x = w.z = w.y = 0; w.heading = this.h
    const c = B.chest * 4; this.prone = u.Q[c + 1] * u.Q[c + 2] - u.Q[c] * u.Q[c + 3] > 0; this.up.start(u, 0, 0, 0, w, 0, this.h, 0, 0, this.g); this.up.stage = -1 /* there is no machine to walk to */; this.stage = UP; this.up.pose(u, NONE); this.stand()
  }
  private stand() { const u = this.up; u.pose(this.big, NONE); if (this.wrapped) this.kneel(); this.skirt(this.big); this.x = this.x0 + u.x / this.f; this.y = this.y0 + u.y / this.f; this.z = this.z0 + u.z / this.f; this.h = u.yaw }

  // ---- the pose
  private G(i: number, c: number, a: number) { const k = i * 3 + c; return this.o[k] + (this.p[k] - this.o[k]) * a }
  /** Bones from points, in the frame that stands at (x, y, z) with the world's axes; a: between the last two steps. */
  private points(a: number) {
    const g = this.rig, P = g.P, R = g.R, x0 = this.x, y0 = this.y, z0 = this.z, G = (i: number, c: number) => this.G(i, c, a), way = (i: number, j: number, k: number) => { E[k] = G(j, 0) - G(i, 0); E[k + 1] = G(j, 1) - G(i, 1); E[k + 2] = G(j, 2) - G(i, 2) }, rest = (i: number, j: number, k: number) => { const u = JOINT[i] * 3, v = JOINT[j] * 3; for (let c = 0; c < 3; c++) E[k + c] = R[v + c] - R[u + c] }
    P[0] = G(HIP, 0) - x0; P[1] = G(HIP, 1) - y0; P[2] = G(HIP, 2) - z0; way(TH, TH + 1, 0); way(SH, SH + 1, 3); way(HIP, WAIST, 6); way(WAIST, NECK, 9); way(NECK, HEAD, 12); rest(HIP, WAIST, 15); rest(WAIST, NECK, 18); rest(NECK, HEAD, 21); E[22] += .085 * this.k; E[23] -= .015 * this.k
    g.aim(0, E[15], E[16], E[17], 1, 0, 0, E[6], E[7], E[8], E[0], E[1], E[2]); g.aim(3, E[18], E[19], E[20], 1, 0, 0, E[9], E[10], E[11], E[3], E[4], E[5]); g.mix(0, 3, .33, 1); g.mix(0, 3, .67, 2); for (const b of SPINE) g.hang(b); g.copy(3, 6); g.copy(3, 6 + ARM)
    g.aim(5, E[21], E[22], E[23], 1, 0, 0, E[12], E[13], E[14], E[3], E[4], E[5]); g.mix(3, 5, .5, 4); g.hang(5)
    for (let s = 0; s < 2; s++) {
      const n = s * ARM, l = s * LEG, u = B.uparm + n, e = EL + s, h = HA + s; g.hang(u); this.turn(3, s ? .02 : -.02, -.02, .05); g.limb(u, B.fore + n, B.hand + n, G(h, 0) - x0, G(h, 1) - y0, G(h, 2) - z0, G(e, 0) - (G(SH + s, 0) + G(h, 0)) / 2 + D[0], G(e, 1) - (G(SH + s, 1) + G(h, 1)) / 2 + D[1], G(e, 2) - (G(SH + s, 2) + G(h, 2)) / 2 + D[2], 1)
      g.copy(u, B.uptwist + n); g.hang(B.uptwist + n); g.copy(B.fore + n, B.fortwist + n); g.hang(B.fortwist + n); g.copy(B.fore + n, B.hand + n); g.copy(B.fore + n, B.fing + n); g.hang(B.fing + n)
      const t = B.thigh + l, k = KN + s, f = FT + s; g.hang(t); this.turn(0, 0, 0, -.04); g.limb(t, B.shin + l, B.foot + l, G(f, 0) - x0, G(f, 1) - y0, G(f, 2) - z0, G(k, 0) - (G(TH + s, 0) + G(f, 0)) / 2 + D[0], G(k, 1) - (G(TH + s, 1) + G(f, 1)) / 2 + D[1], G(k, 2) - (G(TH + s, 2) + G(f, 2)) / 2 + D[2], -1); this.sole(s)
    }
    this.skirt(g)
    const c = this.stage === LIMP ? 1 - ease(this.t / .5) : 0; if (c <= 0) return; const Q = g.Q, C = this.C // what the points leave out
    for (let i = 0; i < NB * 4; i += 4) { let x = C[i] * c, y = C[i + 1] * c, z = C[i + 2] * c, w = C[i + 3] * c + 1 - c; const l = 1 / Math.hypot(x, y, z, w); x *= l; y *= l; z *= l; w *= l; mul(Q[i], Q[i + 1], Q[i + 2], Q[i + 3], x, y, z, w); Q[i] = V[0]; Q[i + 1] = V[1]; Q[i + 2] = V[2]; Q[i + 3] = V[3] }
    for (let k = 0; k < 3; k++) P[k] += this.d0[k] * c; for (let b = 1; b < NB; b++) g.hang(b)
  }
  /** In long cloth nobody puts one foot forward or the knees apart: off the stomach onto hands and both knees, and then the feet come under the body one shortly after the other; off the back they sit up with the legs out in front. */
  private kneel() {
    const g = this.big, t = this.up.t, S = this.up.saved, m = 1 - ease(t / .42), Q = g.Q, P = g.P, R = g.R, on = this.prone
    for (let s = 0; s < 2; s++) {
      const k = clamp((t - .4 - s * .09) / .4, 0, 1), e = ease(k), w = 1 - e, l = s * LEG, a = B.thigh + l, b = B.shin + l, f = B.foot + l, c = B.toe + l, L1 = g.boneLen(a, b), L2 = g.boneLen(b, f), side = s ? .105 : -.105; g.hang(a); const hx = P[a * 3], hy = P[a * 3 + 1], hz = P[a * 3 + 2]
      // on all fours: the knee on the road behind the hip, the shin flat behind it. Sitting: the leg straight out in front
      const drop = clamp(hy - (on ? .06 : .10), 0, on ? L1 * .99 : L1 + L2), kz = hz + Math.sqrt(Math.max(0, L1 * L1 - drop * drop)), y0 = .10, z0 = on ? kz + L2 * .99 : hz - Math.sqrt(Math.max(0, (L1 + L2) ** 2 * .93 - drop * drop)), py = on ? .06 - (hy + y0) / 2 : .5, pz = on ? kz - (hz + z0) / 2 : -.2
      const x = hx * w + side * e, y = y0 * w + R[f * 3 + 1] * e + .05 * Math.sin(k * Math.PI), z = z0 * w + (-.135 - R[c * 3 + 2] + R[f * 3 + 2]) * e
      g.euler(f, (on ? -1.35 : 1.1) * w, side * .5, 0); g.limb(a, b, f, x, y, z, 0, py * w + .25 * e, pz * w - e, -1); g.copy(f, c); g.hang(c); if (m <= 0) continue
      for (let b = a; b <= c; b++) { const i = b * 4, o = NB * 3 + i, d = Q[i] * S[o] + Q[i + 1] * S[o + 1] + Q[i + 2] * S[o + 2] + Q[i + 3] * S[o + 3] < 0 ? -m : m; let n = 0; for (let c = 0; c < 4; c++) { Q[i + c] = Q[i + c] * (1 - m) + S[o + c] * d; n += Q[i + c] ** 2 } n = 1 / Math.sqrt(n || 1); for (let c = 0; c < 4; c++) Q[i + c] *= n; g.hang(b) }
    }
  }
  /** how far the knees are bent: 0 straight .. 1 a right angle */
  private flex(g: Rig) { const Q = g.Q; let n = 0; for (const l of [0, LEG * 4]) { const i = B.thigh * 4 + l, j = B.shin * 4 + l, d = Math.abs(Q[i] * Q[j] + Q[i + 1] * Q[j + 1] + Q[i + 2] * Q[j + 2] + Q[i + 3] * Q[j + 3]); n += Math.min(1, 2 * Math.acos(Math.min(1, d)) / 1.57) / 2 } return n }
  /** Cloth goes with the legs: front and back with both, the sides mostly with their own. What ends above the knee follows the thigh; what reaches the feet follows the way from hip to foot, or it would stand up like a tent over bent knees. */
  private skirt(g: Rig) {
    const w = this.wrapped, l = B.thigh, r = l + LEG, a = B.shin, b = a + LEG, front = w ? .34 + .28 * this.flex(g) : .1, back = w ? .5 : .25, side = w ? .48 : .15
    g.mix(l, a, front, 30); g.mix(r, b, front, 31); g.mix(30, 31, .5, 28); g.mix(l, a, back, 30); g.mix(r, b, back, 31); g.mix(30, 31, .5, 29); g.mix(l, a, side, 30); g.mix(r, b, side, 31); g.mix(30, 28, .35, 30); g.mix(31, 28, .35, 31); for (let k = 28; k < 32; k++) g.hang(k)
  }
  private turn(b: number, x: number, y: number, z: number) { const q = this.rig.Q, i = b * 4, a = q[i], c = q[i + 1], d = q[i + 2], w = q[i + 3], tx = 2 * (c * z - d * y), ty = 2 * (d * x - a * z), tz = 2 * (a * y - c * x); D[0] = x + w * tx + c * tz - d * ty; D[1] = y + w * ty + d * tx - a * tz; D[2] = z + w * tz + a * ty - c * tx }
  /** The foot: loose, toes pointed a little, but never into the ground. */
  private sole(s: number) {
    const g = this.rig, l = s * LEG, sh = B.shin + l, f = B.foot + l, t = B.toe + l, i = sh * 4, Q = g.Q, R = g.R, y = g.P[f * 3 + 1] + this.y, floor = this.floor[FT + s] - RAD[FT + s] * this.k + .035; let best = .5, high = -1e9
    for (const w of BEND) { const k = Math.sin(-w / 2), c = Math.cos(-w / 2); mul(Q[i], Q[i + 1], Q[i + 2], Q[i + 3], k, 0, 0, c); Q.set(V, f * 4); this.turn(f, R[t * 3] - R[f * 3], R[t * 3 + 1] - R[f * 3 + 1], R[t * 3 + 2] - R[f * 3 + 2]); const h = y + D[1]; if (h > high) { high = h; best = w } if (h >= floor) break }
    const T = this.toes; T[s] += (best - T[s]) * .3; const k = Math.sin(-T[s] / 2), c = Math.cos(-T[s] / 2); mul(Q[i], Q[i + 1], Q[i + 2], Q[i + 3], k, 0, 0, c); Q.set(V, f * 4); g.copy(f, t); g.hang(t)
  }
  /** Into a row of the texture: 32 bones, rotation and dual part, relative to the person's own place and heading. */
  write(to: Float32Array, at: number) {
    const up = this.stage !== LIMP, g = up ? this.big : this.rig, f = 1 / this.size / (up ? this.f : 1); if (!up) g.into(0, 0, 0, 0, Math.sin(-this.h / 2), 0, Math.cos(-this.h / 2)); const P = g.P, Q = g.Q, R = this.rest0
    for (let b = 0; b < NB; b++) {
      const i = b * 4, o = b * 3, k = at + b * 8, x = Q[i], y = Q[i + 1], z = Q[i + 2], w = Q[i + 3], X = R[o], Y = R[o + 1], Z = R[o + 2], ax = 2 * (y * Z - z * Y), ay = 2 * (z * X - x * Z), az = 2 * (x * Y - y * X), tx = P[o] * f - (X + w * ax + y * az - z * ay), ty = P[o + 1] * f - (Y + w * ay + z * ax - x * az), tz = P[o + 2] * f - (Z + w * az + x * ay - y * ax)
      to[k] = x; to[k + 1] = y; to[k + 2] = z; to[k + 3] = w; to[k + 4] = .5 * (tx * w + ty * z - tz * y); to[k + 5] = .5 * (ty * w + tz * x - tx * z); to[k + 6] = .5 * (tz * w + tx * y - ty * x); to[k + 7] = -.5 * (tx * x + ty * y + tz * z)
    }
    if (!up) g.into(0, 0, 0, 0, Math.sin(this.h / 2), 0, Math.cos(this.h / 2))
  }
}
const D = new Float64Array(8), E = new Float64Array(24), SPINE = [1, 2, 3, 4, 6, 6 + ARM], NONE: number[] = [], LEGS = [KN, FT], BEND = [.5, .3, .1, -.1, -.3, .8, 1.1, 1.35]

/** Is cloth wrapped round both legs (saree, lungi, abaya)? Measured, as the pack does not say so everywhere: how much of the body hangs on the four skirt bones. A kurta or kameez comes to less than 100 corners, the others to 280 and more. */
export function wraps(p: { verts: ArrayLike<number>; index: ArrayLike<number> }, m: { tags: string[]; lods: { v0: number; i0: number; ni: number }[] }) {
  if (m.tags.includes('wrapped')) return true; const l = m.lods[0]; let n = 0, sum = 0; for (let k = 0; k < l.ni; k++) n = Math.max(n, p.index[l.i0 + k] + 1)
  for (let v = l.v0; v < l.v0 + n; v++) { const J = p.verts[v * 6 + 4], W = p.verts[v * 6 + 5]; for (let j = 0; j < 32; j += 8) { const b = J >>> j & 255; if (b >= 28 && b < 32) sum += (W >>> j & 255) / 255 } } return sum > 200
}

/** Up to eight bodies at a time; the one that was hit first makes room. */
export class Dolls {
  /** what the shader reads: 8 rows of 64 texels */ readonly rows = new Float32Array(DOLLS * 256); /** rows changed since they were last sent */ dirty = false; ms = 0
  private list: Doll[]; private of = new Map<number, Doll>(); private count = 0; private W: Around
  constructor(w: Around) { this.W = w; this.list = Array.from({ length: DOLLS }, () => new Doll(w)) }
  get(i: number) { return this.of.get(i) ?? null }
  /** A free body for person i, or that of the one hit longest ago who is on their feet or nearly; -1 = none. */
  take(i: number) { let d = this.of.get(i) ?? null; if (!d) for (const e of this.list) if (!e.stage) { d = e; break } if (!d) for (const e of this.list) if (e.stage === OUT && (!d || e.no < d.no)) d = e; if (!d) return null; if (d.who >= 0) this.of.delete(d.who); d.who = i; d.no = ++this.count; this.of.set(i, d); return d }
  drop(i: number) { const d = this.of.get(i); if (d) { d.stage = 0; d.who = -1; this.of.delete(i) } }
  /** Row of person i in `rows`, -1 = they are drawn as everybody else. */
  row(i: number) { const d = this.of.get(i); return d ? this.list.indexOf(d) : -1 }
  /** 0 = only the body, 1 = only the clip */ out(i: number) { return this.of.get(i)?.out ?? 1 }
  step(i: number, dt: number) { const d = this.of.get(i); if (!d) return true; const t = now(), up = d.update(dt); d.write(this.rows, this.list.indexOf(d) * 256); this.dirty = true; this.ms += now() - t; return up }
  /** The clips take over from those who stand again; bodies of people who are gone (or replaced) are free. */
  fade(dt: number, c: { serial: ArrayLike<number>; limp(i: number): boolean }) { for (const d of this.list) if (d.stage && (c.serial[d.who] !== d.serial || d.stage !== OUT && !c.limp(d.who))) this.drop(d.who); else if (d.stage === OUT) { d.out += dt / .3; if (d.out >= 1) this.drop(d.who) } }
  get n() { return this.of.size }
}
const now = () => performance.now()
