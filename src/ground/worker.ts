// Loads and builds ground tiles off the main thread. Everything it returns is transferred, never copied.
import { districtPath } from '../districts/active.ts'
import { unpackBin } from '../core/unpack.ts'
import { MeshoptSimplifier } from 'meshoptimizer'
import { compact, groundMesh, infoRaster, Locator, merge, paintMesh, refine, shadeRoads, skirt, TILE, trodden, unpack, type GroundMesh } from './build'
import { decals, type DecalEdge } from './decals'
import { buildDecks } from './deck'
import { noiseTexture } from './noise'
import { synthHeight, synthTile } from './synth'
let base = '/', synth = false, classes = false, fit = false, light = false, edges: DecalEdge[] = [], byTile = new Map<string, number[]>(), H = { x0: 0, z0: 0, nx: 0, nz: 0, step: 4 }, h = new Int16Array(0)
const post = (m: any, t: Transferable[] = []) => (self as any).postMessage(m, t)
async function bin(p: string): Promise<{ buf: ArrayBuffer; bytes: number } | null> {
  for (let k = 0; ; k++) try {
    const r = await fetch(base + p); if (r.status === 404 || (r.headers.get('content-type') ?? '').startsWith('text/html')) return null; if (!r.ok) throw new Error(p + ' ' + r.status)
    const bytes = await r.arrayBuffer()
    return { buf: await unpackBin(bytes), bytes: bytes.byteLength }
  } catch (e) { if (k >= 3) throw e; await new Promise(f => setTimeout(f, 250 * 2 ** k)) }
}
const height = (x: number, z: number) => {
  if (synth) return synthHeight(x, z); if (!H.nx) return 0
  const u = Math.max(0, Math.min(H.nx - 1.001, (x - H.x0) / H.step)), v = Math.max(0, Math.min(H.nz - 1.001, (z - H.z0) / H.step)), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * H.nx + i
  return ((h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + H.nx] * (1 - a) + h[k + H.nx + 1] * a) * b) * 0.01
}
/** How far the ground lies below its surroundings, in metres: rain runs there. */
const hollow = (x: number, z: number) => { const c = height(x, z); let s = 0; for (const [a, b] of [[8, 0], [-8, 0], [0, 8], [0, -8]]) s += height(x + a, z + b); let t = 0; for (const [a, b] of [[20, 0], [-20, 0], [0, 20], [0, -20], [14, 14], [-14, 14], [14, -14], [-14, -14]]) t += height(x + a, z + b); return Math.max(-0.3, Math.min(0.3, (s / 4 - c) * 1.6 + (t / 8 - c) * 0.35)) }
export interface Packed { nv: number; ni: number; pos: Float32Array; nrm: Int8Array; a: Uint8Array; b: Uint16Array; c: Uint16Array; index: Uint16Array | Uint32Array; sphere: [number, number, number, number]; box: number[] }
function pack(m: GroundMesh): Packed {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], p = m.pos; for (let v = 0; v < m.nv; v++) for (let k = 0; k < 3; k++) { const q = p[v * 3 + k]; if (q < lo[k]) lo[k] = q; if (q > hi[k]) hi[k] = q }
  const c = [0, 1, 2].map(k => (lo[k] + hi[k]) / 2); return { nv: m.nv, ni: m.index.length, pos: m.pos, nrm: m.nrm, a: m.a, b: m.b, c: m.c, index: m.nv < 65536 ? new Uint16Array(m.index) : m.index, sphere: [c[0], c[1], c[2], Math.hypot(hi[0] - c[0], hi[1] - c[1], hi[2] - c[2])], box: [...lo, ...hi] }
}
const moved = (p: Packed) => [p.pos.buffer, p.nrm.buffer, p.a.buffer, p.b.buffer, p.c.buffer, p.index.buffer] as Transferable[]
/** Fewer triangles for the middle distance. Tile edges stay as they are, so neighbours still meet. */
function thin(m: GroundMesh, share: number, error: number): GroundMesh {
  const at = new Float32Array(m.nv * 4); for (let v = 0; v < m.nv; v++) { at[v * 4] = m.b[v * 4] / 65535; at[v * 4 + 1] = m.b[v * 4 + 1] / 65535; at[v * 4 + 2] = m.nrm[v * 4] / 127; at[v * 4 + 3] = m.nrm[v * 4 + 2] / 127 }
  const s = 1 / MeshoptSimplifier.getScale(m.pos, 3), [index] = MeshoptSimplifier.simplifyWithAttributes(m.index, m.pos, 3, at, 4, [2, 2, 0.4, 0.4], null, Math.floor(m.index.length * share / 3) * 3, error * s, ['LockBorder']); return compact({ ...m, index })
}
const rasters = new Map<string, Promise<any>>(); void rasters
async function tile(i: number, j: number, lod: number) {
  const t0 = performance.now(), k = `${i}_${j}`; let g: ArrayBuffer | null = null, p: ArrayBuffer | null = null, s: Uint8Array | null = null, bytes = 0
  if (synth) { const y = synthTile(i, j); g = y.ground; p = y.paint; s = lod === 0 ? y.surf : null } else {
    const [a, b, c] = await Promise.all([bin(districtPath(`world/ground/t_${k}.bin`)), bin(districtPath(`world/paint/t_${k}.bin`)), lod === 0 ? bin(districtPath(`world/surf/t_${k}.bin`)) : null]); g = a?.buf ?? null; p = b?.buf ?? null; s = c ? new Uint8Array(c.buf) : null; bytes = (a?.bytes ?? 0) + (b?.bytes ?? 0) + (c?.bytes ?? 0)
  }
  const t1 = performance.now(), move: Transferable[] = []; let mesh: Packed | null = null, info: Uint8Array | null = null
  if (g) {
    let full = groundMesh(unpack(g, i, j), classes); if (fit && s && lod === 0 && s.length >= 1048576) full = refine(full, height, trodden(s, i, j)); const parts: GroundMesh[] = []; let near: Locator | null = null
    if (lod === 0) parts.push(full); else parts.push(thin(full, 0.3, 0.12))
    if (p && p.byteLength > 20) { near = new Locator(full, i * TILE, j * TILE); parts.push(paintMesh(unpack(p, i, j), near)) }
    if (lod === 0) { near ??= new Locator(full, i * TILE, j * TILE); const d = decals(edges, byTile.get(k) ?? [], i, j, near); if (d.nv) parts.push(d) }
    parts.push(skirt(parts[0], i, j, lod === 0 ? 1.5 : 5)); const all = merge(parts); if (light) shadeRoads(all, (byTile.get(k) ?? []).map(id => edges[id] as any).filter(e => e.flat && e.surf === 1)); mesh = pack(all); move.push(...moved(mesh))
  }
  if (s && s.length >= 1048576) { info = infoRaster(s, hollow, i, j); if (s.byteOffset || s.byteLength !== s.buffer.byteLength) s = s.slice(); move.push(info.buffer, s.buffer) } else s = null
  post({ t: 'tile', i, j, lod, mesh, surf: s, info, bytes, load: t1 - t0, build: performance.now() - t1 }, move)
}
self.onmessage = async (ev: MessageEvent) => {
  const m = ev.data
  try {
    if (m.t === 'init') {
      base = m.base; synth = m.synth; fit = m.fit; light = m.light; H = m.H; h = m.h; const [, about] = await Promise.all([MeshoptSimplifier.ready, synth ? null : fetch(base + districtPath('world/height.json')).then(r => r.json()).catch(() => null)]); classes = about?.kerbClass === 1; edges = m.edges; byTile = new Map()
      edges.forEach((e, id) => { const seen = new Set<string>(); for (const p of e.pts) seen.add(`${Math.floor(p[0] / TILE)}_${Math.floor(p[2] / TILE)}`); for (const k of seen) { const l = byTile.get(k); if (l) l.push(id); else byTile.set(k, [id]) } })
      const n = noiseTexture(); post({ t: 'noise', data: n }, [n.buffer])
      const d = buildDecks(m.decks, m.under, height), out = d.chunks.map(c => ({ mesh: pack(c.mesh), cable: c.cable })); post({ t: 'decks', chunks: out, walls: d.walls, posts: d.posts, lamps: d.lamps, ms: d.ms }, out.flatMap(c => moved(c.mesh)))
    } else if (m.t === 'tile') await tile(m.i, m.j, m.lod)
  } catch (e) { post({ t: 'error', of: m.t, i: m.i, j: m.j, lod: m.lod, text: String((e as Error)?.stack ?? e) }) }
}
