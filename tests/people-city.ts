// The real city for tests of the crowd, without a browser: ground, roads, gathering places, plants.
import { fileURLToPath } from 'node:url'
import { existsSync, readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Ground } from '../src/core/ground.ts'
import { RoadGraph } from '../src/core/roads.ts'
import { Solids } from '../src/core/solids.ts'
import { Crowd } from '../src/people/sim.ts'
import { cityWorld, mergePlaces } from '../src/people/world.ts'
import { bin as tile, cityDecks, cityHeights, cityRoads, has, jsonOf, LAND } from './land.ts'
import { Spots } from '../src/people/spots.ts'
import { PLANTS } from '../src/core/kinds.ts'
import { shrubMark, shrubsReset } from '../src/veg/shrubs.ts'
export const W = fileURLToPath(new URL('../public/world/', import.meta.url)), have = existsSync(W + 'roads.json') && existsSync(W + 'surf')
const json = (f: string) => JSON.parse(readFileSync(W + f, 'utf8')), bin = (f: string) => { const b = readFileSync(W + f), u = b[0] === 0x1f && b[1] === 0x8b ? gunzipSync(b) : b; return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer }
export function city() {
  const ground = new Ground(), roads = new RoadGraph(), m = cityHeights(), places = mergePlaces(LAND.map(a => a.root ? jsonOf(a, 'crowd.json') : JSON.parse(readFileSync(new URL('../src/people/places.json', import.meta.url), 'utf8')))); ground.setHeights(m.meta, m.h); roads.load(cityRoads()); ground.setDecks(cityDecks())
  const c = new Crowd(cityWorld({ ground, roads, solids: new Solids() } as never, places), { max: 189, radius: 135 }), s = new Spots(c, places, ground), r = { x: 0, y: 0, z: 0, vx: 0, vz: 0, speed: 0, heading: 0, crash: false, free: true, cx: 0, cz: 0, fx: 0, fz: -1 }
  /** Puts the rider there with the ground of up to 200 m round loaded, as the game does. */
  const go = (x: number, z: number) => { for (let i = Math.floor((x - 200) / 256); i <= Math.floor((x + 200) / 256); i++) for (let k = Math.floor((z - 200) / 256); k <= Math.floor((z + 200) / 256); k++) { const key = `${i}_${k}`, f = `world/surf/t_${key}.bin`; if (!ground.surf.has(key) && has(f)) ground.surf.set(key, new Uint8Array(tile(f))) } r.x = r.cx = x; r.z = r.cz = z; r.y = ground.at(x, z).y }
  return { c, s, r, go }
}
/** One jump, in the order of src/people/index.ts. */
export const jump = (q: ReturnType<typeof city>, hour: number) => { q.c.update(1 / 60, q.r, hour, 0); q.s.update(q.c, q.r, true); q.c.refill(); q.c.update(0, q.r, hour, 0) }
export interface Shrub { x: number; z: number; /** height and half width, m */ h: number; r: number; key: string; /** a trunk or a pot: solid in the game, people walk round it as round a lamp post */ solid: boolean }
/** Every low plant over 0.3 m, read as src/veg/index.ts reads it; also fills the lookup of src/veg/shrubs.ts in the same way. */
export function shrubs(): Shrub[] {
  const raw = bin('scatter/plants_all.bin'), v = new DataView(raw), n = v.getUint32(4, true), x0 = v.getFloat32(8, true), z0 = v.getFloat32(12, true), w = v.getFloat32(16, true), h = v.getFloat32(20, true), C = 32, nx = Math.round(w / C), cells = nx * Math.round(h / C), many = new Uint16Array(raw, 24, cells), B = 24 + 2 * cells, P = (k: number) => new Uint8Array(raw, B + k * n, n), px = P(0), pz = P(1), kd = P(4), sc = P(6)
  const M = JSON.parse(readFileSync(new URL('../public/assets/veg/veg.json', import.meta.url), 'utf8')).plants as { key: string; box: number[]; H: number }[], out: Shrub[] = []; shrubsReset(x0, z0, w, h); let i = 0
  for (let c = 0; c < cells; c++) for (const end = i + many[c]; i < end; i++) { const p = PLANTS[kd[i] - 1]; if (!p) continue; const ms = M.filter(m => m.key === p.key); if (!ms.length || p.tree) continue; const m = ms[(Math.imul(i + 1, 0x9e3779b1) >>> 20) % ms.length], s = (sc[i] & 127) / 25, H = m.H * s, x = x0 + c % nx * C + (px[i] + 0.5) / 256 * C, z = z0 + Math.floor(c / nx) * C + (pz[i] + 0.5) / 256 * C; if (H > 0.3) out.push({ x, z, h: H, r: m.box[0] * s, key: p.key, solid: p.r > 0 }); if (!p.r && H > 0.35) shrubMark(x, z, m.box[0] * s * 0.75) }
  return out
}
/** Is this place in the plants: under half a metre from the stem of one over 0.3 m, or between two that stand at most 2 m apart (inside a bed)? Paving and roads between two hedges are not a bed. */
export function thicket(S: Shrub[]) {
  const G = new Map<number, Shrub[]>(), key = (x: number, z: number) => (Math.floor(x / 2) + 4096) * 8192 + Math.floor(z / 2) + 4096; for (const s of S) { if (s.solid) continue; const k = key(s.x, s.z), l = G.get(k); if (l) l.push(s); else G.set(k, [s]) }
  return (x: number, z: number, paved: boolean): 0 | 1 | 2 => {
    const L: Shrub[] = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const s of G.get(key(x + i * 2, z + j * 2)) ?? []) L.push(s)
    for (const s of L) if (Math.hypot(s.x - x, s.z - z) < 0.5) return 1
    if (paved) return 0
    for (let a = 0; a < L.length; a++) for (let b = a + 1; b < L.length; b++) { const p = L[a], q = L[b], dx = q.x - p.x, dz = q.z - p.z, l = dx * dx + dz * dz; if (l > 4 || l < 1e-4) continue; const t = ((x - p.x) * dx + (z - p.z) * dz) / l; if (t > 0 && t < 1 && Math.abs((x - p.x) * dz - (z - p.z) * dx) / Math.sqrt(l) < 0.4) return 2 }
    return 0
  }
}
