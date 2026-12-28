// Turns the road graph into something vehicles can drive on. Pure: no three.js, runs in node tests.
//
//  link       one direction of a road between two junctions, trimmed back to the stop lines, evenly resampled
//  connector  a smooth curve through a junction from one link to another, made when the junction is first needed
//  junction   one graph node, or several close ones (a dual carriageway crossing is four nodes) treated as a whole
//
// Links and connectors share one segment table and one point table. Lateral position d is metres to the RIGHT of the segment's
// line in the direction of travel. Traffic keeps left, so on a two-way road the usable range is negative.
import { NODE, type RoadGraph } from '../core/roads.ts'
import { shutEdges } from './shut.ts'
import { hypot2 } from '../core/hypot.ts'

export const RANK: Record<string, number> = { service: 1, residential: 2, link: 3, tertiary: 3, secondary: 4, primary: 5, trunk: 6 }
export const TURN = { STRAIGHT: 0, LEFT: 1, RIGHT: 2, UTURN: 3 } as const
export const CONF = { NONE: 0, CROSS: 1, MERGE: 2 } as const
/** Floats per ordered pair of connectors: type, first and last conflict distance on the first one, sine and cosine of the angle. */
export const CF = 5
const LINK_MIN = 3.0, STUB = 4, CLUSTER_LEN = 34, CLUSTER_DIAG = 62, TRIM_MAX = 32

interface Chain { from: number; to: number; halves: number[]; x: number[]; y: number[]; z: number[]; w: number[]; cum: number[]; len: number; two: boolean; rank: number; kmh: number; marks: { s: number; node: number }[]; t0: number; t1: number; inner: boolean; ring: boolean; twin: number; level: number }
export interface Junction { id: number; x: number; y: number; z: number; r: number; nodes: number[]; ins: number[]; outs: number[]; con0: number; nCon: number; conf: Float32Array; built: boolean; ring: boolean; signal: boolean; /** index of the controller, or -1 */ ctl: number; inner: number[] }
export interface Pt { x: number; y: number; z: number; tx: number; tz: number; lo: number; hi: number; slope: number }

interface Profile { n: number; k: number; ds: number; d0: number; h: Float32Array; has: Uint8Array }
export class Net {
  g: RoadGraph
  // points
  px = new Float32Array(0); py = new Float32Array(0); pz = new Float32Array(0); tx = new Float32Array(0); tz = new Float32Array(0); lo = new Float32Array(0); hi = new Float32Array(0); np = 0
  // segments
  p0 = new Int32Array(0); pn = new Int32Array(0); len = new Float32Array(0); step = new Float32Array(0); con = new Uint8Array(0); rank = new Uint8Array(0); vmax = new Float32Array(0)
  /** junction a link ends in / a connector crosses; junction a link starts in; -1 none */ jn = new Int32Array(0); js = new Int32Array(0)
  /** connectors: link in, link out, turn, priority, window centre in the frame of each link, and the in-window */
  cin = new Int32Array(0); cout = new Int32Array(0); turn = new Uint8Array(0); prio = new Float32Array(0); c0 = new Float32Array(0); c1 = new Float32Array(0); w0 = new Float32Array(0); w1 = new Float32Array(0)
  /** links: first connector and how many; flag bits: 1 inside a junction (not driven), 2 leaves the world, 4 dead end, 8 roundabout, 16 two-way */
  out0 = new Int32Array(0); outN = new Uint8Array(0); flag = new Uint8Array(0); /** widest usable lateral range */ wide = new Float32Array(0); /** links: two-way but too narrow for two cars to pass */ tight = new Uint8Array(0); /** connectors: how much space the turn has, metres */ room = new Float32Array(0); ns = 0; nLinks = 0
  junctions: Junction[] = []
  /** by half edge (edge * 2 + direction): link and distance of the edge's start along it */
  linkOf: Int32Array; offOf: Float32Array
  /** stop-line signals: link -> true if it carries a signal marker */ marked: Uint8Array = new Uint8Array(0)
  private chains: Chain[] = []
  private grid = new Map<number, number[]>()
  readonly nodeJ: Int32Array

  /** `signals`: places of traffic lights that the graph does not mark, mostly at stop lines ahead of a crossing. */
  constructor(g: RoadGraph, signals: readonly (readonly [number, number])[] = []) {
    this.g = g; const nH = g.edges.length * 2; this.linkOf = new Int32Array(nH).fill(-1); this.offOf = new Float32Array(nH); this.nodeJ = new Int32Array(g.nodes.length).fill(-1)
    this.makeChains(); this.marks(signals); this.makeJunctions(); this.makeLinks()
  }

  // ---- building -----------------------------------------------------------------------------------------------------------
  private makeChains() {
    const { nodes, edges } = this.g, shut = shutEdges(this.g), ok = edges.map(e => e.cls !== 'foot' && e.w >= 2.4 && e.pts.length > 1 && e.len > 0.5 && !shut.has(e.id))
    const inc: number[][] = nodes.map(() => []); edges.forEach((e, i) => { if (ok[i]) { inc[e.a].push(i); if (e.b !== e.a) inc[e.b].push(i) } })
    const pass = nodes.map((n, i) => {
      const l = inc[i]; if (l.length !== 2 || n[3] & (NODE.ROUNDABOUT | NODE.WORLD_EDGE)) return false
      const a = edges[l[0]], b = edges[l[1]]; if (a.a === a.b || b.a === b.b) return false; if (a.oneway !== b.oneway) return false
      return !a.oneway || (a.b === i && b.a === i) || (b.b === i && a.a === i)
    })
    const seen = new Uint8Array(edges.length * 2), H = (e: number, node: number) => e * 2 + (edges[e].a === node ? 0 : 1)
    const walk = (h0: number) => {
      const c: Chain = { from: 0, to: 0, halves: [], x: [], y: [], z: [], w: [], cum: [], len: 0, two: !edges[h0 >> 1].oneway, rank: 0, kmh: 0, marks: [], t0: 0, t1: 0, inner: false, ring: false, twin: -1, level: 0 }
      let h = h0, at = h & 1 ? edges[h >> 1].b : edges[h >> 1].a, lw = 0; c.from = at
      for (;;) {
        const e = edges[h >> 1], n = e.pts.length, rev = h & 1; seen[h] = 1; c.halves.push(h); this.offOf[h] = c.len; lw += e.len; c.rank = Math.max(c.rank, RANK[e.cls] ?? 1); c.kmh += e.kmh * e.len; c.level += (e.layer || 0) * e.len
        for (let k = c.x.length ? 1 : 0; k < n; k++) { const p = e.pts[rev ? n - 1 - k : k], m = c.x.length; if (m) { const L = hypot2(p[0] - c.x[m - 1], p[2] - c.z[m - 1]); if (L < 0.05) continue; c.len += L } c.x.push(p[0]); c.y.push(p[1]); c.z.push(p[2]); c.w.push(e.w); c.cum.push(c.len) }
        at = rev ? e.a : e.b; if (!pass[at] || at === c.from) break; if (nodes[at][3] & NODE.SIGNAL) c.marks.push({ s: c.len, node: at })
        const nx = inc[at][0] === h >> 1 ? inc[at][1] : inc[at][0], hn = H(nx, at); if (seen[hn]) break; h = hn
      }
      c.to = at; c.kmh /= lw || 1; c.level /= lw || 1; c.ring = !!(nodes[c.from][3] & nodes[c.to][3] & NODE.ROUNDABOUT) && !c.two; if (c.x.length > 1) this.chains.push(c)
    }
    for (let i = 0; i < nodes.length; i++) if (!pass[i]) for (const e of inc[i]) { const q = edges[e]; if (q.a === i && !seen[e * 2]) walk(e * 2); if (q.b === i && !q.oneway && !seen[e * 2 + 1]) walk(e * 2 + 1) }
    for (let i = 0; i < edges.length; i++) if (ok[i]) { if (!seen[i * 2]) walk(i * 2); if (!edges[i].oneway && !seen[i * 2 + 1]) walk(i * 2 + 1) } // closed loops without a junction
    const first = new Map<number, number>(); this.chains.forEach((c, i) => first.set(c.halves[0], i)); this.chains.forEach(c => { if (c.two) c.twin = first.get(c.halves[c.halves.length - 1] ^ 1) ?? -1 })
  }
  private marks(at: readonly (readonly [number, number])[]) {
    for (const [x, z] of at) {
      let best = 5, bc: Chain | null = null, bs = 0; for (const c of this.chains) { if (c.two || c.rank === 3 && this.g.edges[c.halves[0] >> 1].cls === 'link') continue; for (let k = 0; k + 1 < c.x.length; k++) { const dx = c.x[k + 1] - c.x[k], dz = c.z[k + 1] - c.z[k], ex = x - c.x[k], ez = z - c.z[k]; if (Math.abs(ex) > 60 || Math.abs(ez) > 60) continue; const L2 = dx * dx + dz * dz || 1e-9; let t = (ex * dx + ez * dz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t; const d = hypot2(ex - dx * t, ez - dz * t); if (d < best) { best = d; bc = c; bs = c.cum[k] + Math.sqrt(L2) * t } } }
      if (bc && bs > 4 && bc.len - bs > 1) { bc.marks.push({ s: bs, node: -1 }) }
    }
  }
  private makeJunctions() {
    const { nodes } = this.g, ch = this.chains, up = new Int32Array(nodes.length); for (let i = 0; i < up.length; i++) up[i] = i
    const find = (a: number): number => { while (up[a] !== a) a = up[a] = up[up[a]]; return a }
    const deg = new Uint16Array(nodes.length); ch.forEach((c, i) => { if (c.twin < 0 || c.twin > i) { deg[c.from]++; deg[c.to]++ } })
    const box = nodes.map(n => [n[0], n[2], n[0], n[2]])
    const short = ch.map((_, i) => i).filter(i => { const c = ch[i]; return c.len < CLUSTER_LEN && !c.ring && c.from !== c.to && deg[c.from] >= 3 && deg[c.to] >= 3 && !(nodes[c.from][3] & NODE.ROUNDABOUT) && !(nodes[c.to][3] & NODE.ROUNDABOUT) }).sort((a, b) => ch[a].len - ch[b].len)
    for (const i of short) {
      const a = find(ch[i].from), b = find(ch[i].to); if (a === b) continue; const p = box[a], q = box[b], u = [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[2], q[2]), Math.max(p[3], q[3])]
      // A run of small side streets must not grow into one giant junction: long ones may join only where big roads cross.
      const d = hypot2(u[2] - u[0], u[3] - u[1]); if (d > CLUSTER_DIAG || (ch[i].rank < 3 && d > 26)) continue; up[a] = b; box[b] = u
    }
    // A junction that the second round leaves as it was has the same stop lines.
    const done = new Map<string, Float64Array>(), all = () => { for (const j of this.junctions) { const k = j.nodes.join(), l = [...j.ins, ...j.outs], n = j.ins.length, was = done.get(k); if (was) l.forEach((i, m) => { if (m < n) ch[i].t1 = was[m]; else ch[i].t0 = was[m] }); else { this.trim(j); done.set(k, Float64Array.from(l, (i, m) => m < n ? ch[i].t1 : ch[i].t0)) } } }
    this.group(find); all()
    // What is left of some links is a stub on which nobody can turn (round Mindspace above all): its two ends are one junction.
    let more = false; ch.forEach(c => {
      if (c.inner || c.len - c.t0 - c.t1 > STUB || c.len > CLUSTER_LEN || c.from === c.to || deg[c.from] < 3 || deg[c.to] < 3) return; const a = find(c.from), b = find(c.to); if (a === b) return
      const p = box[a], q = box[b], u = [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[2], q[2]), Math.max(p[3], q[3])]; if (hypot2(u[2] - u[0], u[3] - u[1]) > 30) return; up[a] = b; box[b] = u; more = true
    })
    if (more) { this.group(find); all() }
  }
  private group(find: (a: number) => number) {
    const { nodes } = this.g, ch = this.chains; this.junctions.length = 0; for (const c of ch) { c.inner = false; c.t0 = c.t1 = 0 }
    const ids = new Map<number, number>(), used = new Uint8Array(nodes.length); for (const c of ch) used[c.from] = used[c.to] = 1
    for (let i = 0; i < nodes.length; i++) if (used[i]) { const r = find(i); let k = ids.get(r); if (k === undefined) { k = this.junctions.length; ids.set(r, k); this.junctions.push({ id: k, x: 0, y: 0, z: 0, r: 0, nodes: [], ins: [], outs: [], con0: 0, nCon: 0, conf: new Float32Array(0), built: false, ring: false, signal: false, ctl: -1, inner: [] }) } const j = this.junctions[k]; j.nodes.push(i); this.nodeJ[i] = k; if (nodes[i][3] & NODE.ROUNDABOUT) j.ring = true; if (nodes[i][3] & NODE.SIGNAL) j.signal = true }
    for (const j of this.junctions) { for (const n of j.nodes) { j.x += nodes[n][0] / j.nodes.length; j.y += nodes[n][1] / j.nodes.length; j.z += nodes[n][2] / j.nodes.length } for (const n of j.nodes) j.r = Math.max(j.r, hypot2(nodes[n][0] - j.x, nodes[n][2] - j.z)); j.r += 8 }
    ch.forEach((c, i) => { const a = this.nodeJ[c.from], b = this.nodeJ[c.to]; if (a === b && c.len < CLUSTER_LEN * 1.3 && c.from !== c.to) { c.inner = true; this.junctions[a].inner.push(i); return } this.junctions[a].outs.push(i); this.junctions[b].ins.push(i) })
  }
  /** Finds how far back from the junction each road is clear of the others: there the stop line goes. */
  private trim(j: Junction) {
    const ch = this.chains, all = [...j.ins.map(i => ({ i, end: 1 })), ...j.outs.map(i => ({ i, end: 0 }))], solo = j.ins.length <= 1 && j.outs.length <= 1
    const near = { d: 0, tx: 0, tz: 0, w: 0 }
    const dist = (c: Chain, end: number, x: number, z: number, inner: boolean) => {
      near.d = 1e9; const n = c.x.length; let run = 0
      for (let k = 0; k + 1 < n; k++) { const a = end ? n - 2 - k : k, dx = c.x[a + 1] - c.x[a], dz = c.z[a + 1] - c.z[a], L2 = dx * dx + dz * dz || 1e-9; let t = ((x - c.x[a]) * dx + (z - c.z[a]) * dz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = x - c.x[a] - dx * t, ez = z - c.z[a] - dz * t, d = ex * ex + ez * ez > near.d * near.d * 1.000001 ? 1e9 : hypot2(ex, ez) /* exact only where it can count */; if (d < near.d) { const L = Math.sqrt(L2); near.d = d; near.tx = dx / L; near.tz = dz / L; near.w = c.w[a] } run += Math.sqrt(L2); if (run > 45 && !inner) break }
    }
    for (const q of all) {
      const c = ch[q.i], max = Math.min(TRIM_MAX, c.len * 0.42); let t = solo ? 0 : 1.5; const prev = new Float32Array(all.length + j.inner.length).fill(-1)
      if (!solo) for (; t < max; t += 1) {
        const s = q.end ? c.len - t : t; let k = 0; while (k < c.cum.length - 2 && c.cum[k + 1] < s) k++
        const L = c.cum[k + 1] - c.cum[k] || 1e-6, f = (s - c.cum[k]) / L, x = c.x[k] + (c.x[k + 1] - c.x[k]) * f, z = c.z[k] + (c.z[k + 1] - c.z[k]) * f, ux = (c.x[k + 1] - c.x[k]) / L, uz = (c.z[k + 1] - c.z[k]) / L, hw = c.w[k] / 2; let clear = true
        for (let m = 0; m < all.length + j.inner.length; m++) {
          const inner = m >= all.length, o = inner ? j.inner[m - all.length] : all[m].i; if (o === q.i || o === c.twin) continue
          dist(ch[o], inner ? 0 : all[m].end, x, z, inner); const cos = Math.abs(ux * near.tx + uz * near.tz), was = prev[m]; prev[m] = near.d
          const need = cos > 0.9 ? (hw + near.w / 2) * 0.92 : near.w / 2 + 0.8 + hw * cos
          if (near.d < need && !(cos > 0.9 && was >= 0 && near.d - was < 0.06)) clear = false
        }
        if (clear) break
      }
      t = Math.min(t, max); if (q.end) for (const m of c.marks) { const b = c.len - m.s; if (b > t && b < 55 && b < c.len * 0.7) t = b }
      if (q.end) c.t1 = t; else c.t0 = t
    }
  }
  private grow(points: number, segs: number) {
    const f = (a: any, n: number) => { const b = new a.constructor(n); b.set(a); return b }
    if (this.np + points > this.px.length) { const n = Math.ceil((this.np + points) * 1.5); for (const k of ['px', 'py', 'pz', 'tx', 'tz', 'lo', 'hi'] as const) this[k] = f(this[k], n) }
    if (this.ns + segs > this.p0.length) { const n = Math.ceil((this.ns + segs) * 1.5); for (const k of ['p0', 'pn', 'len', 'step', 'con', 'rank', 'vmax', 'jn', 'js', 'cin', 'cout', 'turn', 'prio', 'c0', 'c1', 'w0', 'w1', 'out0', 'outN', 'flag', 'wide', 'tight', 'room'] as const) (this as any)[k] = f(this[k], n) }
  }
  private makeLinks() {
    const ch = this.chains, nodes = this.g.nodes; let pts = 0; for (const c of ch) pts += Math.ceil(c.len / 4) + 3; this.grow(pts + 40000, ch.length + 6000); this.nLinks = ch.length; this.marked = new Uint8Array(ch.length)
    ch.forEach((c, i) => {
      const L = Math.max(0.5, c.len - c.t0 - c.t1), n = Math.max(2, Math.ceil(L / 4) + 1), st = L / (n - 1), o = this.np, two = c.two; let k = 0, wide = 0
      for (let q = 0; q < n; q++) {
        const s = c.t0 + st * q; while (k < c.cum.length - 2 && c.cum[k + 1] < s) k++; const D = c.cum[k + 1] - c.cum[k] || 1e-6, f = Math.max(0, Math.min(1, (s - c.cum[k]) / D)), p = o + q, w = c.w[k] + (c.w[k + 1] - c.w[k]) * f
        this.px[p] = c.x[k] + (c.x[k + 1] - c.x[k]) * f; this.py[p] = c.y[k] + (c.y[k + 1] - c.y[k]) * f; this.pz[p] = c.z[k] + (c.z[k + 1] - c.z[k]) * f
        this.lo[p] = -w / 2 + 0.15; this.hi[p] = two ? (w < 5.6 ? Math.min(0.9, (5.6 - w) * 0.5) : -0.05) : w / 2 - 0.15; wide = Math.max(wide, this.hi[p] - this.lo[p])
      }
      this.smooth(o, n); this.tangents(o, n); this.np += n; const e = this.ns++
      this.p0[e] = o; this.pn[e] = n; this.length(e); this.rank[e] = c.rank; this.vmax[e] = c.kmh / 3.6; this.wide[e] = wide; this.tight[e] = two && Math.min(...c.w) < 4.6 ? 1 : 0
      const a = this.nodeJ[c.from], b = this.nodeJ[c.to]; this.js[e] = a; this.jn[e] = b
      this.flag[e] = (c.inner ? 1 : 0) | (nodes[c.to][3] & NODE.WORLD_EDGE ? 2 : 0) | (nodes[c.to][3] & NODE.DEAD_END ? 4 : 0) | (c.ring ? 8 : 0) | (two ? 16 : 0)
      for (const h of c.halves) { this.linkOf[h] = i; this.offOf[h] -= c.t0 } if (c.marks.some(m => Math.abs(c.len - m.s - c.t1) < 0.5)) this.marked[i] = 1
      if (!c.inner) for (let q = o; q < o + n; q += 3) { const key = (Math.floor(this.px[q] / 32) + 2048) * 4096 + Math.floor(this.pz[q] / 32) + 2048, l = this.grid.get(key); if (l) { if (l[l.length - 1] !== e) l.push(e) } else this.grid.set(key, [e]) }
    })
  }
  /** Rounds the corners of a resampled line, leaving the ends alone. */
  private smooth(o: number, n: number) { for (let r = 0; r < 2; r++) for (const a of [this.px, this.pz]) { let prev = a[o]; for (let q = o + 1; q < o + n - 1; q++) { const v = a[q]; a[q] = v * 0.5 + (prev + a[q + 1]) * 0.25; prev = v } } }
  private tangents(o: number, n: number) { for (let q = 0; q < n; q++) { const a = o + Math.max(0, q - 1), b = o + Math.min(n - 1, q + 1), dx = this.px[b] - this.px[a], dz = this.pz[b] - this.pz[a], L = hypot2(dx, dz) || 1; this.tx[o + q] = dx / L; this.tz[o + q] = dz / L } }
  private length(e: number) { let L = 0; const o = this.p0[e], n = this.pn[e]; for (let q = o + 1; q < o + n; q++) L += hypot2(this.px[q] - this.px[q - 1], this.pz[q] - this.pz[q - 1]); this.len[e] = Math.max(L, 0.1); this.step[e] = this.len[e] / (n - 1) }

  // ---- junctions, on demand -------------------------------------------------------------------------------------------------
  /** Makes the connectors and the conflict table of a junction. Cheap enough to do as the player comes near. */
  build(id: number) {
    const j = this.junctions[id]; if (!j || j.built) return j; j.built = true; j.con0 = this.ns
    const outAt = new Map<number, number[]>(); for (const o of j.outs) { const n = this.chains[o].from; outAt.set(n, [...(outAt.get(n) ?? []), o]) }
    const next = new Map<number, number[]>(); for (const i of j.inner) { const c = this.chains[i]; next.set(c.from, [...(next.get(c.from) ?? []), c.to]) }
    const todo: [number, number[]][] = [], sides = new Map<number, number>()
    for (const i of j.ins) {
      const c = this.chains[i], seen = new Set([c.to]), q = [c.to], outs: number[] = []; while (q.length) { const n = q.shift()!; outs.push(...(outAt.get(n) ?? [])); for (const m of next.get(n) ?? []) if (!seen.has(m)) { seen.add(m); q.push(m) } }
      const ok = outs.filter(o => o !== c.twin && this.len[o] >= Math.min(LINK_MIN, this.chains[o].len * 0.1)), list = ok.length ? ok : j.nodes.length === 1 && !(this.flag[i] & 6) ? outs : []
      todo.push([i, list]); for (const o of list) sides.set(o, (sides.get(o) ?? 0) | 1 << this.turnOf(i, o))
    }
    // One stream from the left and one from the right into the same road, nothing straight on: half the road for each.
    const both = 1 << TURN.LEFT | 1 << TURN.RIGHT
    for (const [i, list] of todo) { this.out0[i] = this.ns; for (const o of list) this.connect(j, i, o, list.length === 1, (sides.get(o)! & (both | 1 << TURN.STRAIGHT)) === both); this.outN[i] = this.ns - this.out0[i] }
    j.nCon = this.ns - j.con0; this.conflicts(j); return j
  }
  private turnOf(i: number, o: number) { const a = this.p0[i] + this.pn[i] - 1, b = this.p0[o], g = Math.atan2(this.tx[a] * this.tz[b] - this.tz[a] * this.tx[b], this.tx[a] * this.tx[b] + this.tz[a] * this.tz[b]), A = Math.abs(g); return A < 0.6 ? TURN.STRAIGHT : A > 2.5 ? TURN.UTURN : g < 0 ? TURN.LEFT : TURN.RIGHT }
  private connect(j: Junction, i: number, o: number, only: boolean, halves: boolean) {
    const n = 40; this.grow(n * 2, 1); const e = this.ns, a = this.p0[i] + this.pn[i] - 1, b = this.p0[o]
    const t0x = this.tx[a], t0z = this.tz[a], t1x = this.tx[b], t1z = this.tz[b], cr = t0x * t1z - t0z * t1x, dt = t0x * t1x + t0z * t1z, ang = Math.atan2(cr, dt) // positive = to the right (z points south)
    const A = Math.abs(ang), turn = A < 0.6 ? TURN.STRAIGHT : A > 2.5 ? TURN.UTURN : ang < 0 ? TURN.LEFT : TURN.RIGHT
    const la = this.lo[a], ha = this.hi[a], wa = ha - la, lb = this.lo[b], hb = this.hi[b], wb = hb - lb
    let a0 = la, a1 = ha, b0 = lb, b1 = hb
    if (turn === TURN.LEFT) { if (wa > 4.2) a1 = la + Math.max(3.3, wa * 0.45); if (wb > 4.2) b1 = lb + Math.max(3.5, wb * 0.6) }
    else if (turn === TURN.RIGHT) { if (wa > 4.2) a0 = ha - Math.max(3.3, wa * 0.5); if (wb > 4.2) b0 = hb - Math.max(3.5, wb * 0.6) }
    else if (turn === TURN.UTURN) { if (wa > 4.2) a0 = ha - 3.4; if (wb > 4.2) b0 = hb - Math.max(3.4, wb * 0.6) }
    // The only way on takes everybody, so it starts as wide as the road; the far end stays narrow, others merge there.
    if (only && turn !== TURN.UTURN) { a0 = la; a1 = ha }
    if (halves && wb > 5.4) { if (turn === TURN.LEFT) b1 = lb + wb / 2; else if (turn === TURN.RIGHT) b0 = hb - wb / 2 }
    const m0 = (a0 + a1) / 2, m1 = (b0 + b1) / 2, x0 = this.px[a] - t0z * m0, z0 = this.pz[a] + t0x * m0, x1 = this.px[b] - t1z * m1, z1 = this.pz[b] + t1x * m1, D = hypot2(x1 - x0, z1 - z0) || 0.1
    // Handles reach towards where the two directions meet; if they do not, use the circle rule.
    let h0 = D * (A < 0.05 ? 0.333 : 0.667 * Math.tan(A / 4) / Math.sin(Math.min(A, 3.1) / 2)), h1 = h0
    if (Math.abs(cr) > 0.25) { const ex = x1 - x0, ez = z1 - z0, u = (ex * t1z - ez * t1x) / cr, v = (ex * t0z - ez * t0x) / cr; if (u > 0.5 && v < -0.5 && u < D * 1.4 && -v < D * 1.4) { h0 = u * 0.62; h1 = -v * 0.62 } }
    const m = Math.max(4, Math.min(n, Math.ceil(D * (1 + A * 0.2) / 1.6) + 1)), p = this.np, y0 = this.py[a], y1 = this.py[b], P = [0, 0]
    // A U-turn runs straight until both ends are abreast, then a half circle: a single curve would fold into a cusp.
    const along = (x1 - x0) * t0x + (z1 - z0) * t0z, side = Math.abs((x1 - x0) * t0z - (z1 - z0) * t0x), fwd = turn === TURN.UTURN ? Math.max(0, along) : 0, back = turn === TURN.UTURN ? Math.max(0, -along) : 0
    const X0 = x0 + t0x * fwd, Z0 = z0 + t0z * fwd, X1 = x1 - t1x * back, Z1 = z1 - t1z * back; if (turn === TURN.UTURN) h0 = h1 = Math.max(3, side * 0.667)
    const arc = Math.max(1, side * 1.57), tot = fwd + back + arc, f0 = turn === TURN.UTURN ? fwd / tot : 0, f1 = turn === TURN.UTURN ? 1 - back / tot : 1
    const bez = (q: number) => {
      if (q < f0) { const g = q / f0; P[0] = x0 + (X0 - x0) * g; P[1] = z0 + (Z0 - z0) * g; return } if (q > f1) { const g = (q - f1) / (1 - f1); P[0] = X1 + (x1 - X1) * g; P[1] = Z1 + (z1 - Z1) * g; return }
      const t = (q - f0) / (f1 - f0 || 1), u = 1 - t, c0 = u * u * u, c1 = 3 * u * u * t, c2 = 3 * u * t * t, c3 = t * t * t; P[0] = c0 * X0 + c1 * (X0 + t0x * h0) + c2 * (X1 - t1x * h1) + c3 * X1; P[1] = c0 * Z0 + c1 * (Z0 + t0z * h0) + c2 * (Z1 - t1z * h1) + c3 * Z1
    }
    // Even spacing along the curve: walk a fine table.
    const F = 64, cum = new Float32Array(F + 1); bez(0); let lx = P[0], lz = P[1]; for (let k = 1; k <= F; k++) { bez(k / F); cum[k] = cum[k - 1] + hypot2(P[0] - lx, P[1] - lz); lx = P[0]; lz = P[1] }
    let k = 0; for (let q = 0; q < m; q++) {
      const s = cum[F] * q / (m - 1); while (k < F - 1 && cum[k + 1] < s) k++; const f = (s - cum[k]) / (cum[k + 1] - cum[k] || 1e-6), t = q === m - 1 ? 1 : (k + f) / F; bez(t); const g = q / (m - 1), hw = (a1 - a0) / 2 * (1 - g) + (b1 - b0) / 2 * g, r = p + q
      this.px[r] = P[0]; this.pz[r] = P[1]; this.py[r] = y0 + (y1 - y0) * g * g * (3 - 2 * g); this.lo[r] = -hw; this.hi[r] = hw
    }
    this.tangents(p, m); this.tx[p] = t0x; this.tz[p] = t0z; this.tx[p + m - 1] = t1x; this.tz[p + m - 1] = t1z; this.np += m; this.ns++
    this.p0[e] = p; this.pn[e] = m; this.length(e); this.con[e] = 1; this.rank[e] = Math.min(this.rank[i], this.rank[o]); this.vmax[e] = Math.min(this.vmax[i], this.vmax[o]) * (turn === TURN.STRAIGHT ? 1 : 0.8); this.jn[e] = this.js[e] = j.id
    this.cin[e] = i; this.cout[e] = o; this.turn[e] = turn; this.c0[e] = m0; this.c1[e] = m1; this.w0[e] = a0; this.w1[e] = a1; this.wide[e] = Math.min(a1 - a0, b1 - b0); this.room[e] = turn === TURN.UTURN ? side : turn === TURN.STRAIGHT ? 99 : D
    this.prio[e] = this.rank[i] + (this.flag[i] & 8 ? 10 : 0) + (turn === TURN.STRAIGHT ? 0.5 : turn === TURN.LEFT ? 0 : turn === TURN.RIGHT ? -0.6 : -1.2)
  }
  private conflicts(j: Junction) {
    const n = j.nCon, T = j.conf = new Float32Array(n * n * CF), X = this.px, Z = this.pz
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
      const A = j.con0 + a, B = j.con0 + b; if (this.cin[A] === this.cin[B]) continue; const pa = this.p0[A], na = this.pn[A], pb = this.p0[B], nb = this.pn[B], same = this.cout[A] === this.cout[B]
      let type: number = CONF.NONE, sa0 = 1e9, sa1 = -1, sb0 = 1e9, sb1 = -1, S = 0, C = 0
      // Paths that cross.
      for (let p = 0; p + 1 < na; p++) { const ax = X[pa + p], az = Z[pa + p], ux = X[pa + p + 1] - ax, uz = Z[pa + p + 1] - az
        for (let q = 0; q + 1 < nb; q++) { const bx = X[pb + q], bz = Z[pb + q], vx = X[pb + q + 1] - bx, vz = Z[pb + q + 1] - bz, den = ux * vz - uz * vx; if (Math.abs(den) < 1e-6) continue; const wx = bx - ax, wz = bz - az, t = (wx * vz - wz * vx) / den, u = (wx * uz - wz * ux) / den; if (t < 0 || t > 1 || u < 0 || u > 1) continue
          const sa = (p + t) * this.step[A], sb = (q + u) * this.step[B]; if (sa < sa0) { sa0 = sa; const l = hypot2(ux, uz) * hypot2(vx, vz) || 1; S = den / l; C = (ux * vx + uz * vz) / l } sa1 = Math.max(sa1, sa); sb0 = Math.min(sb0, sb); sb1 = Math.max(sb1, sb); type = CONF.CROSS } }
      // Paths that end in the same road, or run close beside one another without crossing.
      if (type === CONF.NONE || same) {
        let ma = -1, mb = -1, best = 1e9, ba = 0, bb = 0; const lim = same ? 2.4 : 2.0
        for (let p = 0; p < na && ma < 0; p++) for (let q = 0; q < nb; q++) { const d = hypot2(X[pa + p] - X[pb + q], Z[pa + p] - Z[pb + q]); if (d < best) { best = d; ba = p; bb = q } if (same && d < lim) { ma = p; mb = q; break } }
        if (same) { if (ma < 0) { ma = na - 1; mb = nb - 1 } const a0 = ma * this.step[A], b0 = mb * this.step[B]; if (type === CONF.NONE || a0 < sa0) { sa0 = a0; sb0 = b0 } sa1 = this.len[A]; sb1 = this.len[B]; type = CONF.MERGE; C = 1
          const q = Math.max(0, Math.round((sb0 - 9) / this.step[B])), p = Math.max(0, Math.round((sa0 - 9) / this.step[A])), dx = X[pb + q] - X[pa + p], dz = Z[pb + q] - Z[pa + p], g = pa + na - 1; S = dx * -this.tz[g] + dz * this.tx[g] >= 0 ? 1 : -1 }
        else if (best < lim && type === CONF.NONE) { type = CONF.CROSS; sa0 = sa1 = ba * this.step[A]; sb0 = sb1 = bb * this.step[B]; const ax = this.tx[pa + ba], az = this.tz[pa + ba], bx = this.tx[pb + bb], bz = this.tz[pb + bb]; S = ax * bz - az * bx; C = ax * bx + az * bz }
      }
      if (same && Math.abs(this.prio[A] - this.prio[B]) < 0.7 && Math.min(this.rank[this.cin[A]], this.rank[this.cin[B]]) >= 3 && this.tx[pa] * this.tx[pb] + this.tz[pa] * this.tz[pb] > 0.94) continue // two streams side by side into one road: they zip together like lanes, nobody stops at a line
      if (type === CONF.NONE) continue; if (Math.abs(S) < 0.35) S = S < 0 ? -0.35 : 0.35
      let o = (a * n + b) * CF; T[o] = type; T[o + 1] = sa0; T[o + 2] = sa1; T[o + 3] = S; T[o + 4] = C; o = (b * n + a) * CF; T[o] = type; T[o + 1] = sb0; T[o + 2] = sb1; T[o + 3] = -S; T[o + 4] = C
    }
  }

  // ---- reading ----------------------------------------------------------------------------------------------------------------
  /** Point on a segment at distance s (clamped), moved d to the right. */
  at(e: number, s: number, d: number, out: Pt) { this.q[0] = s; this.q[1] = d; this.take(e, out); if (this.surface) { this.level(e); out.y = this.q[2] } return out }
  /** The two floats travel in an array: as arguments of a function too long to be inlined they would go on the heap, thousands of times a frame. */
  readonly q = new Float64Array(3)
  /**
   * Height of the real surface at x, z for somebody on a road of height y. Roads that meet are blended in the ground, so the centre line of a road can be half
   * a metre off beside it. Each segment gets a cross profile: a row per metre, a column per metre, asked from the surface the first time somebody is there.
   */
  surface: ((x: number, z: number, y: number) => number) | null = null
  private prof: (Profile | undefined)[] = []
  setSurface(f: ((x: number, z: number, y: number) => number) | null) { this.surface = f; this.prof = []; this.pit.clear() }
  /** Height under a wheel at s = q[0], d = q[1] of segment e; the answer goes to q[2]. */
  level(e: number) {
    let P = this.prof[e]; if (P === undefined) P = this.profile(e); const q = this.q, h = P.h, K = P.k; let u = q[0] / P.ds, v = q[1] - P.d0
    u = u < 0 ? 0 : u > P.n - 1.0001 ? P.n - 1.0001 : u; v = v < 0 ? 0 : v > K - 1.0001 ? K - 1.0001 : v; const i = u | 0, j = v | 0, a = i * K + j, f = u - i, g = v - j
    if (P.has[i] === 0) this.row(e, P, i); if (P.has[i + 1] === 0) this.row(e, P, i + 1); q[2] = (h[a] * (1 - g) + h[a + 1] * g) * (1 - f) + (h[a + K] * (1 - g) + h[a + K + 1] * g) * f
  }
  /** How far a turn leaves the ground, metres. A few wide U-turns, and here and there a way straight on, would cross an underpass where there is no road. */
  rough(c: number) {
    let r = this.pit.get(c); if (r !== undefined) return r; r = 0; const p = this.pr, q = this.q; for (let s = 0; s <= this.len[c]; s += 1.5) { q[0] = s; q[1] = 0; this.take(c, p); r = Math.max(r, Math.abs(this.surface!(p.x, p.z, p.y) - p.y)) } this.pit.set(c, r); return r
  }
  private pit = new Map<number, number>()
  private profile(e: number) {
    let lo = 1e9, hi = -1e9; for (let p = this.p0[e], n = p + this.pn[e]; p < n; p++) { lo = Math.min(lo, this.lo[p]); hi = Math.max(hi, this.hi[p]) } const n = Math.max(2, Math.ceil(this.len[e]) + 1), k = Math.max(2, Math.ceil(hi - lo + 1) + 1)
    return this.prof[e] = { n, k, ds: Math.max(0.01, this.len[e] / (n - 1)), d0: (lo + hi) / 2 - (k - 1) / 2, h: new Float32Array(n * k), has: new Uint8Array(n) }
  }
  private pr: Pt = { x: 0, y: 0, z: 0, tx: 0, tz: 0, lo: 0, hi: 0, slope: 0 }
  private row(e: number, P: Profile, i: number) {
    const q = this.q, s = q[0], d = q[1], c = this.pr, K = P.k, o = i * K; P.has[i] = 1; q[0] = i * P.ds; q[1] = 0; this.take(e, c); q[0] = s; q[1] = d; const m = Math.max(0, Math.min(K - 1, Math.round(-P.d0)))
    // From the middle outwards: beside a flyover or above a wall there is no road, there the last good height goes on.
    for (const w of [1, -1]) { let last = c.y; for (let j = w > 0 ? m : m - 1; j >= 0 && j < K; j += w) { const v = P.d0 + j, y = this.surface!(c.x - c.tz * v, c.z + c.tx * v, last); if (Math.abs(y - last) < (j === m ? 0.9 : 0.4)) last = y; else if (j === m - 1) last = P.h[o + m]; P.h[o + j] = last } }
  }
  private take(e: number, out: Pt) {
    const s = this.q[0], d = this.q[1], n = this.pn[e], o = this.p0[e], u = s / this.step[e]; let k = u | 0; if (k < 0) k = 0; else if (k > n - 2) k = n - 2; let f = u - k; if (f < 0) f = 0; else if (f > 1) f = 1
    const a = o + k, b = a + 1, g = 1 - f; let tx = this.tx[a] * g + this.tx[b] * f, tz = this.tz[a] * g + this.tz[b] * f; const l = 1 / (Math.sqrt(tx * tx + tz * tz) || 1); tx *= l; tz *= l
    out.x = this.px[a] * g + this.px[b] * f - tz * d; out.z = this.pz[a] * g + this.pz[b] * f + tx * d; out.y = this.py[a] * g + this.py[b] * f; out.tx = tx; out.tz = tz; out.lo = this.lo[a] * g + this.lo[b] * f; out.hi = this.hi[a] * g + this.hi[b] * f; out.slope = (this.py[b] - this.py[a]) / this.step[e]; return out
  }
  /** Every link with a sample within r of a point, into `out`; returns how many. */
  linksNear(x: number, z: number, r: number, out: number[], stamp: Int32Array, tick: number) {
    out.length = 0; const a0 = Math.floor((x - r) / 32), a1 = Math.floor((x + r) / 32), b0 = Math.floor((z - r) / 32), b1 = Math.floor((z + r) / 32)
    for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) { const l = this.grid.get((a + 2048) * 4096 + b + 2048); if (l) for (let k = 0; k < l.length; k++) if (stamp[l[k]] !== tick) { stamp[l[k]] = tick; out.push(l[k]) } }
    return out.length
  }
  /** Link and distance for a place on an edge travelled in direction dir (0 a->b, 1 b->a). */
  onLink(edge: number, dir: number, s: number) { const h = edge * 2 + dir, l = this.linkOf[h]; return l < 0 ? null : { link: l, s: this.offOf[h] + (dir ? this.g.edges[edge].len - s : s) } }
  chainInfo(i: number) { const c = this.chains[i]; return { halves: c.halves, from: c.from, to: c.to, len: c.len, t0: c.t0, t1: c.t1, marks: c.marks } }
}
/** What a wheel on a road of height y stands on at x, z: the deck, or the bare ground. Kerbs and medians do not count, a road profile must not be smeared up them. */
export const roadSurface = (G: { at(x: number, z: number, y: number): { y: number; deck: number }; base(x: number, z: number): number }) => (x: number, z: number, y: number) => { const r = G.at(x, z, y); return r.deck === -1 ? G.base(x, z) : r.y }
