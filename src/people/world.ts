// The crowd's view of the city: surfaces, heights, walls and what kind of place it is. Adapts ctx to SimWorld.
import type { Ctx } from '../core/types'
import { GACHIBOWLI, MIYAPUR, shiftOf } from '../districts/active.ts'
import { PLACE, PLACES } from './day.ts'
import type { NetEdge } from './net.ts'
import type { SimWorld } from './sim.ts'
import { hypot2 } from '../core/hypot.ts'
export interface PlaceData { cell: number; grid: number[][]; gates: number[][]; bus: [number, number, string][]; metro: [number, number, string][]; parks: [number, number, number, string][]; it: [number, number, number, string][]; shore: [number, number][]; /** lake walks the road graph does not have: half width, then x, z ... (bake/paths.mjs) */ paths?: number[][] }
/** Malls and other single crowd pullers, world metres. Positions from OpenStreetMap and Overture. */
export const PULL: { x: number; z: number; r: number; place: number; w: number; name: string }[] = MIYAPUR ? [
  { x:-916, z:-45, r:72, place:PLACE.MALL, w:.68, name:'Cine Town' },
  { x:-239, z:-51, r:52, place:PLACE.MALL, w:.55, name:'Sai Ranga' },
  { x:605, z:124, r:65, place:PLACE.LAKE, w:.35, name:'Matrusri Nagar park' },
] : [
  ...(GACHIBOWLI ? [ // guess: how strongly each pulls
  { x: 575, z: -672, r: 95, place: PLACE.MALL, w: 0.8, name: 'DLF food carts' }, { x: 560, z: -45, r: 80, place: PLACE.MALL, w: 0.7, name: 'Shops at Gachibowli' }, { x: 985, z: 118, r: 110, place: PLACE.MALL, w: 0.7, name: 'Restaurants at Indira Nagar' }, { x: 567, z: -206, r: 60, place: PLACE.MALL, w: 0.4, name: 'Star hypermarket' },
  ].map(q => ({ ...q, x: q.x + shiftOf('gachibowli')[0], z: q.z + shiftOf('gachibowli')[1] })) : []),
  { x: 390, z: 410, r: 110, place: PLACE.MALL, w: 1, name: 'Inorbit Mall' }, { x: -800, z: -105, r: 150, place: PLACE.MALL, w: 0.7, name: 'IKEA' }, { x: 420, z: -742, r: 60, place: PLACE.MALL, w: 0.5, name: 'Prestige Mall' },
  { x: -508, z: -1490, r: 170, place: PLACE.LAKE, w: 0.8, name: 'Shilparamam' },
]
/** What the areas know about their crowds, as one. A square of the grid that two of them have belongs to the later one: it is the neighbour, which knows the strip before the seam. */
export function mergePlaces(list: PlaceData[]): PlaceData {
  if (list.length === 1) return list[0]; const grid = new Map<string, number[]>(); for (const p of list) for (const c of p.grid) grid.set(c[0] + '_' + c[1], c)
  return { cell: list[0].cell, grid: [...grid.values()], gates: list.flatMap(p => p.gates), bus: list.flatMap(p => p.bus), metro: list.flatMap(p => p.metro), parks: list.flatMap(p => p.parks), it: list.flatMap(p => p.it), shore: list.flatMap(p => p.shore), paths: list.flatMap(p => p.paths ?? []) }
}
/** Where shrubs, hedges and beds stand (src/veg/shrubs.ts, one answer for each square metre), once the plants are read. */
export const beds: { at: ((x: number, z: number) => boolean) | null } = { at: null }
/** The same with the grass between them: a square that no 3 x 3 m of free ground covers belongs to the bed. Worked out in tiles of 64 m when first asked for. */
const T = 64, closed = new Map<number, Uint8Array>(); let of: typeof beds.at = null
function inBed(x: number, z: number) {
  const at = beds.at; if (!at) return false; if (of !== at) { of = at; closed.clear() }
  const i = Math.floor(x / T), j = Math.floor(z / T), k = (i + 4096) * 8192 + j + 4096; let t = closed.get(k)
  if (!t) {
    if (closed.size > 400) closed.clear(); t = new Uint8Array(T * T); const N = T + 4, m = new Uint8Array(N * N), e = new Uint8Array(N * N), X = i * T - 1.5, Z = j * T - 1.5; let any = 0
    for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) if (at(X + a, Z + b)) any = m[b * N + a] = 1
    if (any) {
      for (let b = 1; b < N - 1; b++) for (let a = 1; a < N - 1; a++) { let f = 1; for (let q = -1; q <= 1 && f; q++) for (let p = -1; p <= 1; p++) if (m[(b + q) * N + a + p]) { f = 0; break } e[b * N + a] = f }
      for (let b = 0; b < T; b++) for (let a = 0; a < T; a++) { let f = 1; for (let q = -1; q <= 1 && f; q++) for (let p = -1; p <= 1; p++) if (e[(b + 2 + q) * N + a + 2 + p]) { f = 0; break } t[b * T + a] = f }
    } closed.set(k, t)
  }
  return t[Math.floor(z - j * T) * T + Math.floor(x - i * T)] === 1
}
const ray = new Float32Array(8), RAY = Array.from({ length: 16 }, (_, i) => i & 1 ? Math.sin((i >> 1) * Math.PI / 4 + 0.1) : Math.cos((i >> 1) * Math.PI / 4 + 0.1))
export function cityWorld(ctx: Ctx, P: PlaceData, signal: (node: number, edge: number) => number = () => 0): SimWorld {
  let ends: [number, number][] | null = null
  const g = ctx.ground, S = ctx.solids, dens = new Map<number, number[]>(); for (const c of P.grid) dens.set((c[0] + 512) * 1024 + c[1] + 512, c)
  const at = (i: number, j: number) => dens.get((i + 512) * 1024 + j + 512), sm = (d: number, r: number) => { const t = 1 - d / r; return t <= 0 ? 0 : t * t * (3 - 2 * t) }
  // the walks round the lake, cut into pieces of about 120 m that join at made-up nodes
  const edges = (ctx.roads.edges as unknown as NetEdge[]).slice(), nodes = (ctx.roads.nodes as unknown as number[][]).slice()
  for (const q of P.paths ?? []) {
    const node = (x: number, z: number) => nodes.push([x, g.base(x, z), z, 0]) - 1; let pts: [number, number, number][] = [], cum = [0], a = node(q[1], q[2])
    for (let k = 1; k < q.length; k += 2) { const x = q[k], z = q[k + 1], l = pts[pts.length - 1]; if (l) cum.push(cum[cum.length - 1] + hypot2(x - l[0], z - l[2])); pts.push([x, g.base(x, z), z]); const len = cum[cum.length - 1]; if (pts.length > 1 && (len > 110 || k + 2 >= q.length)) { const b = node(x, z); edges.push({ id: edges.length, a, b, pts, w: q[0] * 2, oneway: false, cls: 'foot', len, cum: Float32Array.from(cum) } as unknown as NetEdge); a = b; pts = [[x, g.base(x, z), z]]; cum = [0] } }
  }
  const pads: NonNullable<SimWorld['pads']> = []; let ti = 1e9, tj = 1e9, tile: Uint8Array | undefined
  const surf = (x: number, z: number) => { const i = Math.floor(x / 256), j = Math.floor(z / 256); if (i !== ti || j !== tj) { ti = i; tj = j; tile = g.surf.get(i + '_' + j) } const t = tile; return t ? t[(((z - j * 256) * 4) | 0) * 1024 + (((x - i * 256) * 4) | 0)] : -1 }
  return {
    edges, nodes: nodes as unknown as SimWorld['nodes'], fresh() { ti = 1e9 },
    surf,
    pads, height: (x, z, y) => { const v = g.at(x, z, y).y; for (const p of pads) { const dx = x - p.x, dz = z - p.z; if (dx > 5 || dx < -5 || dz > 5 || dz < -5) continue; const c = Math.cos(p.h), s = Math.sin(p.h); if (Math.abs(dx * c + dz * s) < p.w && Math.abs(dx * s - dz * c) < p.d) return v + p.up } return v }, under: (x, y, z) => g.at(x, z, y).surface, deck: (x, z, y) => g.at(x, z, y).deck,
    deckWalk(d) { const k = g.decks[d]; return [k.w, k.walk?.[0] ?? 0, k.walk?.[1] ?? 0] },
    push(x, y, z, r, out) {
      const q = S.query(x, z, r), D = S.data; let ox = 0, oz = 0, hit = false
      for (let k = 0; k < q.n; k++) {
        const o = q.idx[k] * 10; if (D[o + 6] > y + 1.6 || D[o + 7] < y + 0.25) continue; const ax = D[o + 1], az = D[o + 2], bx = D[o + 3] - ax, bz = D[o + 4] - az, L = bx * bx + bz * bz; let t = L > 1e-9 ? ((x + ox - ax) * bx + (z + oz - az) * bz) / L : 0; t = t < 0 ? 0 : t > 1 ? 1 : t
        const dx = x + ox - ax - bx * t, dz = z + oz - az - bz * t, d = hypot2(dx, dz), R = r + D[o + 5]; if (d >= R) continue; hit = true; if (d > 1e-4) { ox += dx / d * (R - d); oz += dz / d * (R - d) } else if (L > 0) { const l = Math.sqrt(L); ox += -bz / l * R; oz += bx / l * R } else ox += R
      }
      out[0] = ox; out[1] = oz; return hit
    },
    walls: () => S.version,
    wallsNear(x, z, r) { // a sum, so that the order in the grid's lists does not matter
      const q = S.query(x, z, r), D = S.data; let h = q.n; for (let k = 0; k < q.n; k++) { const o = q.idx[k] * 10; h = (h + Math.imul((D[o + 1] * 16 | 0) ^ Math.imul(D[o + 2] * 16 | 0, 73856093) ^ Math.imul(D[o + 3] * 16 + D[o + 5] * 64 | 0, 19349663) ^ Math.imul(D[o + 4] * 16 | 0, 83492791), 0x9E3779B1) + (D[o + 7] * 8 | 0)) | 0 } return h
    },
    between(x, z, X, Z, y) {
      const dx = X - x, dz = Z - z, q = S.query((x + X) / 2, (z + Z) / 2, hypot2(dx, dz) / 2 + 0.1), D = S.data; let n = 0
      for (let k = 0; k < q.n; k++) {
        const o = q.idx[k] * 10; if (D[o] || D[o + 6] > y + 1 || D[o + 7] < y + 1.8) continue; const ex = D[o + 3] - D[o + 1], ez = D[o + 4] - D[o + 2], den = dx * ez - dz * ex; if (Math.abs(den) < 1e-9) continue
        const ax = D[o + 1] - x, az = D[o + 2] - z, t = (ax * ez - az * ex) / den, u = (ax * dz - az * dx) / den; if (t > 0 && t < 1 && u >= 0 && u < 1) n++
      }
      return n
    },
    boxed(x, y, z) {
      // eight looks to the walls round about: a gap narrower than 1.15 m, or walls within 3 m on every side, is the inside of a pillar, a wall or a booth
      const q = S.query(x, z, 3), D = S.data; ray.fill(9)
      for (let k = 0; k < q.n; k++) {
        const o = q.idx[k] * 10; if (D[o + 6] > y + 1.6 || D[o + 7] < y + 0.25) continue; const ax = D[o + 1] - x, az = D[o + 2] - z, ex = D[o + 3] - D[o + 1], ez = D[o + 4] - D[o + 2]; if (ex * ex + ez * ez < 1e-6) continue
        for (let i = 0; i < 8; i++) { const c = RAY[i * 2], s = RAY[i * 2 + 1], den = c * ez - s * ex; if (Math.abs(den) < 1e-9) continue; const t = (ax * ez - az * ex) / den, u = (ax * s - az * c) / den; if (t > 0 && t < ray[i] && u >= -1e-3 && u <= 1.001) ray[i] = t }
      }
      let all = true; for (let i = 0; i < 4; i++) { if (ray[i] + ray[i + 4] < 1.15) return true; if (ray[i] > 3 || ray[i + 4] > 3) all = false } return all
    },
    signal, bush: (x, z) => beds.at !== null && (beds.at(x, z) || beds.at(x + 0.4, z) || beds.at(x - 0.4, z) || beds.at(x, z + 0.4) || beds.at(x, z - 0.4)), soft(x, z) {
      const s = surf(x, z); if (!(s === 4 || s === 5 || s === 8 || s >= 13 && s <= 17)) return false
      // banks steeper than 0.3 (17 degrees): nobody stands or strolls there, and the drawn triangles leave the height raster by up to 0.4 m
      if (hypot2(g.base(x + 0.5, z) - g.base(x - 0.5, z), g.base(x, z + 0.5) - g.base(x, z - 0.5)) > 0.3) return true
      return beds.at !== null && (inBed(x, z) || inBed(x + 0.5, z) || inBed(x - 0.5, z) || inBed(x, z + 0.5) || inBed(x, z - 0.5) || inBed(x + 0.35, z + 0.35) || inBed(x - 0.35, z + 0.35) || inBed(x + 0.35, z - 0.35) || inBed(x - 0.35, z - 0.35))
    },
    feel(x, z, cls, bridge, out) {
      out.fill(0); if (bridge) { out[PLACE.BRIDGE] = 1; return }
      // who visits the cable bridge walks to it: its mood reaches some 250 m along the roads at both ends. guess: the 250
      if (!ends) { ends = []; for (const d of g.decks) if (d.kind === 'cable') for (const p of [d.pts[0], d.pts[d.pts.length - 1]]) ends.push([p[0], p[2]]) } for (const e of ends) out[PLACE.BRIDGE] = Math.max(out[PLACE.BRIDGE], 0.75 * sm(hypot2(e[0] - x, e[1] - z), 250))
      out[PLACE.ROAD] = cls === 'primary' || cls === 'secondary' ? 1 : cls === 'tertiary' ? 0.8 : cls === 'residential' ? 0.45 : cls === 'link' ? 0.4 : cls === 'service' ? 0.2 : cls === 'trunk' ? 0.35 : 0.25
      let f = 0, s = 0, w = 0; const i = Math.floor(x / P.cell), j = Math.floor(z / P.cell); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const c = at(i + a, j + b); if (!c) continue; const k = a || b ? 0.35 : 1; f += c[2] * k; s += c[3] * k; w += c[4] * k }
      out[PLACE.FOOD] = Math.min(1, f / 14); out[PLACE.SHOP] = Math.min(1, s / 26); let o = Math.min(0.5, w / 40)
      for (const q of P.it) { const d = hypot2(q[0] - x, q[1] - z) - q[2]; if (d < 60) o = Math.max(o, 0.45 + 0.35 * sm(Math.max(0, d), 60)) } for (const q of P.gates) if (q[2] && Math.abs(q[0] - x) < 60 && Math.abs(q[1] - z) < 60) o = Math.max(o, 0.35 + 0.65 * sm(hypot2(q[0] - x, q[1] - z), 60)); out[PLACE.OFFICE] = Math.min(1, o)
      for (const q of P.metro) out[PLACE.METRO] = Math.max(out[PLACE.METRO], sm(hypot2(q[0] - x, q[1] - z), 170)); for (const q of P.bus) out[PLACE.BUS] = Math.max(out[PLACE.BUS], sm(hypot2(q[0] - x, q[1] - z), 45))
      for (const q of P.parks) out[PLACE.LAKE] = Math.max(out[PLACE.LAKE], 0.6 * sm(Math.max(0, hypot2(q[0] - x, q[1] - z) - q[2] * 0.6), 60)); for (const q of P.shore) if (Math.abs(q[0] - x) < 70 && Math.abs(q[1] - z) < 70) out[PLACE.LAKE] = Math.max(out[PLACE.LAKE], (cls === 'foot' ? 1 : 0.35) * sm(hypot2(q[0] - x, q[1] - z), 80))
      for (const q of PULL) out[q.place] = Math.max(out[q.place], q.w * sm(Math.max(0, hypot2(q.x - x, q.z - z) - q.r * 0.6), q.r)); if (cls === 'residential' && o < 0.4) out[PLACE.HOME] = 0.8
    },
  }
}
export { PLACES }
