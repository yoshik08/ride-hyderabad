// Geometry builder shared by landmarks, buildings and props. Pure data: safe in a worker. One vertex layout, so anything
// built with it merges into one draw per bucket.
export type V3 = readonly [number, number, number]
export type RGB = readonly [number, number, number]
/**
 * Surface look of a face. Colours are sRGB hex numbers. `tex` is a key of TEX in texindex.ts; uv are metres.
 * With a `tex` and no `col` the texture keeps its own colour; with both, the texture is tinted so that its average is `col`.
 * Every parameter is explained in docs/research/materials.md.
 */
export interface Look { tex?: number; col?: number; /** 0..1 */ rough?: number; metal?: number; /** light given off at night, 0..1 */ glow?: number; /** 0..1, bump strength */ bump?: number
  /** 0 new and clean .. 1 neglected: rain streaks, dust, bleaching. Default 0.4 */ age?: number; /** texture by world position on three axes, for organic shapes; uv are ignored */ tri?: boolean
  /** cut bucket only: metres from one bar to the next (0.01..1.8), and the share of it that is solid, 0..1 */ pitch?: number; fill?: number }
export const BUCKET = { SOLID: 0, GLASS: 1, CUT: 2 } as const
/** Patterns of the cut bucket: `m.look({ tex: PATTERN.bars, pitch: 0.12, fill: 0.15, col: 0x333333 }, BUCKET.CUT)`. uv are metres. */
export const PATTERN = { /** upright bars */ bars: 0, /** level slats */ slats: 1, /** square welded mesh */ mesh: 2, /** chain-link */ chain: 3, /** shade net and scaffold net */ net: 4, /** perforated sheet */ holes: 5 } as const
/** What is behind the glass. */
export const ROOMS = { office: 0, flat: 1, shop: 2, lobby: 3, empty: 4, dark: 5 } as const
/** Ready glass types: `m.glass(...GLASS.blue)`; [tint, mirror]. Take the one nearest to the photo. */
/** For office glass take a type of `PANE` (src/core/glass.ts, docs/research/glass.md): `darkBlue` and `black` here came out too bright and too blue beside the real buildings. */
export const GLASS = { blueGreen: [0x5d9a98, 0.55], blue: [0x3f73a6, 0.7], darkBlue: [0x1f3f6b, 0.85], bronze: [0x8a6a4a, 0.55], grey: [0x7d8488, 0.5], black: [0x2c3238, 0.7], silver: [0xaab4ba, 0.95], clear: [0xdfe9e6, 0.12], green: [0x5a8a6a, 0.45] } as const
export interface GlassOpt { /** kind of rooms, see ROOMS */ rooms?: number; /** opaque share of each floor height above the ceiling, 0..0.5; default 0.2 */ spandrel?: number
  /** ceramic print: 0 none, 1 dots that fade in from the bottom and the top, 2 fine level lines, 3 even dots */ frit?: number; /** joints at whole uv drawn by the shader: 0 none (you model mullions), 1 thin dark silicone joint (default), 2 aluminium cap, 3 caps only at floors */ joints?: number }
const srgb = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }, clamp1 = (v: number) => v < 0 ? 0 : v > 1 ? 1 : v
export const VERT_BYTES = 28
/**
 * 28 bytes a vertex in two buffers that go to the GPU as they are.
 * `pos`: f32x3, alone, so that shadow passes read nothing else.
 * `att`: 16 signed bytes b, each holding a value 0..254 as b + 127 (normals plain signed):
 *   0-2 normal, 3 metres below the top of the wall x 4 (254 = no wall), 4-7 uv as two 16-bit numbers (high, low, high, low) times 2^e,
 *   8-10 colour (linear, square-root coded; 254 254 254 = the texture's own colour), 11 glow, 12 texture layer (+127 triplanar), 13 roughness,
 *   14 metal * 16 + age, 15 bump * 16 + e. Glass: 11 spandrel + frit * 8 + joints * 32, 12 mirror, 13 lit, 14 seed, 15 rooms * 16 + e.
 */
export class Bucket {
  pos = new Float32Array(3 * 1024); att = new Int8Array(16 * 1024); idx = new Uint32Array(4096); nv = 0; ni = 0; box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, c: number, p: number, top = 254) {
    const n = this.nv; if ((n + 1) * 3 > this.pos.length) { const f = new Float32Array(this.pos.length * 2); f.set(this.pos); this.pos = f; const a = new Int8Array(this.att.length * 2); a.set(this.att); this.att = a }
    const P = this.pos, B = this.box; P[n * 3] = x; P[n * 3 + 1] = y; P[n * 3 + 2] = z
    if (x < B[0]) B[0] = x; if (y < B[1]) B[1] = y; if (z < B[2]) B[2] = z; if (x > B[3]) B[3] = x; if (y > B[4]) B[4] = y; if (z > B[5]) B[5] = z
    const a = this.att, o = n * 16, au = u < 0 ? -u : u, av = v < 0 ? -v : v, e = Math.min(15, 32 - Math.clz32(Math.max(0, Math.ceil(au > av ? au : av) - 1))), k = 32512 / (1 << e), U = Math.round(u * k), V = Math.round(v * k), uh = Math.round(U / 255), vh = Math.round(V / 255)
    a[o] = Math.round(nx * 127); a[o + 1] = Math.round(ny * 127); a[o + 2] = Math.round(nz * 127); a[o + 3] = top - 127; a[o + 4] = uh; a[o + 5] = U - uh * 255; a[o + 6] = vh; a[o + 7] = V - vh * 255
    a[o + 8] = (c & 255) - 127; a[o + 9] = (c >>> 8 & 255) - 127; a[o + 10] = (c >>> 16 & 255) - 127; a[o + 11] = (c >>> 24) - 127; a[o + 12] = (p & 255) - 127; a[o + 13] = (p >>> 8 & 255) - 127; a[o + 14] = (p >>> 16 & 255) - 127; a[o + 15] = (p >>> 24 & 240 | e) - 127
    return this.nv++
  }
  tri(a: number, b: number, c: number) { if (this.ni + 3 > this.idx.length) { const i = new Uint32Array(this.idx.length * 2); i.set(this.idx); this.idx = i } this.idx[this.ni++] = a; this.idx[this.ni++] = b; this.idx[this.ni++] = c }
  /** Trimmed copies. From a worker: `postMessage(built, transfer(built))`. */
  out() { return { pos: this.pos.slice(0, this.nv * 3), att: this.att.slice(0, this.nv * 16), index: this.nv < 65536 ? new Uint16Array(this.idx.subarray(0, this.ni)) : this.idx.slice(0, this.ni), nv: this.nv, ni: this.ni, box: this.box } }
}
export const transfer = (b: Built[]) => b.flatMap(k => [k.pos.buffer, k.att.buffer, k.index.buffer] as ArrayBuffer[])
export type Built = ReturnType<Bucket['out']>
export class Mesher {
  readonly b = [new Bucket(), new Bucket(), new Bucket()]
  private m = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]; private stack: number[][] = []; private c = 0xffffffff | 0; private p = 0; private k = 0
  /** Current look; stays until changed. */
  look(l: Look, bucket = 0) {
    const h = l.col ?? 0xffffff, own = l.col === undefined ? 254 : 253, q = (v: number) => Math.min(own, Math.round(Math.sqrt(srgb(v)) * 254)), n = (v: number) => Math.round(clamp1(v) * 14)
    this.c = q(h >> 16 & 255) | q(h >> 8 & 255) << 8 | q(h & 255) << 16 | Math.round(clamp1(l.glow ?? 0) * 254) << 24
    this.p = Math.min(126, l.tex ?? 0) + (l.tri ? 127 : 0) | Math.round(clamp1(l.rough ?? 0.85) * 254) << 8 | (n(l.metal ?? 0) << 4 | n(l.age ?? 0.4)) << 16 | n(l.bump ?? 1) << 28; this.k = bucket
    if (bucket === BUCKET.CUT) this.p = this.p & 0x0fffff00 | (l.tex ?? 0) & 7 | Math.max(0, Math.min(30, Math.round(Math.log2((l.pitch ?? 0.12) / 0.01) * 4))) << 3 | Math.max(1, n(l.fill ?? 0.2)) << 28; return this
  }
  /** Curtain-wall glass. uv are bays and floors. tint: glass colour; mirror 0..1: how much it reflects; lit: share of rooms lit at night; seed varies rooms. */
  glass(tint: number, mirror = 0.6, lit = 0.45, seed = 0, o: GlassOpt = {}) {
    this.look({ col: tint }, BUCKET.GLASS); const s = Math.round(Math.min(0.5, Math.max(0, o.spandrel ?? 0.2)) * 14)
    this.c = this.c & 0xffffff | (s | (o.frit ?? 0) << 3 | (o.joints ?? 1) << 5) << 24
    this.p = Math.round(clamp1(mirror) * 254) | Math.round(clamp1(lit) * 254) << 8 | Math.abs(Math.round(seed)) % 255 << 16 | (o.rooms ?? 0) << 28; return this
  }
  push() { this.stack.push(this.m.slice()); return this } pop() { this.m = this.stack.pop()!; return this }
  move(x: number, y: number, z: number) { const m = this.m; m[9] += m[0] * x + m[3] * y + m[6] * z; m[10] += m[1] * x + m[4] * y + m[7] * z; m[11] += m[2] * x + m[5] * y + m[8] * z; return this }
  /** Turn about the upright axis; positive heading turns clockwise seen from above, as compass headings do. */
  turn(deg: number) { const a = -deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), m = this.m; for (let i = 0; i < 3; i++) { const x = m[i], z = m[6 + i]; m[i] = x * c - z * s; m[6 + i] = x * s + z * c } return this }
  tilt(degX: number) { const a = degX * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), m = this.m; for (let i = 0; i < 3; i++) { const y = m[3 + i], z = m[6 + i]; m[3 + i] = y * c + z * s; m[6 + i] = -y * s + z * c } return this }
  roll(degZ: number) { const a = degZ * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), m = this.m; for (let i = 0; i < 3; i++) { const x = m[i], y = m[3 + i]; m[i] = x * c + y * s; m[3 + i] = -x * s + y * c } return this }
  /** Adds one vertex in the current frame. `top`: metres below the upper edge of the wall, for rain streaks. */
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, top = 63.5) {
    const m = this.m; let X = m[0] * nx + m[3] * ny + m[6] * nz, Y = m[1] * nx + m[4] * ny + m[7] * nz, Z = m[2] * nx + m[5] * ny + m[8] * nz; const l = 1 / (Math.sqrt(X * X + Y * Y + Z * Z) || 1)
    return this.b[this.k].vert(m[0] * x + m[3] * y + m[6] * z + m[9], m[1] * x + m[4] * y + m[7] * z + m[10], m[2] * x + m[5] * y + m[8] * z + m[11], X * l, Y * l, Z * l, u, v, this.c, this.p, top < 63.5 ? Math.round(top * 4) : 254)
  }
  tri(a: number, b: number, c: number) { this.b[this.k].tri(a, b, c); return this }
  /** Quad a b c d, counter-clockwise from the front. uv run from (u0,v0) at a to (u1,v1) at c. Default uv are metres. */
  quad(a: V3, b: V3, c: V3, d: V3, u0 = 0, v0 = 0, u1 = NaN, v1 = NaN) {
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]]
    if (u1 !== u1) u1 = u0 + Math.hypot(e[0], e[1], e[2]); if (v1 !== v1) v1 = v0 + Math.hypot(f[0], f[1], f[2])
    const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = 1 / (Math.hypot(n[0], n[1], n[2]) || 1); n[0] *= l; n[1] *= l; n[2] *= l
    // Upright faces taller than half a metre remember how far each corner is below their upper edge.
    const m = this.m, Y = (q: V3) => m[1] * q[0] + m[4] * q[1] + m[7] * q[2], ya = Y(a), yb = Y(b), yc = Y(c), yd = Y(d), hi = Math.max(ya, yb, yc, yd), wall = Math.abs(m[1] * n[0] + m[4] * n[1] + m[7] * n[2]) < 0.35 && hi - Math.min(ya, yb, yc, yd) > 0.5
    const A = this.v(a[0], a[1], a[2], n[0], n[1], n[2], u0, v0, wall ? hi - ya : 99), B = this.v(b[0], b[1], b[2], n[0], n[1], n[2], u1, v0, wall ? hi - yb : 99), C = this.v(c[0], c[1], c[2], n[0], n[1], n[2], u1, v1, wall ? hi - yc : 99), D = this.v(d[0], d[1], d[2], n[0], n[1], n[2], u0, v1, wall ? hi - yd : 99)
    return this.tri(A, B, C).tri(A, C, D)
  }
  /** Box by its middle (x, z) and bottom y. `skip` letters leave faces out: n s e w (facing -z +z +x -x), t b. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, skip = 'b') {
    const a = x - w / 2, b = x + w / 2, c = z - d / 2, e = z + d / 2, t = y + h
    if (!skip.includes('s')) this.quad([a, y, e], [b, y, e], [b, t, e], [a, t, e]); if (!skip.includes('n')) this.quad([b, y, c], [a, y, c], [a, t, c], [b, t, c])
    if (!skip.includes('e')) this.quad([b, y, e], [b, y, c], [b, t, c], [b, t, e]); if (!skip.includes('w')) this.quad([a, y, c], [a, y, e], [a, t, e], [a, t, c])
    if (!skip.includes('t')) this.quad([a, t, e], [b, t, e], [b, t, c], [a, t, c]); if (!skip.includes('b')) this.quad([a, y, c], [b, y, c], [b, y, e], [a, y, e]); return this
  }
  /** A wall ribbon along a ground path (x,z points), from y0 to y1; front is to the right of travel when `right`. */
  wall(path: readonly (readonly [number, number])[], y0: number, y1: number, closed = false, uScale = 1, vScale = 1) {
    let u = 0; const n = path.length, m = closed ? n : n - 1
    for (let i = 0; i < m; i++) { const p = path[i], q = path[(i + 1) % n], L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < 1e-4) continue; this.quad([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], u * uScale, 0, (u + L) * uScale, (y1 - y0) * vScale); u += L } return this
  }
  /** Flat polygon at height y, facing up (or down). Simple polygons only; ear clipping. */
  cap(poly: readonly (readonly [number, number])[], y: number, up = true) {
    let a = 0; const n = poly.length; for (let i = 0, j = n - 1; i < n; j = i++) a += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1]
    const p = a < 0 ? poly : [...poly].reverse(), ids = p.map(q => this.v(q[0], y, q[1], 0, up ? 1 : -1, 0, q[0], q[1])), l = p.map((_, i) => i); let guard = n * n
    const cr = (o: number, s: number, t: number) => (p[s][0] - p[o][0]) * (p[t][1] - p[o][1]) - (p[s][1] - p[o][1]) * (p[t][0] - p[o][0])
    while (l.length > 2 && guard-- > 0) for (let i = 0; i < l.length; i++) {
      const A = l[(i + l.length - 1) % l.length], B = l[i], C = l[(i + 1) % l.length]; if (l.length > 3 && cr(A, B, C) >= 0) continue
      let ok = true; if (l.length > 3) for (const k of l) if (k !== A && k !== B && k !== C && cr(A, B, k) <= 0 && cr(B, C, k) <= 0 && cr(C, A, k) <= 0) { ok = false; break }
      if (ok) { if (up) this.tri(ids[A], ids[B], ids[C]); else this.tri(ids[C], ids[B], ids[A]); l.splice(i, 1); break }
    } return this
  }
  /** Upright prism: walls and roof. The polygon may run either way. */
  prism(poly: readonly (readonly [number, number])[], y0: number, y1: number, roof = true) { let a = 0; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1]; this.wall(a < 0 ? poly : [...poly].reverse(), y0, y1, true); if (roof) this.cap(poly, y1); return this }
  /** Round or many-sided bar between two points, radii r0 and r1. */
  bar(a: V3, b: V3, r0: number, r1 = r0, sides = 8, caps = false) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(d[0], d[1], d[2]) || 1; d[0] /= L; d[1] /= L; d[2] /= L
    const h = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]; let e = [d[1] * h[2] - d[2] * h[1], d[2] * h[0] - d[0] * h[2], d[0] * h[1] - d[1] * h[0]]; const el = Math.hypot(e[0], e[1], e[2]); e = e.map(v => v / el); const f = [d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0]]
    let pa = 0, pb = 0; for (let i = 0; i <= sides; i++) { const t = i / sides * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), x = e[0] * c + f[0] * s, y = e[1] * c + f[1] * s, z = e[2] * c + f[2] * s, u = i / sides * 2 * Math.PI * r0, A = this.v(a[0] + x * r0, a[1] + y * r0, a[2] + z * r0, x, y, z, u, 0), B = this.v(b[0] + x * r1, b[1] + y * r1, b[2] + z * r1, x, y, z, u, L); if (i) this.strip(pa,pb,A,B,r0,r1); pa = A; pb = B }
    if (caps) for (const [q, r, s] of [[a, r0, -1], [b, r1, 1]] as const) { if (r===0) continue; const c = this.v(q[0], q[1], q[2], d[0] * s, d[1] * s, d[2] * s, 0, 0); let pr = 0; for (let i = 0; i <= sides; i++) { const t = i / sides * Math.PI * 2, C = Math.cos(t) * r, S = Math.sin(t) * r, w = this.v(q[0] + e[0] * C + f[0] * S, q[1] + e[1] * C + f[1] * S, q[2] + e[2] * C + f[2] * S, d[0] * s, d[1] * s, d[2] * s, C, S); if (i) s > 0 ? this.tri(c, pr, w) : this.tri(c, w, pr); pr = w } } return this
  }
  // Consecutive samples on a ring of radius zero coincide. Retain the
  // original seam UVs and normals, but submit only the triangle with area.
  private strip(pa:number,pb:number,a:number,b:number,r0:number,r1:number) {
    if(r0!==0)this.tri(pa,a,b)
    if(r1!==0)this.tri(pa,b,pb)
  }
  /** Turned shape: profile of [radius, height] pairs about the upright axis at (x, z). */
  lathe(x: number, y: number, z: number, prof: readonly (readonly [number, number])[], sides = 16) {
    for (let k = 0; k + 1 < prof.length; k++) { const [r0, h0] = prof[k], [r1, h1] = prof[k + 1], sl = Math.hypot(h1 - h0, r0 - r1) || 1, ny = (r0 - r1) / sl, nr = (h1 - h0) / sl; let pa = 0, pb = 0; for (let i = 0; i <= sides; i++) { const t = -i / sides * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), A = this.v(x + c * r0, y + h0, z + s * r0, c * nr, ny, s * nr, i / sides * 6.283 * Math.max(r0, r1), h0), B = this.v(x + c * r1, y + h1, z + s * r1, c * nr, ny, s * nr, i / sides * 6.283 * Math.max(r0, r1), h1); if (i) this.strip(pa,pb,A,B,r0,r1); pa = A; pb = B } } return this
  }
  /** Sweeps a cross-section (right, up) along a 3D path, staying upright. */
  sweep(path: readonly V3[], prof: readonly (readonly [number, number])[], closedProf = true) {
    const n = path.length, P = prof.length, rows: V3[][] = []
    for (let i = 0; i < n; i++) { const a = path[Math.max(0, i - 1)], b = path[Math.min(n - 1, i + 1)]; let dx = b[0] - a[0], dz = b[2] - a[2]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; rows.push(prof.map(q => [path[i][0] - dz * q[0], path[i][1] + q[1], path[i][2] + dx * q[0]] as const)) }
    let s = 0; for (let i = 0; i + 1 < n; i++) { const L = Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1], path[i + 1][2] - path[i][2]); let w = 0; for (let k = 0; k < (closedProf ? P : P - 1); k++) { const q = (k + 1) % P, W = Math.hypot(prof[q][0] - prof[k][0], prof[q][1] - prof[k][1]); this.quad(rows[i][k], rows[i][q], rows[i + 1][q], rows[i + 1][k], w, s, w + W, s + L); w += W } s += L } return this
  }
  get tris() { return this.b.reduce((n, k) => n + k.ni / 3, 0) }
  out(): Built[] { return this.b.map(k => k.out()) }
}
