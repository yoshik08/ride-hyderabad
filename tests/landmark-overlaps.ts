// Which faces of a landmark lie in one plane (within 0.8 mm) with different looks, so that they flicker, and can be seen (ray test)? Written by the reviewer of 25 December.
//   node tools/heavy.mjs cpu -- node tests/landmark-overlaps.ts <id> ...      a few seconds a place; prints the place, the area and the two source lines. Not a gate: read what it prints.
// usage: node audit.ts id...
import { fileURLToPath } from 'node:url'
import { existsSync, readdirSync } from 'node:fs'
const R = fileURLToPath(new URL('..', import.meta.url))
const { loadWorld, where } = await import(R + 'tests/ride-world.ts')
const { Mesher } = await import(R + 'src/core/mesh.ts')

const LOG: any[] = []; let depth = 0
for (const k of Object.getOwnPropertyNames(Mesher.prototype)) { const d = Object.getOwnPropertyDescriptor(Mesher.prototype, k)!; if (k === 'constructor' || typeof d.value !== 'function' || k === 'out') continue; const f = d.value; (Mesher.prototype as any)[k] = function (...a: any[]) { if (depth) return f.apply(this, a); const n0 = this.b.map((b: any) => b.ni); depth++; try { return f.apply(this, a) } finally { depth--; let st = ''; for (let b = 0; b < this.b.length; b++) if (this.b[b].ni > (n0[b] ?? 0)) { st ||= (new Error().stack ?? '').split('\n').filter(l => /src\/(landmarks|build|core)/.test(l) && !/core\/mesh/.test(l)).slice(0, 3).map(l => l.replace(/.*src\/landmarks\//, '').replace(/\)$/, '')).join(' < '); LOG.push([this, b, n0[b] ?? 0, this.b[b].ni, k + ' ' + st]) } } } }
const who = (m: any, b: number, t: number) => LOG.find(r => r[0] === m && r[1] === b && t >= r[2] && t < r[3])?.[4] ?? '?'

const { Solids } = await import(R + 'src/core/solids.ts')
const dir = R + 'src/landmarks/'
const ids = process.argv.slice(2).length ? process.argv.slice(2) : readdirSync(dir).filter(id => !id.startsWith('zz') && existsSync(`${dir}${id}/index.ts`))
const rng = (s: number) => { let a = s || 1; const n = () => (a = Math.imul(a, 48271) >>> 0) / 4294967296; return { next: n, range: (x: number, y: number) => x + (y - x) * n(), int: (k: number) => Math.floor(n() * k), pick: (l: any[]) => l[Math.floor(n() * l.length)], chance: (p: number) => n() < p, weighted: () => 0 } }
const { ground, roads, solids } = await loadWorld({ solids: false }), ctx: any = { ground, roads, solids, env: { hour: 16, night: 0 }, quality: { level: 2, p: {} }, params: new URLSearchParams(), rng }
class Rec extends Solids { w: number[][] = []; c: number[][] = []
  addWall(a: number, b: number, c: number, d: number, lo: number, hi: number) { this.w.push([a, b, c, d, lo, hi]) }
  addCircle(x: number, z: number, r: number, lo: number, hi: number) { this.c.push([x, z, r, lo, hi]) } }
type P = [number, number]
const clipArea = (A: P[], B: P[]) => { // convex polygons, both ccw
  let out = A; for (let i = 0; i < 3; i++) { const a = B[i], b = B[(i + 1) % 3]; const s = (p: P) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]); const nx: P[] = []
    for (let k = 0; k < out.length; k++) { const p = out[k], q = out[(k + 1) % out.length], sp = s(p), sq = s(q); if (sp >= 0) nx.push(p); if (sp > 0 && sq < 0 || sp < 0 && sq > 0) { const t = sp / (sp - sq); nx.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]) } } out = nx; if (out.length < 3) return { a: 0, c: [0, 0] as P } }
  let a = 0, cx = 0, cy = 0; for (let i = 0; i < out.length; i++) { const p = out[i], q = out[(i + 1) % out.length]; a += p[0] * q[1] - q[0] * p[1]; cx += p[0]; cy += p[1] } return { a: Math.abs(a) / 2, c: [cx / out.length, cy / out.length] as P } }
for (const id of ids) {
  const l = (await import(`${dir}${id}/index.ts`)).default, y0 = ground.base(l.at[0], l.at[1])
  const stages: [string, any[]][] = [['far', [l.far.bind(l)]], ['near', [l.near?.bind(l), ...(l.parts ?? [])].filter(Boolean)], ['close', [l.close?.bind(l), ...(l.closeParts ?? [])].filter(Boolean)]]
  const T: any[] = [] // stage, bucket, tri verts world, look key, normal
  let info = `== ${id} at ${l.at} r ${l.r} reach ${l.reach ?? 450} close ${l.closeReach ?? 120}\n`
  for (const [name, ps] of stages) { if (!ps.length) continue
    let m: any; const best = ps.map(() => 1e9); const sums: string[] = []
    for (let k = 0; k < 1; k++) { LOG.length = LOG.length; m = new Mesher(); ps.forEach((f, i) => { const t = performance.now(); f(m, ctx, y0); best[i] = Math.min(best[i], performance.now() - t) }); sums.push(m.tris + ':' + m.b.map((b: any) => b.nv).join('/')) }
    if (new Set(sums).size > 1) info += `  ${name}: DIFFERENT mesh on rebuild ${sums.join(' | ')}\n`
    let nan = 0, out = 0, far = 0, flip = 0, flipA = 0, flipAt = ''; m.b.forEach((b: any, bi: number) => { for (let i = 0; i < b.nv; i++) { const x = b.pos[i * 3], y = b.pos[i * 3 + 1], z = b.pos[i * 3 + 2]; if (!(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z))) nan++; else { const d = Math.hypot(x, z); if (d > l.r) { out++; far = Math.max(far, d) } } }
      for (let t = 0; t < b.ni; t += 3) { const I = [b.idx[t], b.idx[t + 1], b.idx[t + 2]], p = I.map(i => [b.pos[i * 3] + l.at[0], b.pos[i * 3 + 1] + y0, b.pos[i * 3 + 2] + l.at[1]]); const u = p[1].map((v, k) => v - p[0][k]), w = p[2].map((v, k) => v - p[0][k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], L = Math.hypot(...n); if (!(L > 2e-4)) continue; const N = n.map(v => v / L); const o = I[0] * 16
        const sn = [0, 1, 2].map(k => b.att[I[0] * 16 + k] + b.att[I[1] * 16 + k] + b.att[I[2] * 16 + k]); if (sn[0] * N[0] + sn[1] * N[1] + sn[2] * N[2] < -30) { flip++; flipA += L / 2; if (L > 0.4 && !flipAt) flipAt = p[0].map(v => v.toFixed(1)).join(',') }
        T.push({ m, t, s: name, b: bi, p, N, A: L / 2, key: bi + ':' + Array.from(b.att.subarray(o + 8, o + 16)).join(',') }) } })
    const slow = best.map((v, i) => [v, i]).filter(x => x[0] > 3).map(x => `#${x[1]}=${x[0].toFixed(1)}`)
    info += `  ${name}: ${m.tris} tris, ${ps.length} pieces, sum ${best.reduce((a, b) => a + b, 0).toFixed(1)} ms, slow ${slow.join(' ') || '-'}; nan ${nan}; outside r ${out} (max ${far.toFixed(0)}); normals against winding ${flip} (${flipA.toFixed(1)} m2 ${flipAt})\n` }
  // coplanar fights
  const G = new Map<string, number[]>(); const D: number[] = []
  T.forEach((t, i) => { if (t.s === 'far') return; const d = t.N[0] * (t.p[0][0] - l.at[0]) + t.N[1] * t.p[0][1] + t.N[2] * (t.p[0][2] - l.at[1]); D[i] = d; const c = [0, 1, 2].map(k => Math.floor((t.p[0][k] + t.p[1][k] + t.p[2][k]) / 3 / 1e9)); const k = t.N.map((v: number) => Math.round(v * 40)).join(',') + '|' + Math.round(d * 50); let g = G.get(k); if (!g) G.set(k, g = []); g.push(i) })
  const fights = new Map<string, any>(); let pairs = 0
  for (const g of G.values()) { if (g.length < 2) continue; const N = T[g[0]].N, ax = Math.abs(N[1]) > 0.7 ? [0, 2] : Math.abs(N[0]) > 0.7 ? [2, 1] : [0, 1], f = 1 / Math.max(0.1, Math.abs(ax[0] === 0 && ax[1] === 2 ? N[1] : ax[0] === 2 ? N[0] : N[2]))
    const Q = g.map(i => { let q = T[i].p.map((p: number[]) => [p[ax[0]], p[ax[1]]]) as P[]; if ((q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1]) < 0) q = [q[0], q[2], q[1]]; return { i, q, x0: Math.min(q[0][0], q[1][0], q[2][0]), x1: Math.max(q[0][0], q[1][0], q[2][0]), y0: Math.min(q[0][1], q[1][1], q[2][1]), y1: Math.max(q[0][1], q[1][1], q[2][1]) } }).sort((a, b) => a.x0 - b.x0)
    for (let a = 0; a < Q.length; a++) for (let b = a + 1; b < Q.length && Q[b].x0 < Q[a].x1; b++) { if (Q[b].y0 >= Q[a].y1 || Q[b].y1 <= Q[a].y0) continue; const A = T[Q[a].i], B = T[Q[b].i]; if (A.key === B.key) continue; if (Math.abs(D[Q[a].i] - D[Q[b].i]) > 0.0008 || A.N[0] * B.N[0] + A.N[1] * B.N[1] + A.N[2] * B.N[2] < 0.99999) continue; if (pairs++ > 4e6) break
      const o = clipArea(Q[a].q, Q[b].q); if (o.a < 0.004) continue; const k = [A.key, B.key].sort().join(' ~ '); let e = fights.get(k); if (!e) fights.set(k, e = { k: [A.key, B.key], a: 0, n: 0, big: 0, at: [], s: A.s + '/' + B.s, N: A.N }); e.a += o.a * f; e.n++; { const c = [0, 0, 0]; c[ax[0]] = o.c[0]; c[ax[1]] = o.c[1]; const r = [0, 1, 2].find(k => !ax.includes(k))!; c[r] = A.p[0][r] - (A.N[ax[0]] * (o.c[0] - A.p[0][ax[0]]) + A.N[ax[1]] * (o.c[1] - A.p[0][ax[1]])) / A.N[r]; (e.pts ??= []).push([o.a * f, c, A.N, A, B]) } if (o.a > e.big) { e.big = o.a; const c = [0, 0, 0]; c[ax[0]] = o.c[0]; c[ax[1]] = o.c[1]; const r = [0, 1, 2].find(k => !ax.includes(k))!; c[r] = (A.p[0][r] + B.p[0][r]) / 2; e.at = c; e.N = A.N; e.y = c[1] - ground.base(c[0], c[2]) } } }
  const F = [...fights.values()].sort((a, b) => b.a - a.a);
  const NT = T.filter(t => t.s !== 'far'); const hit = (o: number[], d: number[], max: number) => { for (const t of NT) { const [a, b, c] = t.p; const nd = t.N[0] * d[0] + t.N[1] * d[1] + t.N[2] * d[2]; if (Math.abs(nd) < 1e-6) continue; const q = (t.N[0] * (a[0] - o[0]) + t.N[1] * (a[1] - o[1]) + t.N[2] * (a[2] - o[2])) / nd; if (q < 0.004 || q > max) continue; const p = [o[0] + d[0] * q, o[1] + d[1] * q, o[2] + d[2] * q]; const s = (u: number[], v: number[]) => ((v[1] - u[1]) * (p[2] - u[2]) - (v[2] - u[2]) * (p[1] - u[1])) * t.N[0] + ((v[2] - u[2]) * (p[0] - u[0]) - (v[0] - u[0]) * (p[2] - u[2])) * t.N[1] + ((v[0] - u[0]) * (p[1] - u[1]) - (v[1] - u[1]) * (p[0] - u[0])) * t.N[2]; if (s(a, b) >= 0 && s(b, c) >= 0 && s(c, a) >= 0) return true } return false }
  for (const e of F.slice(0, 16)) { e.pts.sort((a: any, b: any) => b[0] - a[0]); let open = 0, all = 0; for (const [A, c, N] of e.pts.slice(0, 10)) { all += A; const t = Math.abs(N[1]) > 0.9 ? [[1, 0, 0], [0, 0, 1]] : [[-N[2], 0, N[0]], [0, 1, 0]]; let free = 0; for (const [i, j] of [[0, 0], [0.8, -0.3], [-0.8, -0.3], [0.3, -0.7]]) { const d = N.map((v: number, k: number) => v + i * t[0][k] + j * t[1][k]), L = Math.hypot(d[0], d[1], d[2]); if (!hit(c, d.map((v: number) => v / L), 40)) free++ } if (free) open += A } e.open = open; e.all = all } info += `  coplanar, same side, different look: ${F.length} kinds, ${F.reduce((s, e) => s + e.a, 0).toFixed(1)} m2\n`
  const dec = (k: string) => { const [b, r] = k.split(':'), v = r.split(',').map(x => +x + 127); const c = v.slice(0, 3).map(x => { const l = (x / 254) ** 2; return Math.round(255 * (l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0') }).join(''); return `${['solid', 'GLASS', 'cut'][+b]} #${c} tex${v[4]} r${v[5]} [${v.slice(3).join(' ')}]` }
  for (const e of F.slice(0, 14)) if (e.open > 0.4) { const q = e.pts[0]; info += `     AT ${q[1].map((v: number) => v.toFixed(2)).join(', ')} (${(q[1][1] - ground.base(q[1][0], q[1][2])).toFixed(1)} above ground)\n        ${who(q[3].m, q[3].b, q[3].t)}\n        ${who(q[4].m, q[4].b, q[4].t)}\n`; info += `     OPEN ${e.open.toFixed(2)} of ${e.all.toFixed(2)} looked at: ${dec(e.k[0])}  <>  ${dec(e.k[1])}\n     ${e.a.toFixed(2)} m2 in ${e.n} (${e.s}) biggest ${e.big.toFixed(2)} at ${e.at.map((v: number) => v.toFixed(2)).join(', ')} (${e.y.toFixed(1)} above ground) facing ${e.N.map((v: number) => v.toFixed(2)).join(',')}\n` }
  console.log(info)
}
