// Flyovers, ramps, underpasses, the metro viaduct and foot bridges, built from decks.json. Pure data: runs in the worker and in tests.
// Physics stands on the ribbon in src/core/ground.ts; everything here stays within a couple of centimetres of it.
import { GACHIBOWLI, MIYAPUR } from '../districts/active.ts'
import { PLATFORM } from '../districts/miyapur/transit.ts'
import { landings, landingY, onLanding, type Deck } from '../core/ground.ts'
import { SURF } from '../core/surfaces.ts'
import { lanesOf, OV, type GroundMesh } from './build.ts'
import { ST } from './looks.ts'
export interface Under { pts: [number, number, number][]; w: number }
export interface DeckChunk { mesh: GroundMesh; /** small parts, only drawn near */ cable: boolean }
type V = [number, number, number]
const u16 = (v: number) => v <= 0 ? 0 : v >= 1 ? 65535 : Math.round(v * 65535)
export const CHUNK = 512, WRAP = 48 // metres after which the along coordinate starts again: a multiple of the 1.5 m stripe period
/** Collects flat-shaded quads in the layout of the ground material. */
export class Plate {
  pos: number[] = []; nrm: number[] = []; a: number[] = []; b: number[] = []; c: number[] = []; index: number[] = []; nv = 0; /** 1: pipe rails (ST.PIPE) in yellow paint instead of black */ gold = 0; /** 1: tarmac of the cable bridge, new and dark */ young = 0
  /** Corners run counter-clockwise seen from the front. uv in metres at a, and along ab (du) and ad (dv). */
  quad(p: V, q: V, r: V, s: V, id: number, ao: number, u0 = 0, v0 = 0, du?: number, dv?: number, wear = 60, extra = 0, ao2 = ao) {
    const e = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], f = [s[0] - p[0], s[1] - p[1], s[2] - p[2]]; let nx = e[1] * f[2] - e[2] * f[1], ny = e[2] * f[0] - e[0] * f[2], nz = e[0] * f[1] - e[1] * f[0]; const l = Math.hypot(nx, ny, nz); if (l < 1e-7) return; nx /= l; ny /= l; nz /= l
    du ??= Math.hypot(e[0], e[1], e[2]); dv ??= Math.hypot(f[0], f[1], f[2]); const o = this.nv
    const put = (w: V, u: number, v: number, occ: number) => { this.pos.push(w[0], w[1], w[2]); this.nrm.push(Math.round(nx * 127), Math.round(ny * 127), Math.round(nz * 127), 0); this.a.push(id, occ, wear, id); this.b.push(0, 0, 0, 0); this.c.push(u16(u / 64), u16(v / 64), u16(extra), id === ST.PIPE && this.gold ? 65535 : 0) }
    put(p, u0, v0, ao); put(q, u0 + du, v0, ao); put(r, u0 + du, v0 + dv, ao2); put(s, u0, v0 + dv, ao2); this.nv += 4; this.index.push(o, o + 1, o + 2, o, o + 2, o + 3)
  }
  /** A wall of panels: its rows run level through all pieces, measured from the zero of all heights and not from the foot of each piece (critic I20). 48 m are 32 rows, so the pattern fits into 16 bits everywhere. */
  panels(p: V, q: V, r: V, s: V, ao: number, u: number, du: number, ao2: number) { const o = this.nv; this.quad(p, q, r, s, ST.PANEL, ao, u, 0, du, 1, 60, 0, ao2); if (this.nv === o) return; const zero = Math.floor(Math.min(p[1], q[1], r[1], s[1]) / WRAP) * WRAP; [p, q, r, s].forEach((w, i) => { this.c[(o + i) * 4 + 1] = u16((w[1] - zero) / 64) }) }
  /** A quad whose front looks along `out`, whatever order its corners come in. */
  facing(p: V, q: V, r: V, s: V, out: V, id: number, ao: number, u = 0, v = 0, extra = 0) { const e = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], f = [r[0] - p[0], r[1] - p[1], r[2] - p[2]], n = (e[1] * f[2] - e[2] * f[1]) * out[0] + (e[2] * f[0] - e[0] * f[2]) * out[1] + (e[0] * f[1] - e[1] * f[0]) * out[2], L = Math.hypot(e[0], e[1], e[2]), H = Math.hypot(r[0] - q[0], r[1] - q[1], r[2] - q[2]); if (n >= 0) this.quad(p, q, r, s, id, ao, u, v, L, H, 60, extra); else this.quad(q, p, s, r, id, ao, u + L, v, -L, H, 60, extra) }
  /** One vertex of a road strip or of something laid on it. */
  road(x: number, y: number, z: number, n: V, id: number, base: number, ao: number, wear: number, u: number, w: number, c: [number, number, number, number] = [0, 0, 0, 0]) {
    this.pos.push(x, y, z); this.nrm.push(Math.round(n[0] * 127), Math.round(n[1] * 127), Math.round(n[2] * 127), 0); this.a.push(id, ao, wear, base); this.b.push(u16(u), u16(w / 32), u16(lanesOf(w) / 16), this.young); this.c.push(u16(c[0]), u16(c[1]), u16(c[2]), u16(c[3])); return this.nv++
  }
  /** Upright box turned to direction (dx, dz): l along it, w across. */
  box(x: number, y0: number, z: number, dx: number, dz: number, l: number, w: number, h: number, id: number, ao = 210, aoLow = ao, wear = 60, top = true) {
    const P = (a: number, b: number, y: number): V => [x + dx * a - dz * b, y, z + dz * a + dx * b], L = l / 2, W = w / 2, y1 = y0 + h
    this.quad(P(-L, W, y0), P(L, W, y0), P(L, W, y1), P(-L, W, y1), id, aoLow, 0, 0, l, h, wear, 1, ao); this.quad(P(L, -W, y0), P(-L, -W, y0), P(-L, -W, y1), P(L, -W, y1), id, aoLow, 0, 0, l, h, wear, 1, ao)
    this.quad(P(L, W, y0), P(L, -W, y0), P(L, -W, y1), P(L, W, y1), id, aoLow, 0, 0, w, h, wear, 1, ao); this.quad(P(-L, -W, y0), P(-L, W, y0), P(-L, W, y1), P(-L, -W, y1), id, aoLow, 0, 0, w, h, wear, 1, ao)
    if (top) this.quad(P(-L, W, y1), P(L, W, y1), P(L, -W, y1), P(-L, -W, y1), id, ao, 0, 0, l, w, wear, 1)
  }
  /** Round column. */
  column(x: number, y0: number, z: number, y1: number, r0: number, r1: number, id: number, sides = 14, aoLow = 215, aoTop = 130, wear = 60) {
    for (let k = 0; k < sides; k++) { const a = k / sides * Math.PI * 2, b = (k + 1) / sides * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), c2 = Math.cos(b), s2 = Math.sin(b), arc = 2 * Math.PI * r0 / sides, o = this.nv
      const put = (X: number, Y: number, Z: number, nx: number, nz: number, u: number, v: number, ao: number) => { this.pos.push(X, Y, Z); this.nrm.push(Math.round(nx * 127), 0, Math.round(nz * 127), 0); this.a.push(id, ao, wear, id); this.b.push(0, 0, 0, 0); this.c.push(u16(u / 64), u16(v / 64), 65535, 0); this.nv++ }
      put(x + c * r0, y0, z + s * r0, c, s, k * arc, 0, aoLow); put(x + c2 * r0, y0, z + s2 * r0, c2, s2, (k + 1) * arc, 0, aoLow); put(x + c2 * r1, y1, z + s2 * r1, c2, s2, (k + 1) * arc, y1 - y0, aoTop); put(x + c * r1, y1, z + s * r1, c, s, k * arc, y1 - y0, aoTop); this.index.push(o, o + 2, o + 1, o, o + 3, o + 2) }
  }
  /** Metro pier (photos hitecmetrogalleria.jpg and hiteccitymetromedicover.jpg, HITEC City 2019): a shaft of 2.1 m along the line and 2.4 m across with bevelled edges, that widens in
   *  one smooth curve to a head with an upright lip. `lo`, `hi`: the shaft across the line, metres right of the axis; `LO`, `HI`: the head. The shaft may stand beside the axis, the head stays under the girder. */
  pier(x: number, z: number, dx: number, dz: number, y0: number, top: number, lo: number, hi: number, LO: number, HI: number, half = 1.05) {
    const lip = 0.4, bev = 0.2, H = Math.min(2.8, (top - lip - y0) * 0.6), ring = (y: number, f: number): V[] => { const l = lo + (LO - lo) * f, h = hi + (HI - hi) * f; return [[half - bev, l], [half, l + bev], [half, h - bev], [half - bev, h], [bev - half, h], [-half, h - bev], [-half, l + bev], [bev - half, l]].map(([a, c]): V => [x + dx * a - dz * c, y, z + dz * a + dx * c]) }
    const wrap = (R: V[][], ao: (y: number) => number) => { for (let i = 0; i < 8; i++) { const j = (i + 1) % 8, m = R.map(q => [(q[i][0] + q[j][0]) / 2, q[i][1], (q[i][2] + q[j][2]) / 2]), o = this.nv, flat = i === 3 || i === 7, U = (v: V) => flat ? 20 + (v[0] - x) * dx + (v[2] - z) * dz : 8 + (v[2] - z) * dx - (v[0] - x) * dz + (i > 3 ? 13.7 : 0) /* by the place across or along the line, so stains run straight down through the flare */
      R.forEach((q, k) => { const a = m[Math.max(0, k - 1)], b = m[Math.min(m.length - 1, k + 1)], e = [q[j][0] - q[i][0], q[j][2] - q[i][2]], t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; let nx = e[1] * t[1], ny = e[0] * t[2] - e[1] * t[0], nz = -e[0] * t[1]; const L = Math.hypot(nx, ny, nz) || 1, cx = (lo + hi) / 2, sg = nx * (m[0][0] - x + dz * cx) + nz * (m[0][2] - z - dx * cx) < 0 ? -1 : 1; nx *= sg / L; ny *= sg / L; nz *= sg / L
        for (const [v, uu] of [[q[i], U(q[i])], [q[j], U(q[j])]] as [V, number][]) { this.pos.push(v[0], v[1], v[2]); this.nrm.push(Math.round(nx * 127), Math.round(ny * 127), Math.round(nz * 127), 0); this.a.push(ST.CONCRETE, ao(v[1]), 60, ST.CONCRETE); this.b.push(0, 0, 0, 0); this.c.push(u16(uu / 64), u16((v[1] - y0) / 64), 65535, 0); this.nv++ }
        if (k) { const p = o + k * 2 - 2, A = R[k - 1][i], B = R[k - 1][j], C = q[j], n = [(B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]), (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])], front = n[0] * nx + n[1] * nz > 0; if (front) this.index.push(p, p + 1, p + 3, p, p + 3, p + 2); else this.index.push(p, p + 3, p + 1, p, p + 2, p + 3) } }) } }
    const flare = [0, 0.3, 0.52, 0.7, 0.86, 1].map(f => ring(top - lip - H + H * f, f ** 2.3)), dark = (y: number) => Math.round(235 - 90 * Math.max(0, 1 - (top - y) / 3.5)); wrap(LO === lo && HI === hi ? [ring(y0, 0), ring(top, 0)] : [ring(y0, 0), ...flare], dark); if (LO !== lo || HI !== hi) wrap([ring(top - lip, 1), ring(top, 1)], dark)
  }
  mesh(): GroundMesh { return { nv: this.nv, pos: new Float32Array(this.pos), nrm: new Int8Array(this.nrm), a: new Uint8Array(this.a), b: new Uint16Array(this.b), c: new Uint16Array(this.c), index: new Uint32Array(this.index) } }
}
interface Row { x: number; y: number; z: number; s: number; /** unit direction */ dx: number; dz: number; /** half widths to the left and right */ hl: number; hr: number; /** the same for the floor, which stays wide where the barrier draws in towards a narrower part */ el: number; er: number; /** another deck lies against this side */ jl: boolean; jr: boolean; /** barrier left / right */ bl: boolean; br: boolean; g: number }
interface Run { d: Deck; id: number; rows: Row[]; len: number }
const seg = (p: V[], s: number, cum: number[]) => { let k = 1; while (k < cum.length - 1 && cum[k] < s) k++; const f = Math.max(0, Math.min(1, (s - cum[k - 1]) / (cum[k] - cum[k - 1] || 1))); return { k, f } }
const inside = (r: [number, number][] | undefined, s: number, pad = 0) => !!r && r.some(q => s > q[0] - pad && s < q[1] + pad)
/** Keeps only the points a straight line would miss by more than `tol`, and never more than `gap` metres apart. */
export function simplify(p: V[], tol = 0.02, gap = 24): number[] {
  const keep = new Set([0, p.length - 1]); const go = (a: number, b: number) => {
    if (b - a < 2) return; const L = Math.hypot(p[b][0] - p[a][0], p[b][2] - p[a][2]) || 1e-6; let m = 0, at = -1
    for (let i = a + 1; i < b; i++) { const t = ((p[i][0] - p[a][0]) * (p[b][0] - p[a][0]) + (p[i][2] - p[a][2]) * (p[b][2] - p[a][2])) / (L * L), e = Math.max(Math.hypot(p[i][0] - p[a][0] - (p[b][0] - p[a][0]) * t, p[i][2] - p[a][2] - (p[b][2] - p[a][2]) * t), Math.abs(p[i][1] - p[a][1] - (p[b][1] - p[a][1]) * t)); if (e > m) { m = e; at = i } }
    if (m > tol) { keep.add(at); go(a, at); go(at, b) } else if (L > gap) { const mid = (a + b) >> 1; keep.add(mid); go(a, mid); go(mid, b) }
  }; go(0, p.length - 1); return [...keep].sort((a, b) => a - b)
}
/** Cable-stayed part of the Durgam Cheruvu bridge (docs/research/landmarks/cable-bridge.md): 426 m centred between the pylons. The ramps
 *  and the Road 45 viaduct beyond it carry the same kind in decks.json but are ordinary girder decks, drawn here. */
export const SPAN = { x: 745.6, z: 695.25, dx: 0.969, dz: -0.2468, half: 213, side: 30 }
/** Where src/landmarks/metro-stations carries the line: it brings piers, platform walls and ribs; track, slab and underside stay here. World x, z of both ends: Raidurg, HITEC City, Durgam Cheruvu, Madhapur. */
export const STATIONS: number[][] = GACHIBOWLI ? [] : MIYAPUR ? [PLATFORM] : [[-619.1, -536.1, -616.7, -397.1], [-22.6, -1264.2, 64.3, -1157.2], [464.9, -603.4, 517.2, -474.3], [1809.9, 8.8, 1879.8, 127.7]] // as SITES in src/landmarks/metro-stations/line.ts; HITEC City 1 m short of it: its first pier (C1777) then stands exactly where the skywalk is built round it
/** A deck whose road does not run down its middle: the approaches of the cable bridge reach further out than in. Lane paint follows the road, as the traffic does. */
export type DeckLine = Deck & { road?: { pts: V[]; w: number } }
/** [from metre, surface id] along `pts`, for a deck that changes its surface on the way */
const surfs = (d: Deck) => (d as { surfs?: [number, number][] }).surfs ?? []
/** The surface `s` metres along a deck. */
export const skin = (d: Deck, s: number): number => { let id = d.surf ?? SURF.asphalt; for (const [from, k] of surfs(d)) if (s >= from) id = k; return id }
export const withRoads = (decks: Deck[], edges: { pts: [number, number, number][]; w: number }[]): DeckLine[] => decks.map(d => {
  const e = d.edges?.length === 1 ? edges[d.edges[0]] : null; if (!e || d.kind !== 'flyover') return d; const m = d.pts.length >> 1, q = d.pts[m], o = aside(e.pts as V[], q[0], q[2], d.pts[Math.min(m + 1, d.pts.length - 1)][0] - d.pts[m - 1][0], d.pts[Math.min(m + 1, d.pts.length - 1)][2] - d.pts[m - 1][2]); return Math.abs(o) > 0.15 && Math.abs(o) < d.w / 2 ? { ...d, road: { pts: e.pts as V[], w: e.w } } : d })
/** Metres from a point to a line, positive when the line lies to the right of the direction given. */
function aside(p: V[], x: number, z: number, dx: number, dz: number) { let b = 1e9, s = 0; const l = Math.hypot(dx, dz) || 1; for (let k = 0; k + 1 < p.length; k++) { const ex = p[k + 1][0] - p[k][0], ez = p[k + 1][2] - p[k][2], t = Math.max(0, Math.min(1, ((x - p[k][0]) * ex + (z - p[k][2]) * ez) / (ex * ex + ez * ez || 1e-6))), qx = p[k][0] + ex * t - x, qz = p[k][2] + ez * t - z, d = Math.hypot(qx, qz); if (d < b) { b = d; s = (qz * dx - qx * dz) / l } } return s }
export const inSpan = (x: number, z: number) => { const a = x - SPAN.x, b = z - SPAN.z; return Math.abs(a * SPAN.dx + b * SPAN.dz) < SPAN.half && Math.abs(a * SPAN.dz - b * SPAN.dx) < SPAN.side }
export function buildDecks(decks: Deck[], under: Under[], height: (x: number, z: number) => number) {
  const t0 = performance.now(), base = new Map<string, Plate>(), fine = new Map<string, Plate>(), walls: number[] = [], posts: number[] = [], lamps: number[] = []
  const pick = (m: Map<string, Plate>, x: number, z: number) => { const k = `${Math.floor(x / CHUNK)}_${Math.floor(z / CHUNK)}`; let p = m.get(k); if (!p) m.set(k, p = new Plate()); return p }
  // ---- where other decks and roads run, for merging lanes and for standing piers clear of traffic
  const near = new Map<number, [number, number][]>(), key = (x: number, z: number) => (Math.floor(x / 16) + 4096) * 8192 + Math.floor(z / 16) + 4096
  decks.forEach((d, i) => { for (let k = 0; k + 1 < d.pts.length; k++) { const a = d.pts[k], b = d.pts[k + 1], r = d.w / 2 + 2; for (let x = Math.min(a[0], b[0]) - r; x <= Math.max(a[0], b[0]) + r + 15.9; x += 16) for (let z = Math.min(a[2], b[2]) - r; z <= Math.max(a[2], b[2]) + r + 15.9; z += 16) { const q = key(x, z), l = near.get(q); if (l) l.push([i, k]); else near.set(q, [[i, k]]) } } })
  /** The closest other deck at a point and about the same height. */
  const beside = (x: number, y: number, z: number, not: number, tol = 1.3) => {
    let best: { i: number; d: number; dx: number; dz: number; w: number; y: number; end: boolean } | null = null
    for (const [i, k] of near.get(key(x, z)) ?? []) { if (i === not) continue; const p = decks[i].pts, a = p[k], b = p[k + 1], ex = b[0] - a[0], ez = b[2] - a[2], L2 = ex * ex + ez * ez || 1e-6, raw = ((x - a[0]) * ex + (z - a[2]) * ez) / L2, t = Math.max(0, Math.min(1, raw)), yy = a[1] + (b[1] - a[1]) * t; if (Math.abs(yy - y) > tol) continue
      const D = Math.hypot(x - a[0] - ex * t, z - a[2] - ez * t), l = Math.sqrt(L2); if (!best || D - decks[i].w / 2 < best.d - best.w / 2) best = { i, d: D, dx: ex / l, dz: ez / l, w: decks[i].w, y: yy, end: raw !== t && (k === 0 && raw < 0 || k + 2 === p.length && raw > 1) } }
    return best
  }
  /** Is there a deck exactly here, as the wheels see it? */
  const cuts = decks.map(d => { const p = d.pts, dir = p.slice(0, -1).map((a, k) => { const x = p[k + 1][0] - a[0], z = p[k + 1][2] - a[2], l = Math.hypot(x, z) || 1; return [x / l, z / l] }); return (k: number, q: number) => { const u = dir[k], v = dir[q]; if (!v) return u; const x = u[0] + v[0], z = u[1] + v[1], c = x * u[0] + z * u[1]; return c < 0.2 ? u : [x / c, z / c] } })
  const inDeck = (x: number, y: number, z: number, not = -1) => { for (const [i, k] of near.get(key(x, z)) ?? []) { if (i === not) continue; const p = decks[i].pts, a = p[k], b = p[k + 1], ex = b[0] - a[0], ez = b[2] - a[2], L2 = ex * ex + ez * ez || 1e-6, t = ((x - a[0]) * ex + (z - a[2]) * ez) / L2, m = cuts[i](k, k - 1), n = cuts[i](k, k + 1); if ((x - a[0]) * m[0] + (z - a[2]) * m[1] < -0.03 || (b[0] - x) * n[0] + (b[2] - z) * n[1] < -0.03 /* parts of a deck meet on the line that halves the bend, as in core/ground.ts */ || Math.abs(a[1] + (b[1] - a[1]) * t - y) > 0.8) continue; if (Math.hypot(x - a[0] - ex * t, z - a[2] - ez * t) <= decks[i].w / 2) return true } return false }
  const roadGrid = new Map<number, [number, number][]>(); under.forEach((e, i) => { for (let k = 0; k + 1 < e.pts.length; k++) { const a = e.pts[k], b = e.pts[k + 1]; for (let x = Math.min(a[0], b[0]) - 12; x <= Math.max(a[0], b[0]) + 27; x += 16) for (let z = Math.min(a[2], b[2]) - 12; z <= Math.max(a[2], b[2]) + 27; z += 16) { const q = key(x, z), l = roadGrid.get(q); if (l) l.push([i, k]); else roadGrid.set(q, [[i, k]]) } } })
  /** Room round a pier of radius r under a deck at height y: metres to the closest carriageway, on the ground or on a lower deck. */
  const clear = (x: number, z: number, r: number, y: number, not: number) => { let m = 1e9; for (const [i, k] of near.get(key(x, z)) ?? []) { if (i === not) continue; const p = decks[i].pts, a = p[k], b = p[k + 1], ex = b[0] - a[0], ez = b[2] - a[2], t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[2]) * ez) / (ex * ex + ez * ez || 1e-6))); if (a[1] + (b[1] - a[1]) * t < y - 3) m = Math.min(m, Math.hypot(x - a[0] - ex * t, z - a[2] - ez * t) - decks[i].w / 2 - r) }
    for (const [i, k] of roadGrid.get(key(x, z)) ?? []) { const a = under[i].pts[k], b = under[i].pts[k + 1], ex = b[0] - a[0], ez = b[2] - a[2], t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[2]) * ez) / (ex * ex + ez * ez || 1e-6))); m = Math.min(m, Math.hypot(x - a[0] - ex * t, z - a[2] - ez * t) - under[i].w / 2 - r) } return m }
  // ---- rows: position, direction and free width at each kept point
  const ends = new Map<string, [number, number][]>(), eKey = (p: V) => `${Math.round(p[0])}_${Math.round(p[2])}`; decks.forEach((d, i) => { for (const e of [0, 1]) { const p = e ? d.pts[d.pts.length - 1] : d.pts[0]; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const k = eKey([p[0] + a * 0.6, 0, p[2] + b * 0.6]), l = ends.get(k); if (!l) ends.set(k, [[i, e]]); else if (!l.some(q => q[0] === i && q[1] === e)) l.push([i, e]) } } })
  const mate = (i: number, e: number) => { const d = decks[i], p = e ? d.pts[d.pts.length - 1] : d.pts[0], l = (ends.get(eKey(p)) ?? []).filter(q => { if (q[0] === i) return false; const o = decks[q[0]], w = q[1] ? o.pts[o.pts.length - 1] : o.pts[0]; return Math.hypot(w[0] - p[0], w[2] - p[2]) < 0.8 && Math.abs(w[1] - p[1]) < 0.6 }); return l }
  const runs: Run[] = decks.map((d, id) => {
    const p = d.pts as V[], cum = [0]; for (let k = 1; k < p.length; k++) cum.push(cum[k - 1] + Math.hypot(p[k][0] - p[k - 1][0], p[k][2] - p[k - 1][2])); const len = cum[cum.length - 1], fixed = new Set(simplify(p)), hw = d.w / 2, two = mate(id, 0), end = mate(id, 1)
    for (const r of [...(d.fill ?? []), ...(d.cover ?? [])]) for (const s of r) { const { k, f } = seg(p, s, cum); fixed.add(f > 0.5 ? k : k - 1) } // breaks in the structure keep their place
    if (d.kind === 'cable') for (let k = 1; k < p.length; k++) if (inSpan(p[k][0], p[k][2]) !== inSpan(p[k - 1][0], p[k - 1][2])) { fixed.add(k); fixed.add(k - 1) }
    const rows = [...fixed].sort((a, b) => a - b).filter((k, i, l) => !i || cum[k] - cum[l[i - 1]] > 0.05).map((k): Row => {
      let a = p[Math.max(0, k - 1)], b = p[Math.min(p.length - 1, k + 1)]
      // At a joint the direction is that of both parts together, taken from points 2.5 m away: the ends themselves may lie some decimetres beside each other.
      const away = (q: V[], back: boolean, o: V) => { for (let i = 1; i < q.length; i++) { const v = back ? q[q.length - 1 - i] : q[i]; if (Math.hypot(v[0] - o[0], v[2] - o[2]) > 2.5) return v } return back ? q[0] : q[q.length - 1] }
      if (k === 0 && two.length === 1) { const n = away(decks[two[0][0]].pts as V[], !!two[0][1], p[0]), m = away(p, false, p[0]); if ((m[0] - p[0][0]) * (p[0][0] - n[0]) + (m[2] - p[0][2]) * (p[0][2] - n[2]) > 0) { a = n; b = m } }
      if (k === p.length - 1 && end.length === 1) { const n = away(decks[end[0][0]].pts as V[], !!end[0][1], p[k]), m = away(p, true, p[k]); if ((p[k][0] - m[0]) * (n[0] - p[k][0]) + (p[k][2] - m[2]) * (n[2] - p[k][2]) > 0) { a = m; b = n } }
      const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, dx = (b[0] - a[0]) / l, dz = (b[2] - a[2]) / l; let hl = hw, hr = hw
      for (const [m, at] of [[two, 0], [end, len]] as const) if (m.length) { const o = Math.max(...m.map(q => decks[q[0]].w)) / 2 /* where several meet, the widest of them */, t = Math.min(1, Math.abs(cum[k] - at) / 10); if (o < hw) hl = hr = Math.min(hl, o + (hw - o) * t) }
      const row: Row = { x: p[k][0], y: p[k][1], z: p[k][2], s: cum[k], dx, dz, hl, hr, el: hw, er: hw, jl: false, jr: false, bl: true, br: true, g: height(p[k][0], p[k][2]) }
      for (const side of [-1, 1]) { const h = side < 0 ? hl : hr, ex = row.x - dz * side * h, ez = row.z + dx * side * h, o = beside(ex, row.y, ez, id); if (!o || o.end || o.d > o.w / 2 - 0.02) continue
        const c = beside(row.x, row.y, row.z, id, 2), dot = o.dx * dx + o.dz * dz
        if (dot < -0.9 && c) { const share = Math.min(h, Math.max(1.5, c.d * d.w / (d.w + c.w) - 0.02)); if (side < 0) { row.hl = row.el = share; row.jl = true } else { row.hr = row.er = share; row.jr = true } } // two directions side by side: each keeps its half, a barrier between
        else if (o.d < o.w / 2 - 0.25) { if (side < 0) row.bl = false; else row.br = false } }
      return row
    })
    return { d, id, rows, len }
  })
  const at = (r: Run, s: number): Row => { const R = r.rows; let k = 1; while (k < R.length - 1 && R[k].s < s) k++; const a = R[k - 1], b = R[k], f = Math.max(0, Math.min(1, (s - a.s) / (b.s - a.s || 1))), m = (u: number, v: number) => u + (v - u) * f, dx = m(a.dx, b.dx), dz = m(a.dz, b.dz), l = Math.hypot(dx, dz) || 1; const x = m(a.x, b.x), z = m(a.z, b.z); return { x, y: m(a.y, b.y), z, s, dx: dx / l, dz: dz / l, hl: m(a.hl, b.hl), hr: m(a.hr, b.hr), el: m(a.el, b.el), er: m(a.er, b.er), jl: a.jl, jr: a.jr, bl: a.bl, br: a.br, g: height(x, z) } }
  /** Next bend of a deck after s: what lies on it is cut there, or a straight piece would sink into the arch. */
  const bend = (r: Run, s: number) => r.rows.find(q => q.s > s + 0.05)?.s ?? 1e9
  const off = (r: Row, side: number, y: number): V => [r.x - r.dz * side, y, r.z + r.dx * side]
  const pieces: [number, number, number][] = [] // ends of short barriers: a parapet that runs into one needs no nose
  let portals = 0, noseN = 0; const pierAt: [number, number, number][] = [], lands = landings(decks)
  /** A short barrier (or railing) from one point to another, for corners and for deck ends that stop in the air; `drawn` false leaves only the wall. */
  const bar = (d: Deck, x0: number, z0: number, x1: number, z1: number, y: number, drawn = true) => {
    const L = Math.hypot(x1 - x0, z1 - z0); if (L < 0.08) return; walls.push(x0, z0, x1, z1, y - 0.35, y + (d.kind === 'foot' ? 1.15 : 0.95)); if (!drawn) return
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, dx = (x1 - x0) / L, dz = (z1 - z0) / L, B = pick(base, mx, mz)
    if (d.kind === 'foot') { for (const h of [0.425, 0.775, 1.095]) B.box(mx, y + h, mz, dx, dz, L, 0.05, 0.05, ST.STEEL, 255); const n = Math.max(1, Math.round(L / 1.6)); for (let i = 0; i <= n; i++) B.box(x0 + dx * L * i / n, y, z0 + dz * L * i / n, dx, dz, 0.05, 0.05, 1.12, ST.STEEL, 255, 255, 60, false) }
    else { B.box(mx, y, mz, dx, dz, L, 0.24, 0.86, ST.STRIPES, 245); pieces.push([x0, y, z0], [x1, y, z1]) }
  }
  /** Inside another deck at the same height that does not run the other way: lanes merge there. All decks are asked: near a joint the closest may be one that ends before this point. */
  const merged = (x: number, y: number, z: number, q: Row, not: number) => { for (const [i, k] of near.get(key(x, z)) ?? []) { if (i === not) continue; const p = decks[i].pts, a = p[k], b = p[k + 1], ex = b[0] - a[0], ez = b[2] - a[2], L2 = ex * ex + ez * ez || 1e-6, t = ((x - a[0]) * ex + (z - a[2]) * ez) / L2; if (t < (k ? -0.1 : 0) || t > (k + 2 < p.length ? 1.1 : 1) || Math.abs(a[1] + (b[1] - a[1]) * t - y) > 1.3) continue; if (Math.hypot(x - a[0] - ex * t, z - a[2] - ez * t) <= decks[i].w / 2 - 0.25 && (ex * q.dx + ez * q.dz) / Math.sqrt(L2) > -0.9) return true } return false }
  /** A road on the ground that comes in from the side at the foot of a ramp, or that has not yet parted from it. */
  const joins = (x: number, y: number, z: number, q: Row) => { for (const [i, k] of roadGrid.get(key(x, z)) ?? []) { const a = under[i].pts[k], b = under[i].pts[k + 1], ex = b[0] - a[0], ez = b[2] - a[2], L2 = ex * ex + ez * ez || 1e-6, t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[2]) * ez) / L2)); if (Math.abs(a[1] + (b[1] - a[1]) * t - y) > 0.5) continue; const o = Math.hypot(x - a[0] - ex * t, z - a[2] - ez * t) - under[i].w / 2; if (o < -0.4 /* still the same tarmac: a road that leaves the ramp at a small angle */ || o < 0.2 && Math.abs(ex * q.dz - ez * q.dx) / Math.sqrt(L2) > 0.35) return true } return false }
  /** Does this edge need a barrier here? The rows are far apart on straight decks, so this is asked every 1.5 m. */
  const need = (r: Run, q: Row, side: number) => { const h = side < 0 ? q.hl : q.hr, x = q.x - q.dz * side * h, z = q.z + q.dx * side * h; return !merged(x, q.y, z, q, r.id) && !joins(x, q.y, z, q) }
  /** Cuts a piece of deck where `f` changes its mind; the places are found to about 10 cm. */
  const cut = <T,>(r: Run, a: Row, b: Row, f: (q: Row) => T): [Row, Row, T][] => {
    const n = Math.max(1, Math.ceil((b.s - a.s) / 1.5)), S = (i: number) => a.s + (b.s - a.s) * (i + 0.5) / n, on = (s: number) => f(at(r, s)), out: [Row, Row, T][] = []; let last = on(S(0)), from = a
    for (let i = 1; i < n; i++) { const now = on(S(i)); if (now === last) continue; let lo = S(i - 1), hi = S(i); for (let k = 0; k < 4; k++) { const m = (lo + hi) / 2; if (on(m) === last) lo = m; else hi = m } const q = at(r, now ? lo : hi); out.push([from, q, last]); from = q; last = now }
    out.push([from, b, last]); return out
  }
  const stretches = (r: Run, a: Row, b: Row, side: number) => cut(r, a, b, q => need(r, q, side)).filter(c => c[2]).map(c => [c[0], c[1]] as [Row, Row])
  /** Metres along the metro line that lie in stations. */
  const halts = (r: Run) => STATIONS.map(([ax, az, bx, bz]) => { const near = (x: number, z: number) => { let b = 1e9, s = 0; for (let k = 0; k + 1 < r.rows.length; k++) { const p = r.rows[k], q = r.rows[k + 1], ex = q.x - p.x, ez = q.z - p.z, t = Math.max(0, Math.min(1, ((x - p.x) * ex + (z - p.z) * ez) / (ex * ex + ez * ez || 1e-6))), d = Math.hypot(p.x + ex * t - x, p.z + ez * t - z); if (d < b) { b = d; s = p.s + (q.s - p.s) * t } } return [s, b] }, u = near(ax, az), v = near(bx, bz); return u[1] < 12 && v[1] < 12 ? [Math.min(u[0], v[0]), Math.max(u[0], v[0])] as [number, number] : null }).filter((q): q is [number, number] => !!q)
  /** Metres along a deck that belong to the cable bridge's own module: pylons, rails, box girder. Null when none of it does. */
  const zone = (r: Run): [number, number] | null => { if (r.len < 440) return [-1, r.len + 1]; let a = 1e9, b = -1e9; for (let s = 0; s <= r.len; s += 1) { const q = at(r, s); if (inSpan(q.x, q.z)) { a = Math.min(a, s); b = Math.max(b, s) } } return b > a ? [a < 1.5 ? -1 : a, b > r.len - 1.5 ? r.len + 1 : b] : null }
  /** Faces along the road between two (outward, up) points, front turned by the order of the points. */
  const sides = (a: Row, b: Row, side: number, u: number, L: number) => { const ha = side < 0 ? a.hl : a.hr, hb = side < 0 ? b.hl : b.hr
    const face = (o0: number, y0: number, o1: number, y1: number, id: number, occ: number, into: Plate, v0: number, extra = 0, occ2 = occ, ya = a.y, yb = b.y) => { const p0 = off(a, side * (ha + o0), ya + y0), p1 = off(b, side * (hb + o0), yb + y0), p2 = off(b, side * (hb + o1), yb + y1), p3 = off(a, side * (ha + o1), ya + y1), h = Math.hypot(o1 - o0, y1 - y0); if (side > 0) into.quad(p1, p0, p3, p2, id, occ, u + L, v0, -L, h, 60, extra, occ2); else into.quad(p0, p1, p2, p3, id, occ, u, v0, L, h, 60, extra, occ2) }
    const back = (o0: number, y0: number, o1: number, y1: number, id: number, occ: number, into: Plate, v0 = 0, occ2 = occ, ya = a.y, yb = b.y) => { const p0 = off(a, side * (ha + o0), ya + y0), p1 = off(b, side * (hb + o0), yb + y0), p2 = off(b, side * (hb + o1), yb + y1), p3 = off(a, side * (ha + o1), ya + y1), h = Math.hypot(o1 - o0, y1 - y0); if (side > 0) into.quad(p0, p1, p2, p3, id, occ, u, v0, L, h, 60, 0, occ2); else into.quad(p1, p0, p3, p2, id, occ, u + L, v0, -L, h, 60, 0, occ2) }
    return { face, back } }
  // ---- floors in the corners where two parts meet at a bend, with a barrier along their open side
  for (const l of lands) {
    const d = decks[l.a], o = decks[l.b], P = l.poly, n = P.length, p0 = d.pts[0], p1 = d.pts[d.pts.length - 1], surf = skin(d, Math.hypot(P[0][0] - p1[0], P[0][1] - p1[2]) < Math.hypot(P[0][0] - p0[0], P[0][1] - p0[2]) ? 1e9 : 0), th = d.thick || 1.6; if (d.kind === 'cable' && o.kind === 'cable') continue
    let cx = 0, cz = 0; for (const p of P) { cx += p[0] / n; cz += p[1] / n } const B = pick(base, cx, cz), show = (d as any).draw !== false && (o as any).draw !== false
    if (show) { const v = P.map(p => B.road(p[0], landingY(l, p[0], p[1]) + 0.002, p[1], [0, 1, 0], surf, surf, 255, 150, 0.5, 8, surf > 21 ? [p[0] / 64 % 1, p[1] / 64 % 1, 0, 0] : undefined)); for (let k = 1; k + 1 < n; k++) B.index.push(v[0], v[k + 1], v[k]) }
    for (let k = 0; k < n; k++) { const p = P[k], q = P[(k + 1) % n], mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2; if (l.ends.some(e => Math.abs((mx - e[0]) * e[3] + (mz - e[2]) * e[4]) < 0.03)) continue // along a deck end: open
      const y = landingY(l, mx, mz), L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < 0.03) continue; const nx = (q[1] - p[1]) / L, nz = -(q[0] - p[0]) / L; if (beside(mx + nx * 0.3, y, mz + nz * 0.3, l.a, 0.8)?.i !== undefined && inDeck(mx + nx * 0.3, y, mz + nz * 0.3)) continue
      if (show) { B.quad([q[0], y - th, q[1]], [p[0], y - th, p[1]], [p[0], y, p[1]], [q[0], y, q[1]], ST.CONCRETE, 225, 0, 0, L, th) }
      if (y - height(mx + nx * 0.4, mz + nz * 0.4) > 0.5) bar(d.kind === 'foot' ? d : o, p[0] - nx * 0.05, p[1] - nz * 0.05, q[0] - nx * 0.05, q[1] - nz * 0.05, y, show) } }
  // ---- barriers across the part of a deck end that nothing continues: a wide deck running into a narrow one, a stub in the air
  for (const r of runs) { const { d, rows, id } = r; if (d.kind === 'metro' || d.kind === 'underpass' || (d.level ?? 1) < 0 || rows.length < 2) continue
    for (const e of [0, 1]) { const q = rows[e ? rows.length - 1 : 0], u = e ? 1 : -1, hw = d.w / 2, at0 = (c: number, a: number): [number, number] => [q.x + q.dx * u * a - q.dz * c, q.z + q.dz * u * a + q.dx * c]
      const free = (c: number) => { const [x, z] = at0(c, 0.35); return q.y - height(x, z) > 1 && !inDeck(x, q.y, z, id) && !lands.some(l => (l.a === id || l.b === id) && onLanding(l, x, z, 0.02)) }
      let from: number | null = null; const N = Math.ceil(d.w / 0.2); for (let i = 0; i <= N + 1; i++) { const c = -hw + d.w * Math.min(i, N) / N, on = i <= N && free(c * 0.999); if (on && from === null) from = c; if (!on && from !== null) { const c0 = Math.max(-hw, from - 0.4), c1 = Math.min(hw, c + 0.2), a = at0(c0, -0.12), b = at0(c1, -0.12); if (c1 - c0 > 0.45) bar(d, a[0], a[1], b[0], b[1], q.y, (d as any).draw !== false && c0 > -q.hl - 0.6 && c1 < q.hr + 0.6); from = null } } } }
  // ---- where parapets stop: each open end gets a nose that slopes down to a blunt, painted block standing on the road. guess: the form; 1.2 m long, 0.3 m high at its end
  const NOSE = 1.2, LOW = 0.35, spans = new Map<string, [number, number][]>(), noses = new Map<string, { s: number; dir: number; len: number }[]>()
  { const tips: { k: string; s: number; dir: number; x: number; y: number; z: number; ox: number; oz: number; len: number; end: boolean }[] = []
    for (const r of runs) { const { d, rows } = r; if (rows.length < 2 || (d as any).draw === false || d.kind !== 'flyover' && d.kind !== 'ramp' || (d.level ?? 1) < 0) continue
      for (const side of [-1, 1]) { const l: [number, number][] = []; for (let k = 0; k + 1 < rows.length; k++) for (const [a, b] of stretches(r, rows[k], rows[k + 1], side)) { const o = l[l.length - 1]; if (o && a.s - o[1] < 0.15) o[1] = b.s; else l.push([a.s, b.s]) }
        const key = r.id + '_' + side; spans.set(key, l); for (const [s0, s1] of l) for (const [s, dir] of [[s0, -1], [s1, 1]] as const) { const q = at(r, s), p = off(q, side * (side < 0 ? q.hl : q.hr), q.y); tips.push({ k: key, s, dir, x: p[0], y: p[1], z: p[2], ox: q.dx * dir, oz: q.dz * dir, len: Math.min(NOSE, (s1 - s0) / 2), end: s < 0.2 || s > r.len - 0.2 }) } } }
    for (const t of tips) { if (tips.some(o => o !== t && o.ox * t.ox + o.oz * t.oz < 0.3 /* it goes on there; twins that end side by side do not */ && Math.hypot(o.x - t.x, o.z - t.z) < 0.9 && Math.abs(o.y - t.y) < 0.8) || pieces.some(o => Math.hypot(o[0] - t.x, o[2] - t.z) < 0.9 && Math.abs(o[1] - t.y) < 0.8)) continue
      const c = beside(t.x, t.y, t.z, -1, 1.3); if (t.end && c && decks[c.i].kind === 'cable') continue; const l = noses.get(t.k); if (l) l.push(t); else noses.set(t.k, [t]) } }
  for (const r of runs) {
    const { d, rows } = r; let n = rows.length; if (n < 2) continue
    if ((d as any).draw === false) { // a landmark draws this one; the sides must hold a rider all the same
      for (let k = 0; k + 1 < n; k++) for (const side of [-1, 1]) { for (const [a, b] of stretches(r, rows[k], rows[k + 1], side)) { const p0 = off(a, side * ((side < 0 ? a.hl : a.hr) - 0.05), 0), p1 = off(b, side * ((side < 0 ? b.hl : b.hr) - 0.05), 0); walls.push(p0[0], p0[2], p1[0], p1[2], Math.min(a.y, b.y) - 0.3, Math.max(a.y, b.y) + 1.15) } } continue }
    const bare = d.kind === 'cable' /* its module (src/landmarks/cable-bridge) has rails and walls of its own */, own = d.kind === 'cable' ? zone(r) : null, metro = d.kind === 'metro', foot = d.kind === 'foot', below = d.kind === 'underpass' || (d.level ?? 1) < 0, surf = d.surf ?? SURF.asphalt, th = d.thick || 1.6
    const wl = d.walk?.[0] ?? 0, wr = d.walk?.[1] ?? 0, stripes = foot || metro ? 0 : 1 // yellow and black chevrons on every flyover since 2022 (docs/research/street/street-kit.md)
    const black = /cable-bridge-approach/.test(d.id) /* kv_3322917_140, _176: a thick black pipe */, gold = /mindspace-junction-flyover/.test(d.id) ? 1 : 0 /* yellow-brown, docs/research/corridor-knowledge.md and landmarks/mindspace-junction.md */, pipe = black || gold ? ST.PIPE : ST.STEEL, thick = black ? 0.05 : 0.03
    const cls = stripes ? (d as { paint?: number }).paint ?? 0 : 0, hue = stripes ? [1, 0, 0.5][cls] ?? 1 : 0, band = stripes && (!cls || gold) && !/cable-bridge-approach/.test(d.id) ? ST.CHEVRON : ST.STRIPES // plain blocks on the approaches of the cable bridge (kv_3277305_92, kv_3322917_148); class 1 black, 2 green, both with white: slanted on the Mindspace flyover (survey of 2026, corridor-knowledge.md), plain blocks elsewhere, as on the barrier in front of Sattva Knowledge City
    const changes = surfs(d).map(q => q[0]).filter(s => s > 0.05 && s < r.len - 0.05), stops0 = metro ? halts(r) : []; if (stops0.length || changes.length) { const cutAt = (s: number) => { const i = rows.findIndex(q => q.s >= s); if (i > 0 && Math.abs(rows[i].s - s) > 0.05 && Math.abs(rows[i - 1].s - s) > 0.05) { rows.splice(i, 0, at(r, s)); n = rows.length } }; for (const [s, e] of stops0) { cutAt(s); cutAt(e) } changes.forEach(cutAt) }
    for (let k = 0; k + 1 < n; k++) {
      const a = rows[k], b = rows[k + 1], L = b.s - a.s; if (L < 0.02) continue; const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, B = pick(base, mx, mz), F = pick(fine, mx, mz), u = a.s % WRAP, sm = (a.s + b.s) / 2, cable = !!own && sm > own[0] && sm < own[1], solid = inside(d.fill, sm), cover = inside(d.cover, sm), ao = cover ? 95 : 255; B.young = F.young = d.kind === 'cable' || black ? 1 : 0
      const e: V = [b.x - a.x, b.y - a.y, b.z - a.z], l = Math.hypot(...e) || 1, N: V = [-e[0] * e[1] / (l * l), 1, -e[2] * e[1] / (l * l)], nl = Math.hypot(...N); N[0] /= nl; N[1] /= nl; N[2] /= nl
      const P = (q: Row, side: number, y = 0) => off(q, side, q.y + y), top = metro ? ST.CONCRETE : foot ? ST.CONCRETE : skin(d, sm)
      // The road itself, with footpaths where the deck has them.
      const strip = (l0: number, r0: number, l1: number, r1: number, id: number, w: number) => { const o = B.nv; for (const [q, x0, x1] of [[a, l0, r0], [b, l1, r1]] as const) { const c = P(q, x0), e2 = P(q, x1); B.road(c[0], c[1], c[2], N, id, id, ao, 150, 0, w, id > 21 ? [(q === a ? u : u + L) / 64, 0, 0, 0] : undefined); B.road(e2[0], e2[1], e2[2], N, id, id, ao, 150, 1, w, id > 21 ? [(q === a ? u : u + L) / 64, (x1 - x0) / 64, 0, 0] : undefined) } B.index.push(o, o + 1, o + 3, o, o + 3, o + 2) }
      const wide = Math.max(2, d.w - wl - wr - 0.7); strip(-a.el + wl, a.er - wr, -b.el + wl, b.er - wr, top, wide)
      if (wl > 0.4) strip(-a.el, -a.el + wl, -b.el, -b.el + wl, SURF.path, wl); if (wr > 0.4) strip(a.er - wr, a.er, b.er - wr, b.er, SURF.path, wr)
      for (const side of [-1, 1] as const) {
        const ha = side < 0 ? a.hl : a.hr, hb = side < 0 ? b.hl : b.hr
        const { face, back } = sides(a, b, side, u, L), a0 = a, b0 = b
        if (cable) { // the bridge's module draws its rails; the outline of the deck is a wall all the same, but for where the other carriageway or the approach goes on
          const m = Math.max(1, Math.ceil(L / 1.5)); for (let i = 0; i < m; i++) { const A = at(r, a.s + L * i / m), C = at(r, a.s + L * (i + 1) / m), q = at(r, a.s + L * (i + 0.5) / m), h = side < 0 ? q.hl : q.hr; if (inDeck(q.x - q.dz * side * (h + 0.6), q.y, q.z + q.dx * side * (h + 0.6), r.id)) continue; const p0 = off(A, side * (h - 0.1), 0), p1 = off(C, side * (h - 0.1), 0); walls.push(p0[0], p0[2], p1[0], p1[2], Math.min(A.y, C.y) - 0.3, Math.max(A.y, C.y) + 1.1) } continue }
        if (below) { // trench or box: wall from the road up to the ground, a barrier along the rim
          const gh = (q: Row, h: number) => { const w = off(q, side * (h + 0.35), 0); return height(w[0], w[2]) }
          // 0 level, 1 a low step or a road that comes in from the side, 2 deep: with a barrier on top
          const kind = (q: Row) => { const h = side < 0 ? q.hl : q.hr, g = gh(q, h), p = off(q, side * (h + 0.35), g); return cover ? 2 : g - q.y < 0.12 ? 0 : g - q.y <= 0.6 || g - q.y < 0.9 && joins(p[0], g, p[2], q) ? 1 : 2 }
          for (const [a, b, deep] of cut(r, a0, b0, kind)) { if (!deep) continue
          const L = b.s - a.s, u = a.s % WRAP, ha = side < 0 ? a.hl : a.hr, hb = side < 0 ? b.hl : b.hr, { face, back } = sides(a, b, side, u, L), ga = gh(a, ha), gb = gh(b, hb), da = ga - a.y, db = gb - b.y
          const lid = cover ? Math.min(ga, gb) - 0.9 : 0, ta = cover ? Math.max(lid, a.y + 3) : ga, tb = cover ? Math.max(lid, b.y + 3) : gb
          const p0 = off(a, side * ha, a.y - 0.1), p1 = off(b, side * hb, b.y - 0.1), p2 = off(b, side * hb, Math.max(tb, b.y)), p3 = off(a, side * ha, Math.max(ta, a.y)); const occ = cover ? 110 : 190, occ2 = cover ? 90 : 245
          if (side > 0) B.panels(p1, p0, p3, p2, occ, u + L, -L, occ2); else B.panels(p0, p1, p2, p3, occ, u, L, occ2)
          const n = deep > 1 ? 1 : Math.max(1, Math.ceil(L / 2)); for (let i = 0; i < n; i++) { // a low step has no barrier: wheels from above roll over it, so its wall ends just under the ground, piece by piece
            const A = i ? at(r, a.s + L * i / n) : a, C = i + 1 < n ? at(r, a.s + L * (i + 1) / n) : b, h0 = side < 0 ? A.hl : A.hr, h1 = side < 0 ? C.hl : C.hr, c0 = off(A, side * (h0 - 0.02), 0), c1 = off(C, side * (h1 - 0.02), 0); walls.push(c0[0], c0[2], c1[0], c1[2], Math.min(A.y, C.y) - 0.3, cover ? Math.max(ta, tb) : deep > 1 ? Math.max(ga, gb) + 0.9 : Math.min(gh(A, h0), gh(C, h1)) - 0.03) }
          if (!cover && deep > 1) { face(0, 0, 0, 0.85, stripes ? ST.STRIPES : ST.CHEVRON, 250, B, 0, hue, 255, ga, gb); face(0, 0.85, 0.28, 0.85, ST.BAND, 255, B, 0, 0, 255, ga, gb); back(0.28, 0.85, 0.28, -0.2, ST.STRIPES, 255, B, 0, 255, ga, gb) } }
          continue
        }
        if (foot) { // steel railing: posts, three rails
          for (const [A, C] of stretches(r, a, b, side)) { const { face, back } = sides(A, C, side, A.s % WRAP, C.s - A.s), a = A, b = C, ha = side < 0 ? a.hl : a.hr, hb = side < 0 ? b.hl : b.hr; for (const y of [0.45, 0.8, 1.12]) { face(-0.05, y - 0.025, -0.05, y + 0.025, ST.STEEL, 255, B, 0); back(-0.05, y + 0.025, -0.05, y - 0.025, ST.STEEL, 255, B) } const p0 = off(a, side * (ha - 0.05), 0), p1 = off(b, side * (hb - 0.05), 0); walls.push(p0[0], p0[2], p1[0], p1[2], Math.min(a.y, b.y) - 0.3, Math.max(a.y, b.y) + 1.1) }
          back(0, -th, 0, 0.05, ST.CONCRETE, 235, B); continue
        }
        // On the turnback the northern parapet follows the fork to
        // Miyapur depot. The lead landmark supplies both edge and slab.
        if (MIYAPUR && metro && side<0 && mx>=658 && mx<766.7 && d.name==='Miyapur Red Line') continue
        if (metro && inside(stops0, sm)) { back(0, -0.5, 0, 0, ST.CONCRETE, 235, B); continue }
        if (metro) { back(0, -0.5, 0, 1.05, ST.CONCRETE, 235, B); face(-0.2, 0, -0.2, 1.05, ST.CONCRETE, 200, B, 0); face(-0.2, 1.05, 0, 1.05, ST.BAND, 255, B, 0); continue }
        const bars = bare ? [] : stretches(r, a, b, side), edge = (r: Row) => side < 0 ? r.el : r.er, ledge = Math.max(edge(a) - (side < 0 ? a.hl : a.hr), edge(b) - (side < 0 ? b.hl : b.hr)) > 0.03
        // The slab's own edge wherever no barrier covers it: open stretches, and the ledge outside a barrier that draws in.
        for (const [p, q, barred] of bare ? [[a, b, false] as const] : cut(r, a, b, q => need(r, q, side))) { if (below || barred && !ledge) continue; const p0 = off(p, side * edge(p), p.y - 0.42), p1 = off(q, side * edge(q), q.y - 0.42), p2 = off(q, side * edge(q), q.y), p3 = off(p, side * edge(p), p.y); if (side > 0) B.quad(p0, p1, p2, p3, ST.CONCRETE, 225, 0, 0, q.s - p.s, 0.42); else B.quad(p1, p0, p3, p2, ST.CONCRETE, 225, 0, 0, q.s - p.s, 0.42) }
        const tips = noses.get(r.id + '_' + side) ?? [], whole = tips.length ? bars.flatMap(([a, b]): [Row, Row][] => { let s0 = a.s, s1 = b.s; for (const t of tips) { const i = t.s - t.dir * t.len; if (t.dir > 0) { if (t.s >= s1 - 0.01 && i < s1 && t.s - t.len < s1) s1 = Math.max(s0, Math.min(s1, i)) } else if (t.s <= s0 + 0.01 && i > s0) s0 = Math.min(s1, Math.max(s0, i)) } return s1 - s0 < 0.02 ? [] : [[s0 === a.s ? a : at(r, s0), s1 === b.s ? b : at(r, s1)]] }) : bars
        for (const [a, b] of bars) { const p0 = off(a, side * ((side < 0 ? a.hl : a.hr) - 0.3), 0), p1 = off(b, side * ((side < 0 ? b.hl : b.hr) - 0.3), 0); walls.push(p0[0], p0[2], p1[0], p1[2], Math.min(a.y, b.y) - 0.35, Math.max(a.y, b.y) + 0.95) }
        for (const [a, b] of whole) { // crash barrier: sloped foot, painted face, plain back; a pipe on top seen from near
          const L = b.s - a.s, u = a.s % WRAP, ha = side < 0 ? a.hl : a.hr, hb = side < 0 ? b.hl : b.hr, { face, back } = sides(a, b, side, u, L)
          const id = band, x = hue; face(-0.42, 0, -0.42, 0.09, id, 215, B, 0, x); face(-0.42, 0.09, -0.27, 0.32, id, 235, B, 0.09, x); face(-0.27, 0.32, -0.21, 0.86, id, 255, B, 0.36, x); face(-0.21, 0.86, 0, 0.86, ST.BAND, 255, B, 0)
          back(0, -0.42, 0, 0.86, ST.CONCRETE, 225, B, 0, 250); { const y = 1.08, t = thick; F.gold = gold; face(-0.1 - t, y - t, -0.1 - t, y + t, pipe, 255, F, 0); face(-0.1 - t, y + t, -0.1 + t, y + t, pipe, 255, F, 0); back(-0.1 + t, y - t, -0.1 + t, y + t, pipe, 255, F) }
        }
        if (solid) for (const [a, b] of bare ? [[a0, b0] as const] : bars) { // earth ramp: panels down to the ground, not where another part of the ramp goes on
          const L = b.s - a.s, u = a.s % WRAP, ha = side < 0 ? a.el : a.er, hb = side < 0 ? b.el : b.er
          const gh = (q: Row, h: number) => { const w = off(q, side * (h + 0.3), 0); return height(w[0], w[2]) }, ga = gh(a, ha), gb = gh(b, hb); if (a.y - ga > 0.1 || b.y - gb > 0.1) {
            const p0 = off(a, side * (ha - 0.02), Math.min(ga, a.y) - 0.4), p1 = off(b, side * (hb - 0.02), Math.min(gb, b.y) - 0.4), p2 = off(b, side * (hb - 0.02), b.y - 0.3), p3 = off(a, side * (ha - 0.02), a.y - 0.3); if (p3[1] > p0[1] || p2[1] > p1[1]) { if (side > 0) B.panels(p0, p1, p2, p3, 200, u, L, 235); else B.panels(p1, p0, p3, p2, 200, u + L, -L, 235) }
            const w0 = off(a, side * ha, 0), w1 = off(b, side * hb, 0); walls.push(w0[0], w0[2], w1[0], w1[2], Math.min(ga, gb) - 0.5, Math.max(a.y, b.y) - 0.1)
          }
        }
      }
      if (cable) continue
      if (cover) { // ceiling and a row of lamps
        const ya = Math.max(a.g - 0.9, a.y + 3), yb = Math.max(b.g - 0.9, b.y + 3); B.quad(off(b, b.er, yb), off(a, a.er, ya), off(a, -a.el, ya), off(b, -b.el, yb), ST.SOFFIT, 80, u + L, 0, -L, a.er + a.el)
        for (let s = Math.ceil(a.s / 6) * 6; s < b.s; s += 6) for (const x of [-0.3, 0.3]) { const q = at(r, s), y = Math.max(q.g - 0.9, q.y + 3) - 0.02, w = x * (q.hl + q.hr), o = (da: number, db: number): V => [q.x + q.dx * da - q.dz * (w + db), y, q.z + q.dz * da + q.dx * (w + db)]; F.quad(o(-0.6, 0.09), o(0.6, 0.09), o(0.6, -0.09), o(-0.6, -0.09), ST.LIGHT, 255); lamps.push(q.x, y, q.z) }
      }
      if (!below && !solid) { // underside
        if (metro) { // single-cell box with wings. guess: proportions from street photos of the Blue Line viaduct
          const g = (o0: number, y0: number, o1: number, y1: number, id: number, occ: number) => { for (const s of [-1, 1]) { const A0 = off(a, s * o0, a.y + y0), B0 = off(b, s * o0, b.y + y0), B1 = off(b, s * o1, b.y + y1), A1 = off(a, s * o1, a.y + y1), h = Math.hypot(o1 - o0, y1 - y0); if (s > 0) B.quad(A1, B1, B0, A0, id, occ, u, 0, L, h); else B.quad(B1, A1, A0, B0, id, occ, u + L, 0, -L, h) } }
          const h = a.hr; g(h, -0.5, h * 0.52, -0.75, ST.SOFFIT, 120); g(h * 0.52, -0.75, h * 0.36, -th, ST.CONCRETE, 150); g(h * 0.36, -th, 0, -th, ST.SOFFIT, 110)
          // Track without ballast: each rail on its own low concrete plinth. guess: the plinth's size; the form is that of Indian metro viaducts.
          for (const c of [-1.9, 1.9]) for (const x of [-0.75, 0.75]) { const w = c + x; for (const [h, y0, y1, id, P] of [[0.33, 0, 0.17, ST.TRACK, B], [0.036, 0.19, 0.34, ST.STEEL, F]] as const) { P.facing(off(a, w - h, a.y + y1), off(b, w - h, b.y + y1), off(b, w + h, b.y + y1), off(a, w + h, a.y + y1), [0, 1, 0], id, 240, u); for (const s of [-1, 1]) P.facing(off(a, w + s * h, a.y + y0), off(b, w + s * h, b.y + y0), off(b, w + s * h, b.y + y1), off(a, w + s * h, a.y + y1), [-a.dz * s, 0, a.dx * s], id, 200, u) } }
        } else { const v = foot ? 0.3 : 0.42; B.quad(off(b, b.er, b.y - v), off(a, a.er, a.y - v), off(a, -a.el, a.y - v), off(b, -b.el, b.y - v), ST.SOFFIT, 95, u + L, 0, -L, a.el + a.er)
          for (const side of [-1, 1]) if (side < 0 ? a.jl || b.jl : a.jr || b.jr) { const e = (r: Row) => side < 0 ? r.el : r.er, q = [off(a, side * (e(a) - 0.05), a.y - v + 0.03), off(a, side * (e(a) + 0.35), a.y - v + 0.03), off(b, side * (e(b) + 0.35), b.y - v + 0.03), off(b, side * (e(b) - 0.05), b.y - v + 0.03)] as V[]; if (side > 0) B.quad(q[3], q[2], q[1], q[0], ST.SOFFIT, 95, u, 0, 0.4, L); else B.quad(q[0], q[1], q[2], q[3], ST.SOFFIT, 95, u, 0, 0.4, L) } // closes the slit between twin decks
        } // the slab looks down: seen from below, and it is what throws its shadow
      }
    }
    for (const side of [-1, 1]) for (const t of noses.get(r.id + '_' + side) ?? []) { const i = at(r, t.s - t.dir * t.len), o = at(r, t.s), B = pick(base, o.x, o.z), hi = side < 0 ? i.hl : i.hr, ho = side < 0 ? o.hl : o.hr, low = Math.min(0, height(...(off(o, side * (ho - 0.2), 0).filter((_v, k) => k !== 1) as [number, number])) - o.y) - 0.1
      const sec = [[-0.42, 0], [-0.42, 0.09], [-0.27, 0.32], [-0.21, 0.86], [0, 0.86], [0, -0.42]], P = (q: Row, h: number, k: number, f: number, foot = 0): V => off(q, side * (h + sec[k][0]), q.y + (sec[k][1] > 0 ? sec[k][1] * f : sec[k][1] + foot)), ux = -o.dz * side, uz = o.dx * side, u = t.s % WRAP, along: V = [o.dx * t.dir, 0, o.dz * t.dir]
      const outs: V[] = [[-ux, 0, -uz], [-ux, 0.5, -uz], [-ux, 0.2, -uz], [0, 1, 0], [ux, 0, uz]]; for (let k = 0; k < 5; k++) B.facing(P(i, hi, k, 1), P(o, ho, k, LOW), P(o, ho, k + 1, LOW), P(i, hi, k + 1, 1), outs[k], k < 3 ? band : k === 3 ? ST.BAND : ST.CONCRETE, k < 3 ? 235 : 250, u, sec[k][1], hue)
      const C = (x: number, y: number) => off(o, side * (ho + x), o.y + y), f = LOW; B.facing(C(-0.42, low), C(0, low), C(0, 0.09 * f), C(-0.42, 0.09 * f), along, ST.STRIPES, 215, 1, 0, hue); B.facing(C(-0.42, 0.09 * f), C(0, 0.09 * f), C(0, 0.32 * f), C(-0.27, 0.32 * f), along, ST.STRIPES, 230, 1, 0, hue); B.facing(C(-0.27, 0.32 * f), C(0, 0.32 * f), C(0, 0.86 * f), C(-0.21, 0.86 * f), along, ST.STRIPES, 245, 1, 0, hue)
      const h = P(i, hi, 3, 1), F = pick(fine, i.x, i.z); F.gold = gold; F.box(h[0] + ux * 0.11, h[1], h[2] + uz * 0.11, i.dx, i.dz, thick * 2, thick * 2, 0.22 + thick, pipe, 255, 255, 60) // the pipe ends on a post
      noseN++ }
    // The end line of a deck, closed downwards: where the ground falls to one side one would look under the slab.
    if (!below && !bare && !metro) for (const e of [0, 1]) { const q = rows[e ? n - 1 : 0], dir = e ? 1 : -1, B = pick(base, q.x, q.z); B.facing(off(q, -q.el, q.y - 0.42), off(q, q.er, q.y - 0.42), off(q, q.er, q.y), off(q, -q.el, q.y), [q.dx * dir, 0, q.dz * dir], foot ? ST.CONCRETE : SURF.asphalt, 200) }
    // ---- ends of boxed parts: the portal face and a parapet over it
    if (below) for (const c of d.cover ?? []) for (const [s, f] of [[c[0], -1], [c[1], 1]] as const) { if (s < 0.6 || s > r.len - 0.6) continue; const q = at(r, s), y0 = Math.max(q.g - 0.9, q.y + 3), y1 = q.g + 0.9, B = pick(base, q.x, q.z), p0 = off(q, -q.hl - 0.3, y0), p1 = off(q, q.hr + 0.3, y0), p2 = off(q, q.hr + 0.3, y1), p3 = off(q, -q.hl - 0.3, y1), w = q.hl + q.hr + 0.6; if (f > 0) B.quad(p1, p0, p3, p2, ST.CHEVRON, 235, 0, 0, w, y1 - y0, 60, 1); else B.quad(p0, p1, p2, p3, ST.CHEVRON, 235, 0, 0, w, y1 - y0, 60, 1); walls.push(p0[0], p0[2], p1[0], p1[2], y0, y1) }
    if (metro || foot || !below) {
      // ---- piers, caps, girders. Spans near `span`; a pier moves along if it would stand in a road.
      const span = metro ? 31 : foot ? 16 : 30, free: [number, number][] = []; let s0 = 0; for (const f of [...(d.fill ?? [])].sort((x, y) => x[0] - y[0])) { if (f[0] > s0 + 4) free.push([s0, f[0]]); s0 = Math.max(s0, f[1]) } if (s0 < r.len - 4) free.push([s0, r.len])
      if (own) for (let k = free.length - 1; k >= 0; k--) { const [f0, f1] = free[k]; if (own[1] <= f0 || own[0] >= f1) continue; free.splice(k, 1); if (own[0] > f0 + 4) free.push([f0, own[0]]); if (own[1] < f1 - 4) free.push([own[1], f1]) }
      for (const h of stops0) for (let k = free.length - 1; k >= 0; k--) { const [f0, f1] = free[k]; if (h[1] <= f0 || h[0] >= f1) continue; free.splice(k, 1); if (h[0] > f0 + 4) free.push([f0, h[0] - 1.5]); if (h[1] < f1 - 4) free.push([h[1] + 1.5, f1]) }
      const halt = (s: number) => stops0.some(h => Math.abs(s - h[0]) < 2 || Math.abs(s - h[1]) < 2) // the last pier stands just outside the station
      /** No room for a pier in the middle, over a road or a lower deck: two columns beside it and a beam across. guess: the form; portal frames of this kind carry flyovers and the metro where they cross. */
      const portal = (r: Run, want: number, f0: number, f1: number, stops: number[]) => {
        const rad = metro ? 0.95 : 0.85, R = foot ? 0.4 : rad + 0.15; let best: { s: number; l: number; r: number } | null = null
        for (let t = 0; t <= 9; t++) { const s = want + (t % 2 ? 1 : -1) * Math.ceil(t / 2) * 2; if (s < Math.max(0, f0) || s > Math.min(r.len, f1)) continue; const q = at(r, s); if (q.y - q.g < 5) continue
          const go = (side: number) => { for (let c = 1.5; c <= 15; c += 0.5) { const p = off(q, side * c, q.y); if (clear(p[0], p[2], R, q.y, r.id) > 0.25) return c } return 0 }, l = go(-1), k = go(1); if (l && k && (!best || l + k + t * 0.3 < best.l + best.r)) best = { s, l, r: k } }
        if (!best) return; const q = at(r, best.s), y = q.y - (foot ? 0.3 : th), deep = foot ? 0.35 : 1.6; if (pierAt.some(p => Math.hypot(p[0] - q.x, p[2] - q.z) < 9 && Math.abs(p[1] - q.y) < 2)) { stops.push(best.s); return } pierAt.push([q.x, q.y, q.z]); stops.push(best.s)
        const B = pick(base, q.x, q.z), m = off(q, (best.r - best.l) / 2, y - deep), w = best.l + best.r + 2 * rad + 0.3
        B.box(m[0], y - deep, m[2], -q.dz, q.dx, w, foot ? 0.4 : 1.8, deep, foot ? ST.STEEL : ST.CONCRETE, 215, 150)
        for (const c of [-best.l, best.r]) { const p = off(q, c, 0), g = height(p[0], p[2]), a = foot ? 0.25 : rad; if (metro) B.pier(p[0], p[2], q.dx, q.dz, g - 0.6, y - deep, -1, 1, -1, 1, 0.9); else { B.column(p[0], g - 0.6, p[2], g + 1.0, a * 1.02, a * 1.02, foot ? ST.STEEL : ST.STRIPES, 16, 190, 235, 90); B.column(p[0], g + 1.0, p[2], y - deep, a, a, foot ? ST.STEEL : ST.CONCRETE, 16, 235, 160) } posts.push(p[0], p[2], a + 0.05, g - 0.5, y - deep) }
        portals++
      }
      for (const [f0, f1] of free) {
        const ab = [f0, f1].map(s => ({ s, wall: (s > 0.5 && s < r.len - 0.5 && !halt(s) && !(own && (Math.abs(s - own[0]) < 0.1 || Math.abs(s - own[1]) < 0.1))) })), m = Math.max(1, Math.round((f1 - f0) / span)), stops = [f0]
        for (const e of ab) if (e.wall) { const q = at(r, e.s), B = pick(base, q.x, q.z), p0 = off(q, -q.hl, q.g - 0.4), p1 = off(q, q.hr, q.g - 0.4), p2 = off(q, q.hr, q.y - 0.42), p3 = off(q, -q.hl, q.y - 0.42); if (q.y - q.g > 0.6) { if (e.s === f0) B.quad(p1, p0, p3, p2, ST.CONCRETE, 130); else B.quad(p0, p1, p2, p3, ST.CONCRETE, 130); walls.push(p0[0], p0[2], p1[0], p1[2], q.g - 0.5, q.y - 0.4) } }
        // At a metro station the girder rests on the station's own last pier, 2.6 m inside its end; the next one stands a whole span outside (plates at HITEC City: C1778 inside, C1777 31 m on; the same at
        // Durgam Cheruvu and Madhapur). South of Raidurg it ends on two piers, 19.5 m behind the station and right under the end (axes solved from an aerial by the station's builder: 19.5 and 40 m, the line of the map stops 9 m short).
        const wants: number[] = [], stub = metro && f1 - f0 < 45 && (f0 < 0.5 && halt(f1) || f1 > r.len - 0.5 && halt(f0)); for (let k = f0 > 0.5 ? 1 : 0; k <= (f1 < r.len - 0.5 ? m - 1 : m); k++) wants.push(f0 + (f1 - f0) * k / m); if (stub) { wants.length = 0; wants.push(...(halt(f1) ? [f0 + 0.55, f1 - 18] : [f0 + 18, f1 - 0.55])) }
        const enough = stub ? 0.3 : 0.5 /* measured places are kept if there is any room */; for (const want of wants) {
          let best = NaN, room = -1e9; for (let t = 0; t <= 11; t++) { const s = want + (t % 2 ? 1 : -1) * Math.ceil(t / 2) * 2; if (s < Math.max(0, f0) || s > Math.min(r.len, f1)) continue; const q = at(r, s), c = Math.min(clear(q.x, q.z, metro ? 1.2 : 1, q.y, r.id), 1.5); if (c > room + 0.05) { room = c; best = s } if (c >= enough) break }
          let aside = 0; if (metro && room < enough) { // the line leaves the middle of the median: the shaft stays in the median, up to 3.5 m beside the axis, and its head reaches under the girder
            let top = -1e9; for (let t = 0; t <= 11; t++) { const s = want + (t % 2 ? 1 : -1) * Math.ceil(t / 2) * 2; if (s < Math.max(0, f0) || s > Math.min(r.len, f1)) continue; const q = at(r, s); for (let c = -3.5; c <= 3.5; c += 0.25) { const p = off(q, c, 0), m = Math.min(clear(p[0], p[2], 1.2, q.y, r.id), 0.6), v = m - Math.abs(c) * 0.05 - t * 0.012; if (m > 0.1 && v > top) { top = v; best = s; room = m; aside = c } } } }
          if (best !== best) continue; if (room < 0.1) { portal(r, want, f0, f1, stops); continue } const q = at(r, best), h = q.y - q.g; if (h < 2.2) continue
          let w = q.hl + q.hr, x = q.x - q.dz * aside, z = q.z + q.dx * aside; const o = metro || foot ? null : beside(q.x, q.y, q.z, r.id, 1.5); if (o && !o.end && o.d < (w + o.w) / 2 + 2.5 && Math.abs(o.dx * q.dx + o.dz * q.dz) > 0.9) { // twin decks share a pier
            const sx = -q.dz, sz = q.dx; let sd = 1; const t1 = beside(q.x + sx * 2, q.y, q.z + sz * 2, r.id, 1.5); if (t1 && t1.d > o.d) sd = -1; const nx = q.x + sx * sd * o.d / 2, nz = q.z + sz * sd * o.d / 2; if (clear(nx, nz, 1, q.y, r.id) > 0.1) { x = nx; z = nz; w = (w + o.w) / 2 + o.d } }
          if (pierAt.some(p => Math.hypot(p[0] - x, p[2] - z) < 9 && Math.abs(p[1] - q.y) < 2)) { stops.push(best); continue } pierAt.push([x, q.y, z]); stops.push(best)
          const B = pick(base, x, z), y = q.y - (foot ? 0.3 : th), g = height(x, z), rad = foot ? 0.35 : metro ? 1.0 : Math.min(1.25, 0.75 + w * 0.03), cap = foot ? 0.3 : metro ? 1.7 : 1.35, top = y - cap
          if (metro) { B.pier(q.x, q.z, q.dx, q.dz, g - 0.6, y, aside - 1.2, aside + 1.2, Math.min(-1.7, aside - 1.2), Math.max(1.7, aside + 1.2)); posts.push(x, z, 1.27, g - 0.5, y); continue }
          B.column(x, g - 0.6, z, g + 1.0, rad * 1.02, rad * 1.02, foot ? ST.STEEL : ST.STRIPES, 16, 190, 235, 90); B.column(x, g + 1.0, z, top, rad, rad, foot ? ST.STEEL : ST.CONCRETE, 16, 235, 140)
          const cw = foot ? w : metro ? 4.4 : Math.max(3.2, w - 2.2), cl = foot ? 0.5 : metro ? 2.2 : 1.8, X = (al: number, ac: number, yy: number): V => [x + q.dx * al - q.dz * ac, yy, z + q.dz * al + q.dx * ac], hf = cl / 2, bl = rad * 0.95 // hammerhead: narrow at the column, wide under the girders
          for (const f of [-1, 1]) { const A = X(hf * f, -cw / 2 * f, y), C = X(hf * f, cw / 2 * f, y), D = X(hf * f, cw / 2 * f, y - cap * 0.42), E = X(hf * f, bl * f, top), G = X(hf * f, -bl * f, top), I = X(hf * f, -cw / 2 * f, y - cap * 0.42); B.quad(I, D, C, A, ST.CONCRETE, 150, 0, cap * 0.58, cw, cap * 0.42, 60, 0, 110); B.quad(G, E, D, I, ST.CONCRETE, 175, 0, 0, cw, cap * 0.58, 60, 0, 150)
            const a1 = X(-hf, cw / 2 * f, y - cap * 0.42), a2 = X(hf, cw / 2 * f, y - cap * 0.42), a3 = X(hf, cw / 2 * f, y), a4 = X(-hf, cw / 2 * f, y), b1 = X(-hf, bl * f, top), b2 = X(hf, bl * f, top); if (f > 0) { B.quad(a1, a2, a3, a4, ST.CONCRETE, 170); B.quad(b1, b2, a2, a1, ST.SOFFIT, 120) } else { B.quad(a2, a1, a4, a3, ST.CONCRETE, 170); B.quad(b2, b1, a1, a2, ST.SOFFIT, 120) } }
          posts.push(x, z, rad + 0.05, g - 0.5, y)
        }
        stops.push(f1); const S = [...new Set(stops)].sort((x, y) => x - y)
        if (!metro && !foot) for (let k = 0; k + 1 < S.length; k++) { // straight girders from pier to pier
          const a = at(r, S[k]), b = at(r, S[k + 1]); if (b.s - a.s < 2 || Math.min(a.y - a.g, b.y - b.g) < 1) continue; const B = pick(base, (a.x + b.x) / 2, (a.z + b.z) / 2), w = Math.min(a.hl + a.hr, b.hl + b.hr), nG = Math.max(2, Math.round(w / 2.5))
          for (let i = 0; i < nG; i++) { const c = (i + 0.5) / nG, ca = -a.hl + (a.hl + a.hr) * c, cb = -b.hl + (b.hl + b.hr) * c, gw = 0.33, q = (s: Row, o: number, y: number) => off(s, o, s.y + y), L = b.s - a.s
            B.quad(q(a, ca + gw, -th), q(b, cb + gw, -th), q(b, cb + gw, -0.42), q(a, ca + gw, -0.42), ST.CONCRETE, 130, 0, 0, L, th - 0.42, 60, 0, 90); B.quad(q(b, cb - gw, -th), q(a, ca - gw, -th), q(a, ca - gw, -0.42), q(b, cb - gw, -0.42), ST.CONCRETE, 130, 0, 0, L, th - 0.42, 60, 0, 90); B.quad(q(a, ca + gw, -th), q(a, ca - gw, -th), q(b, cb - gw, -th), q(b, cb + gw, -th), ST.SOFFIT, 125, 0, 0, gw * 2, L) }
        }
        // Joints in the road over every pier.
        if (!metro && !foot) for (const s of S) if (s > 1 && s < r.len - 1) joint(at(r, s), skin(d, s))
      }
      if (own) for (let s = Math.ceil(own[0] / 40) * 40; s < own[1]; s += 40) joint(at(r, s), skin(d, s))
    }
    function joint(q: Row, surf: number) { const F = pick(fine, q.x, q.z), w = q.hl + q.hr - 0.84, o = F.nv, c = (q.hr - q.hl) / 2; for (const [i, l] of [[0, -0.28], [1, 0.28]]) for (const v of [0, 1]) { const e = off(q, c + (v - 0.5) * w, q.y + 0.004), x = e[0] + q.dx * l, z = e[2] + q.dz * l; F.road(x, e[1], z, [0, 1, 0], OV.JOINT, surf, 255, 0, v, w, [v, i, w / 32, 0.56 / 16]) } F.index.push(o, o + 1, o + 3, o, o + 3, o + 2) }
    // ---- near detail: rail posts, drain spouts, lamp blocks
    if (!below && !metro) for (let s = 1; s < r.len; s += foot ? 1.6 : 2.4) { if (bare) break; const q = at(r, s), F = pick(fine, q.x, q.z); F.gold = gold; for (const side of [-1, 1]) { if (!need(r, q, side)) continue; const h = side < 0 ? q.hl : q.hr, p = off(q, side * (h - (foot ? 0.05 : 0.1)), q.y + (foot ? 0 : 0.86)); F.box(p[0], p[1], p[2], q.dx, q.dz, 0.05, 0.05, foot ? 1.12 : 0.2, foot ? ST.STEEL : pipe, 255, 255, 60, false) } }
    if (!below && !metro && !foot) for (let s = 12; s < r.len - 6; s += 28) { if (own && s > own[0] && s < own[1]) continue; const q = at(r, s), F = pick(fine, q.x, q.z), side = r.id % 2 ? 1 : -1, h = side < 0 ? q.hl : q.hr, open = need(r, q, side); if (open) { const p = off(q, side * (h + 0.17), q.y - 0.42); F.box(p[0], p[1], p[2], q.dx, q.dz, 0.7, 0.36, 1.28, ST.CONCRETE, 245) } if (q.y - q.g > 3) for (const sd of [-1, 1]) { const p = off(q, sd * ((sd < 0 ? q.hl : q.hr) + 0.05), q.y - 1.1); F.box(p[0], p[1], p[2], q.dx, q.dz, 0.11, 0.11, 0.7, ST.STEEL, 200, 200, 60, false) } }
    // ---- concrete slabs: long sawn joints (kv_3322917_140, _147; guess: 1.2 m apart), and at the cut to the asphalt a drain across the north-eastern half (kv_3322917_148, kv_3277305_124)
    if (changes.length && !metro && !foot) {
      const saw = (s0: number, s1: number, x: (q: Row) => number) => { for (let s = s0; s < s1 - 0.05;) { const e = Math.min(s1, s + 24, bend(r, s)), a = at(r, s), F = pick(fine, a.x, a.z), o = F.nv; [a, at(r, e)].forEach((q, i) => { for (const v of [0, 1]) { const p = off(q, x(q) + (v - 0.5) * 0.1, q.y + 0.0035); F.road(p[0], p[1], p[2], [0, 1, 0], OV.JOINT, SURF.concrete, 255, 70, 0.5, 8, [i, v, (e - s) / 32, 0.1 / 16]) } }); F.index.push(o, o + 1, o + 3, o, o + 3, o + 2); s = e } }
      const l = surfs(d), half = Math.floor((d.w - 1.2) / 2.4); l.forEach(([from, id], i) => { if (id === SURF.concrete) for (let k = -half; k <= half; k++) saw(Math.max(0.3, from), Math.min(r.len - 0.3, l[i + 1]?.[0] ?? 1e9), q => (q.hr - q.hl) / 2 + k * 1.2) })
      for (const s of changes) { const q = at(r, s + (skin(d, s - 0.1) === SURF.concrete ? -0.9 : 0.9)), ne = q.dx + q.dz > 0 ? -1 : 1, F = pick(fine, q.x, q.z), o = F.nv; for (const i of [0, 1]) for (const v of [0, 1]) { const p = off(q, ne * ((ne < 0 ? q.hl : q.hr) - 0.6 - 3.2 * i), q.y + 0.005), t = (v - 0.5) * 0.4; F.road(p[0] + q.dx * t, p[1], p[2] + q.dz * t, [0, 1, 0], OV.GRATE, SURF.concrete, 255, 70, 0.5, 8, [i, v, 0.1, 0.4 / 16]) } F.index.push(...(ne < 0 ? [o, o + 2, o + 3, o, o + 3, o + 1] : [o, o + 1, o + 3, o, o + 3, o + 2])) }
    }
    // ---- lane paint. Dashes 3 m long with 3 m between and a stud in the gap (street-kit.md; measured on Knowledge City Road and in kv_3277305_100), edge lines a hand from the barrier.
    if (!metro && !foot && d.kind !== 'ramp') {
      const line = (s0: number, s1: number, x: (q: Row) => number, w: number, id: number) => { for (let s = s0; s < s1 - 0.05;) { const e = Math.min(s1, s + 24, bend(r, s)), a = at(r, s), b = at(r, e), F = pick(fine, a.x, a.z), o = F.nv; for (const q of [a, b]) for (const v of [-0.5, 0.5]) { const p = off(q, x(q) + v * w, q.y + 0.005), W = q.hl + q.hr - 0.7; F.road(p[0], p[1], p[2], [0, 1, 0], id, skin(d, (s + e) / 2), 255, 70, (x(q) + q.hl - 0.35) / W, W, [0, v + 0.5, 1, 0]) } F.index.push(o, o + 1, o + 3, o, o + 3, o + 2); s = e } }
      const lane = (x: (q: Row) => number) => { const l = surfs(d); l.forEach(([from, id], i) => { if (id === SURF.asphalt) line(Math.max(0.3, from), Math.min(r.len - 0.3, l[i + 1]?.[0] ?? 1e9), x, 0.15, OV.WHITE) }) // unbroken through the bend before the bridge: kv_3322917_148, kv_3277305_124
        for (let s = 3; s < r.len - 3; s += 6) { if (l.length && skin(d, s) === SURF.asphalt) continue; line(s, s + 3, x, 0.12, OV.WHITE); if (s + 4.55 < r.len - 3) line(s + 4.45, s + 4.55, x, 0.1, OV.WHITE) } }
      const own = (d as DeckLine).road, c = (q: Row) => aside(own!.pts, q.x, q.z, q.dx, q.dz), half = own ? Math.min(own.w, d.w - 1.3) / 2 : 0; if (own) { line(0.3, r.len - 0.3, q => c(q) - half, 0.12, OV.WHITE); line(0.3, r.len - 0.3, q => c(q) + half, 0.12, OV.WHITE); const n = lanesOf(half * 2); for (let k = 1; k < n; k++) lane(q => c(q) - half + half * 2 * k / n) }
      // On the cable bridge the kerbs belong to its module: 1.35 m from the axis at the median, 2.15 m from the outer edge at the footpath (its frame.ts).
      const el = !bare ? wl + 0.42 : wl ? 2.15 : 1.35, er = !bare ? wr + 0.42 : wr ? 2.15 : 1.35
      if (!own) { line(0.3, r.len - 0.3, q => -q.hl + el + 0.22, 0.12, OV.WHITE); line(0.3, r.len - 0.3, q => q.hr - er - 0.22, 0.12, OV.WHITE); const n2 = lanesOf(d.w - el - er)
      for (let k = 1; k < n2; k++) lane(q => -q.hl + el + (q.hl + q.hr - el - er) * k / n2) }
    }
  }
  const chunks: { mesh: GroundMesh; cable: boolean }[] = []; for (const [m, small] of [[base, false], [fine, true]] as const) for (const p of m.values()) if (p.nv) { const g = p.mesh(); for (let k = 3; k < g.b.length; k += 4) g.b[k] = g.b[k] ? 65535 : 49151 /* over 0.5 tells the shader that this hangs over the ground, over 0.9 that the tarmac is new */; chunks.push({ mesh: g, cable: small }) }
  return { chunks, walls: new Float32Array(walls), posts: new Float32Array(posts), lamps: new Float32Array(lamps), ms: performance.now() - t0, piers: pierAt.length, portals, noses: noseN, tips: [...noses.values()].flat() }
}
