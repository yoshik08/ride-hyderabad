// Where people can walk: one strip along each side of every road, found by looking sideways on the 0.25 m surface raster,
// joined round street corners and over side-road mouths. Pure data and maths, no three.js, so node can test it.
import { rim } from '../core/geo.ts'
/** Metres past the border of the map, negative inside. Only the rider is held back there. */
export const beyond = (x: number, z: number) => -rim(x, z)
export interface NetEdge { id: number; a: number; b: number; pts: readonly (readonly [number, number, number])[]; w: number; oneway: boolean; cls: string; len: number; cum: Float32Array; bridge: boolean; tunnel: boolean; layer: number; lanes: number }
export interface NetWorld {
  edges: readonly NetEdge[]; nodes: readonly (readonly number[])[]
  /** once a frame: forget which ground tile was used last */ fresh?(): void
  /** surface id at a point (see core/surfaces.ts), or -1 where the raster is not loaded */ surf(x: number, z: number): number
  /** height of what one stands on at or just below y */ height(x: number, z: number, y: number): number
  /** bridge deck number at a point, or -1 */ deck(x: number, z: number, y: number): number
  /** width of the deck and of its footpaths: [w, left, right] */ deckWalk(d: number): readonly [number, number, number]
  /** a flower bed, hedge or steep bank: nobody strolls through it. May be missing */ soft?(x: number, z: number): boolean
  /** a shrub hangs over this place, whatever the ground is. May be missing */ bush?(x: number, z: number): boolean
  /** pushes a circle out of what is solid there: true if it touched something */ push?(x: number, y: number, z: number, r: number, out: Float32Array): boolean
  /** inside a pillar or in a gap too narrow for a person */ boxed?(x: number, y: number, z: number): boolean
  /** how many walls higher than a person stand between two points */ between?(x: number, z: number, X: number, Z: number, y: number): number
  /** a number that changes when solid things come or go anywhere. Without it the lines are never led round them */ walls?(): number
  /** a number that stands for the solid things that touch this circle: the same as long as nothing changes just here. May be missing */ wallsNear?(x: number, z: number, r: number): number
}
/** Kinds of a strip sample. */
export const LANE = { NONE: 0, ROAD: 1, PATH: 2 } as const
export interface Strip {
  id: number; edge: number; /** +1 right of a -> b, -1 left, 0 a footway of its own */ side: number; n: number; ds: number
  /** the lane on the footpath or shoulder */ x: Float32Array; z: Float32Array; /** the lane on the edge of the carriageway */ rx: Float32Array; rz: Float32Array
  y: Float32Array; kind: Uint8Array; /** half the free width beside the path lane */ half: Float32Array; /** first and last usable distance along the edge */ s0: number; s1: number
  /** share of samples with a real path */ paved: number; ok: boolean; /** influence of each kind of place, filled by the crowd */ inf: Float32Array | null; elevated: boolean
  /** 1 where nobody gets past what is solid, neither on the path nor on the edge of the road */ shut: Uint8Array
  /** the line before it was led round solid things: x, z, x and z of the road lane, half width, kind */ base: Float32Array | null
  /** `walls()` when it was last looked at, and the next sample to look at */ walls: number; at: number
  /** `walls()` and the solid things beside it when the look now under way began */ seen: number; near: number
}
export interface Pt { x: number; z: number; tx: number; tz: number; y: number; kind: number; half: number }
export const isRoad = (s: number) => s === 1 || s === 2 || s === 3
const isPath = (s: number) => s === 6 || s === 7 || s === 10 || s === 12
const isOpen = (s: number) => s === 4 || s === 5 || s === 13 || s === 14 || s === 15 || s === 16
const isMedian = (s: number) => s === 8 || s === 9 || s === 11
export const walkable = (s: number) => isPath(s) || isOpen(s)
const CELL = 64, STEP = 0.25, ALONG = [0, 0.17, 0.33, 0.5, 0.67, 0.83, 1]
export class Net {
  w: NetWorld; strips = new Map<number, Strip | null>(); private grid = new Map<number, number[]>(); private out: number[][] = []; private links = new Map<number, Link>(); built = 0
  constructor(w: NetWorld) {
    this.w = w; this.out = w.nodes.map(() => [])
    for (const e of w.edges) {
      this.out[e.a]?.push(e.id); if (e.b !== e.a) this.out[e.b]?.push(e.id)
      const seen = new Set<number>(); for (const p of e.pts) { const k = this.key(Math.floor(p[0] / CELL), Math.floor(p[2] / CELL)); if (seen.has(k)) continue; seen.add(k); const l = this.grid.get(k); if (l) l.push(e.id); else this.grid.set(k, [e.id]) }
    }
  }
  private key(i: number, j: number) { return (i + 512) * 1024 + j + 512 }
  /** Edge numbers with a point within about r. */
  near(x: number, z: number, r: number, out: Set<number>) {
    out.clear(); for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) { const l = this.grid.get(this.key(i, j)); if (l) for (const e of l) out.add(e) } return out
  }
  /** Built strip, null if this side cannot be walked, undefined while the ground there is not loaded. */
  get(id: number): Strip | null | undefined { return this.strips.get(id) }
  ids(e: NetEdge): number[] { return e.cls === 'foot' ? [e.id * 2] : [e.id * 2, e.id * 2 + 1] }
  has(eid: number) { return this.strips.has(eid * 2) && (this.w.edges[eid].cls === 'foot' || this.strips.has(eid * 2 + 1)) }
  /** Builds the strips of an edge if its ground is loaded, with `half` one side of the road a call. Returns false while the ground is missing. */
  build(eid: number, half = false): boolean {
    const e = this.w.edges[eid]; if (this.has(eid)) return true
    if (e.tunnel || e.pts.length < 2 || e.len < 1.5) { for (const i of this.ids(e)) this.strips.set(i, null); return true }
    const mid = e.pts[e.pts.length >> 1], a = e.pts[0], b = e.pts[e.pts.length - 1]
    for (const p of [a, mid, b]) if (this.w.surf(p[0], p[2]) < 0) return false
    this.built++; if (e.cls === 'foot') this.strips.set(eid * 2, this.make(e, 0)); else { const first = !this.strips.has(eid * 2); if (first) this.strips.set(eid * 2, this.make(e, -1)); if (!first || !half) this.strips.set(eid * 2 + 1, this.make(e, 1)) } return true
  }
  /** Forgets strips whose tile went away, so that they are looked at again. */
  drop(eid: number) { this.strips.delete(eid * 2); this.strips.delete(eid * 2 + 1) }
  private make(e: NetEdge, side: number): Strip | null {
    const W = this.w, n = Math.max(2, Math.ceil(e.len / 3) + 1), ds = e.len / (n - 1), s: Strip = { id: e.id * 2 + (side > 0 ? 1 : 0), edge: e.id, side, n, ds, x: new Float32Array(n), z: new Float32Array(n), rx: new Float32Array(n), rz: new Float32Array(n), y: new Float32Array(n), kind: new Uint8Array(n), half: new Float32Array(n), s0: 0, s1: 0, paved: 0, ok: false, inf: null, elevated: false, shut: new Uint8Array(n), base: null, walls: -1, at: 0, seen: -1, near: NaN }
    let k = 0, any = 0, path = 0, up = 0; const p = e.pts, off = new Float32Array(n), hw = e.w / 2
    const cx = new Float32Array(n), cz = new Float32Array(n), nx = new Float32Array(n), nz = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      const q = Math.min(e.len, i * ds); while (k + 2 < p.length && e.cum[k + 1] < q) k++
      const L = e.cum[k + 1] - e.cum[k] || 1e-6, t = (q - e.cum[k]) / L, dx = (p[k + 1][0] - p[k][0]) / L, dz = (p[k + 1][2] - p[k][2]) / L, x = p[k][0] + (p[k + 1][0] - p[k][0]) * t, z = p[k][2] + (p[k + 1][2] - p[k][2]) * t, y = p[k][1] + (p[k + 1][1] - p[k][1]) * t
      cx[i] = x; cz[i] = z; nx[i] = -dz * (side || 1); nz[i] = dx * (side || 1); s.y[i] = y
      if (!side) { const f = W.surf(x, z); s.kind[i] = f === 19 || (f === 0 || f === 21) && W.deck(x, z, y) < 0 ? 0 : 2; s.half[i] = Math.max(0.4, hw - 0.4); if (W.bush) while (s.half[i] > 0.35 && (W.bush(x + nx[i] * s.half[i], z + nz[i] * s.half[i]) || W.bush(x - nx[i] * s.half[i], z - nz[i] * s.half[i]))) s.half[i] -= 0.2; s.x[i] = s.rx[i] = x; s.z[i] = s.rz[i] = z; if (s.kind[i]) { any++; path++ } continue }
      const d = W.deck(x, z, y)
      if (d >= 0) { // on a bridge: only where the deck carries a footpath
        up++; const wk = W.deckWalk(d), fw = side > 0 ? wk[2] : wk[1]; if (fw < 0.8) continue
        let r = 0; while (r < 14 && W.deck(x + nx[i] * r, z + nz[i] * r, y) === d) r += STEP; if (r >= 14 || r < 1) continue
        off[i] = r - STEP / 2 - fw / 2; s.kind[i] = 2; s.half[i] = Math.max(0.3, fw / 2 - 0.45) // rails stand on both edges of the footpath
      } else { // look sideways for the end of the carriageway and what lies beyond
        let r = Math.max(0.5, hw - 1.5), f = W.surf(x + nx[i] * r, z + nz[i] * r); const lim = hw + 5; while (r < lim && isRoad(f)) { r += STEP; f = W.surf(x + nx[i] * r, z + nz[i] * r) }
        if (r >= lim || f <= 0 || f === 19 || f === 21 || isMedian(f) || !isRoad(W.surf(x + nx[i] * (r - 0.6), z + nz[i] * (r - 0.6)))) continue
        const r0 = r; let paved = 0; while (r < r0 + 5) { f = W.surf(x + nx[i] * r, z + nz[i] * r); if (isPath(f)) paved++; else if (!isOpen(f) || W.soft?.(x + nx[i] * r, z + nz[i] * r)) break; r += STEP } const wide = r - r0
        if (isMedian(f) && wide < 1.5) continue
        if (paved * STEP >= 1) { let a = r0; while (a < r && !isPath(W.surf(x + nx[i] * a, z + nz[i] * a))) a += STEP; let b = a; while (b < a + 4 && isPath(W.surf(x + nx[i] * b, z + nz[i] * b))) b += STEP; if (W.bush) { while (b - a > 1 && W.bush(x + nx[i] * (b - 0.1), z + nz[i] * (b - 0.1))) b -= STEP; while (b - a > 1 && W.bush(x + nx[i] * (a + 0.1), z + nz[i] * (a + 0.1))) a += STEP } off[i] = (a + b) / 2 + 0.1; s.half[i] = Math.max(0.15, (b - a) / 2 - 0.4); s.kind[i] = 2 }
        else if (wide >= 1) { const u = Math.min(wide, 2.6); off[i] = r0 + u / 2; s.half[i] = Math.max(0.15, u / 2 - 0.4); s.kind[i] = 2 }
        else { off[i] = r0 - 0.45; s.half[i] = 0.2; s.kind[i] = 1 }
        s.rx[i] = x + nx[i] * (r0 - 0.55); s.rz[i] = z + nz[i] * (r0 - 0.55)
      }
      any++; if (s.kind[i] === 2) path++
    }
    s.elevated = up * 2 > n // a street that a bridge crosses in one place is no bridge
    if (any < 2 || any < n * 0.25) return null
    let i0 = 0, i1 = n - 1; while (!s.kind[i0]) i0++; while (!s.kind[i1]) i1--; if (i1 - i0 < 1) return null
    if (side) {
      // fill gaps (driveways) from their neighbours and smooth, so that nobody zigzags along a ragged edge
      for (let i = i0 + 1; i < i1; i++) if (!s.kind[i]) { let j = i; while (!s.kind[j]) j++; const a = off[i - 1], b = off[j]; for (let m = i; m < j; m++) { off[m] = a + (b - a) * (m - i + 1) / (j - i + 1); s.half[m] = 0.2; s.kind[m] = 1; if (!s.rx[m] && !s.rz[m]) { s.rx[m] = cx[m] + nx[m] * (hw - 0.55); s.rz[m] = cz[m] + nz[m] * (hw - 0.55) } } i = j }
      const sm = off.slice(); for (let i = i0 + 1; i < i1; i++) sm[i] = Math.abs(off[i - 1] - off[i + 1]) < 1.5 ? (off[i - 1] + off[i] * 2 + off[i + 1]) / 4 : off[i]
      for (let i = i0; i <= i1; i++) { s.x[i] = cx[i] + nx[i] * sm[i]; s.z[i] = cz[i] + nz[i] * sm[i]; if (!s.rx[i] && !s.rz[i]) { s.rx[i] = s.x[i]; s.rz[i] = s.z[i] } }
      if (!s.elevated) this.clear(s, i0, i1, k => { if (sm[k] - STEP < hw - (e.w < 6 ? 1.15 : 0.6)) return false; /* on a narrow lane they walk a step further in */ sm[k] -= STEP; s.x[k] = cx[k] + nx[k] * sm[k]; s.z[k] = cz[k] + nz[k] * sm[k]; s.half[k] = 0.15; if (isRoad(W.surf(s.x[k], s.z[k]))) s.kind[k] = 1; return true })
    } else { const by = new Int8Array(n); const shut = this.clear(s, i0, i1, k => { if (by[k] >= 12) return false; by[k]++; const q = STEP * Math.ceil(by[k] / 2) * (by[k] & 1 ? 1 : -1); s.x[k] = s.rx[k] = cx[k] + nx[k] * q; s.z[k] = s.rz[k] = cz[k] + nz[k] * q; s.half[k] = 0.25; return true }); if (shut > 1) return null /* grown over: nobody uses it */ }
    s.s0 = i0 * ds; s.s1 = i1 * ds; s.paved = path / (i1 - i0 + 1); s.ok = true; return s
  }
  /**
   * Leads the line round what is solid: walls of landmarks, pillars, booths, posts. They load later than the ground and go away again, so it always starts from the line as it was made.
   * Looks at `many` samples, about 3 m each, and goes on there next time; true when the strip is through. First choice is the way it was, then a step aside, then the edge of the road.
   */
  fit(s: Strip, many = 1e9): boolean {
    const W = this.w; if (!W.push || !W.walls) return true; const N = s.n, i1 = Math.round(s.s1 / s.ds)
    if (!s.base) { s.base = new Float32Array(N * 6); for (let i = 0; i < N; i++) s.base.set([s.x[i], s.z[i], s.rx[i], s.rz[i], s.half[i], s.kind[i]], i * 6) }
    const B = s.base; if (!s.at) { s.at = Math.round(s.s0 / s.ds); s.seen = W.walls(); s.near = this.around(s) }
    for (; s.at <= i1 && many > 0; s.at++, many--) {
      const i = s.at, o = i * 6; let ux = B[o + 2] - B[o], uz = B[o + 3] - B[o + 1], room = Math.hypot(ux, uz); const half = B[o + 4]
      if (room > 0.3) { ux /= room; uz /= room } else { const a = Math.max(0, i - 1) * 6, b = Math.min(N - 1, i + 1) * 6, L = Math.hypot(B[b] - B[a], B[b + 1] - B[a + 1]) || 1; ux = -(B[b + 1] - B[a + 1]) / L; uz = (B[b] - B[a]) / L; room = s.elevated ? half : half + 0.6 }
      const y = W.height(B[o], B[o + 1], s.y[i]); let best = 9, at = 0
      for (let k = 0; k < 40; k++) { // 0, then a quarter of a metre at a time to both sides
        const d = (k + 1 >> 1) * 0.25 * (k & 1 ? 1 : -1); if (k & 1 && d - 0.25 >= room && -d < -half - 0.3) break; if (d > room + 0.12 || d < -half - 0.3) continue
        let f = this.free(s, i, ux * d, uz * d, y, d !== 0); if (!f && s.base[o - 1] && i > 0 && this.slant(s.x[i - 1], s.z[i - 1], B[o] + ux * d, B[o + 1] + uz * d, y)) f = 0.5; if (f < best) { best = f; at = d } if (!f) break
      }
      const x = B[o] + ux * at, z = B[o + 1] + uz * at; s.x[i] = x; s.z[i] = z; s.shut[i] = best > 1 ? 1 : 0; s.kind[i] = at && isRoad(W.surf(x, z)) ? 1 : B[o + 5]
      let h = at ? Math.min(half, 0.35) : half; while (h > 0.15 && (W.push(x + ux * h, y, z + uz * h, 0.25, this.o) || W.push(x - ux * h, y, z - uz * h, 0.25, this.o))) h -= 0.2; s.half[i] = Math.max(0.12, Math.min(half, h))
      const rx = B[o + 2], rz = B[o + 3], no = room > 0.3 && W.push(rx, y, rz, 0.25, this.o); s.rx[i] = no || !s.side ? x : rx; s.rz[i] = no || !s.side ? z : rz
    }
    if (s.at <= i1) return false; s.at = 0; s.walls = s.seen; return true
  }
  /** Has something solid come or gone beside this line since it was led? Gate arms and walls elsewhere change `walls()` all the time and cost only this look. */
  stale(s: Strip): boolean {
    const v = this.w.walls?.(); if (v === undefined || s.walls === v) return false; if (s.at || s.walls < 0 || this.around(s) !== s.near) return true
    s.walls = v; return false
  }
  private around(s: Strip): number { const W = this.w; if (!W.wallsNear) return NaN; let h = 0; const a = Math.round(s.s0 / s.ds), b = Math.round(s.s1 / s.ds), B = s.base; for (let i = a; ; i = Math.min(b, i + 3)) { h = (Math.imul(h, 31) + W.wallsNear(B ? B[i * 6] : s.x[i], B ? B[i * 6 + 1] : s.z[i], 6)) | 0; if (i >= b) return h } }
  private o = new Float32Array(2)
  /** The line half way to the samples before and after, moved by (dx, dz): 0 free, 1 a narrow gap or the inside of something, 2 a wall. */
  private free(s: Strip, i: number, dx: number, dz: number, y: number, moved: boolean) {
    const W = this.w, B = s.base!, o = i * 6; let worst = 0
    for (let k = -3; k <= 3; k++) {
      const j = Math.max(0, Math.min(s.n - 1, i + Math.sign(k))) * 6, t = Math.abs(k) / 6; if (!B[j + 5]) continue; const x = B[o] + (B[j] - B[o]) * t + dx, z = B[o + 1] + (B[j + 1] - B[o + 1]) * t + dz
      if (W.push!(x, y, z, 0.25, this.o)) return 2; if (moved) { const f = W.surf(x, z); if (f <= 0 && !s.elevated || isMedian(f) || W.soft?.(x, z)) return 2 } if (!worst && !s.elevated && W.boxed?.(x, y, z)) worst = 1
      if (k === 0 && s.side && !s.elevated && W.between && W.between(x, z, B[o + 2], B[o + 3], y) & 1) return 2 // an odd number of walls between here and the road: inside a building or behind its wall
    }
    return worst
  }
  /** Does the piece from the sample before run into something? */
  private slant(x: number, z: number, X: number, Z: number, y: number) { for (let k = 1; k < 8; k++) if (this.w.push!(x + (X - x) * k / 8, y, z + (Z - z) * k / 8, 0.22, this.o)) return true; return false }
  /** Does the line end here at something solid? */
  closed(s: Strip, q: number) { const i = Math.round(q / s.ds); return s.shut[i < 0 ? 0 : i >= s.n ? s.n - 1 : i] === 1 }
  /** Moves the line off the plants: wherever a piece of it runs through a bed, `move` shifts both its ends a little, until it is free or there is no more room. Returns how many pieces still do. */
  private clear(s: Strip, i0: number, i1: number, move: (k: number) => boolean): number {
    const W = this.w; let left = 0; if (!W.soft) return 0; const bad = (x: number, z: number) => W.soft!(x, z) || !isPath(W.surf(x, z)) && !!W.bush?.(x, z)
    for (let pass = 0; pass < 24; pass++) { let any = false; left = 0; for (let i = i0; i < i1; i++) { let b = 0; for (const t of ALONG) if (bad(s.x[i] + (s.x[i + 1] - s.x[i]) * t, s.z[i] + (s.z[i + 1] - s.z[i]) * t)) b |= t < 0.4 ? 1 : t > 0.6 ? 2 : 3; if (b) left++; if (b & 1 && move(i)) any = true; if (b & 2 && move(i + 1)) any = true } if (!any) break }
    return left
  }
  /** Point on a strip at distance q along its edge; `road` 0 = path lane, 1 = road-edge lane. Tangent runs a -> b. */
  point(s: Strip, q: number, road: number, o: Pt): Pt {
    q = q < s.s0 ? s.s0 : q > s.s1 ? s.s1 : q; let i = q / s.ds | 0; if (i > s.n - 2) i = s.n - 2; if ((i + 1) * s.ds > s.s1 + 1e-3 && i > 0) i--; if (i * s.ds < s.s0 - 1e-3) i++
    const t = Math.min(1, Math.max(0, q / s.ds - i)), j = i + 1, x0 = s.x[i] + (s.rx[i] - s.x[i]) * road, z0 = s.z[i] + (s.rz[i] - s.z[i]) * road, x1 = s.x[j] + (s.rx[j] - s.x[j]) * road, z1 = s.z[j] + (s.rz[j] - s.z[j]) * road, L = Math.hypot(x1 - x0, z1 - z0) || 1e-6
    o.x = x0 + (x1 - x0) * t; o.z = z0 + (z1 - z0) * t; o.tx = (x1 - x0) / L; o.tz = (z1 - z0) / L; o.y = s.y[i] + (s.y[j] - s.y[i]) * t; o.kind = s.kind[t < 0.5 ? i : j]; o.half = s.half[i] + (s.half[j] - s.half[i]) * t; return o
  }
  /** What a person can do at one end of a strip (end 0 = near node a, 1 = near node b). */
  link(id: number, end: 0 | 1): Link {
    const key = id * 2 + end, have = this.links.get(key); if (have) return have
    const W = this.w, e = W.edges[id >> 1], node = end ? e.b : e.a, l: Link = { round: -1, roundEnd: 0, over: -1, overEnd: 0, foot: -1, footEnd: 0, node, w: e.w, sure: true }
    interface Arm { e: NetEdge; atA: boolean; ang: number }
    const arms: Arm[] = []
    for (const k of this.out[node] ?? []) {
      const f = W.edges[k]; for (const atA of f.a === f.b ? [true, false] : [f.a === node]) {
        const st = this.ids(f).map(i => this.strips.get(i)); if (st.some(v => v === undefined)) l.sure = false; if (!st.some(v => v)) continue
        const p = f.pts, i = atA ? 0 : p.length - 1, d = atA ? 1 : -1; let j = i + d; while (j + d >= 0 && j + d < p.length && Math.hypot(p[j][0] - p[i][0], p[j][2] - p[i][2]) < 6) j += d; arms.push({ e: f, atA, ang: Math.atan2(p[j][0] - p[i][0], -(p[j][2] - p[i][2])) })
      }
    }
    arms.sort((a, b) => a.ang - b.ang)
    const cwOf = (a: Arm) => a.atA ? 1 : -1 // seen from the node, an arm's clockwise side is its right when it starts here, its left when it ends here
    const strip = (a: Arm, s: number) => a.e.cls === 'foot' ? a.e.id * 2 : a.e.id * 2 + (s > 0 ? 1 : 0), side = e.cls === 'foot' ? 0 : id & 1 ? 1 : -1
    const foot = arms.find(a => a.e.cls === 'foot' && a.e.id !== e.id && this.strips.get(a.e.id * 2)); if (foot) { l.foot = foot.e.id * 2; l.footEnd = foot.atA ? 0 : 1 }
    const ring = side ? arms.filter(a => a.e.cls !== 'foot') : arms, me = ring.findIndex(a => a.e.id === e.id && a.atA === (end === 0))
    if (me >= 0) {
      const cw = side === 0 || side === cwOf(ring[me]), b = ring[(me + (cw ? 1 : -1) + ring.length) % ring.length], t = strip(b, cw ? -cwOf(b) : cwOf(b))
      if (this.strips.get(t) && !(t === id && ring.length > 1)) { l.round = t; l.roundEnd = b.atA ? 0 : 1 }
      if (side && this.strips.get(id ^ 1)) { l.over = id ^ 1; l.overEnd = end }
    }
    if (l.sure) this.links.set(key, l); return l
  }
  /** Drops remembered corners round a node set (after new strips were built). */
  forget() { this.links.clear() }
  /** Looks at all ground again: something about it has become known. */
  renew() { this.links.clear(); this.strips.clear() }
  /**
   * Plans a walk straight over the road from (x, z) towards (dx, dz). Writes waypoints x, z, flag to `o`; flag 1 means the
   * leg that starts there crosses traffic. Returns how many, or 0 if there is no way over (rail, wall, too wide, bridge).
   */
  cross(x: number, z: number, y: number, dx: number, dz: number, o: Float32Array, at: number, max = 44): number {
    const W = this.w; if (W.deck(x, z, y) >= 0) return 0
    let n = 0, inRoad = false, med = 0, start = 0, roads = 0
    for (let d = 0; d <= max; d += 0.5) {
      const f = W.surf(x + dx * d, z + dz * d); if (f <= 0 || f === 19 || f === 21) return 0
      if (isRoad(f)) { if (!inRoad) { inRoad = true; start = d; if (n >= 5) return 0; const q = Math.max(0, d - (roads ? 0.3 : 0.35)); if (roads) n--; o[at + n * 3] = x + dx * q; o[at + n * 3 + 1] = z + dz * q; o[at + n * 3 + 2] = 1; n++ } med = 0; continue }
      if (inRoad) { if (d - start < 1.5) { inRoad = false; n--; if (roads) { n++; o[at + (n - 1) * 3 + 2] = 0 } continue } inRoad = false; roads++; o[at + n * 3] = x + dx * (d + 0.4); o[at + n * 3 + 1] = z + dz * (d + 0.4); o[at + n * 3 + 2] = 0; n++; med = 0 }
      if (!roads) { if (d > 6) return 0; continue }
      if (isMedian(f)) { med += 0.5; if (med > 12 || W.soft?.(x + dx * d, z + dz * d)) return 0; continue }
      // solid ground that is not a median: arrived
      if (W.soft?.(x + dx * (d + 0.6), z + dz * (d + 0.6))) return 0 // a bed on the other side
      const q = d + 0.6; o[at + (n - 1) * 3] = x + dx * q; o[at + (n - 1) * 3 + 1] = z + dz * q; o[at + (n - 1) * 3 + 2] = 0; return n
    }
    return 0
  }
}
export interface Link { /** strip reached by walking round the corner, or -1 */ round: number; roundEnd: 0 | 1 | number; /** strip on the other side of this road, or -1 */ over: number; overEnd: 0 | 1 | number; /** a footway that starts here, or -1 */ foot: number; footEnd: 0 | 1 | number; node: number; w: number; sure: boolean }
