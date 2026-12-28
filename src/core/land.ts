// Several areas read as one city: heights on one grid, one road network, one list of decks. Each area keeps its own files; here they are put together when they arrive.
// Pure, no three.js, no DOM: the page, the workers and the tests use the same code.
import type { WaterBox } from './ground.ts'
export interface HeightMeta { x0: number; z0: number; nx: number; nz: number; step: number; lakeY?: number; waters?: readonly WaterBox[]; /** where the one level `lakeY` holds; without it: everywhere */ lakeBox?: WaterBox; file?: string; kerbClass?: number }
/** All grids have their points on the same lattice (multiples of `step` from the origin). The neighbours are laid over the first area: each is bent to it at the seam (tools/areas/join.mjs) and knows the strip before the seam better. */
export function mergeHeights(list: { meta: HeightMeta; h: Int16Array }[]): { meta: HeightMeta; h: Int16Array } {
  if (list.length === 1) return list[0]; const s = list[0].meta.step; for (const { meta: m } of list) if (m.step !== s || m.x0 % s || m.z0 % s) throw new Error('heights of the areas do not lie on one lattice')
  const x0 = Math.min(...list.map(q => q.meta.x0)), z0 = Math.min(...list.map(q => q.meta.z0)), nx = Math.max(...list.map(q => (q.meta.x0 - x0) / s + q.meta.nx)), nz = Math.max(...list.map(q => (q.meta.z0 - z0) / s + q.meta.nz)), h = new Int16Array(nx * nz).fill(-32768)
  for (const { meta: m, h: g } of list) { const a = (m.x0 - x0) / s, b = (m.z0 - z0) / s; for (let j = 0; j < m.nz; j++) h.set(g.subarray(j * m.nx, (j + 1) * m.nx), (j + b) * nx + a) }
  // Corners that belong to nobody go on level from the nearest known point of their row, then of their column, as a single grid does at its rim.
  const known = new Uint8Array(nz); for (let j = 0; j < nz; j++) { const r = h.subarray(j * nx, (j + 1) * nx); let a = 0, b = nx - 1; while (a < nx && r[a] === -32768) a++; if (a === nx) continue; while (r[b] === -32768) b--; r.fill(r[a], 0, a); r.fill(r[b], b + 1); for (let i = a + 1; i < b; i++) if (r[i] === -32768) r[i] = r[i - 1]; known[j] = 1 }
  for (let j = 0; j < nz; j++) if (!known[j]) { let k = 0; for (let d = 1; d < nz; d++) { if (known[j - d]) { k = j - d; break } if (known[j + d]) { k = j + d; break } } h.copyWithin(j * nx, k * nx, (k + 1) * nx) }
  const m = list[0].meta, edge = (q: HeightMeta) => [q.x0, q.z0, q.x0 + (q.nx - 1) * s, q.z0 + (q.nz - 1) * s] as const
  return { h, meta: { x0, z0, nx, nz, step: s, kerbClass: m.kerbClass, lakeY: m.lakeY, waters: list.flatMap(q => q.meta.waters ?? []), lakeBox: m.waters?.length ? undefined : [...edge(m), m.lakeY ?? -1e9] } }
}
export interface RoadFile { nodes: [number, number, number, number][]; edges: any[]; /** nodes of this file that are nodes of the first area: [number here, number there] */ join?: [number, number][]; /** ends of the first area's roads at the seam that go on nowhere */ dead?: number[] }
/** One network out of the files of all areas. The numbers of the first area stay as they are; `from` says where those of each area begin: [nodes, edges]. */
export function mergeRoads(list: RoadFile[]): { nodes: RoadFile['nodes']; edges: any[]; from: [number, number][] } {
  const a = list[0], from: [number, number][] = [[0, 0]]; if (list.length === 1) return { nodes: a.nodes, edges: a.edges, from }
  const nodes = a.nodes.map(n => n.slice() as typeof n), edges = a.edges.slice()
  for (const f of list.slice(1)) {
    const N = nodes.length, E = edges.length, to = f.nodes.map((_, i) => N + i); from.push([N, E]); for (const n of f.nodes) nodes.push(n.slice() as typeof n)
    for (const [here, there] of f.join ?? []) { const p = f.nodes[here], q = nodes[there]; if (!q || Math.hypot(p[0] - q[0], p[2] - q[2]) > 0.5) throw new Error('roads of two areas do not fit together: run tools/areas/join.mjs'); to[here] = there; q[3] &= ~8 }
    for (const k of f.dead ?? []) nodes[k][3] = nodes[k][3] & ~8 | 4
    for (const e of f.edges) edges.push({ ...e, a: to[e.a], b: to[e.b] })
  }
  return { nodes, edges, from }
}
/** Decks name the roads they carry by number. */
export const mergeDecks = <D extends { edge?: number; edges?: number[] }>(list: D[][], from: [number, number][]): D[] => list.flatMap((l, k) => k ? l.map(d => ({ ...d, ...(d.edge !== undefined ? { edge: d.edge + from[k][1] } : {}), ...(d.edges ? { edges: d.edges.map(e => e + from[k][1]) } : {}) })) : l)
