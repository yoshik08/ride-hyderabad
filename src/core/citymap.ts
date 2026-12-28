// A map of the whole city for reflections, seen from above: how far it is to the nearest wall, how high that house is and what it looks
// like, and how high ground and trees reach. Glass follows its mirrored ray across this map (src/core/reflect.ts), so mirrored houses
// have straight edges and stand where they really stand, near and far, without a second drawing of the city. Built in a worker from files
// the game loads anyway; nothing here is drawn by hand. Pure code: runs in the worker and in node (tests/citymap.test.ts).
import { STYLES, type StyleId } from '../build/styles.ts'
import { GLASS } from './mesh.ts'
import { BOUNDS } from './geo.ts'
import { HITEC_CITY } from '../districts/active.ts'
import { PLANTS } from './kinds.ts'

/** metres a texel */ export const STEP = 2
/** as wide and as high as the city, on multiples of 4 m wherever its border runs, so that both the map and the coarser stack have whole texels */ const X0 = Math.floor(BOUNDS.x0 / 4) * 4, Z0 = Math.floor(BOUNDS.z0 / 4) * 4, up = (v: number) => Math.ceil(v / 4) * 4
export const MAP = { x0: X0, z0: Z0, w: up(BOUNDS.x1 - X0) / STEP, h: up(BOUNDS.z1 - Z0) / STEP }
/** Byte codes. r: metres to the nearest wall, negative inside. g and b: height above sea level less 560 m. a: number of the look. */
export const DIST = { lo: -8, per: 8 }, HIGH = { lo: -18, per: 4 / 3 }
/** Cells of the coarse map of the highest roof, for leaving early. */ export const COARSE = 64
/** The stack for long strides: layer k holds the metres to the nearest house whose roof lies higher than rung k (layer 0: any house), a little less than the
 * truth so a stride never lands behind a wall. A ray that climbs over low houses only has to mind the towers. Rungs lie closer together low down, where most roofs are:
 * 24, 32, 42, 55, 71, 91, 116 m above the zero of the heights (the street lies between 0 and 50). */
export const STACK = { step: 4, w: MAP.w / 2, h: MAP.h / 2, n: 8, per: 2, base: 24, grow: 0.0325 }
export const rung = (k: number) => k < 1 ? HIGH.lo : STACK.base + (2 ** ((k - 1) / 3) - 1) / STACK.grow
export const LOOKS = 256
export interface House { id: string; p: [number, number][]; holes?: [number, number][][]; y: number; h: number; lv: number; use: string; style: StyleId; seed: number; col: number }
export interface Heights { x0: number; z0: number; nx: number; nz: number; step: number; /** centimetres */ h: Int16Array }
/** Far twin of a landmark as core/mesh.ts packs it: what is drawn there may stand metres beside the outline of the map makers. */
export interface Model { id: string; at: [number, number, number]; glass: boolean; pos: Float32Array; att: Int8Array; index: Uint16Array | Uint32Array }
export interface CityMap { map: Uint8Array; /** three rows of 256: wall and storey height, glass and bay, share of a bay and of a storey that is glass, how much it mirrors, share of lit rooms */ looks: Uint8Array; roofs: Uint8Array; stack: Uint8Array; nLooks: number; ms: Record<string, number> }

const lin = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
const hex = (s: string | number | undefined, d = 0xb8b4aa): number[] => { const v = typeof s === 'number' ? s : s ? parseInt(s.replace('#', '').slice(0, 6), 16) : d; return [lin(v >> 16 & 255), lin(v >> 8 & 255), lin(v & 255)] }
const mixed = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t)
interface Look { wall: number[]; glass: number[]; floor: number; bay: number; w: number; h: number; mirror: number; lit: number }
/** How a facade divides into wall and glass. `win`: width, height of a window in metres. */
function look(sys: string, wall: number[], trim: number[], glass: number[], floor: number, bay: number, win: number[], mirror: number, lit: number): Look {
  const L = (w: number, h: number, c = wall, m = mirror): Look => ({ wall: c, glass, floor, bay, w: Math.min(1, Math.max(0, w)), h: Math.min(1, Math.max(0, h)), mirror: m, lit })
  switch (sys) {
    case 'curtain': return L(0.97, 0.84, mixed(glass, wall, 0.3))
    case 'fins': case 'frame': return L(0.86, 0.84, trim)
    case 'ribbon': return L(1, win[1] / floor || 0.5)
    case 'balcony': return L(0.62, 0.7, wall, Math.min(mirror, 0.15))
    case 'panel': case 'big': return L(0.3, 0.35)
    case 'net': return L(0.25, 0.8, wall, 0.05)
    case 'sheet': case 'open': return L(0, 0)
    case 'bare': return L(0.32, 0.36, wall, 0.05)
    default: return L(win[0] / bay || 0.4, win[1] / floor || 0.4)
  }
}
/** Landmarks have models of their own, so their style in the building list may be wrong. Main wall as the dossiers in docs/research/landmarks describe it:
 * kind of facade, wall, glass, how much it mirrors, window size for `panel`. Colours are read off photos there; guess: bays and storeys where not counted. */
const OWN: Record<string, [string, string, string, number, number, number, number[]?]> = (() => {
  const W = '#e6e9ec', B = '#586c87', G = '#5b8a90', N = '#365988' // white bands, blue ribbon glass, blue-green glass, navy curtain wall
  return {
    w122449734: ['curtain', '#7f93a3', '#a9bccb', 4.1, 1.5, 0.9], w89898428: ['curtain', '#7f93a3', '#a9bccb', 4.2, 1.5, 0.9], w122449741: ['ribbon', W, B, 4.1, 3, 0.75, [0, 2.2]], w116078979: ['ribbon', W, B, 4.1, 3, 0.75, [0, 2]], w292748904: ['panel', W, B, 4.1, 3.2, 0.7],
    w116078983: ['ribbon', '#a8979a', G, 3.9, 3, 0.55, [0, 1.9]], w116078985: ['ribbon', '#a8979a', G, 3.9, 3, 0.55, [0, 1.9]], w122449737: ['ribbon', '#8f979e', G, 3.9, 3, 0.55, [0, 1.9]], w122449732: ['curtain', '#8f979e', '#3f73a6', 4, 1.5, 0.75], w625040462: ['ribbon', '#d7cac1', B, 4.1, 3, 0.75, [0, 2.2]], w625040466: ['ribbon', W, B, 4.1, 3, 0.75, [0, 2.2]], w502048933: ['ribbon', W, B, 4.1, 3, 0.75, [0, 2.2]],
    w754163951: ['curtain', '#3c608e', '#3c608e', 4.1, 1.5, 0.8], w292750667: ['panel', '#adb5c8', '#3c608e', 4, 2.6, 0.7], w292755261: ['curtain', '#4a5160', '#2c3238', 4, 1.5, 0.7],
    w852979201: ['curtain', '#4a6a94', N, 3.97, 1.2, 0.85], w852979202: ['curtain', '#4a6a94', N, 3.97, 1.03, 0.85], w793742588: ['curtain', '#7d88a0', N, 3.97, 1.3, 0.85], w1496345306: ['curtain', '#7d88a0', N, 3.97, 1.3, 0.85], w558351785: ['curtain', '#4a5160', N, 3.97, 1.4, 0.8], w558276571: ['ribbon', '#c9d3d6', '#2a588a', 3.97, 1.4, 0.8, [0, 2.8]], w122796947: ['sheet', '#6e7a9e', B, 6, 4, 0.3],
  }
})()
const UNLIT = new Set(['tin_shed', 'canopy', 'site_net', 'brick_bare'])
export function lookOf(b: House, r?: any): Look {
  const S = STYLES[b.style] ?? STYLES.house, P = S.palettes[(b.col ?? 0) % S.palettes.length], lit = UNLIT.has(b.style) ? 0.12 : S.lit
  const own = OWN[b.id]; if (own) return look(own[0], hex(own[1]), hex(own[1]), hex(own[2]), own[3], own[4], own[6] ?? [1.8, 1.9], own[5], lit)
  const side = r?.sides && (r.sides.all ?? Object.values(r.sides).find((s: any) => s?.sys)); if (!side?.sys) return look(S.pattern, hex(P.wall), hex(P.trim), hex(P.glass), S.floorH, S.bay, S.win, S.pattern === 'curtain' || S.pattern === 'fins' ? 0.7 : 0.4, lit)
  const G = (GLASS as any)[side.glass] ?? GLASS.grey, floor = side.floor ?? Math.min(5, Math.max(2.8, b.h / Math.max(1, b.lv))), win = side.win ?? [1.8, side.spandrel ? floor - side.spandrel : 1.6]
  return look(side.sys, hex(side.col ?? P.wall), hex(side.trim ?? P.trim), hex(side.tint ?? G[0]), floor, Math.max(1, side.bay ?? S.bay), win, side.mirror ?? G[1], r.night?.lit ?? lit)
}

/** Trees and tall shrubs out of the packed plant list (format: pack() in pipeline/scatter_plants.py). */
function plants(raw: ArrayBuffer, put: (x: number, y: number, z: number, h: number, r: number) => void) {
  const v = new DataView(raw); if (v.getUint32(0, true) !== 0x33544c50) return
  const n = v.getUint32(4, true), x0 = v.getFloat32(8, true), z0 = v.getFloat32(12, true), nx = Math.round(v.getFloat32(16, true) / 32), nz = Math.round(v.getFloat32(20, true) / 32), many = new Uint16Array(raw, 24, nx * nz), P = (k: number) => new Uint8Array(raw, 24 + 2 * nx * nz + k * n, n), px = P(0), pz = P(1), lo = P(2), hi = P(3), kind = P(4), sc = P(6)
  // guess: crowns as wide as the usual shape of the species; the maker of the models may know better
  const slim: Record<string, number> = { ashoka: 0.13, royalpalm: 0.24, coconut: 0.26, foxtail: 0.24, mantaly: 0.3, alstonia: 0.27, conocarpus: 0.28, raintree: 0.62, gulmohar: 0.6, banyan: 0.6 }, H = new Float32Array(256), R = new Float32Array(256)
  for (const k of PLANTS) { H[k.id] = k.h; R[k.id] = k.h * (slim[k.key] ?? (k.tree ? 0.42 : 0.5)) }
  let i = 0, y = 0; for (let c = 0; c < nx * nz; c++) for (const end = i + many[c]; i < end; i++) { const d = lo[i] | hi[i] << 8, s = (sc[i] & 127) / 25; y += d & 1 ? -(d + 1 >> 1) : d >> 1; if (H[kind[i]] * s > 1.8) put(x0 + (c % nx) * 32 + (px[i] + 0.5) / 8, y / 50, z0 + Math.floor(c / nx) * 32 + (pz[i] + 0.5) / 8, H[kind[i]] * s, R[kind[i]] * s) }
}

interface Wall { ax: number; az: number; bx: number; bz: number; top: number; look: Look }
/** Walls of a landmark out of its triangles: those in one plane belong together; along the wall they are looked at every 3 m, up and down as one mean storey. */
function wallsOf(parts: Model[], natural: number[][], street: (x: number, z: number) => number): Wall[] {
  const BIN = 3, planes = new Map<number, { x: number[]; z: number[]; nx: number; nz: number; c: number; t0: number; t1: number; y0: number; y1: number; area: number; glass: boolean; col: number[]; bay: number; floor: number; mirror: number; lit: number; gap: number }[]>(), out: Wall[] = []
  for (const m of parts) for (let i = 0; i < m.index.length; i += 3) {
    const [a, b, c] = [m.index[i], m.index[i + 1], m.index[i + 2]], P = (v: number, k: number) => m.pos[v * 3 + k] + m.at[k], ex = P(b, 0) - P(a, 0), ey = P(b, 1) - P(a, 1), ez = P(b, 2) - P(a, 2), fx = P(c, 0) - P(a, 0), fy = P(c, 1) - P(a, 1), fz = P(c, 2) - P(a, 2), nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx, l = Math.hypot(nx, ny, nz), f = Math.hypot(nx, nz); if (l < 0.02 || Math.abs(ny) > 0.35 * l) continue
    const ang = Math.round(Math.atan2(nz, nx) * 180 / Math.PI + 360.3) % 360, X = nx / f, Z = nz / f, T = (v: number) => P(v, 2) * X - P(v, 0) * Z, t = [T(a), T(b), T(c)], y = [P(a, 1), P(b, 1), P(c, 1)], A = (v: number, k: number) => m.att[v * 16 + k] + 127
    const uv = (v: number, k: number) => (A(v, 4 + k) * 255 + A(v, 5 + k)) / 32512 * (1 << (A(v, 15) & 15)), dt1 = t[1] - t[0], dt2 = t[2] - t[0], dy1 = y[1] - y[0], dy2 = y[2] - y[0], det = dt1 * dy2 - dt2 * dy1, across = (k: number) => Math.abs(((uv(b, k) - uv(a, k)) * dy2 - (uv(c, k) - uv(a, k)) * dy1) / det), up = (k: number) => Math.abs((dt1 * (uv(c, k) - uv(a, k)) - dt2 * (uv(b, k) - uv(a, k))) / det)
    const own = A(a, 8) === 254 && A(a, 9) === 254 && A(a, 10) === 254 && !m.glass, col = own ? natural[A(a, 12) % 127] ?? [0.4, 0.4, 0.4] : [0, 1, 2].map(k => (A(a, 8 + k) / 254) ** 2), flat = Math.abs(det) > 1e-3
    if (!planes.has(ang)) planes.set(ang, []); planes.get(ang)!.push({ x: [P(a, 0), P(b, 0), P(c, 0)], z: [P(a, 2), P(b, 2), P(c, 2)], nx: X * l, nz: Z * l, c: 0, t0: 0, t1: 0, y0: Math.min(...y), y1: Math.max(...y), area: l / 2, glass: m.glass, col, bay: m.glass && flat ? 1 / Math.max(across(0), 0.05) : 0, floor: m.glass && flat ? 1 / Math.max(up(2), 0.05) : 0, mirror: A(a, 12) / 254, lit: A(a, 13) / 254, gap: (A(a, 11) & 7) / 14 })
  }
  for (const F of planes.values()) {
    // Their mean direction, or a wall of 100 m would end half a metre beside itself.
    let X = 0, Z = 0, i = 0; for (const g of F) { X += g.nx; Z += g.nz } const r = Math.hypot(X, Z) || 1; X /= r; Z /= r
    for (const g of F) { const t = g.x.map((x, k) => g.z[k] * X - x * Z); g.t0 = Math.min(...t); g.t1 = Math.max(...t); g.c = (g.x[0] + g.x[1] + g.x[2]) / 3 * X + (g.z[0] + g.z[1] + g.z[2]) / 3 * Z } F.sort((p, q) => p.c - q.c)
    while (i < F.length) {
      let j = i + 1; while (j < F.length && F[j].c - F[j - 1].c < 0.35 && F[j].c - F[i].c < 1) j++; const G = F.slice(i, j), t0 = Math.min(...G.map(g => g.t0)), n = Math.max(1, Math.ceil((Math.max(...G.map(g => g.t1)) - t0) / BIN)), S = Array.from({ length: n }, () => ({ g: 0, s: 0, c: 0, cg: [0, 0, 0], cs: [0, 0, 0], bay: 0, floor: 0, mirror: 0, lit: 0, gap: 0, a: 1e9, b: -1e9, top: -1e9 })); i = j
      for (const g of G) { const per = g.area / Math.max(g.t1 - g.t0, 0.01); for (let k = Math.max(0, Math.floor((g.t0 - t0) / BIN)); k < n && t0 + k * BIN < g.t1; k++) {
        const a = Math.max(g.t0, t0 + k * BIN), b = Math.min(g.t1, t0 + (k + 1) * BIN), r = per * (b - a), s = S[k]; if (b - a < 0.02) continue; s.c += g.c * r; s.a = Math.min(s.a, a); s.b = Math.max(s.b, b); s.top = Math.max(s.top, g.y1)
        if (g.glass) { s.g += r; for (let q = 0; q < 3; q++) s.cg[q] += g.col[q] * r; s.bay += g.bay * r; s.floor += g.floor * r; s.mirror += g.mirror * r; s.lit += g.lit * r; s.gap += g.gap * r } else { s.s += r; for (let q = 0; q < 3; q++) s.cs[q] += g.col[q] * r }
      } }
      for (const s of S) {
        const all = s.g + s.s, wide = s.b - s.a; if (wide < 0.6 || all / wide < 3) continue; const c = s.c / all, mx = c * X - (s.a + s.b) / 2 * Z, mz = c * Z + (s.a + s.b) / 2 * X; if (s.top - street(mx, mz) < 4) continue
        const G1 = s.g > 0 ? s.cg.map(v => v / s.g) : [0.1, 0.13, 0.16], W1 = s.s > 0 ? s.cs.map(v => v / s.s) : G1, h = s.g / all * (1 - (s.g ? s.gap / s.g : 0)), bay = s.g ? s.bay / s.g : 3, floor = s.g ? s.floor / s.g : 4
        out.push({ ax: c * X - s.a * Z, az: c * Z + s.a * X, bx: c * X - s.b * Z, bz: c * Z + s.b * X, top: s.top, look: { wall: s.s > all * 0.06 ? W1 : mixed(G1, [0.3, 0.3, 0.3], 0.3), glass: G1, floor: Math.min(7.5, Math.max(2.6, floor)), bay: bay > 0.7 && bay < 7.5 ? bay : 3, w: h > 0.03 ? 0.97 : 0, h: Math.min(h, 0.9), mirror: s.g ? s.mirror / s.g : 0.3, lit: s.g ? s.lit / s.g : 0 } })
      }
    }
  }
  return out
}

/** The two pylons of the cable bridge (src/landmarks/cable-bridge/frame.ts), as blocks 4.4 x 3.4 m that rise 38 m above a road at about y 22. */
const PYLONS: House[] = [[632.3, 724.1], [858.9, 666.4]].map(([x, z], i) => { const u = [0.969, -0.247], at = (s: number, t: number): [number, number] => [x + u[0] * s - u[1] * t, z + u[1] * s + u[0] * t]; return { id: 'pylon' + i, p: [at(-2.2, -1.7), at(2.2, -1.7), at(2.2, 1.7), at(-2.2, 1.7)], y: 0, h: 60, lv: 1, use: 'bridge', style: 'canopy' as StyleId, seed: 0, col: 0 } })

export function bake(houses: House[], towers: { id: string; r: any }[], veg: readonly ArrayBuffer[], g: Heights, models: Model[] = [], natural: number[][] = [], now = () => performance.now()): CityMap {
  const { x0: X0, z0: Z0, w: W, h: H } = MAP, map = new Uint8Array(W * H * 4), ms: Record<string, number> = {}; let t = now(); const lap = (k: string) => { const q = now(); ms[k] = Math.round(q - t); t = q }
  const high = (v: number) => { const q = Math.round((v - HIGH.lo) * HIGH.per); return q < 0 ? 0 : q > 255 ? 255 : q }
  // Looks: the same few hundred again and again. When all 255 numbers are taken the nearest one has to do.
  const recipe = new Map(towers.map(q => [q.id, q.r])), made: Look[] = [], byKey = new Map<string, number>(), key = (l: Look) => [...l.wall, ...l.glass].map(v => Math.round(Math.sqrt(v) * 24)).join() + `|${l.floor.toFixed(1)}|${l.bay.toFixed(1)}|${l.w.toFixed(1)}|${l.h.toFixed(1)}|${Math.round(l.mirror * 4)}`
  const gap = (a: Look, b: Look) => { let s = 0; for (let i = 0; i < 3; i++) s += (Math.sqrt(a.wall[i]) - Math.sqrt(b.wall[i])) ** 2 * 4 + (Math.sqrt(a.glass[i]) - Math.sqrt(b.glass[i])) ** 2 * 2; return s + (a.w - b.w) ** 2 + (a.h - b.h) ** 2 + ((a.bay - b.bay) * 0.1) ** 2 + ((a.floor - b.floor) * 0.2) ** 2 + (a.mirror - b.mirror) ** 2 }
  const number = (l: Look) => { const k = key(l); let n = byKey.get(k); if (n === undefined) { if (made.length < LOOKS - 1) { made.push(l); n = made.length } else { let best = 1e9; made.forEach((m, i) => { const d = gap(l, m); if (d < best) { best = d; n = i + 1 } }) } byKey.set(k, n!) } return n! }
  // Metres to the nearest wall. The height and look of the nearest house reach out beyond its walls, so a reading beside a wall already knows them.
  const far = (255 / DIST.per) + DIST.lo, D = new Float32Array(W * H).fill(far)
  const streetAt = (x: number, z: number) => { if (!g.h.length) return 0; const gx = (x - g.x0) / g.step, gz = (z - g.z0) / g.step, a = Math.min(g.nx - 2, Math.max(0, Math.floor(gx))), b = Math.min(g.nz - 2, Math.max(0, Math.floor(gz))), u = gx - a, v = gz - b, s = b * g.nx + a; return ((g.h[s] * (1 - u) + g.h[s + 1] * u) * (1 - v) + (g.h[s + g.nx] * (1 - u) + g.h[s + g.nx + 1] * u) * v) / 100 }
  // Landmarks as they are drawn: the plan of their roofs says what is inside, their upright faces where the walls stand and what they look like.
  const isOne = (b: House) => { const l = (b as { lm?: string }).lm; return !!l && models.some(m => m.id === l || m.id.startsWith(l + '-')) }, ids = [...new Set(models.map(m => m.id))].filter(id => houses.some(b => { const l = (b as { lm?: string }).lm; return !!l && (l === id || id.startsWith(l + '-')) })), taken = new Set<string>()
  for (const id of ids) {
    const parts = models.filter(m => m.id === id), walls = wallsOf(parts, natural, streetAt); if (!walls.length) continue; taken.add(id); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const w of walls) { x0 = Math.min(x0, w.ax, w.bx); x1 = Math.max(x1, w.ax, w.bx); z0 = Math.min(z0, w.az, w.bz); z1 = Math.max(z1, w.az, w.bz) }
    const I0 = Math.max(0, Math.floor((x0 - far - X0) / STEP)), J0 = Math.max(0, Math.floor((z0 - far - Z0) / STEP)), w = Math.min(W, Math.ceil((x1 + far - X0) / STEP)) - I0, h = Math.min(H, Math.ceil((z1 + far - Z0) / STEP)) - J0; if (w < 1 || h < 1) continue; const roof = new Float32Array(w * h).fill(-99), q = new Float32Array(w * h).fill(far * far), who = new Int32Array(w * h).fill(-1), ox = X0 + (I0 + 0.5) * STEP, oz = Z0 + (J0 + 0.5) * STEP
    for (const m of parts) for (let i = 0; i < m.index.length; i += 3) {
      const V = [0, 1, 2].map(k => { const v = m.index[i + k] * 3; return [m.pos[v] + m.at[0], m.pos[v + 1] + m.at[1], m.pos[v + 2] + m.at[2]] }), [A, B, C] = V, det = (B[0] - A[0]) * (C[2] - A[2]) - (C[0] - A[0]) * (B[2] - A[2]); if (Math.abs(det) < 0.05) continue
      const a0 = Math.max(0, Math.ceil((Math.min(A[0], B[0], C[0]) - ox) / STEP)), a1 = Math.min(w - 1, Math.floor((Math.max(A[0], B[0], C[0]) - ox) / STEP)), b0 = Math.max(0, Math.ceil((Math.min(A[2], B[2], C[2]) - oz) / STEP)), b1 = Math.min(h - 1, Math.floor((Math.max(A[2], B[2], C[2]) - oz) / STEP))
      for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) { const x = ox + a * STEP - A[0], z = oz + b * STEP - A[2], u = (x * (C[2] - A[2]) - (C[0] - A[0]) * z) / det, v = ((B[0] - A[0]) * z - x * (B[2] - A[2])) / det; if (u < -1e-6 || v < -1e-6 || u + v > 1.000001) continue; const y = A[1] + (B[1] - A[1]) * u + (C[1] - A[1]) * v, k = b * w + a; if (y > roof[k]) roof[k] = y }
    }
    walls.forEach((s, n) => {
      const ex = s.bx - s.ax, ez = s.bz - s.az, L = 1 / (ex * ex + ez * ez || 1), a0 = Math.max(0, Math.floor((Math.min(s.ax, s.bx) - far - ox) / STEP)), a1 = Math.min(w - 1, Math.ceil((Math.max(s.ax, s.bx) + far - ox) / STEP)), b0 = Math.max(0, Math.floor((Math.min(s.az, s.bz) - far - oz) / STEP)), b1 = Math.min(h - 1, Math.ceil((Math.max(s.az, s.bz) + far - oz) / STEP))
      for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) { const x = ox + a * STEP - s.ax, z = oz + b * STEP - s.az; let u = (x * ex + z * ez) * L; u = u < 0 ? 0 : u > 1 ? 1 : u; const d = (x - ex * u) ** 2 + (z - ez * u) ** 2, k = b * w + a; if (d < q[k]) { q[k] = d; who[k] = n } }
    })
    const no = walls.map(s => number(s.look)); for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) { const k = b * w + a, o = (b + J0) * W + a + I0, inside = roof[k] > -90 && roof[k] - streetAt(ox + a * STEP, oz + b * STEP) > 4, d = Math.sqrt(q[k]) * (inside ? -1 : 1); if (who[k] < 0 || d >= D[o]) continue; D[o] = d; map[o * 4 + 2] = high(inside ? roof[k] : walls[who[k]].top); map[o * 4 + 3] = no[who[k]] }
  }
  lap('models')
  for (const b of [...houses, ...HITEC_CITY ? PYLONS : [] /* Miyapur has no such bridge */]) {
    if (isOne(b) && [...taken].some(t => t === (b as { lm?: string }).lm || t.startsWith((b as { lm?: string }).lm + '-'))) continue
    const rings = [b.p, ...(b.holes ?? [])].filter(r => r.length > 2); if (!rings.length) continue; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [x, z] of b.p) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z }
    let n = 0; for (const r of rings) n += r.length; const E = new Float64Array(n * 5); n = 0; for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++, n += 5) { const ax = r[j][0], az = r[j][1], ex = r[i][0] - ax, ez = r[i][1] - az; E[n] = ax; E[n + 1] = az; E[n + 2] = ex; E[n + 3] = ez; E[n + 4] = 1 / (ex * ex + ez * ez || 1) }
    const top = high(b.y + b.h), no = number(lookOf(b, recipe.get(b.id))), i0 = Math.max(0, Math.floor((x0 - far - X0) / STEP)), i1 = Math.min(W - 1, Math.ceil((x1 + far - X0) / STEP)), j0 = Math.max(0, Math.floor((z0 - far - Z0) / STEP)), j1 = Math.min(H - 1, Math.ceil((z1 + far - Z0) / STEP))
    for (let j = j0; j <= j1; j++) { const z = Z0 + (j + 0.5) * STEP, dz = z < z0 ? z0 - z : z > z1 ? z - z1 : 0; for (let i = i0; i <= i1; i++) {
      const k = j * W + i, was = D[k], x = X0 + (i + 0.5) * STEP, dx = x < x0 ? x0 - x : x > x1 ? x - x1 : 0; if (was <= 0 && (dx || dz)) continue; if (dx * dx + dz * dz >= was * was && (dx || dz)) continue
      let q = 1e12, inside = false; for (let e = 0; e < n; e += 5) { const px = x - E[e], pz = z - E[e + 1], ex = E[e + 2], ez = E[e + 3]; let u = (px * ex + pz * ez) * E[e + 4]; u = u < 0 ? 0 : u > 1 ? 1 : u; const a = px - ex * u, c = pz - ez * u, d = a * a + c * c; if (d < q) q = d; if ((pz < 0) !== (pz - ez < 0) && px < ex * pz / ez) inside = !inside }
      const d = inside ? -Math.sqrt(q) : Math.sqrt(q); if (d < was) { D[k] = d; map[k * 4 + 2] = top; map[k * 4 + 3] = no }
    } }
  }
  lap('walls')
  const roofs = new Uint8Array(Math.ceil(W * STEP / COARSE) * Math.ceil(H * STEP / COARSE)), RW = Math.ceil(W * STEP / COARSE), G = g.h
  for (let j = 0; j < H; j++) { const gz = (Z0 + (j + 0.5) * STEP - g.z0) / g.step, b = Math.min(g.nz - 2, Math.max(0, Math.floor(gz))), v = gz - b; for (let i = 0; i < W; i++) {
    const k = j * W + i, o = k * 4, q = (D[k] - DIST.lo) * DIST.per + 0.5; map[o] = q < 0 ? 0 : q > 255 ? 255 : q; if (D[k] >= far) map[o + 2] = 0
    if (D[k] < 0) { const c = Math.floor(j * STEP / COARSE) * RW + Math.floor(i * STEP / COARSE); if (roofs[c] < map[o + 2]) roofs[c] = map[o + 2] }
    if (G.length) { const gx = (X0 + (i + 0.5) * STEP - g.x0) / g.step, a = Math.min(g.nx - 2, Math.max(0, Math.floor(gx))), u = gx - a, s = b * g.nx + a; map[o + 1] = high(((G[s] * (1 - u) + G[s + 1] * u) * (1 - v) + (G[s + g.nx] * (1 - u) + G[s + g.nx + 1] * u) * v) / 100) }
  } }
  lap('ground')
  const SW = STACK.w, SH = STACK.h, stack = new Uint8Array(SW * SH * STACK.n), peak = new Uint8Array(SW * SH), c = new Float32Array(SW * SH), D2 = Math.SQRT2
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = j * W + i; if (D[k] < 0) { const q = (j >> 1) * SW + (i >> 1), t = map[k * 4 + 2]; if (peak[q] < t) peak[q] = t } }
  for (let l = 0; l < STACK.n; l++) {
    const min = l ? high(rung(l)) : 0; for (let k = 0; k < c.length; k++) c[k] = peak[k] > min ? 0 : 99
    // Two sweeps with steps of 1 and 1.414 cells; that is at most 8 % too long, which the factor below takes off again.
    for (let j = 0; j < SH; j++) for (let i = 0, k = j * SW; i < SW; i++, k++) { let v = c[k]; if (!v) continue; if (i && c[k - 1] + 1 < v) v = c[k - 1] + 1; if (j) { if (c[k - SW] + 1 < v) v = c[k - SW] + 1; if (i && c[k - SW - 1] + D2 < v) v = c[k - SW - 1] + D2; if (i < SW - 1 && c[k - SW + 1] + D2 < v) v = c[k - SW + 1] + D2 } c[k] = v }
    for (let j = SH - 1, o = l * SW * SH; j >= 0; j--) for (let i = SW - 1, k = j * SW + i; i >= 0; i--, k--) { let v = c[k]; if (v) { if (i < SW - 1 && c[k + 1] + 1 < v) v = c[k + 1] + 1; if (j < SH - 1) { if (c[k + SW] + 1 < v) v = c[k + SW] + 1; if (i && c[k + SW - 1] + D2 < v) v = c[k + SW - 1] + D2; if (i < SW - 1 && c[k + SW + 1] + D2 < v) v = c[k + SW + 1] + D2 } c[k] = v } const m = (v * 0.92 * STACK.step - 3) * STACK.per; stack[o + k] = m < 0 ? 0 : m > 255 ? 255 : m }
  }
  lap('stack')
  // Crowns as domes that stand on the ground: what a ray meets low down, trunks, hedges, parked things, is dark anyway.
  for (const list of veg) plants(list, (x, y, z, h, r) => {
    r = Math.max(r, 1.5); const i0 = Math.max(0, Math.floor((x - r - X0) / STEP)), i1 = Math.min(W - 1, Math.ceil((x + r - X0) / STEP)), j0 = Math.max(0, Math.floor((z - r - Z0) / STEP)), j1 = Math.min(H - 1, Math.ceil((z + r - Z0) / STEP))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = Math.hypot(X0 + (i + 0.5) * STEP - x, Z0 + (j + 0.5) * STEP - z) / r; if (d > 1.05) continue; const o = (j * W + i) * 4 + 1, q = high(y + h * (1 - 0.55 * d * d * d)); if (map[o] < q) map[o] = q }
  })
  lap('trees')
  const looks = new Uint8Array(LOOKS * 4 * 3), c8 = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255); made.forEach((l, k) => { const o = (k + 1) * 4; for (let i = 0; i < 3; i++) { looks[o + i] = c8(Math.sqrt(l.wall[i])); looks[LOOKS * 4 + o + i] = c8(Math.sqrt(l.glass[i])) } looks[o + 3] = c8(l.floor / 8); looks[LOOKS * 4 + o + 3] = c8(l.bay / 8); looks.set([l.w, l.h, l.mirror, l.lit].map(c8), LOOKS * 8 + o) })
  return { map, looks, roofs, stack, nLooks: made.length, ms }
}
