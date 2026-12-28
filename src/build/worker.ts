// Geometry worker. Holds every footprint, builds the skyline once, then near parts (128 m squares) and close relief (64 m cells)
// on request. Nothing here touches the DOM or three.js.
import { Mesher } from '../core/mesh.ts'
import { RoadGraph } from '../core/roads.ts'
import { cityBuilding, cityClutter, posts } from './city.ts'
import { leftOut } from './claims.ts'
import type { Claim } from '../towers/claims.ts'
import { detail, type Env } from './detail.ts'
import { blockOf, CELL, City, CNX, CNZ, CX0, CZ0, inBlock, wrapped } from './plan.ts'
import { mergeRoads, type RoadFile } from '../core/land.ts'
import { lettering } from './names.ts'
import { drawAtlas } from './signs.ts'
import { buffersOf, Skin, type SkinOut } from './skin.ts'
import { towerIds } from './tower-ids.ts'
import { fence, fenceSolids, flight, flightSolids } from './street.ts'
import type { BuildingRec } from './styles.ts'

export interface Init { t: 'init'; /** addresses of the same file in every area, the first area first */ files: { all: string[]; roads: string[]; towers: string[] }; index: number; of: number; letters: number; h: { x0: number; z0: number; nx: number; nz: number; step: number; data: Int16Array } | null }
/** What the landmarks take over: worker 0 says which of them carry buildings, the page answers every worker (claims.ts). */
export interface Carry { t: 'carry'; lm: string[] }
export interface Claims { t: 'claims'; list: Claim[] }
export interface Ask { t: 'near' | 'close' | 'solids'; id: number; key: number; list: number[] }
export interface PartsOut { built: ReturnType<Mesher['out']>; codes: Uint16Array; /** the first so many indices throw shadows */ cast: number }
/** Sorts the triangles so that those wide enough to throw a visible shadow come first; bars and wires have none. */
function castFirst(b: { pos: Float32Array; index: Uint16Array | Uint32Array; ni: number }) {
  const p = b.pos, x = b.index, thin: number[] = [], V = (i: number, j: number) => { const a = x[i] * 3, c = x[j] * 3; return Math.hypot(p[a] - p[c], p[a + 1] - p[c + 1], p[a + 2] - p[c + 2]) }; let n = 0
  for (let i = 0; i < b.ni; i += 3) { const e = V(i, i + 1), f = V(i + 1, i + 2), g = V(i + 2, i), h = (e + f + g) / 2, wide = 2 * Math.sqrt(Math.max(0, h * (h - e) * (h - f) * (h - g))) / Math.max(e, f, g, 1e-6), q = [x[i], x[i + 1], x[i + 2]]; if (wide > 0.05) { x[n++] = q[0]; x[n++] = q[1]; x[n++] = q[2] } else thin.push(...q) }
  for (let i = 0; i < thin.length; i++) x[n + i] = thin[i]; return n
}
export interface Ready { t: 'ready'; n: number; left: number; ms: number; cells: Float32Array; count: Uint16Array; blocks: { key: number; skin: SkinOut; cells: number[] }[] }
export interface Letters { t: 'letters'; data: Uint8Array; w: number; h: number; telugu: boolean; ms: number; real: number }
export interface Made { t: 'made'; id: number; kind: string; key: number; skin: SkinOut | null; parts: PartsOut | null; walls: Float32Array | null; ms: number; tris: number }

const city = new City(), byCell = new Map<number, number[]>(); let ground: Init['h'] = null
/** Ground height under a point, for compound walls and steps. */
const groundAt = (x: number, z: number) => { const g = ground; if (!g) return 0; let u = (x - g.x0) / g.step, v = (z - g.z0) / g.step; u = Math.min(g.nx - 1.001, Math.max(0, u)); v = Math.min(g.nz - 1.001, Math.max(0, v)); const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * g.nx + i, h = g.data; return ((h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + g.nx] * (1 - a) + h[k + g.nx + 1] * a) * b) * 0.01 }
const env: Env = { ground: groundAt, names: { big: [], small: [], real: [], cells: new Map(), at: new Map(), over: 0 } }
const getJson = async (url: string) => { const r = await fetch(url); if (!r.ok || (r.headers.get('content-type') ?? '').startsWith('text/html')) return null; return r.json() }

async function init(m: Init) {
  ground = m.h; if (m.h) city.ground = groundAt
  const each = <T>(l: string[]) => Promise.all(l.map(u => getJson(u).catch(() => null) as Promise<T | null>)), [all, roads, tall] = await Promise.all([each<BuildingRec[]>(m.files.all), each<RoadFile>(m.files.roads), each<{ towers: unknown[] }>(m.files.towers)]), towers = tall[0] && { ...tall[0], towers: tall.flatMap(t => t?.towers ?? []) }
  if (!all[0]) throw new Error('no buildings: ' + m.files.all[0]); if (roads[0]) { city.roads = new RoadGraph(); city.roads.load(mergeRoads(roads.filter(r => r !== null))) }
  for (const l of all) if (l) city.add(l)
  const t1 = performance.now(), ids = towerIds(towers); if (m.index === 0) postMessage({ t: 'carry', lm: [...new Set(city.recs.flatMap(r => r.lm ? [r.lm] : []))] } satisfies Carry)
  const { gone, note } = leftOut(city.recs, await told), away = (r: BuildingRec) => gone.has(r.id) || ids.has(r.id), blocks = new Map<number, number[]>(), cells = new Float32Array(CNX * CNZ * 4).fill(NaN), count = new Uint16Array(CNX * CNZ); let left = 0
  if (m.index === 0) for (const n of note) console.warn('[build]', n)
  // Landmarks and towers draw and collide for themselves. Their footprints stay in `city`, so neighbours still see a wall there.
  city.recs.forEach((r, n) => {
    if (away(r)) { left++; return }
    const p = city.polys[n]; let cx = 0, cz = 0, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const q of p) { cx += q[0] / p.length; cz += q[1] / p.length; x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[1]); z1 = Math.max(z1, q[1]) }
    const ci = Math.min(CNX - 1, Math.max(0, Math.floor((cx - CX0) / CELL))), cj = Math.min(CNZ - 1, Math.max(0, Math.floor((cz - CZ0) / CELL))), c = cj * CNX + ci, l = byCell.get(c); if (l) l.push(n); else byCell.set(c, [n]); count[c]++
    const o = c * 4; if (cells[o] !== cells[o]) { cells[o] = x0; cells[o + 1] = z0; cells[o + 2] = x1; cells[o + 3] = z1 } else { cells[o] = Math.min(cells[o], x0); cells[o + 1] = Math.min(cells[o + 1], z0); cells[o + 2] = Math.max(cells[o + 2], x1); cells[o + 3] = Math.max(cells[o + 3], z1) }
    const b = blockOf(c), q = blocks.get(b); if (q) q.push(n); else blocks.set(b, [n])
  })
  const names = env.names = lettering(city.recs, r => !away(r)); if (names.over && m.index === 0) console.warn(`[build] no room for ${names.over} of ${names.real.length} real names`)
  const out: Ready['blocks'] = []; let k = 0, bad = 0
  for (const [key, list] of [...blocks].sort((a, b) => b[1].length - a[1].length)) {
    if (k++ % m.of !== m.index) continue; const s = new Skin(), cs = new Set<number>(), split: number[] = []
    // Sorted by piece (256 m), so each is one run of the index and can be culled by itself. Rooftop clutter comes last.
    const place = (n: number) => { const [i, j] = inBlock(city.plan(n).cell); return (j >> 3) * 8 + (i >> 3) * 4 + (j >> 2 & 1) * 2 + (i >> 2 & 1) }, order = list.map(n => [place(n), n]).sort((a, b) => a[0] - b[0])
    let now = -1, v0 = 0, i0 = 0; const close = () => { if (s.ni > i0) split.push(i0, s.ni - i0, ...s.ball(v0)); v0 = s.nv; i0 = s.ni }
    for (const [p, n] of order) { if (p !== now) { close(); now = p } const pl = city.plan(n); cs.add(pl.cell); try { cityBuilding(s, pl) } catch (e) { if (bad++ < 5) console.warn('[build] building', city.recs[n].id, e) } }
    close(); const base = s.ni, walls = split.splice(0); now = -1
    for (const [p, n] of order) { if (p !== now) { close(); now = p } cityClutter(s, city.plan(n)) } close()
    const o = s.out(); if (o) { o.split = walls; o.clutter = split; o.base = base } if (o) out.push({ key, skin: o, cells: [...cs] })
  }
  const msg: Ready = { t: 'ready', n: city.recs.length, left, ms: performance.now() - t1, cells, count, blocks: out }
  postMessage(msg, [cells.buffer, count.buffer, ...out.flatMap(b => buffersOf(b.skin))] as any)
  // The sheet of all names takes 2.5 s and nobody needs it before the first picture, so it comes last: everything at the start waits for the houses.
  if (m.index === m.of - 1 && m.letters > 0) try { const t = performance.now(), a = drawAtlas(names.big, names.small, names.real, m.letters); postMessage({ t: 'letters', ...a, real: names.real.length, ms: performance.now() - t } satisfies Letters, [a.data.buffer] as any) } catch (e) { console.warn('[build] lettering', e) }
  postMessage({ t: 'free' })
}
function make(a: Ask) {
  const t0 = performance.now(); let skin: SkinOut | null = null, parts: PartsOut | null = null, walls: Float32Array | null = null, tris = 0
  if (a.t === 'solids') {
    const w: number[] = []; for (const c of a.list) for (const n of byCell.get(c) ?? []) { const pl = city.plan(n); if (pl.st.pattern === 'open') { for (const [x, z] of posts(pl)) w.push(1, x, z, 0.24, 0, pl.foot, pl.top); continue } for (const e of pl.walls) w.push(0, e.ax, e.az, e.bx, e.bz, pl.foot, pl.top); const f = fence(city, pl); if (f) fenceSolids(pl, f, w); const u = flight(pl); if (u) flightSolids(pl, u, w) }
    walls = new Float32Array(w)
  } else {
    const s = new Skin(), m = new Mesher(), codes: number[] = [], lod = a.t === 'close' ? 2 : 1
    for (const c of a.list) for (const n of byCell.get(c) ?? []) { try { detail(city, city.plan(n), s, m, lod, env) } catch (e) { console.warn('[build] detail', city.recs[n].id, e) } while (codes.length < m.b[0].nv) codes.push(lod << 13 | wrapped(c)) }
    skin = s.out(); tris = s.tris + m.tris; if (m.b[0].ni) { const cc = new Uint16Array(codes.length * 2); for (let i = 0; i < codes.length; i++) cc[i * 2 + 1] = codes[i]; const built = m.out(); parts = { built, codes: cc, cast: castFirst(built[0]) } }
  }
  const msg: Made = { t: 'made', id: a.id, kind: a.t, key: a.key, skin, parts, walls, ms: performance.now() - t0, tris }
  const tr = new Set<ArrayBufferLike>(buffersOf(skin)); if (parts) { tr.add(parts.codes.buffer); for (const b of parts.built) for (const v of Object.values(b)) if (ArrayBuffer.isView(v)) tr.add(v.buffer) } if (walls) tr.add(walls.buffer)
  postMessage(msg, [...tr] as any)
}
let ready: Promise<void>, tell: (l: Claim[]) => void; const told = new Promise<Claim[]>(ok => { tell = ok })
onmessage = (e: MessageEvent<Init | Claims | Ask>) => { const m = e.data; if (m.t === 'init') ready = init(m).catch(err => { console.error('[build] worker init', err); postMessage({ t: 'failed', error: String(err?.stack ?? err) }) }); else if (m.t === 'claims') tell(m.list); else ready.then(() => make(m)) }
