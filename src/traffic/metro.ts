// Blue Line trains on the viaduct: three cars, left-hand running, stops at the stations, turned round at Raidurg. Where a train is follows
// from the clock alone. Looks after data/raw/photos/metro (silver-white body, blue band over the windows, four double doors a side that slide along the outside of the wall, blue shoulder, dark cab; inside steel benches with blue ends). Pure.
import { KIND, type Geo } from './glb.ts'
import { MIYAPUR } from '../districts/active.ts'
import { STATIONS } from './places.ts'

export const CAR = { /** guess from photos and the class of train: 21.6 m cars, 2.9 m wide */ L: 21.6, W: 2.9, H: 3.85, gap: 0.45, bogie: 7.3 }, LIT = 7
type V3 = [number, number, number]
const rgb = (h: number): V3 => [((h >> 16) / 255) ** 2.2, ((h >> 8 & 255) / 255) ** 2.2, ((h & 255) / 255) ** 2.2]
const BODY = rgb(0xd3dade), DOOR = rgb(0xa3a8ac), RUBBER = rgb(0x0e1012), STEEL = rgb(0xb9bdbf), BLUE = rgb(0x3b6ea9), DARK = rgb(0x15181c), ROOF = rgb(0xb4babd), UNDER = rgb(0x2c2f33), RED = rgb(0xa8322a), PANE = rgb(0x20303c)
class Sheet {
  p: number[] = []; n: number[] = []; c: number[] = []; l: number[] = []; i: number[] = []
  quad(a: V3, b: V3, c: V3, d: V3, col: V3, kind: number = KIND.TRIM, rough = 0.42, metal = 0.25, ao = 1) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], L = Math.hypot(...n) || 1, o = this.p.length / 3
    for (const q of [a, b, c, d]) { this.p.push(...q); this.n.push(...n.map(e => Math.round(e / L * 127))); this.c.push(...col.map(e => Math.round(Math.sqrt(e) * 255)), Math.round(ao * 255)); this.l.push(0, kind, Math.round(rough * 255), Math.round(metal * 255)) } this.i.push(o, o + 1, o + 2, o, o + 2, o + 3)
  }
  /** A strip along the car over the points (x, y), with smooth normals; s = 1 right side, -1 left. */
  round(q: readonly (readonly [number, number])[], s: number, z0: number, z1: number, col: V3, rough: number, metal: number) {
    const N = q.map((_, k) => { const a = q[Math.max(0, k - 1)], b = q[Math.min(q.length - 1, k + 1)], x = b[1] - a[1], y = a[0] - b[0], l = Math.hypot(x, y) || 1; return [x / l * s, y / l, 0] }), o = this.p.length / 3
    q.forEach(([x, y], k) => { for (const z of [z0, z1]) { this.p.push(x * s, y, z); this.n.push(...N[k].map(e => Math.round(e * 127))); this.c.push(...col.map(e => Math.round(Math.sqrt(e) * 255)), 255); this.l.push(0, KIND.TRIM, Math.round(rough * 255), Math.round(metal * 255)) } }); for (let k = 0; k + 1 < q.length; k++) { const a = o + k * 2; if (s > 0) this.i.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); else this.i.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }
  }
  /** Upright plate with round corners on side s, r = radius: window panes and their rubber. */
  pane(s: number, x: number, z: number, y: number, w: number, h: number, r: number, col: V3, kind: number, rough: number) {
    const o = this.p.length / 3, P: [number, number][] = []; for (const [cz, cy, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let k = 0; k < 4; k++) { const a = (a0 + k / 3) * Math.PI / 2; P.push([z + cz * (w / 2 - r) + Math.cos(a) * r, y + cy * (h / 2 - r) + Math.sin(a) * r]) }
    for (const [pz, py] of P) { this.p.push(x * s, py, pz); this.n.push(127 * s, 0, 0); this.c.push(...col.map(e => Math.round(Math.sqrt(e) * 255)), 255); this.l.push(0, kind, Math.round(rough * 255), 0) } for (let k = 1; k + 1 < P.length; k++) if (s > 0) this.i.push(o, o + k + 1, o + k); else this.i.push(o, o + k, o + k + 1)
  }
  geo(): Geo { return { pos: Float32Array.from(this.p), nrm: Int8Array.from(this.n), col: Uint8Array.from(this.c), look: Uint8Array.from(this.l), idx: Uint32Array.from(this.i) } }
}
/** Middles of the four double doors, along the car. */
const doorsOf = (cab: boolean) => { const z0 = cab ? -CAR.L / 2 + 1.5 : -CAR.L / 2, span = (CAR.L / 2 - z0) / 4; return [0, 1, 2, 3].map(k => z0 + span * (k + 0.5)) }
/** The nose: bumper, blue mask, dark windscreen leaning back, narrower than the body, the three colours of the lines as a ribbon under it. */
function nose(S: Sheet, z0: number, W: number) {
  const zf = -CAR.L / 2, w = 1.28, R = (y: number, za: number, y1: number, zb: number, wa: number, wb: number, col: V3, kind: number = KIND.TRIM, rough = 0.4) => S.quad([wa, y, za], [-wa, y, za], [-wb, y1, zb], [wb, y1, zb], col, kind, rough)
    R(0.35, zf + 0.12, 0.95, zf, w, w, UNDER); R(0.95, zf, 1.3, zf - 0.02, w, w, RED); R(1.3, zf - 0.02, 1.95, zf + 0.02, w, w, BODY); R(1.95, zf + 0.02, 3.05, zf + 0.5, w, 1.18, PANE, KIND.GLASS, 0.06); R(3.05, zf + 0.5, 3.35, zf + 0.75, 1.18, 1.12, BLUE); R(3.35, zf + 0.75, 3.7, z0, 1.12, 0.7, ROOF)
    for (const s of [-1, 1]) { const T = (y: number, y1: number, za: number, zb: number, wa: number, wb: number, col: V3) => { const a: V3 = [wa * s, y, za], b: V3 = [W * s, y, z0], c: V3 = [W * s, y1, z0], d: V3 = [wb * s, y1, zb]; if (s > 0) S.quad(b, a, d, c, col); else S.quad(a, b, c, d, col) }; T(0.95, 1.95, zf, zf + 0.02, w, w, BODY); T(1.95, 3.05, zf + 0.02, zf + 0.5, w, 1.18, BLUE); T(3.05, 3.55, zf + 0.5, zf + 0.9, 1.18, 1.0, BODY)
      const l = 0.98 * s; S.quad([l + 0.2, 1.42, zf - 0.05], [l - 0.2, 1.42, zf - 0.05], [l - 0.2, 1.62, zf - 0.05], [l + 0.2, 1.62, zf - 0.05], [1, 1, 1], KIND.HEAD, 0.2); S.quad([l + 0.2, 1.02, zf - 0.05], [l - 0.2, 1.02, zf - 0.05], [l - 0.2, 1.14, zf - 0.05], [l + 0.2, 1.14, zf - 0.05], RED, KIND.TAIL, 0.3) }
  for (const [k, c] of [[0, 0xb5322b], [1, 0xd8a323], [2, 0x3f8a48]]) R(1.7 + k * 0.075, zf - 0.03, 1.765 + k * 0.075, zf - 0.03, w * 0.96, w * 0.96, rgb(c))
}
/** One car, rails at y = 0, front at -z; the plainer levels. */
function car(cab: boolean, lod: number): Geo {
  const S = new Sheet(), h = CAR.L / 2, z0 = cab ? -h + 1.5 : -h, W = CAR.W / 2, side = (s: number, z: number, z1: number, y: number, y1: number, col: V3, kind: number = KIND.TRIM, inset = 0, rough = 0.42) => { const x = (W - inset) * s; if (s > 0) S.quad([x, y, z1], [x, y, z], [x, y1, z], [x, y1, z1], col, kind, rough, kind === LIT ? 0.1 : 0.25); else S.quad([x, y, z], [x, y, z1], [x, y1, z1], [x, y1, z], col, kind, rough, kind === LIT ? 0.1 : 0.25) }
  const cols: [number, number, number][] = [] // from, to, 0 wall 1 window 2 door
  if (lod < 2) { const span = (h - z0) / 4; let z = z0; for (let k = 0; k < 4; k++) { const c = z0 + span * (k + 0.5); cols.push([z, c - 1.55, k || !cab ? 1 : 0], [c - 0.75, c + 0.75, 2]); cols.push([c + 0.75, c + 1.0, 0]); z = c + 1.0; if (k === 3) cols.push([z, h, 0]) } } else cols.push([z0, h, 1])
  for (const s of [-1, 1]) {
    let last = z0; for (const [a, b, t] of cols) {
      if (a > last + 0.01) side(s, last, a, 0.95, 2.95, BODY); last = b
      if (t === 0) side(s, a, b, 0.95, 2.95, BODY)
      else if (t === 1) { side(s, a, b, 0.95, 1.95, BODY); if (b - a > 1.4 && lod < 2) { side(s, a, a + 0.3, 1.95, 2.95, BODY); side(s, a + 0.3, b - 0.3, 1.95, 2.8, PANE, LIT, 0.02, 0.08); side(s, a + 0.3, b - 0.3, 2.8, 2.95, BODY); side(s, b - 0.3, b, 1.95, 2.95, BODY) } else if (lod === 2) { side(s, a, b, 1.95, 2.8, PANE, LIT, 0, 0.1); side(s, a, b, 2.8, 2.95, BODY) } else side(s, a, b, 1.95, 2.95, BODY) }
      else { const m = (a + b) / 2; side(s, a, b, 0.95, 1.85, DOOR, KIND.TRIM, 0.05); side(s, a, b, 2.8, 2.95, DOOR, KIND.TRIM, 0.05); for (const [q, r] of [[a, m - 0.03], [m + 0.03, b]]) { side(s, q, q + 0.12, 1.85, 2.8, DOOR, KIND.TRIM, 0.05); side(s, r - 0.12, r, 1.85, 2.8, DOOR, KIND.TRIM, 0.05); side(s, q + 0.12, r - 0.12, 1.85, 2.8, PANE, LIT, 0.06, 0.08) } side(s, m - 0.03, m + 0.03, 1.85, 2.8, DARK, KIND.TRIM, 0.07) }
    }
    side(s, z0, h, 2.95, 3.2, BLUE, KIND.TRIM, 0); side(s, z0, h, 0.3, 0.95, UNDER, KIND.TRIM, 0.25, 0.85)
    const X = (x: number) => x * s, slope = (x: number, y: number, x1: number, y1: number, col: V3) => { const a: V3 = [X(x), y, z0], b: V3 = [X(x), y, h], c: V3 = [X(x1), y1, h], d: V3 = [X(x1), y1, z0]; if (s > 0) S.quad(b, a, d, c, col, KIND.TRIM, 0.5, 0.2); else S.quad(a, b, c, d, col, KIND.TRIM, 0.5, 0.2) }
    slope(W, 3.2, W - 0.28, 3.55, BLUE); slope(W - 0.28, 3.55, 0, 3.72, ROOF)
  }
  if (lod < 2) for (const z of [-4.6, 4.6]) { const x = 0.95, a = 3.6, b = 3.98; for (const s of [-1, 1]) { const q: V3[] = [[x * s, a, z + 1.9 * s], [x * s, a, z - 1.9 * s], [x * s, b, z - 1.9 * s], [x * s, b, z + 1.9 * s]]; S.quad(q[0], q[1], q[2], q[3], ROOF, KIND.TRIM, 0.7) } S.quad([-x, b, z + 1.9], [x, b, z + 1.9], [x, b, z - 1.9], [-x, b, z - 1.9], ROOF, KIND.TRIM, 0.7); S.quad([-x, a, z + 1.9], [x, a, z + 1.9], [x, b, z + 1.9], [-x, b, z + 1.9], ROOF); S.quad([x, a, z - 1.9], [-x, a, z - 1.9], [-x, b, z - 1.9], [x, b, z - 1.9], ROOF) }
  const end = (z: number, s: number) => { const q = (x: number, y: number, x1: number, y1: number, col: V3, dz = 0) => s > 0 ? S.quad([x, y, z + dz], [x1, y, z + dz], [x1, y1, z + dz], [x, y1, z + dz], col, KIND.TRIM, 0.8, 0) : S.quad([x1, y, z - dz], [x, y, z - dz], [x, y1, z - dz], [x1, y1, z - dz], col, KIND.TRIM, 0.8, 0); q(-W, 0.95, W, 3.2, DARK); q(-W + 0.28, 3.2, W - 0.28, 3.6, DARK) }
  end(h, 1); if (!cab) end(z0, -1)
  else nose(S, z0, W)
  return S.geo()
}
/** A quad that looks towards n. */
const facing = (S: Sheet, n: V3, a: V3, b: V3, c: V3, d: V3, col: V3, ao: number) => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], f = (u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2]; if (f > 0) S.quad(a, b, c, d, col, LIT, 0.6, 0, ao); else S.quad(d, c, b, a, col, LIT, 0.6, 0, ao) }
/** The inside of a car as one sees it through its doorways: floor, ceiling with light strips, the far wall with its windows and the bench along it. Colours, steel bench and its blue ends: data/raw/photos/metro/inside_hyderabad_metro_coach.jpg. */
function saloon(S: Sheet, s: number, z0: number, z1: number) {
  const x0 = (CAR.W / 2 - 0.08) * s, x1 = -(CAR.W / 2 - 0.12) * s, F = 0.95, C = 2.8, wall = rgb(0xdcdedd), floor = rgb(0x5f6b68), seat = STEEL, bx = x1 + 0.46 * s
  facing(S, [0, 1, 0], [x0, F, z0], [x0, F, z1], [x1, F, z1], [x1, F, z0], floor, 0.55); facing(S, [0, -1, 0], [x0, C, z0], [x0, C, z1], [x1, C, z1], [x1, C, z0], wall, 0.8); for (const x of [-0.55, 0.55]) facing(S, [0, -1, 0], [x - 0.07, C - 0.01, z0], [x + 0.07, C - 0.01, z0], [x + 0.07, C - 0.01, z1], [x - 0.07, C - 0.01, z1], [1, 1, 1], 1)
  facing(S, [s, 0, 0], [x1, F, z0], [x1, F, z1], [x1, 1.85, z1], [x1, 1.85, z0], wall, 0.62); facing(S, [s, 0, 0], [x1, 1.85, z0], [x1, 1.85, z1], [x1, 2.6, z1], [x1, 2.6, z0], PANE, 0.98); facing(S, [s, 0, 0], [x1, 2.6, z0], [x1, 2.6, z1], [x1, C, z1], [x1, C, z0], wall, 0.8)
  for (const z of [z0, z1]) facing(S, [0, 0, z === z0 ? 1 : -1], [x0, F, z], [x1, F, z], [x1, C, z], [x0, C, z], wall, 0.5)
  const D = (z1 - z0) / 4; for (let k = 0; k <= 4; k++) { const a = k ? z0 + D * (k - 0.5) + 0.95 : z0, b = k < 4 ? z0 + D * (k + 0.5) - 0.95 : z1; if (b - a < 0.5) continue; facing(S, [0, 1, 0], [x1, 1.38, a], [x1, 1.38, b], [bx, 1.38, b], [bx, 1.38, a], seat, 0.8); facing(S, [s, 0, 0], [bx, 1.0, a], [bx, 1.0, b], [bx, 1.38, b], [bx, 1.38, a], seat, 0.45); facing(S, [s, 0, 0], [x1 + 0.05 * s, 1.38, a], [x1 + 0.05 * s, 1.38, b], [x1 + 0.05 * s, 1.86, b], [x1 + 0.05 * s, 1.86, a], seat, 0.65); for (const z of [a, b]) facing(S, [0, 0, z === a ? -1 : 1], [x1, 1.0, z], [bx, 1.0, z], [bx, 1.95, z], [x1, 1.95, z], rgb(0x27498c), 0.8) }
}
/** Both posts of a doorway, the sill, and the grab poles behind it. */
function inside(S: Sheet, s: number, z: number) {
  const W = CAR.W / 2, x = W * s, i = (W - 0.16) * s, steel = STEEL; for (const k of [-1, 1]) facing(S, [0, 0, -k], [x, 0.95, z + 0.75 * k], [i, 0.95, z + 0.75 * k], [i, 2.8, z + 0.75 * k], [x, 2.8, z + 0.75 * k], steel, 0.5)
  facing(S, [0, 1, 0], [x, 0.955, z - 0.75], [x, 0.955, z + 0.75], [i, 0.955, z + 0.75], [i, 0.955, z - 0.75], steel, 0.75)
  for (const [px, pz] of [[(W - 0.42) * s, z - 0.86], [(W - 0.42) * s, z + 0.86], [0, z]]) { const r = 0.018; facing(S, [s, 0, 0], [px + r * s, 0.95, pz - r], [px + r * s, 0.95, pz + r], [px + r * s, 2.8, pz + r], [px + r * s, 2.8, pz - r], steel, 0.9); for (const k of [-1, 1]) facing(S, [0, 0, k], [px - r, 0.95, pz + r * k], [px + r, 0.95, pz + r * k], [px + r, 2.8, pz + r * k], [px - r, 2.8, pz + r * k], steel, 0.7) }
}
/** One leaf outside the wall of side s, from z = a to b: a grey sheet with a tall window; `e` = the edge that meets the other leaf, with its rubber. */
function leaf(S: Sheet, s: number, a: number, b: number, e: number) {
  const x = CAR.W / 2 + 0.035, X = x * s, q = (z: number, z1: number, y: number, y1: number, u: number, col: V3, rough = 0.42, metal = 0.35) => { if (s > 0) S.quad([u, y, z1], [u, y, z], [u, y1, z], [u, y1, z1], col, KIND.TRIM, rough, metal); else S.quad([u, y, z], [u, y, z1], [u, y1, z1], [u, y1, z], col, KIND.TRIM, rough, metal) }
  q(a, b, 0.93, 2.86, X, DOOR); q(e - 0.018, e + 0.018, 0.93, 2.86, X + 0.004 * s, RUBBER, 0.8, 0); const m = (a + b) / 2; S.pane(s, x + 0.004, m, 2.22, 0.45, 1.02, 0.12, RUBBER, KIND.TRIM, 0.6); S.pane(s, x + 0.008, m, 2.22, 0.39, 0.96, 0.1, PANE, LIT, 0.06)
  for (const z of [a, b]) { const n = z === a ? -1 : 1, A: V3 = [X, 0.93, z], B: V3 = [(x - 0.045) * s, 0.93, z], C: V3 = [(x - 0.045) * s, 2.86, z], E: V3 = [X, 2.86, z]; if (n * s > 0) S.quad(A, B, C, E, RUBBER, KIND.TRIM, 0.8, 0); else S.quad(B, A, E, C, RUBBER, KIND.TRIM, 0.8, 0) }
}
/** The four leaves of one side that slide the same way: k = -1 towards the front of the car, 1 towards its end. */
function leaves(cab: boolean, s: number, k: number): Geo { const S = new Sheet(); for (const m of doorsOf(cab)) leaf(S, s, k < 0 ? m - 0.71 : m, k < 0 ? m : m + 0.71, m); return S.geo() }
/** One car as seen from the platform. `open` = 1 or -1: the doorways of that side stand open and one looks into the car; its leaves are shapes of their own. */
function fine(cab: boolean, open: number): Geo {
  const S = new Sheet(), h = CAR.L / 2, z0 = cab ? -h + 1.5 : -h, W = CAR.W / 2, ds = doorsOf(cab), F = 0.95, T = 2.95, wall = (s: number, z: number, z1: number, y: number, y1: number, col: V3, ao = 1, inset = 0, rough = 0.36, metal = 0.35) => { const x = (W - inset) * s; if (s > 0) S.quad([x, y, z1], [x, y, z], [x, y1, z], [x, y1, z1], col, KIND.TRIM, rough, metal, ao); else S.quad([x, y, z], [x, y, z1], [x, y1, z1], [x, y1, z], col, KIND.TRIM, rough, metal, ao) }
  for (const s of [-1, 1]) {
    let from = z0; for (const m of [...ds, h + 0.7]) {
      const to = Math.min(h, m - 0.7), L = to - from; if (L > 0.02) { wall(s, from, to, F, 1.2, BODY, 0.86); wall(s, from, to, 1.2, T, BODY); if (L > 0.9) { const w = Math.min(1.45, L - 0.5), c = (from + to) / 2; S.pane(s, W + 0.004, c, 2.2, w + 0.09, 0.99, 0.13, RUBBER, KIND.TRIM, 0.6); S.pane(s, W + 0.008, c, 2.2, w, 0.9, 0.09, PANE, LIT, 0.06) } }
      if (m < h) { wall(s, m - 0.7, m + 0.7, 2.8, T, BODY); S.quad(...(s > 0 ? [[W + 0.03, 2.88, m + 0.05], [W + 0.03, 2.88, m - 0.05], [W + 0.03, 2.94, m - 0.05], [W + 0.03, 2.94, m + 0.05]] : [[-W - 0.03, 2.88, m - 0.05], [-W - 0.03, 2.88, m + 0.05], [-W - 0.03, 2.94, m + 0.05], [-W - 0.03, 2.94, m - 0.05]]) as [V3, V3, V3, V3], rgb(0xc8741e), KIND.IND, 0.3, 0); if (s === open) inside(S, s, m); else { wall(s, m - 0.7, m + 0.7, F, 2.8, RUBBER, 1, 0.02, 0.9, 0); leaf(S, s, m - 0.71, m, m); leaf(S, s, m, m + 0.71, m) } }
      from = m + 0.7
    }
    // the rail the leaves hang on, the blue shoulder, the roof, sill and what hangs below
    wall(s, z0, h, 2.86, 2.9, RUBBER, 1, -0.012, 0.7, 0); S.round([[W, T], [W - 0.02, 3.08], [W - 0.08, 3.24], [W - 0.2, 3.4], [W - 0.4, 3.52]], s, z0, h, BLUE, 0.22, 0.05); S.round([[W - 0.4, 3.52], [W - 0.9, 3.62], [0, 3.66]], s, z0, h, ROOF, 0.6, 0.2); wall(s, z0, h, 0.86, F, RUBBER, 1, 0.01, 0.8, 0); wall(s, z0, h, 0.3, 0.86, UNDER, 0.8, 0.25, 0.85, 0)
    for (const [a, b] of [[-3.9, -1.2], [-0.8, 1.6], [2.1, 3.9]]) wall(s, a, b, 0.28, 0.84, rgb(0x55595d), 0.8, 0.14, 0.8, 0.1)
  }
  const box = (x: number, y: number, y1: number, z: number, z1: number, col: V3) => { S.quad([-x, y1, z1], [x, y1, z1], [x, y1, z], [-x, y1, z], col, KIND.TRIM, 0.75, 0.1); S.quad([x, y, z1], [x, y, z], [x, y1, z], [x, y1, z1], col, KIND.TRIM, 0.75, 0.1, 0.85); S.quad([-x, y, z], [-x, y, z1], [-x, y1, z1], [-x, y1, z], col, KIND.TRIM, 0.75, 0.1, 0.85); S.quad([-x, y, z1], [x, y, z1], [x, y1, z1], [-x, y1, z1], col, KIND.TRIM, 0.75, 0.1, 0.85); S.quad([x, y, z], [-x, y, z], [-x, y1, z], [x, y1, z], col, KIND.TRIM, 0.75, 0.1, 0.85) }
  const X0 = cab ? z0 + 0.6 : -9.6; for (const [a, b, w, y] of [[X0, X0 + 3.1, 0.98, 3.95], [X0 + 3.7, X0 + 6.2, 0.8, 3.84], [X0 + 7, X0 + 10.4, 0.98, 3.95], [X0 + 11.2, X0 + 13.2, 0.72, 3.82], [X0 + 14.2, Math.min(9.9, X0 + 17.4), 0.98, 3.95]]) { box(w, 3.5, y, a, b, ROOF); for (let z = a + 0.18; z < b - 0.12; z += 0.32) for (const s of [-1, 1]) { const x = (w + 0.006) * s, q: V3[] = [[x, 3.6, z], [x, 3.6, z + 0.16], [x, y - 0.06, z + 0.16], [x, y - 0.06, z]]; if (s > 0) S.quad(q[1], q[0], q[3], q[2], UNDER, KIND.TRIM, 0.9, 0); else S.quad(q[0], q[1], q[2], q[3], UNDER, KIND.TRIM, 0.9, 0) } }
  // End walls with the bellows of the gangway between the cars.
  const end = (z: number, n: number) => { const q = (x: number, y: number, y1: number, d: number, col: V3, rough: number) => { const Z = z + d * n; if (n > 0) S.quad([-x, y, Z], [x, y, Z], [x, y1, Z], [-x, y1, Z], col, KIND.TRIM, rough, 0.1, 0.8); else S.quad([x, y, Z], [-x, y, Z], [-x, y1, Z], [x, y1, Z], col, KIND.TRIM, rough, 0.1, 0.8) }; q(W, 0.86, T, 0, STEEL, 0.5); q(W - 0.08, T, 3.24, 0, STEEL, 0.5); q(W - 0.4, 3.24, 3.52, 0, STEEL, 0.5); for (let k = 0; k < 4; k++) { const d = k * 0.055; box(0.72 - (k & 1) * 0.05, 0.95, 3.02 - (k & 1) * 0.05, Math.min(z + d * n, z + (d + 0.055) * n), Math.max(z + d * n, z + (d + 0.055) * n), rgb(k & 1 ? 0x2b2e31 : 0x4a4e52)) } }
  end(h, 1); if (cab) nose(S, z0, W); else end(z0, -1); if (open) saloon(S, open, z0 + 0.2, h - 0.1); return S.geo()
}
const none = { L: CAR.L, W: CAR.W, H: CAR.H }, one = (g: Geo) => [g, g, g]
export const metroShapes = () => [
  ...[1, -1].flatMap(s => { const n = s > 0 ? 'r' : 'l'; return [{ id: 'metro-cab-' + n, lods: one(fine(true, s)), shape: none }, ...[-1, 1].map(k => ({ id: `metro-cab-${n}${k < 0 ? 'a' : 'b'}`, lods: one(leaves(true, s, k)), shape: none }))] }), { id: 'metro-mid-r', lods: one(fine(false, 1)), shape: none }, ...[-1, 1].map(k => ({ id: `metro-mid-r${k < 0 ? 'a' : 'b'}`, lods: one(leaves(false, 1, k)), shape: none })),
  { id: 'metro-cab', lods: [fine(true, 0), car(true, 1), car(true, 2)], shape: none }, { id: 'metro-mid', lods: [fine(false, 0), car(false, 1), car(false, 2)], shape: none }]

/** One train as other systems see it. */
export interface Train { id: number; x: number; y: number; z: number; /** m/s */ v: number; /** 1 away from Raidurg, -1 towards it */ dir: 1 | -1; /** station it stands in, else -1 */ station: number; /** doors open now, and seconds until it leaves */ doors: boolean; left: number; /** how far the leaves on its left are open, 0 to 1 */ open: number; /** along the line, metres from Raidurg's end */ s: number }
/** Seconds between trains and the hours of service: docs/research/landmarks/metro-stations.md, section 9. guess: 25 s in a station, two minutes to turn round, 60 km/h. */
// Compressed headways and turn time in Miyapur are for play on the short
// terminal section. Operational hours follow the station operator.
export const PLAN = { peak: MIYAPUR ? 125 : 220, slack: MIYAPUR ? 180 : 320, dwell: 25, turn: MIYAPUR ? 48 : 110, vmax: 16.5, a: 0.85, track: 2.0, first: 6, last: 23, /** top of the rails above the deck line, as src/ground/deck.ts draws them */ rail: 0.34 }
export class Metro {
  private p: readonly (readonly number[])[]; private cum: Float32Array; len: number; at: number[] = []; legs: { t: number; dur: number; a: number; b: number; stop: number }[] = []; total = 0; trains: Train[] = []; private o = { x: 0, y: 0, z: 0 }
  constructor(pts: readonly (readonly number[])[]) {
    this.p = pts; this.cum = new Float32Array(pts.length); for (let i = 1; i < pts.length; i++) this.cum[i] = this.cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]); this.len = this.cum[pts.length - 1]
    this.at = STATIONS.map(q => { let b = 1e9, s = 0; for (let i = 0; i + 1 < pts.length; i++) { const [ax, , az] = pts[i], ux = pts[i + 1][0] - ax, uz = pts[i + 1][2] - az, L2 = ux * ux + uz * uz || 1, k = Math.max(0, Math.min(1, ((q.x - ax) * ux + (q.z - az) * uz) / L2)), d = Math.hypot(ax + ux * k - q.x, az + uz * k - q.z); if (d < b) { b = d; s = this.cum[i] + k * Math.sqrt(L2) } } return s })
    const go = (a: number, b: number) => { const D = Math.abs(b - a), full = PLAN.vmax ** 2 / PLAN.a, dur = D > full ? D / PLAN.vmax + PLAN.vmax / PLAN.a : 2 * Math.sqrt(D / PLAN.a); this.legs.push({ t: this.total, dur, a, b, stop: -1 }); this.total += dur }, stand = (k: number, dur: number) => { this.legs.push({ t: this.total, dur, a: this.at[k], b: this.at[k], stop: k }); this.total += dur }
    const far = this.len - 34; let s = far; for (let k = STATIONS.length - 1; k >= 0; k--) { go(s, this.at[k]); stand(k, k ? PLAN.dwell : PLAN.turn); s = this.at[k] } for (let k = 1; k < STATIONS.length; k++) { go(s, this.at[k]); stand(k, PLAN.dwell); s = this.at[k] } go(s, far)
  }
  /** Point on the line, `side` metres to its right. */
  point(s: number, side: number) { const c = this.cum, p = this.p; s = Math.max(0, Math.min(this.len, s)); let lo = 0, hi = c.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= s) lo = m; else hi = m } const a = p[lo], b = p[hi], L = c[hi] - c[lo] || 1, t = (s - c[lo]) / L, dx = (b[0] - a[0]) / L, dz = (b[2] - a[2]) / L, o = this.o; o.x = a[0] + (b[0] - a[0]) * t - dz * side; o.z = a[2] + (b[2] - a[2]) * t + dx * side; o.y = a[1] + (b[1] - a[1]) * t + PLAN.rail; return o }
  /** Which side of the line a train is on: left of its way; after the turn it crosses over beyond the station. */
  side(s: number, dir: number) { if (dir < 0) return PLAN.track; const t = Math.max(0, Math.min(1, (s - this.at[0] - 93) / 52)); return PLAN.track * (1 - 2 * t * t * (3 - 2 * t)) }
  /** When the trains now under way left the far end (seconds, oldest first), and their numbers. */
  private runs: number[] = []; private no: number[] = []; private due = 0; private seq = 0; private t0 = -1; private h0 = -1
  private launch(time: number, hour: number) {
    const gap = hour > 7.5 && hour < 11 || hour > 16.5 && hour < 21 ? PLAN.peak : PLAN.slack, open = hour >= PLAN.first && hour < PLAN.last, dh = Math.abs(hour - this.h0)
    // After the start and after a jump of the clock the line is as if trains had been running all along.
    if (this.t0 < 0 || time < this.t0 || time > this.t0 + 60 || dh > 0.4 && dh < 23.6) { this.runs.length = this.no.length = 0; this.due = (Math.floor(time / gap) + 1) * gap; if (open) for (let t = this.due - Math.ceil(this.total / gap) * gap; t <= time; t += gap) { this.runs.push(t); this.no.push(this.seq++) } }
    else { while (this.runs.length && time > this.runs[0] + this.total) { this.runs.shift(); this.no.shift() } if (time >= this.due) { if (open) { this.runs.push(this.due); this.no.push(this.seq++) } this.due += gap } }
    this.t0 = time; this.h0 = hour
  }
  /** All trains on the line at a moment. The last ones of the evening finish their round. */
  update(time: number, hour: number) {
    this.launch(time, hour); const out = this.trains; let n = 0
    for (let k = this.runs.length - 1; k >= 0; k--) {
      const t = time - this.runs[k]; if (t < 0 || t > this.total) continue; let q = this.legs[0]; for (const l of this.legs) { if (l.t > t) break; q = l } const u = t - q.t, D = Math.abs(q.b - q.a), T = out[n] ??= { id: 0, x: 0, y: 0, z: 0, v: 0, dir: 1, station: -1, doors: false, left: 0, open: 0, s: 0 }; n++
      let d = 0, v = 0; if (q.stop < 0) { const r = Math.min(PLAN.vmax / PLAN.a, q.dur / 2), top = r * PLAN.a; if (u < r) { d = PLAN.a * u * u / 2; v = PLAN.a * u } else if (u > q.dur - r) { const w = q.dur - u; d = D - PLAN.a * w * w / 2; v = PLAN.a * w } else { d = PLAN.a * r * r / 2 + top * (u - r); v = top } }
      const back = this.legs.length / 2, j = this.legs.indexOf(q); T.id = this.no[k]; T.dir = j < back - 0.5 && !(q.stop === 0 && u > q.dur / 2) ? -1 : 1; T.s = q.a + Math.sign(q.b - q.a) * d; T.v = v; T.station = q.stop; T.left = q.stop >= 0 ? q.dur - u : 0; T.open = q.stop < 0 ? 0 : Math.max(0, Math.min(1, (u - 1.2) / 1.8, (q.dur - u - 1.5) / 2)); T.doors = T.open >= 1; const p = this.point(T.s, this.side(T.s, T.dir)); T.x = p.x; T.y = p.y; T.z = p.z
    }
    out.length = n; return out
  }
}
/** What the rolling sound needs of src/audio/api.ts. */
interface Player { loopAt(name: string, x: number, y: number, z: number, o: { ref: number; max: number; gain: number; prio: number }): number; move(h: number, x: number, y: number, z: number): void; level(h: number, gain: number, rate: number): void; stop(h: number): void }
/** One rolling sound for every train within 330 m. It ends when the train is too far away and also when the train is no longer there: at the end of the line, or after a jump of the clock, when all trains are others. */
export class Rolling {
  private on: { id: number; h: number; seen: number }[] = []; private turn = 0
  get count() { return this.on.length }
  step(all: readonly { id: number; x: number; y: number; z: number; v: number }[], a: Player, px: number, pz: number) {
    const now = ++this.turn, on = this.on; for (let k = 0; k < all.length; k++) {
      const t = all[k]; if (Math.hypot(t.x - px, t.z - pz) >= 330) continue; let q = -1; for (let n = 0; n < on.length; n++) if (on[n].id === t.id) { q = n; break }
      if (q < 0) { const h = a.loopAt('metro_roll', t.x, t.y, t.z, { ref: 14, max: 330, gain: 0, prio: 2 }); if (!h) continue; q = on.push({ id: t.id, h, seen: now }) - 1 }
      const e = on[q]; e.seen = now; a.move(e.h, t.x, t.y, t.z); a.level(e.h, 0.85 * Math.min(1.2, t.v / 12), 0.8 + 0.25 * t.v / 14)
    }
    for (let n = on.length - 1; n >= 0; n--) if (on[n].seen !== now) { a.stop(on[n].h); on[n] = on[on.length - 1]; on.pop() }
  }
}
