// Turns a footprint record into a building plan: storeys fitted to the height, bays fitted to every wall, and what each wall
// looks at (street, open side, narrow gap, party wall). Pure and deterministic: every level of detail reads the same plan,
// and the facade shader repeats `cellHash`, `colType` and `opening` with the same numbers, so levels agree window by window.
import { LAND } from '../districts/active.ts'
import { RoadGraph } from '../core/roads.ts'
import { lookOf } from './looks.ts'
import { STYLE_IDS, styleOf, type BuildingRec, type Pattern, type ShopSpan, type Style } from './styles.ts'

export type P2 = [number, number]
/** A business without a front of its own: one line of a board beside the entrance on edge `side`, at share `at` along it. */
export interface Tenant { side: number; at: number; trade: string; name: string; te?: string }
export const tenants = (r: BuildingRec): Tenant[] => (r as { boards?: Tenant[] }).boards ?? []
/** Cells of 64 m over every tile of the areas at hand. */
const T = LAND.map(a => a.tiles)
export const CELL = 64, CX0 = Math.min(...T.map(t => t[0])) * 256, CZ0 = Math.min(...T.map(t => t[2])) * 256, CNX = (Math.max(...T.map(t => t[1])) * 256 + 256 - CX0) / CELL, CNZ = (Math.max(...T.map(t => t[3])) * 256 + 256 - CZ0) / CELL
/** In the vertices a cell has 13 bits, so its number there repeats every 8 km to the east and 4 km to the south. Only cells within 200 m of the rider ever change, so two that share a number never meet. */
export const WX = 128, WZ = 64, wrapped = (c: number) => Math.floor(c / CNX) % WZ * WX + c % CNX % WX
/** The skyline is drawn in blocks of 1024 m, counted from the north-west corner of HITEC City: number of the block, and of the cell inside it. */
const AX = 1024 + (CX0 + 2304) / CELL, AZ = 1024 + (CZ0 + 2560) / CELL
export const blockOf = (c: number) => (Math.floor(c / CNX) + AZ >> 4) * 256 + (c % CNX + AX >> 4), inBlock = (c: number): [i: number, j: number] => [c % CNX + AX & 15, Math.floor(c / CNX) + AZ & 15]
/** Number of the 64 m cell that holds a point. Cells switch detail together. */
export const cellOf = (x: number, z: number) => {
  const i = Math.min(CNX - 1, Math.max(0, Math.floor((x - CX0) / CELL))), j = Math.min(CNZ - 1, Math.max(0, Math.floor((z - CZ0) / CELL))); return j * CNX + i
}
export const FRONT = 0, OPEN = 1, NARROW = 2, BLIND = 3
export const WIN = 0, BALC = 1, VENT = 2, BLANK = 3
export const PATTERNS: Pattern[] = ['curtain', 'fins', 'ribbon', 'punched', 'balcony', 'bare', 'sheet', 'open', 'big', 'arches', 'net']
export const PAT = Object.fromEntries(PATTERNS.map((p, i) => [p, i])) as Record<Pattern, number>
/** Extra data the texture and the shader need about a style; see facade.ts. */
export const styleIndex = (id: string) => Math.max(0, STYLE_IDS.indexOf(id as any))

/** 32-bit hash of a wall seed, a bay and a floor. The same integer steps run in the shader. */
export const cellHash = (seed: number, i: number, k: number) => {
  let h = (Math.imul(seed, 0x9E3779B1) ^ Math.imul(i + 1, 0x85EBCA6B) ^ Math.imul(k + 1, 0xC2B2AE35)) >>> 0
  h = Math.imul(h ^ h >>> 15, 0x2C1B3C6D) >>> 0; h = Math.imul(h ^ h >>> 12, 0x297A2D39) >>> 0; return (h ^ h >>> 15) >>> 0
}
/** Share of bays with a balcony, a bathroom vent or nothing, by wall kind. */
export const BAL_K = [1.25, 0.8, 0, 0], VENT_K = [0, 0.16, 0.42, 0], BLANK_K = [0.02, 0.1, 0.3, 1]
/** What stands above a bay from the first floor up. One answer per bay, so openings line up as they do in real buildings. */
export const colType = (seed: number, i: number, kind: number, balShare: number) => {
  const r = (cellHash(seed, i, 255) & 255) / 255, b = balShare * BAL_K[kind], v = b + VENT_K[kind]
  return r < b ? BALC : r < v ? VENT : r < v + BLANK_K[kind] ? BLANK : WIN
}
/** Width, height and sill of an opening in a bay bw wide on a floor H high. */
export const opening = (st: Style, type: number, bw: number, H: number): [number, number, number] => {
  if (type === BALC) return [Math.min(1.8, bw - 0.6), Math.min(2.15, H - 0.45), 0.06]
  if (type === VENT) return [0.6, 0.55, Math.min(1.75, H - 0.95)]
  return [Math.min(st.win[0], bw - 0.45), Math.min(st.win[1], H - st.win[2] - 0.35), st.win[2]]
}

export interface Wall {
  ax: number; az: number; bx: number; bz: number; L: number
  /** unit vector along the wall and out of it */ dx: number; dz: number; nx: number; nz: number
  kind: number; pat: number; nb: number; bw: number; seed: number
  /** clear metres in front, at most 9 */ gap: number; /** metres from the wall to the edge of the nearest road it faces, or 99 */ road: number
  shops: ShopSpan[]; tenants: Tenant[]; /** ground storey: what is drawn there */ ground: 'same' | 'shops' | 'stilt' | 'lobby'; /** metres from the ground floor down to the ground outside */ drop: number
}
export interface Plan {
  /** is a point on a carriageway or within 0.4 m of one? Posts of canopies ask. */ onRoad(x: number, z: number): boolean;
  rec: BuildingRec; st: Style; si: number; poly: P2[]; area: number; cx: number; cz: number; cell: number
  /** ground-floor level, lowest wall foot, roof slab, top of parapet (world metres) */ yb: number; foot: number; roof: number; top: number
  lv: number; gh: number; fh: number; par: number; walls: Wall[]; front: number; /** 16-bit character of the street it fronts: neighbours on one road share habits, the next road has others */ street: number; scheme: number; age: number; pal: number; seed: number
  /** main axis: heading of the longest wall as a unit vector, half sizes along and across, middle */ ox: number; oz: number; hw: number; hd: number; mx: number; mz: number
}

const inside = (p: P2[], x: number, z: number) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > z !== p[j][1] > z && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c }
const area2 = (p: P2[]) => { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return a }

/** All footprints with a grid for "what stands here", plus the road graph. One copy lives in each worker. */
export class City {
  recs: BuildingRec[] = []; polys: P2[][] = []; private grid = new Map<number, number[]>(); roads: RoadGraph | null = null; /** terrain height; without it no plinths */ ground: ((x: number, z: number) => number) | null = null; private plans = new Map<number, Plan>()
  /** edge index of each cleaned polygon corner in the original outline, for shop spans */ private from: number[][] = []
  add(list: BuildingRec[]) {
    for (const r of list) {
      const n = this.recs.length, { p, from } = clean(r.p); if (p.length < 3) continue; this.recs.push(r); this.polys.push(p); this.from.push(from)
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const q of p) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[1]); z1 = Math.max(z1, q[1]) }
      for (let a = Math.floor(x0 / 16); a <= Math.floor(x1 / 16); a++) for (let b = Math.floor(z0 / 16); b <= Math.floor(z1 / 16); b++) { const k = (a + 512) * 1024 + b + 512, l = this.grid.get(k); if (l) l.push(n); else this.grid.set(k, [n]) }
    }
  }
  /** Index of the building at a point, or -1. */
  at(x: number, z: number, not = -1) { const l = this.grid.get((Math.floor(x / 16) + 512) * 1024 + Math.floor(z / 16) + 512); if (l) for (const i of l) if (i !== not && inside(this.polys[i], x, z)) return i; return -1 }
  private gap(x: number, z: number, nx: number, nz: number, me: number) { for (const d of [0.25, 0.7, 1.3, 2, 3, 4.5, 6.5, 9]) if (this.at(x + nx * d, z + nz * d, me) >= 0) return d; return 99 }
  /** Metres from the ground floor down to the lowest ground along a wall. */
  private drop(yb: number, a: P2, b: P2, nx: number, nz: number) { let d = 0; if (this.ground) for (const t of [0.05, 0.35, 0.65, 0.95]) d = Math.max(d, yb - this.ground(a[0] + (b[0] - a[0]) * t + nx * 0.4, a[1] + (b[1] - a[1]) * t + nz * 0.4)); return Math.min(25, d) }
  /** How high shops may stand: 16 cm for every 25 cm between the front and the road, one step at least, three at most. */
  private stepRoom(rec: BuildingRec) { let room = 9; for (const s of rec.shop ?? []) { const a = rec.p[s.side], b = rec.p[(s.side + 1) % rec.p.length]; if (!a || !b || !this.roads) continue; const t = (s.from + s.to) / 2, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t, r = this.roads.nearest(x, z, 12, undefined, e => e.cls !== 'foot' && !e.bridge && !e.tunnel); if (r) room = Math.min(room, Math.hypot(r.x - x, r.z - z) - this.roads.edges[r.edge].w / 2) } return Math.max(0.16, Math.min(0.48, Math.floor((room - 0.4) / 0.25) * 0.16)) }
  plan(n: number): Plan {
    const old = this.plans.get(n); if (old) return old
    const rec = this.recs[n], own = lookOf(rec), st = own?.st ?? styleOf(rec.style), poly = this.polys[n], seed = rec.seed & 0xffff, H0 = rec.h, dy = rec.dy ?? 0
    const h1 = cellHash(seed, 7, 1), room = plantRoom(rec), up = Math.min(dy, Math.max(0, H0 - 2.6)), [l0, l1] = room ? [0.12, 0.2] : LIFT[st.id] ?? [0.3, 0.6], yb = rec.y + up + Math.min(rec.shop?.length ? this.stepRoom(rec) : 9, l0 + (l1 - l0) * (h1 >>> 9 & 255) / 255, Math.max(0, H0 - up - 2.6)), H = H0 - (yb - rec.y), par = Math.min(room ? 0.25 : st.parapet, H * 0.3)
    let lv = Math.max(1, Math.min(250, Math.round(rec.lv || 1))), body = Math.max(2.2, H - par)
    if (lv > 1) { const s = body / (st.groundH + (lv - 1) * st.floorH); if (s < 0.8 || s > 1.3) lv = Math.max(1, 1 + Math.round((body - st.groundH) / st.floorH)) }
    let gh = body, fh = st.floorH; if (lv > 1) { const s = body / (st.groundH + (lv - 1) * st.floorH); gh = Math.min(7.8, st.groundH * s); fh = Math.min(7.9, (body - gh) / (lv - 1)); gh = body - fh * (lv - 1) } else fh = Math.min(7.9, body)
    const walls: Wall[] = [], m = poly.length; let cx = 0, cz = 0; for (const q of poly) { cx += q[0] / m; cz += q[1] / m }
    let front = 0, best = 1e9, long = 0, street = cellHash(Math.floor(cx / 220), Math.floor(cz / 220), 5) & 0xffff; const names: string[] = []
    for (let i = 0; i < m; i++) {
      const a = poly[i], b = poly[(i + 1) % m], L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, nx = -dz, nz = dx, x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2
      let gap = this.gap(x, z, nx, nz, n); if (L > 14) gap = Math.min(gap, this.gap(a[0] + dx * L * 0.2, a[1] + dz * L * 0.2, nx, nz, n), this.gap(a[0] + dx * L * 0.8, a[1] + dz * L * 0.8, nx, nz, n))
      let road = 99; if (gap > 2.5 && this.roads && L > 2) { const r = this.roads.nearest(x + nx * 2, z + nz * 2, 34, undefined, e => e.cls !== 'foot' && !e.bridge && !e.tunnel); if (r) { const ex = r.x - x, ez = r.z - z, d = Math.hypot(ex, ez) || 1; if ((ex * nx + ez * nz) / d > 0.6) { road = Math.max(0, d - this.roads.edges[r.edge].w / 2); names[i] = this.roads.edges[r.edge].name || `lane ${r.edge}` } } }
      const o = this.from[n][i], shops = (rec.shop ?? []).filter(s => s.side === o); if (shops.length) { gap = Math.max(gap, 3.1); if (road > 15) road = 15 }
      const kind = L < 1.6 || room ? BLIND : gap < 0.9 ? BLIND : gap < 3 ? NARROW : road < 16 ? FRONT : OPEN
      const score = room && gap > 1.5 ? (road < 99 ? road : 60) - Math.min(L, 40) * 0.25 : kind >= NARROW ? 1e6 - L : (shops.length ? -100 : 0) + (road < 99 ? road : 60) - Math.min(L, 40) * 0.25; if (score < best) { best = score; front = i } if (L > Math.hypot(poly[(long + 1) % m][0] - poly[long][0], poly[(long + 1) % m][1] - poly[long][1])) long = i
      const nb = Math.max(1, Math.min(250, Math.round(L / st.bay))); walls.push({ ax: a[0], az: a[1], bx: b[0], bz: b[1], L, dx, dz, nx, nz, kind, pat: PAT[st.pattern], nb, bw: Math.min(7.9, L / nb), seed: cellHash(seed, i, 77) & 0xffff, gap, road, shops, tenants: tenants(rec).filter(b => b.side === o), ground: 'same', drop: this.drop(yb, a, b, nx, nz) })
    }
    if (walls[front].kind === OPEN) walls[front].kind = FRONT
    if (names[front]) { let q = 7; for (let i = 0; i < names[front].length; i++) q = Math.imul(q ^ names[front].charCodeAt(i), 0x01000193) >>> 0; street = (q ^ q >>> 16) & 0xffff }
    for (const w of walls) {
      // Plain plastered sides behind a dressed front, as nearly every small commercial building here has.
      if (st.id === 'office_small' && w.kind !== FRONT) w.pat = PAT.punched
      if (st.ground === 'shops' && w.shops.length) w.ground = 'shops'; else if (w.shops.length) w.ground = 'shops'
      else if (st.ground === 'stilt' && lv > 2 && w.kind < BLIND) w.ground = 'stilt'
      else if (st.ground === 'lobby' && w.kind <= OPEN && lv > 1) w.ground = 'lobby'
    }
    const f = walls[long]; let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (const q of poly) { const u = q[0] * f.dx + q[1] * f.dz, v = q[0] * -f.dz + q[1] * f.dx; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v) }
    const um = (u0 + u1) / 2, vm = (v0 + v1) / 2
    const onRoad = (x: number, z: number) => { const r = this.roads?.nearest(x, z, 14, undefined, e => e.cls !== 'foot' && !e.bridge && !e.tunnel); return !!r && Math.hypot(r.x - x, r.z - z) < this.roads!.edges[r.edge].w / 2 + 0.4 }
    const pl: Plan = { onRoad, rec, st, si: own?.si ?? styleIndex(st.id), poly, area: Math.abs(area2(poly)) / 2, cx, cz, cell: cellOf(cx, cz), yb, foot: rec.y - 0.8, roof: yb + body, top: yb + body + par, lv, gh, fh, par, walls, front, street, scheme: h1 & 7, age: h1 >>> 3 & 3, pal: Math.min(7, Math.max(0, rec.col | 0) % st.palettes.length), seed, ox: f.dx, oz: f.dz, hw: (u1 - u0) / 2, hd: (v1 - v0) / 2, mx: um * f.dx - vm * f.dz, mz: um * f.dz + vm * f.dx }
    if (room) pl.scheme = 7 // one plain colour, no bands or bays
    this.plans.set(n, pl); return pl
  }
  forget() { this.plans.clear() }
}
/** Drops double and in-line corners; keeps for each edge the number of the original edge it came from. Always counter-clockwise from above. */
export function clean(src: P2[]): { p: P2[]; from: number[] } {
  let p = src.map((q, i) => ({ q: [q[0], q[1]] as P2, i })); if (area2(src) > 0) p = p.reverse().map((o, k, a) => ({ q: o.q, i: a[(k + 1) % a.length].i }))
  for (let go = true; go && p.length > 3;) { go = false; for (let i = 0; i < p.length; i++) { const a = p[(i + p.length - 1) % p.length].q, b = p[i].q, c = p[(i + 1) % p.length].q, L = Math.hypot(c[0] - a[0], c[1] - a[1]), off = Math.abs((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / (L || 1e-6); if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.12 || off < 0.12) { const j = (i + p.length - 1) % p.length; if (Math.hypot(b[0] - a[0], b[1] - a[1]) < Math.hypot(c[0] - b[0], c[1] - b[1])) p[j].i = p[i].i; p.splice(i, 1); go = true; break } } }
  return { p: p.map(o => o.q), from: p.map(o => o.i) }
}
/** How far glass sits behind the plaster, metres: cut out near the rider, drawn by the shader beyond. */
export const RECESS = 0.15
// guess: how far ground floors stand above the street, from photos of Madhapur: one to three steps at most doors, none at parking and sheds.
const LIFT: Record<string, [number, number]> = { apt_balcony: [0.05, 0.12], tin_shed: [0.04, 0.12], canopy: [0, 0], site_net: [0, 0], mixed_shop: [0.15, 0.48], brick_bare: [0.15, 0.5], villa: [0.45, 0.75], office_small: [0.3, 0.75] }
/** Above this drop the part below the ground floor is a plinth of its own, not a longer ground floor. */
export const hasPlinth = (w: Wall) => w.drop > 0.95 && w.kind < BLIND && w.L > 1.6
/** Lower edge of the ground storey, relative to the ground floor. */
export const lowOf = (pl: Plan, w: Wall) => hasPlinth(w) ? 0 : pl.foot - pl.yb
/** A small plastered plant room (transformer, pumps): what the bake writes as a shed in the style of an institute. No windows, a steel door and a louvre. */
export const plantRoom = (r: BuildingRec) => r.use === 'shed' && r.style === 'institute'
/** One number per building that shader and mesh share: base, stains, repairs. */
export const ownOf = (pl: Plan) => pl.scheme * 5 + pl.age * 3 + pl.pal & 7
/** Do the slabs stand out as ledges between the floors? The shader draws the dirt below them. */
export const ledged = (pl: Plan) => pl.scheme === 0 || pl.scheme === 6 || pl.scheme === 2 || ownOf(pl) >= 1
/** Bay of the plinth and what is in it: 0 blank, 1 parking opening with a grille, 2 closed by a shutter. The shader decides the same way. */
export const plinthBays = (w: Wall) => Math.max(1, Math.round(w.L / 3.1))
export const plinthBay = (w: Wall, i: number) => { if (w.drop < 1.75 || w.kind > OPEN) return 0; const h = cellHash(w.seed, i, 202), a = (h & 255) / 255, b = (h >>> 4 & 255) / 255; return a > 0.62 ? 0 : b < 0.3 ? 2 : 1 }
