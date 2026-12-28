import { SURF, SURFACES } from './surfaces.ts'
export interface Hit { y: number; nx: number; ny: number; nz: number; surface: number; deck: number }
export interface Deck { id: string; kind: string; name: string; pts: [number, number, number][]; w: number; thick: number; rail?: string; surf?: number; walk?: [number, number]
  /** all road edges carried; `edge` is the first */ edge?: number; edges?: number[]; /** 1..3, -1 for an underpass */ level?: number
  /** metres along pts [from, to]: solid earth between retaining walls, and boxed-over parts of an underpass */ fill?: [number, number][]; cover?: [number, number][] }
/** The floor between two deck ends that meet at a bend or leave a slit: a level piece bounded by both end lines. `a` and `b` are the deck numbers. */
export interface Landing { a: number; b: number; /** corners in order round the piece */ poly: [number, number][]; /** for each deck end: a point on it, its height, and the direction into the deck */ ends: [number, number, number, number, number][] }
/** Deck ends are cut square, so on the outside of a bend a wedge stays open between two parts. Found once from the deck list, for the wheels here and for the drawn deck in src/ground/deck.ts. */
export function landings(decks: Deck[]): Landing[] {
  const E: { d: number; x: number; y: number; z: number; ux: number; uz: number; hw: number }[] = [], out: Landing[] = []
  decks.forEach((k, d) => { const p = k.pts, n = p.length - 1; if (n < 1 || k.kind === 'metro') return; for (const [a, b] of [[p[0], p[1]], [p[n], p[n - 1]]]) { const x = b[0] - a[0], z = b[2] - a[2], l = Math.hypot(x, z) || 1; E.push({ d, x: a[0], y: a[1], z: a[2], ux: x / l, uz: z / l, hw: k.w / 2 }) } })
  for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) {
    const A = E[i], B = E[j]; if (A.d === B.d || Math.abs(A.x - B.x) > 2.2 || Math.abs(A.z - B.z) > 2.2 || Math.abs(A.y - B.y) > 0.5 || A.ux * B.ux + A.uz * B.uz > 0.72) continue
    const pts = [A, B].flatMap(e => [[e.x - e.uz * e.hw, e.z + e.ux * e.hw], [e.x + e.uz * e.hw, e.z - e.ux * e.hw]] as [number, number][]).sort((p, q) => p[0] - q[0] || p[1] - q[1])
    const turn = (o: number[], p: number[], q: number[]) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]), half = (l: [number, number][]) => { const h: [number, number][] = []; for (const p of l) { while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], p) <= 1e-9) h.pop(); h.push(p) } h.pop(); return h }
    let poly = [...half(pts), ...half([...pts].reverse())]
    for (const e of [A, B]) { const f = (p: [number, number]) => (p[0] - e.x) * e.ux + (p[1] - e.z) * e.uz, cut: [number, number][] = []; poly.forEach((p, k) => { const q = poly[(k + 1) % poly.length], a = f(p), b = f(q); if (a <= 0) cut.push(p); if (a < 0 !== b < 0 && a !== b) { const t = a / (a - b); if (t > 0 && t < 1) cut.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]) } }); poly = cut }
    poly = poly.filter((p, k) => { const q = poly[(k + 1) % poly.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.004 }); let area = 0; poly.forEach((p, k) => { const q = poly[(k + 1) % poly.length]; area += (p[0] * q[1] - q[0] * p[1]) / 2 })
    if (poly.length > 2 && area > 0.004) out.push({ a: A.d, b: B.d, poly, ends: [A, B].map(e => [e.x, e.y, e.z, e.ux, e.uz]) })
  }
  return out
}
/** Height of a landing: from the level of one deck end to that of the other. */
export const landingY = (l: Landing, x: number, z: number) => { const [a, b] = l.ends, p = Math.max(0, -((x - a[0]) * a[3] + (z - a[2]) * a[4])) + 1e-4, q = Math.max(0, -((x - b[0]) * b[3] + (z - b[2]) * b[4])) + 1e-4; return (a[1] * q + b[1] * p) / (p + q) }
/** Is a point on the landing, or at most `m` metres beside it? */
export const onLanding = (l: Landing, x: number, z: number, m = 0) => { const P = l.poly; for (let k = 0; k < P.length; k++) { const a = P[k], b = P[(k + 1) % P.length], ex = b[0] - a[0], ez = b[1] - a[1]; if ((ex * (z - a[1]) - ez * (x - a[0])) < -m * Math.sqrt(ex * ex + ez * ez)) return false } return true }
const HOLE = SURF.hole
const CELL = 16
export type WaterBox = readonly [minX:number, minZ:number, maxX:number, maxZ:number, y:number]
/** Heights of everything one can stand or ride on: the height grid, raised kerbs from the surface raster, and decks (bridges). */
export class Ground {
  x0 = 0; z0 = 0; nx = 0; nz = 0; step = 4; lakeY = -1e9
  h: Int16Array = new Int16Array(0)
  surf = new Map<string, Uint8Array>()
  /** names of the tiles asked for: a new string on every call was most of the garbage here */ private names = new Map<number, string>()
  decks: Deck[] = []
  // deck segments in flat arrays: ax ay az bx by bz halfWidth deck
  private seg = new Float32Array(0)
  private grid = new Map<number, number[]>()
  private raise = new Float32Array(256)
  private lands: Landing[] = []; private landGrid = new Map<number, number[]>()
  readonly hit: Hit = { y: 0, nx: 0, ny: 1, nz: 0, surface: 0, deck: -1 }
  constructor() { for (const s of SURFACES) this.raise[s.id] = s.raise }
  private waters: readonly WaterBox[] = []; /** where `lakeY` holds, when areas with other lakes lie beside it */ private lakeBox: WaterBox | null = null
  /** Different lakes need not share a waterline. Older packs expose a single
   * datum. The surface raster, not elevation alone, tells us where land ends. */
  waterAt(x:number,z:number,surface?:number) {
    if (!this.waters.length) return this.lakeY; const l = this.lakeBox; let own = -Infinity; if (l && x >= l[0] && z >= l[1] && x <= l[2] && z <= l[3]) own = l[4]
    if ((surface ?? this.surfaceAt(x,z)) !== SURF.water) return own
    for (const q of this.waters) if (x>=q[0] && z>=q[1] && x<=q[2] && z<=q[3]) return q[4]
    return own
  }
  setHeights(meta: { x0: number; z0: number; nx: number; nz: number; step: number; lakeY?: number; waters?: readonly WaterBox[]; lakeBox?: WaterBox }, h: Int16Array) {
    this.waters=meta.waters ?? []; this.lakeBox = meta.lakeBox ?? null
    this.x0 = meta.x0; this.z0 = meta.z0; this.nx = meta.nx; this.nz = meta.nz; this.step = meta.step; this.h = h; if (meta.lakeY !== undefined) this.lakeY = meta.lakeY
  }
  /**
   * Segments of one deck meet along the line that halves their bend, so a wheel is always on exactly one of them: no overlap, which
   * would make a step on a slope, and no wedge-shaped hole on the outside of a bend. Per segment, 12 numbers:
   * a (3), b (3), half width, deck, and for each end the normal of its dividing line, scaled to measure metres along the segment.
   */
  setDecks(d: Deck[]) {
    this.decks = d; this.grid.clear(); const out: number[] = []
    d.forEach((k, di) => {
      const p = k.pts.filter((a, i) => !i || Math.hypot(a[0] - k.pts[i - 1][0], a[2] - k.pts[i - 1][2]) > 1e-3), hw = k.w / 2, n = p.length - 1
      const dir = p.slice(0, -1).map((a, i) => { const x = p[i + 1][0] - a[0], z = p[i + 1][2] - a[2], l = Math.hypot(x, z); return [x / l, z / l] })
      const cut = (i: number, q: number) => { // the line between segments i and q, seen from segment i
        const u = dir[i], v = dir[q]; if (!v) return u
        const x = u[0] + v[0], z = u[1] + v[1], c = x * u[0] + z * u[1]; return c < 0.2 ? u : [x / c, z / c] // hairpins: square ends
      }
      for (let i = 0; i < n; i++) {
        const a = p[i], b = p[i + 1], s = cut(i, i - 1), e = cut(i, i + 1), o = out.length, m = hw * 1.2; out.push(a[0], a[1], a[2], b[0], b[1], b[2], hw, di, s[0], s[1], e[0], e[1])
        const x0 = Math.floor((Math.min(a[0], b[0]) - m) / CELL), x1 = Math.floor((Math.max(a[0], b[0]) + m) / CELL)
        const z0 = Math.floor((Math.min(a[2], b[2]) - m) / CELL), z1 = Math.floor((Math.max(a[2], b[2]) + m) / CELL)
        for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) { const key = (gx + 4096) * 8192 + gz + 4096; const l = this.grid.get(key); if (l) l.push(o); else this.grid.set(key, [o]) }
      }
    })
    this.seg = new Float32Array(out); this.lands = landings(d); this.landGrid.clear()
    this.lands.forEach((l, i) => { const X = l.poly.map(p => p[0]), Z = l.poly.map(p => p[1]); for (let gx = Math.floor((Math.min(...X) - 0.1) / CELL); gx <= Math.floor((Math.max(...X) + 0.1) / CELL); gx++) for (let gz = Math.floor((Math.min(...Z) - 0.1) / CELL); gz <= Math.floor((Math.max(...Z) + 0.1) / CELL); gz++) { const key = (gx + 4096) * 8192 + gz + 4096, q = this.landGrid.get(key); if (q) q.push(i); else this.landGrid.set(key, [i]) } })
  }
  /** Bare ground height, without kerbs or decks. */
  base(x: number, z: number) {
    if (!this.nx) return 0
    let u = (x - this.x0) / this.step, v = (z - this.z0) / this.step
    u = u < 0 ? 0 : u > this.nx - 1.001 ? this.nx - 1.001 : u; v = v < 0 ? 0 : v > this.nz - 1.001 ? this.nz - 1.001 : v
    const i = u | 0, j = v | 0, fu = u - i, fv = v - j, k = j * this.nx + i, h = this.h
    return ((h[k] * (1 - fu) + h[k + 1] * fu) * (1 - fv) + (h[k + this.nx] * (1 - fu) + h[k + this.nx + 1] * fu) * fv) * 0.01
  }
  surfaceAt(x: number, z: number) {
    const i = Math.floor(x / 256), j = Math.floor(z / 256), n = (i + 4096) * 8192 + j + 4096; let k = this.names.get(n); if (k === undefined) this.names.set(n, k = i + '_' + j); const t = this.surf.get(k); if (!t) return 0
    return t[(((z - j * 256) * 4) | 0) * 1024 + (((x - i * 256) * 4) | 0)]
  }
  /**
   * What a wheel or foot at height yHint stands on: ground and decks compete, and the highest one at or below yHint + 0.6 wins.
   * The ground does not exist where the raster says `hole` (open underpass trench, solid ramp). If everything is above the
   * hint, the lowest surface there is returned, so nothing can ever fall out of the world. The result object is reused.
   */
  at(x: number, z: number, yHint = 1e9): Hit {
    const r = this.hit, s = this.surfaceAt(x, z), top = yHint + 0.6, y = this.base(x, z), gy = y + this.raise[s], solid = s !== HOLE
    // best: highest at or below top. low: lowest above it, kept as the way out.
    let best = solid && gy <= top ? gy : -Infinity, pick = -1, low = solid && gy > top ? gy : Infinity, lowPick = -1
    const g = this.seg, cell = (Math.floor(x / CELL) + 4096) * 8192 + Math.floor(z / CELL) + 4096, list = this.grid.get(cell)
    if (list) for (let q = 0; q < list.length; q++) {
      const o = list[q], ax = g[o], az = g[o + 2], bx = g[o + 3], bz = g[o + 5], px = x - ax, pz = z - az
      const da = px * g[o + 8] + pz * g[o + 9], db = (bx - x) * g[o + 10] + (bz - z) * g[o + 11], len = da + db; if (da < -0.03 || db < -0.03 || len < 1e-3) continue
      const dx = bx - ax, dz = bz - az, side = px * dz - pz * dx, hw = g[o + 6]; if (side * side > hw * hw * (dx * dx + dz * dz)) continue
      const t = da < 0 ? 0 : db < 0 ? 1 : da / len
      const yy = g[o + 1] + (g[o + 4] - g[o + 1]) * t
      if (yy <= top) { if (yy > best) { best = yy; pick = o } } else if (yy < low) { low = yy; lowPick = o }
    }
    const near = list && this.landGrid.get(cell); if (near) for (let q = 0; q < near.length; q++) { const l = this.lands[near[q]]; if (!onLanding(l, x, z, 0.03)) continue; const yy = landingY(l, x, z); if (yy <= top) { if (yy > best) { best = yy; pick = -2 - near[q] } } else if (yy < low) { low = yy; lowPick = -2 - near[q] } }
    if (best === -Infinity) { if (low === Infinity) best = gy; else { best = low; pick = lowPick } }
    r.y = best
    if (pick < -1) { const l = this.lands[-2 - pick]; r.nx = r.nz = 0; r.ny = 1; r.surface = this.decks[l.a].surf ?? 1; r.deck = l.a } else if (pick < 0) {
      const dx = (this.base(x + 1, z) - this.base(x - 1, z)) / 2, dz = (this.base(x, z + 1) - this.base(x, z - 1)) / 2, l = 1 / Math.sqrt(dx * dx + dz * dz + 1)
      r.nx = -dx * l; r.ny = l; r.nz = -dz * l; r.surface = s; r.deck = -1
    } else {
      const bx = g[pick + 3] - g[pick], bz = g[pick + 5] - g[pick + 2], L = Math.sqrt(bx * bx + bz * bz), sl = (g[pick + 4] - g[pick + 1]) / L, m = 1 / Math.sqrt(sl * sl + 1), d = g[pick + 7]
      r.nx = -bx / L * sl * m; r.ny = m; r.nz = -bz / L * sl * m; r.surface = this.decks[d].surf ?? 1; r.deck = d
    }
    return r
  }
}
