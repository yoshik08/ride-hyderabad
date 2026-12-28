// Builds towers away from the frame loop. One message in, finished buffers out.
import { Mesher, transfer, type Built } from '../core/mesh.ts'
import { BASE, build, CLOSE, FAR, HULL, INFO, NEAR, newExtra, plan, walls, type Plan } from './kit.ts'
import { craneJib } from './under.ts'
import { centre, distTo } from './poly.ts'
import { Leaves } from './green.ts'
import { loadType } from './type.ts'
import type { Tower } from './recipe.ts'
import { handOver, type Claim } from './claims.ts'
export interface Start { type: 'start'; towers: Tower[] | null; fonts?: string; url: string; tex: Record<string, number>; h: { x0: number; z0: number; nx: number; nz: number; step: number; data: Int16Array | null }; block: number; cell: number; /** edge of the squares that leaves come in */ leaf: number; /** what landmarks take over */ claims: Claim[] }
export interface Info { id: string; x: number; z: number; r: number; y: number; top: number; walls: Float32Array; note: string[] }
export interface Started { type: 'started'; info: Info[]; blocks: { key: string; list: number[] }[]; cells: { key: string; list: number[] }[]; leaves: { x: number; z: number; list: number[] }[]; far: Built[]; farCell: Float32Array[]; hull: Built[]; jib: Built[]; lights: number[]; cranes: number[]; ms: number; bad: string[]; /** taken over by a landmark, and claims that were not good enough */ gone: string[]; note: string[] }
export interface Ask { type: 'ask'; id: number; lv: number; list: number[]; ox: number; oy: number; oz: number; /** only the leaves inside this square */ sq?: [number, number, number, number] }
export interface Done { type: 'done'; id: number; built: Built[]; ms: number; tris: number }
let P: Plan[] = [], tex: Record<string, number> = {}, H: Start['h']
const gy = (x: number, z: number) => {
  const h = H.data; if (!h) return 0; let u = (x - H.x0) / H.step, v = (z - H.z0) / H.step; u = u < 0 ? 0 : u > H.nx - 1.001 ? H.nx - 1.001 : u; v = v < 0 ? 0 : v > H.nz - 1.001 ? H.nz - 1.001 : v
  const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * H.nx + i; return ((h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + H.nx] * (1 - a) + h[k + H.nx + 1] * a) * b) * 0.01
}
const group = (size: number, info: Info[]) => { const m = new Map<string, number[]>(); info.forEach((q, i) => { const k = `${Math.floor(q.x / size)}_${Math.floor(q.z / size)}`; const l = m.get(k); if (l) l.push(i); else m.set(k, [i]) }); return [...m].map(([key, list]) => ({ key, list })) }
async function start(a: Start) {
  const t0 = performance.now(); tex = a.tex; H = a.h; const type = loadType(a.fonts ?? new URL('../assets/props/', a.url).href), { stay: list, gone, note } = handOver<Tower>(a.towers ?? ((await (await fetch(a.url)).json()).towers ?? []), a.claims), bad: string[] = [], info: Info[] = []; P = []; await type
  for (const t of list) try { const p = plan(t, gy), c = centre(p.poly), w = walls(p, gy); P.push(p); info.push({ id: t.id, x: c[0], z: c[1], r: Math.max(...p.podPoly.map(q => Math.hypot(q[0] - c[0], q[1] - c[1]))), y: t.y, top: p.topY, walls: new Float32Array(w), note: p.note }) } catch (e) { bad.push(`${t.id}: ${(e as Error).message}`) }
  const blocks = group(a.block, info), cells = group(a.cell, info), far = new Mesher(), hull = new Mesher(), dry = new Mesher(), jib = new Mesher(), out = newExtra(), cell: number[][] = [[], [], []]
  blocks.forEach((b, bi) => { for (const i of b.list) { try { build(far, P[i], FAR, gy, tex); build(hull, P[i], HULL, gy, tex); build(dry, P[i], INFO, gy, tex, out) } catch (e) { bad.push(`${P[i].t.id} far: ${(e as Error).message}`) } } far.b.forEach((q, k) => { const c = cell[k]; while (c.length < q.nv) c.push(bi) }) })
  // Squares that a planted wall of a tower or of its plot runs through.
  const sq = new Map<string, number[]>(), E = a.leaf; P.forEach((p, i) => { for (const q of [p.podPoly, p.t.site?.ring]) if (q && q.length > 2) { const X = q.map(v => v[0]), Z = q.map(v => v[1]); for (let x = Math.floor((Math.min(...X) - 3) / E); x <= (Math.max(...X) + 3) / E; x++) for (let z = Math.floor((Math.min(...Z) - 3) / E); z <= (Math.max(...Z) + 3) / E; z++) if (distTo(q, (x + 0.5) * E, (z + 0.5) * E) < E * 0.71 + 3) { const k = `${x}_${z}`, l = sq.get(k); if (!l) sq.set(k, [i]); else if (!l.includes(i)) l.push(i) } } })
  const leaves = [...sq].map(([k, list]) => { const [x, z] = k.split('_').map(Number); return { x: x * E, z: z * E, list } })
  craneJib(jib); const r: Started = { type: 'started', info, blocks, cells, leaves, far: far.out(), farCell: cell.map(c => new Float32Array(c)), hull: hull.out(), jib: jib.out(), lights: out.lights, cranes: out.cranes, ms: performance.now() - t0, bad, gone, note }
  postMessage(r, { transfer: [...transfer(r.far), ...transfer(r.hull), ...transfer(r.jib), ...r.farCell.map(c => c.buffer as ArrayBuffer)] })
}
onmessage = (e: MessageEvent<Start | Ask>) => {
  const a = e.data; if (a.type === 'start') { start(a).catch(x => postMessage({ type: 'failed', error: String(x) })); return }
  const t0 = performance.now(), m = a.sq ? new Leaves(a.sq) : new Mesher(); m.move(-a.ox, -a.oy, -a.oz)
  for (const i of a.list) try { build(m, P[i], a.lv, gy, tex) } catch (x) { console.error(`[tower ${P[i].t.id} level ${a.lv}]`, x) }
  const built = m.out(), r: Done = { type: 'done', id: a.id, built, ms: performance.now() - t0, tris: m.tris }; postMessage(r, { transfer: transfer(built) })
}
void BASE; void NEAR; void CLOSE
