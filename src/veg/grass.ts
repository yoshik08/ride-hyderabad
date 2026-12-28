// Grass and weeds round the rider: cells of 4 m that follow the ground surface, filled once and copied into one instanced draw.
import { GREEN } from './pack'
import { BufferAttribute, DynamicDrawUsage, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh } from 'three/webgpu'
import { SURFACES } from '../core/surfaces'
import type { Ctx } from '../core/types'
export const CELL = 4, SPAN = 22, PER = 72, STRIDE = 8
/** What grows on a surface: tufts per square metre when close, share of each sheet [lawn, grass, dry, weeds], least and greatest height (m), clumping 0..1. */
interface Mix { d: number; s: [number, number, number, number]; h: [number, number]; c: number; /** only where two surfaces meet: cracks along walls, kerbs and paving edges */ edge?: true; /** open ground: groups of tufts of every size, creeping weeds and trodden gaps, thicker along edges; the number is groups per cell of 16 m2 */ wild?: number }
// guess: densities are set by eye; heights follow docs/research/street/plants.md (weeds 0.3 to 1 m, clumps 0.4 to 1.2 m on empty plots).
const MIX: Record<string, Mix> = {
  grass: { d: 4.4, s: [0.7, 0.2, 0.02, 0.08], h: [0.07, 0.17], c: 0.25 }, median: { d: 3.4, s: [0.6, 0.25, 0.05, 0.1], h: [0.07, 0.2], c: 0.35 },
  scrub: { d: 6, s: [0.42, 0.24, 0.24, 0.1], h: [0.2, 0.85], c: 0.5, wild: 8 }, soil: { d: 2.6, s: [0.34, 0.26, 0.26, 0.14], h: [0.1, 0.5], c: 0.8, wild: 5 },
  rock: { d: 0.8, s: [0, 0.4, 0.45, 0.15], h: [0.15, 0.55], c: 0.92, wild: 1.1 },
  shoulder: { d: 2.6, s: [0, 0.6, 0.2, 0.2], h: [0.04, 0.16], c: 0.8, edge: true }, plot: { d: 2.6, s: [0, 0.62, 0.13, 0.25], h: [0.04, 0.2], c: 0.8, edge: true }, footpath: { d: 2.2, s: [0, 0.7, 0.1, 0.2], h: [0.03, 0.12], c: 0.86, edge: true },
}
const h2 = (x: number, y: number) => { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }
const val = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (h2(i, j) * (1 - a) + h2(i + 1, j) * a) * (1 - b) + (h2(i, j + 1) * (1 - a) + h2(i + 1, j + 1) * a) * b }
/** Ring of a landmark, x and z in turn; paved: its own paving lies there. */
/** How green an area is (NDVI, -0.1..0.9 as 0..255) on squares of 16 m from its corner; it speaks for the box its plants fill. */
export interface Green { x0: number; z0: number; x1: number; z1: number; g: Uint8Array }
export interface Ring { p: Float32Array; paved: boolean }
const inside = (p: Float32Array, x: number, z: number) => { let c = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > z !== p[j + 1] > z && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c }
export class Grass {
  mesh: Mesh; n = 0; private g = new InstancedBufferGeometry(); private buf: InstancedInterleavedBuffer; private out: Float32Array; private data = new Float32Array(SPAN * SPAN * PER * STRIDE); private count = new Uint8Array(SPAN * SPAN); private at = new Int32Array(SPAN * SPAN * 2).fill(1e8); private tall = new Float32Array(SPAN * SPAN); private mix: (Mix | undefined)[] = []; private raise = new Float32Array(256); green: readonly Green[] = []; /** Does a landmark lay its own floor here? */ paved: ((x: number, z: number) => boolean) | null = null
  private layer: number[]; private aspect: number[]; private order: Uint16Array; private tmp = new Float32Array(PER * STRIDE); private key = new Float32Array(PER); private max: number; readonly reach: number; private dens: number
  constructor(mat: any, layers: number[], aspect: number[], reach: number, dens: number, max: number) {
    this.layer = layers; this.aspect = aspect; this.max = max; this.reach = reach; this.dens = dens; this.out = new Float32Array(max * STRIDE); for (const s of SURFACES) { this.mix[s.id] = MIX[s.key]; this.raise[s.id] = s.raise }
    // Three crossed cards, foot at v = 0; they lean a little so that none vanishes edge-on.
    const pos: number[] = [], uv: number[] = [], idx: number[] = []; for (let k = 0; k < 3; k++) { const a = k * Math.PI / 3 + 0.2, c = Math.cos(a) * 0.5, s = Math.sin(a) * 0.5, lx = -Math.sin(a) * 0.16 * (k - 1), lz = Math.cos(a) * 0.16 * (k - 1), o = k * 4; pos.push(-c, 0, -s, c, 0, s, c + lx, 1, s + lz, -c + lx, 1, -s + lz); uv.push(0, 0, 1, 0, 1, 1, 0, 1); idx.push(o, o + 1, o + 2, o, o + 2, o + 3) }
    const g = this.g, b = this.buf = new InstancedInterleavedBuffer(this.out, STRIDE, 1); b.setUsage(DynamicDrawUsage); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setIndex(idx); g.setAttribute('iA', new InterleavedBufferAttribute(b, 4, 0)); g.setAttribute('iB', new InterleavedBufferAttribute(b, 4, 4)); g.instanceCount = 0
    const m = this.mesh = new Mesh(g, mat); m.name = 'grass'; m.renderOrder = 394; m.frustumCulled = false; m.matrixAutoUpdate = false; m.receiveShadow = true; m.visible = false
    const o = Array.from({ length: SPAN * SPAN }, (_, i) => i), d = (i: number) => Math.hypot(i % SPAN - SPAN / 2 + 0.5, Math.floor(i / SPAN) - SPAN / 2 + 0.5); o.sort((a, c) => d(a) - d(c)); this.order = new Uint16Array(o)
  }
  private lush(x: number, z: number) { let g: Green | null = null; for (const q of this.green) if (x >= q.x0 && x < q.x1 && z >= q.z0 && z < q.z1) g = q; if (!g) return 0.6; const i = Math.min(GREEN.nx - 1, (x - g.x0) / GREEN.step | 0), j = Math.min(GREEN.nz - 1, (z - g.z0) / GREEN.step | 0); return Math.max(0, Math.min(1, (g.g[j * GREEN.nx + i] / 255 - 0.2) / 0.38)) }
  /** Trial `?veg=patch`: weeds of open ground close up in patches of 3 to 5 m, one kind to a patch and tallest in its middle, with bare ground between, and stand along the foot of walls. */ patch = false
  /** Does a wall or a pier stand on the ground within r of here? */
  private wall(S: Ctx['solids'] | undefined, x: number, y: number, z: number, r: number) {
    if (!S) return false; const q = S.query(x, z, r), D = S.data
    for (let k = 0; k < q.n; k++) { const o = q.idx[k] * 10; if (D[o + 6] > y + 0.4 || D[o + 7] < y + 0.7) continue; const ax = D[o + 1], az = D[o + 2], bx = D[o + 3] - ax, bz = D[o + 4] - az, l = bx * bx + bz * bz, w = D[o + 5]; if (D[o] === 1 && w < 0.3 /* posts and trunks */) continue
      const t = l ? Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / l)) : 0, d = Math.hypot(x - ax - bx * t, z - az - bz * t) - w; if (d > 0.02 && d < r) return true }
    return false
  }
  private rings: (Ring & { x0: number; z0: number; x1: number; z1: number })[] = []
  bar(r: Ring[]) { this.rings = r.map(q => { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < q.p.length; i += 2) { x0 = Math.min(x0, q.p[i]); x1 = Math.max(x1, q.p[i]); z0 = Math.min(z0, q.p[i + 1]); z1 = Math.max(z1, q.p[i + 1]) } return { ...q, x0, z0, x1, z1 } }) }
  /** Does another surface begin here that is not a carriageway? */
  private soft(G: Ctx['ground'], own: number, x: number, z: number) { const s = G.surfaceAt(x, z); return s !== own && s > 4 && s !== 13 && s < 19 }
  /** Fills cell (ci, cj) of the world; tufts seen from furthest come first, so a distance is a prefix of the list. */
  private fill(slot: number, ci: number, cj: number, ctx: Ctx) {
    const G = ctx.ground, T = this.tmp, K = this.key; const lush = this.lush((ci + 0.5) * CELL, (cj + 0.5) * CELL), thick = 0.3 + 0.9 * lush; let n = 0, top = -1e9; const X = ci * CELL, Z = cj * CELL, near = this.rings.filter(r => X + CELL > r.x0 && X < r.x1 && Z + CELL > r.z0 && Z < r.z1)
    // Groups first: a centre, up to eight tufts round it that grow smaller outwards, one kind to a group.
    for (let c = 0; c < PER >> 3; c++) {
      const s = ci * 5051 + c * 47, gx = (ci + h2(s, cj * 5 + 1)) * CELL, gz = (cj + h2(s + 5, cj * 5 + 2)) * CELL, own = G.surfaceAt(gx, gz), m = this.mix[own]; if (!m?.wild || this.paved?.(gx, gz)) continue
      const rich = val(gx * 0.19 + 7, gz * 0.19) * 0.65 + val(gx * 0.8, gz * 0.8 + 50) * 0.35, rim = this.soft(G, own, gx + 0.7, gz) || this.soft(G, own, gx - 0.7, gz) || this.soft(G, own, gx, gz + 0.7) || this.soft(G, own, gx, gz - 0.7), trod = Math.abs(val(gx * 0.085 + 31, gz * 0.085) - 0.5) < 0.05 && !rim
      const mid = this.patch ? Math.max(0, Math.min(1, (val(gx * 0.27 + 7, gz * 0.27) * 0.72 + val(gx * 0.08 + 60, gz * 0.08) * 0.28 - (0.67 - 0.13 * thick)) * 7)) : 0, foot = this.patch && this.wall(ctx.solids, gx, G.base(gx, gz) + this.raise[own], gz, 0.55)
      const p = this.patch ? (foot ? 0.8 : trod ? 0.02 : rim ? Math.max(0.3, mid) : 0.025 + mid) * Math.min(1, m.wild / 5 * this.dens) : trod ? 0.04 : m.wild / 9 * this.dens * thick * Math.max(0, Math.min(1, (rich - 0.28) * 2.6)) * 1.5 + (rim ? 0.4 : 0); if (h2(s + 9, cj) > p) continue
      const size = mid ? Math.min(1, 0.35 + 0.5 * mid + 0.3 * h2(s + 11, cj)) : h2(s + 11, cj) ** 1.8, same = mid ? val(gx * 0.11 + 200, gz * 0.11) : 0, creep = mid ? same < 0.38 : h2(s + 13, cj) < 0.3, many = creep ? 5 + Math.floor(size * 4) : 1 + Math.floor(size * 7.4), /* creeping weeds: a mat of many low tufts */ dry = lush < (mid ? 0.2 + 0.3 * same : h2(s + 15, cj) * 0.75), l = creep ? 0 : dry ? 2 : (mid ? same < 0.63 : h2(s + 17, cj) < 0.75) ? 1 : 3, tall = (m.h[0] + (m.h[1] - m.h[0]) * h2(s + 19, cj) ** 1.3) * (0.55 + 0.75 * size)
      for (let k = 0; k < many && n < PER; k++) {
        const q = s * 13 + k * 101, a = h2(q, cj) * 6.283, r = k ? (0.1 + 0.55 * size) * Math.sqrt(h2(q + 3, cj)) * (creep ? 1.3 : 1) : 0, x = gx + Math.cos(a) * r, z = gz + Math.sin(a) * r, sf = G.surfaceAt(x, z); if (!this.mix[sf]?.wild || this.paved?.(x, z) || near.length && near.some(w => (w.paved || m.s[0] < 0.6) && inside(w.p, x, z))) continue
        const H = creep ? 0.05 + 0.08 * h2(q + 7, cj) : Math.max(0.05, tall * (k ? 1 - r * 0.75 : 1) * (0.6 + 0.55 * h2(q + 7, cj))), w = creep ? 0.12 + 0.14 * h2(q + 9, cj) : H * this.aspect[l] * (0.8 + 0.5 * h2(q + 9, cj)), o = n * STRIDE, rank = h2(q + 21, cj)
        T[o] = x; T[o + 1] = G.base(x, z) + this.raise[sf] - 0.015; T[o + 2] = z; T[o + 3] = h2(q + 25, cj) * 6.283; T[o + 4] = this.layer[l] + 0.04 + 0.92 * (h2(s + 29, cj) * 0.6 + h2(q + 29, cj) * 0.4); T[o + 5] = w; T[o + 6] = H / w; T[o + 7] = this.reach * (0.3 + 0.7 * rank * rank) * Math.min(1, 0.45 + H * 1.8); K[n] = T[o + 7]; top = Math.max(top, T[o + 1]); n++
      }
    }
    for (let k = 0; k < PER && n < PER; k++) {
      const s = ci * 7919 + k * 31, x = (ci + h2(s, cj * 3 + 1)) * CELL, z = (cj + h2(s + 5, cj * 3 + 2)) * CELL, sf = G.surfaceAt(x, z), m = this.mix[sf]; if (!m || m.wild || this.paved?.(x, z)) continue
      if (near.length && near.some(r => (r.paved || m.s[0] < 0.6) && inside(r.p, x, z))) continue
      if (m.edge && !(this.soft(G, sf, x + 0.3, z) || this.soft(G, sf, x - 0.3, z) || this.soft(G, sf, x, z + 0.3) || this.soft(G, sf, x, z - 0.3))) continue
      const u = h2(s + 9, cj), clump = val(x * 0.33, z * 0.33) * 0.65 + val(x * 1.3 + 40, z * 1.3) * 0.35; if (u * PER / CELL / CELL > m.d * this.dens * 1.5 * thick || clump < m.c * 0.62) continue
      let q = h2(s + 13, cj), l = 0; const wide = val(x * 0.12 + 90, z * 0.12); q = Math.min(0.999, q * 0.6 + wide * 0.4); const turf = q <= m.s[0], dry = m.c >= 0.5 && lush < h2(s + 15, cj) * 0.6; if (dry) q = m.s[0] + m.s[1] + 0.01; /* straw where it is not green */ for (; l < 3; l++) { q -= m.s[l]; if (q <= 0) break }
      const H = (m.h[0] + (m.h[1] - m.h[0]) * h2(s + 17, cj) ** 1.4 * (0.5 + clump)) * (turf ? 0.6 : l === 3 ? 0.55 : 1), W = H * this.aspect[l], w = l === 0 ? Math.max(0.32, W) : W, o = n * STRIDE, rank = h2(s + 21, cj)
      T[o] = x; T[o + 1] = G.base(x, z) + this.raise[sf] - 0.012; T[o + 2] = z; T[o + 3] = h2(s + 25, cj) * 6.283; T[o + 4] = this.layer[l] + 0.04 + 0.92 * h2(s + 29, cj); T[o + 5] = w; T[o + 6] = H / w; T[o + 7] = this.reach * (0.22 + 0.78 * rank * rank) * Math.min(1, 0.5 + H * 1.6); K[n] = T[o + 7]; top = Math.max(top, T[o + 1]); n++
    }
    const D = this.data, base = slot * PER * STRIDE; for (let k = 0; k < n; k++) { let b = 0; for (let i = 1; i < n; i++) if (K[i] > K[b]) b = i; for (let c = 0; c < STRIDE; c++) D[base + k * STRIDE + c] = T[b * STRIDE + c]; K[b] = -1 }
    this.count[slot] = n; this.at[slot * 2] = ci; this.at[slot * 2 + 1] = cj; this.tall[slot] = top
  }
  /** Refreshes at most `budget` cells, nearest first; true if any changed. */
  follow(x: number, z: number, ctx: Ctx, budget: number) {
    const i0 = Math.floor(x / CELL - SPAN / 2 + 0.5), j0 = Math.floor(z / CELL - SPAN / 2 + 0.5); let done = 0
    for (let k = 0; k < this.order.length && done < budget; k++) { const o = this.order[k], ci = i0 + o % SPAN, cj = j0 + (o / SPAN | 0), s = ((cj % SPAN + SPAN) % SPAN) * SPAN + (ci % SPAN + SPAN) % SPAN; if (this.at[s * 2] !== ci || this.at[s * 2 + 1] !== cj) { this.fill(s, ci, cj, ctx); done++ } }
    return done > 0
  }
  /** Forgets cells of a tile whose surface just arrived. */
  forget(x0: number, z0: number, x1: number, z1: number) { for (let s = 0; s < SPAN * SPAN; s++) { const x = this.at[s * 2] * CELL, z = this.at[s * 2 + 1] * CELL; if (x + CELL > x0 && x < x1 && z + CELL > z0 && z < z1) this.at[s * 2] = 1e8 } }
  /** Copies what can be seen, nearest cells first. p: left and right plane of the view on the map, [nx, nz, d] each. */
  pack(ex: number, ey: number, ez: number, p: Float32Array) {
    const i0 = Math.floor(ex / CELL - SPAN / 2 + 0.5), j0 = Math.floor(ez / CELL - SPAN / 2 + 0.5), D = this.data, O = this.out; let n = 0
    for (let k = 0; k < this.order.length; k++) {
      const o = this.order[k], ci = i0 + o % SPAN, cj = j0 + (o / SPAN | 0), s = ((cj % SPAN + SPAN) % SPAN) * SPAN + (ci % SPAN + SPAN) % SPAN, c = this.count[s]; if (!c || this.at[s * 2] !== ci || this.at[s * 2 + 1] !== cj) continue
      const x = (ci + 0.5) * CELL, z = (cj + 0.5) * CELL, R = 3.3; if (p[0] * x + p[1] * z + p[2] < -R || p[3] * x + p[4] * z + p[5] < -R) continue
      const dy = ey - this.tall[s], d = Math.max(0, Math.sqrt((x - ex) ** 2 + (z - ez) ** 2 + dy * dy) - 2.9); let q = s * PER * STRIDE
      for (let t = 0; t < c && n < this.max; t++, q += STRIDE) { if (D[q + 7] < d) break; const w = n * STRIDE; O[w] = D[q]; O[w + 1] = D[q + 1]; O[w + 2] = D[q + 2]; O[w + 3] = D[q + 3]; O[w + 4] = D[q + 4]; O[w + 5] = D[q + 5]; O[w + 6] = D[q + 6]; O[w + 7] = D[q + 7]; n++ }
    }
    this.n = n; this.g.instanceCount = n; this.mesh.visible = n > 0; if (n) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, n * STRIDE); this.buf.needsUpdate = true }
  }
}
