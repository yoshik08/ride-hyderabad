// Compact vertices for everything drawn by the facade material: 24 bytes each in three buffers.
//   u16 x4  x y z (0..1 of the mesh's own size) and cell code (level << 13 | cell)     u16 x2  uv
//   i8  x4  normal and mode                                                          u8  x8  A and B, meaning by mode
// Wall uv: x in bays / 256, y = (metres above the ground floor + 8) / 256.
import { cellHash, CELL, wrapped, type P2, type Plan, type Wall, plantRoom } from './plan.ts'
export const LV = { CITY: 0, NEAR: 1, CLOSE: 2, EXTRA: 3 } as const
/** 0..10 wall with drawn openings by pattern, 32..42 the same wall when its openings are real holes. */
export const MODE = { HOLES: 32, PANE: 17, SHOPS: 18, STILT: 19, LOBBY: 20, ROOF: 21, SIGN: 22, PAINT: 23, SHEET: 24, CLOTH: 25, NET: 26, SHUTTER: 27, PLINTH: 28 } as const
export interface SkinOut { a: Uint16Array; n: Int8Array; c: Uint8Array; index: Uint16Array | Uint32Array; nv: number; ni: number; o: [number, number, number]; s: number; sphere: [number, number, number, number]; /** pieces of 256 m: [first index, count, x, y, z, radius] each */ split?: number[]; /** the same for the rooftop clutter */ clutter?: number[]; /** index count of walls and roofs; rooftop clutter follows */ base?: number }
const grow = <T extends Float32Array | Uint16Array | Uint8Array | Int8Array | Uint32Array>(a: T, n: number): T => { if (n <= a.length) return a; const b = new (a.constructor as any)(Math.max(n, a.length * 2)) as T; b.set(a as any); return b }
export class Skin {
  p = new Float32Array(3 * 4096); q = new Uint16Array(3 * 4096); n = new Int8Array(4 * 4096); c = new Uint8Array(8 * 4096); idx = new Uint32Array(6 * 4096); nv = 0; ni = 0
  private code = 0; private ab = new Uint8Array(8); private nn = [0, 1, 0]; private mode = 0
  cell(level: number, cell: number) { this.code = level << 13 | wrapped(cell); return this }
  attr(a0: number, a1: number, a2: number, a3: number, b0: number, b1: number, b2: number, b3: number) { const t = this.ab; t[0] = a0; t[1] = a1; t[2] = a2; t[3] = a3; t[4] = clamp8(b0); t[5] = clamp8(b1); t[6] = clamp8(b2); t[7] = clamp8(b3); return this }
  /** Attributes shared by all faces of a wall. */
  wall(pl: Plan, w: Wall, bw = w.bw, seed = w.seed) { return this.attr(pl.si | (plantRoom(pl.rec) ? 0 : w.kind) << 5, pl.pal | pl.scheme << 3 | pl.age << 6, seed & 255, seed >> 8, pl.lv, bw * 32, pl.gh * 32, pl.fh * 32) }
  face(mode: number, nx: number, ny: number, nz: number) { this.mode = mode; const l = 127 / (Math.hypot(nx, ny, nz) || 1); this.nn[0] = Math.round(nx * l); this.nn[1] = Math.round(ny * l); this.nn[2] = Math.round(nz * l); return this }
  /** uv given in 0..1 of 16 bits. */
  v(x: number, y: number, z: number, u: number, v: number) {
    const i = this.nv++; if (i * 8 + 8 > this.c.length) { this.p = grow(this.p, i * 3 + 3); this.q = grow(this.q, i * 3 + 3); this.n = grow(this.n, i * 4 + 4); this.c = grow(this.c, i * 8 + 8) }
    const p = this.p, q = this.q, n = this.n; p[i * 3] = x; p[i * 3 + 1] = y; p[i * 3 + 2] = z; q[i * 3] = this.code; q[i * 3 + 1] = u < 0 ? 0 : u > 1 ? 65535 : u * 65535 + 0.5; q[i * 3 + 2] = v < 0 ? 0 : v > 1 ? 65535 : v * 65535 + 0.5
    n[i * 4] = this.nn[0]; n[i * 4 + 1] = this.nn[1]; n[i * 4 + 2] = this.nn[2]; n[i * 4 + 3] = this.mode; this.c.set(this.ab, i * 8); return i
  }
  tri(a: number, b: number, c: number) { if (this.ni + 3 > this.idx.length) this.idx = grow(this.idx, this.ni + 3); this.idx[this.ni++] = a; this.idx[this.ni++] = b; this.idx[this.ni++] = c }
  /** Upright panel on a wall: from s0 to s1 metres along it, y0 to y1 metres above yb, `off` metres out of its plane. */
  panel(w: Wall, yb: number, s0: number, s1: number, y0: number, y1: number, mode: number, off = 0, bw = w.bw) {
    if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3) return this
    const ox = w.ax + w.nx * off, oz = w.az + w.nz * off, u0 = s0 / bw / 256, u1 = s1 / bw / 256, v0 = (y0 + 8) / 256, v1 = (y1 + 8) / 256; this.face(mode, w.nx, 0, w.nz)
    const x0 = ox + w.dx * s0, z0 = oz + w.dz * s0, x1 = ox + w.dx * s1, z1 = oz + w.dz * s1
    const a = this.v(x0, yb + y0, z0, u0, v0), b = this.v(x1, yb + y0, z1, u1, v0), c = this.v(x1, yb + y1, z1, u1, v1), d = this.v(x0, yb + y1, z0, u0, v1); this.tri(a, b, c); this.tri(a, c, d); return this
  }
  /** Any flat quad, counter-clockwise from the front, uv in metres (0..256). */
  quad(a: readonly number[], b: readonly number[], c: readonly number[], d: readonly number[], mode: number, u0 = 0, v0 = 0, u1 = 1, v1 = 1, raw = false) {
    const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2], fx = d[0] - a[0], fy = d[1] - a[1], fz = d[2] - a[2], k = raw ? 1 : 1 / 256
    this.face(mode, ey * fz - ez * fy, ez * fx - ex * fz, ex * fy - ey * fx)
    const A = this.v(a[0], a[1], a[2], u0 * k, v0 * k), B = this.v(b[0], b[1], b[2], u1 * k, v0 * k), C = this.v(c[0], c[1], c[2], u1 * k, v1 * k), D = this.v(d[0], d[1], d[2], u0 * k, v1 * k); this.tri(A, B, C); this.tri(A, C, D); return this
  }
  /** Level polygon facing up; uv are metres from its first corner's 64 m cell. Ear clipping. */
  cap(poly: readonly P2[], y: number, mode: number) {
    this.face(mode, 0, 1, 0); const ux = Math.floor(poly[0][0] / CELL) * CELL - 96, uz = Math.floor(poly[0][1] / CELL) * CELL - 96, ids = poly.map(q => this.v(q[0], y, q[1], (q[0] - ux) / 256, (q[1] - uz) / 256)), t = ears(poly)
    for (let i = 0; i < t.length; i += 3) this.tri(ids[t[i]], ids[t[i + 1]], ids[t[i + 2]]); return this
  }
  /** Box without a floor on a building axis (unit vector ox, oz), middle x z, half sizes. */
  box(x: number, y0: number, y1: number, z: number, hw: number, hd: number, ox: number, oz: number, mode: number) {
    const c: P2[] = [[-hw, -hd], [-hw, hd], [hw, hd], [hw, -hd]].map(([u, v]) => [x + ox * u - oz * v, z + oz * u + ox * v] as P2)
    for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4], L = Math.hypot(b[0] - a[0], b[1] - a[1]); this.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], mode, 0, 0, L, y1 - y0) }
    this.quad([c[0][0], y1, c[0][1]], [c[1][0], y1, c[1][1]], [c[2][0], y1, c[2][1]], [c[3][0], y1, c[3][1]], mode, 0, 0, 2 * hw, 2 * hd); return this
  }
  get tris() { return this.ni / 3 }
  /** Bounding ball of everything from vertex v0 on. */
  ball(v0: number) { const p = this.p, b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = v0 * 3; i < this.nv * 3; i += 3) for (let k = 0; k < 3; k++) { const v = p[i + k]; if (v < b[k]) b[k] = v; if (v > b[k + 3]) b[k + 3] = v } return [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2, Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2] }
  out(): SkinOut | null {
    const n = this.nv; if (!this.ni) return null; const p = this.p; let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9
    for (let i = 0; i < n * 3; i += 3) { const x = p[i], y = p[i + 1], z = p[i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z }
    const s = Math.max(x1 - x0, y1 - y0, z1 - z0, 1), k = 65535 / s, a = new Uint16Array(n * 6), q = this.q
    for (let i = 0; i < n; i++) { a[i * 6] = (p[i * 3] - x0) * k + 0.5; a[i * 6 + 1] = (p[i * 3 + 1] - y0) * k + 0.5; a[i * 6 + 2] = (p[i * 3 + 2] - z0) * k + 0.5; a[i * 6 + 3] = q[i * 3]; a[i * 6 + 4] = q[i * 3 + 1]; a[i * 6 + 5] = q[i * 3 + 2] }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2
    return { a, n: this.n.slice(0, n * 4), c: this.c.slice(0, n * 8), index: n < 65536 ? new Uint16Array(this.idx.subarray(0, this.ni)) : this.idx.slice(0, this.ni), nv: n, ni: this.ni, o: [x0, y0, z0], s, sphere: [cx, cy, cz, Math.hypot(x1 - cx, y1 - cy, z1 - cz)] }
  }
}
const clamp8 = (v: number) => v < 0 ? 0 : v > 255 ? 255 : Math.round(v)
export const buffersOf = (s: SkinOut | null) => s ? [s.a.buffer, s.n.buffer, s.c.buffer, s.index.buffer] : []
/** Ear clipping of a simple counter-clockwise (seen from above) polygon; triangles face up. */
export function ears(p: readonly P2[]): number[] {
  const l = p.map((_, i) => i), out: number[] = [], cr = (o: number, s: number, t: number) => (p[s][0] - p[o][0]) * (p[t][1] - p[o][1]) - (p[s][1] - p[o][1]) * (p[t][0] - p[o][0]); let guard = p.length * p.length
  while (l.length > 2 && guard-- > 0) { let cut = false; for (let i = 0; i < l.length; i++) {
    const A = l[(i + l.length - 1) % l.length], B = l[i], C = l[(i + 1) % l.length]; if (l.length > 3 && cr(A, B, C) >= -1e-7) continue
    let ok = true; if (l.length > 3) for (const k of l) if (k !== A && k !== B && k !== C && cr(A, B, k) <= 0 && cr(B, C, k) <= 0 && cr(C, A, k) <= 0) { ok = false; break }
    if (ok) { out.push(A, B, C); l.splice(i, 1); cut = true; break } } if (!cut) { out.push(l[0], l[1], l[2]); l.splice(1, 1) } }
  return out
}
export { cellHash }
