// Puts Gachibowli beside HITEC City: one coordinate system, one tile grid, one road network, no step at the seam.   node tools/areas/join.mjs
//   in   data/areas/gachibowli   the area as pipeline/gachibowli_bake.py leaves it, in its own metres
//        data/areas/hitec        what this tool changes at the west rim of public/world, as it was before (made at the first run)
//   out  public/gachibowli       the same files in the metres and on the tiles of HITEC City
//        public/world            only what lies west of the seam (x < -2230): ten and a half tiles of ground, and the houses, trees and lamps there, which now come from Gachibowli
// The seam is the line x = -2230. Both bakes drew the 65 m between the two areas from the same map, so their roads meet there to within a metre; Gachibowli's drawing is newer and complete, so it fills the strip.
// Heights differ by -1.0 to +1.6 m: Gachibowli is bent to HITEC City's height at the seam, and the bend dies away over `blend` metres. HITEC City itself is not bent.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import sharp from 'sharp'
import { fan, Grid, half, json, meshBytes, own, propsBytes, read, readMesh, readProps, TILE, tiled, write, writeJson } from './formats.mjs'
import { packPlants, unpackPlants } from '../../src/veg/pack.ts'
import { PROP0, PROPS } from '../../src/core/kinds.ts'
import { SURFACES } from '../../src/core/surfaces.ts'
import { meanColour } from '../../src/ground/looks.ts'
const ROOT = new URL('../../', import.meta.url).pathname; process.chdir(ROOT)
const about = json('src/districts/gachibowli.json'), IN = 'data/areas/gachibowli', OUT = 'public/gachibowli', HW = 'public/world', KEEP = 'data/areas/hitec'
const [SX, SZ] = about.shift, X = about.seam.x, L = about.seam.blend, B = about.bounds, note = (...a) => console.log(...a)
/** Ground of the horizon round the area, 128 m apart, joined to its own ground at the rim (far_bake.py): for the part of its outermost tiles that the bake does not reach. */
const ring = new Int16Array(own(read(IN + '/world/far/ring.bin'))), beyond = (x, z) => { const u = Math.min(127.999, Math.max(0, (x - SX + 8192) / 128)), v = Math.min(127.999, Math.max(0, (z - SZ + 8192) / 128)), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * 129 + i; return ((ring[k] * (1 - a) + ring[k + 1] * a) * (1 - b) + (ring[k + 129] * (1 - a) + ring[k + 130] * a) * b) / 100 }
const T = { x0: SX - 1280, x1: SX + 1280, z0: SZ - 1280, z1: SZ + 1280 } // what the bake of the area covers
const SIGNAL = new Set(PROPS.flatMap((n, k) => n.startsWith('signal') ? [PROP0 + k] : []))
const smooth = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t) }
rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true })
/** A file of HITEC City as it was before anything was joined to it. */
const before = (f) => { const k = `${KEEP}/${f}.gz`; if (!existsSync(k)) { mkdirSync(k.slice(0, k.lastIndexOf('/')), { recursive: true }); writeFileSync(k, gzipSync(read(`${HW}/${f}`), { level: 9 })) } return k }
/** Is this HITEC City's side? West of the seam everything between the north and south end of Gachibowli's bake is Gachibowli's. */
const west = (x, z) => x < X && z >= T.z0 && z <= T.z1

// ---- heights
const H = Grid.read(HW), G = Grid.read(IN + '/world'), raw = (x, z) => { const a = Math.min(T.x1, Math.max(T.x0, x)), b = Math.min(T.z1, Math.max(T.z0, z)), g = G.at(a - SX, b - SZ), d = Math.hypot(x - a, z - b); return d ? beyond(x, z) + (g - beyond(a, b)) * Math.exp(-d / 90) : g }
// Whole tiles west of x = -2304, the bake itself in the strip.
const FX = Math.floor(T.x0 / TILE) * TILE, FZ0 = Math.floor(T.z0 / TILE) * TILE, FZ1 = Math.ceil(T.z1 / TILE) * TILE, gx0 = FX, gx1 = Math.floor(X / 4) * 4, gz0 = FZ0, gz1 = FZ1, nx = (gx1 - gx0) / 4 + 1, nz = (gz1 - gz0) / 4 + 1
const W = Math.round(L / 4), bend = new Float64Array(W * nz) // column 0 is the seam itself (x = gx1), then westwards
{ // As a stretched skin: held at the seam and, in the strip, at the two ends where HITEC City's own rim goes on; let go L metres to the west.
  const held = new Uint8Array(W * nz); for (let j = 0; j < nz; j++) for (let c = 0; c < W; c++) { const x = gx1 - c * 4, z = gz0 + j * 4; if (c <= 1 || (z <= T.z0 + 4 || z >= T.z1 - 4) && x >= -2304) { held[j * W + c] = 1; bend[j * W + c] = H.at(x, z) - raw(x, z) } else if (c === W - 1) held[j * W + c] = 1 }
  for (let n = 0; n < 4000; n++) { let most = 0; for (let j = 0; j < nz; j++) for (let c = 1; c < W - 1; c++) { const k = j * W + c; if (held[k]) continue; const v = (bend[k - 1] + bend[k + 1] + bend[j ? k - W : k + W] + bend[j < nz - 1 ? k + W : k - W]) / 4, d = (v - bend[k]) * 1.8; bend[k] += d; most = Math.max(most, Math.abs(d)) } if (most < 2e-5) break }
}
const height = new Int16Array(nx * nz); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const c = nx - 1 - i; height[j * nx + i] = Math.round((raw(gx0 + i * 4, gz0 + j * 4) + (c < W ? bend[j * W + c] : 0)) * 100) }
const N = new Grid({ x0: gx0, z0: gz0, nx, nz, step: 4 }, height)
/** The ground of the joined city, also on the four metres between the two lattices. */
const ground = (x, z) => { if (x <= gx1) return N.at(x, z); const t = Math.min(1, (x - gx1) / 4); return N.at(gx1, z) * (1 - t) + H.at(gx1 + 4, z) * t }
/** How much higher something on the ground stands now. */
const lift = (x, z) => ground(x, z) - raw(x, z)
const hm = json(IN + '/world/height.json'); write(OUT + '/world/height.bin', Buffer.from(height.buffer), true)
writeJson(OUT + '/world/height.json', { ...hm, x0: gx0, z0: gz0, nx, nz, waters: hm.waters.map(w => { const l = lift((w[0] + w[2]) / 2 + SX, (w[1] + w[3]) / 2 + SZ); if (Math.abs(l) > .03 && w[2] + SX > X - L) throw new Error('a lake lies in the bend of the heights'); return [w[0] + SX, w[1] + SZ, w[2] + SX, w[3] + SZ, w[4]] }) })
note('heights', nx, 'x', nz, 'bend', Math.min(...bend).toFixed(2), 'to', Math.max(...bend).toFixed(2), 'm')

// ---- ground, paint and surfaces, cut anew into the tiles of the city
const moved = t => t.map(v => { const x = v[0] + SX, z = v[2] + SZ; return [x, v[1] + lift(x, z), z, ...v.slice(3)] })
/** A short wall down from every edge that lies on the seam: where a kerb of one side meets the road of the other nobody looks under the ground. */
const lips = tris => tris.flatMap(t => [0, 1, 2].flatMap(k => { const a = t[k], b = t[(k + 1) % 3]; if (Math.abs(a[0] - X) > .003 || Math.abs(b[0] - X) > .003 || Math.abs(a[2] - b[2]) < .01) return []; const side = v => { const c = v.slice(); c[5] = t[(k + 2) % 3][0] > X ? -127 : 127; c[6] = 0; return c }, low = v => { const c = side(v); c[1] -= .45; return c }; return [[side(a), side(b), low(b)], [side(a), low(b), low(a)]] }))
/** Both sides end on exactly the same line at the seam: at the height of HITEC City's ground there, plus what the surface stands above it, with a corner at every metre and wherever the other side has one (`marks`). Otherwise a hairline shows. */
const RAISE = new Map(SURFACES.map(s => [s.id, s.raise])), onSeam = v => Math.abs(v[0] - X) < .003, welded = (tris, marks) => tris.flatMap(t => {
  const k = [0, 1, 2].find(k => onSeam(t[k]) && onSeam(t[(k + 1) % 3]) && Math.abs(t[k][2] - t[(k + 1) % 3][2]) > .01); if (k === undefined) return [t]
  const a = t[k], b = t[(k + 1) % 3], c = t[(k + 2) % 3], lo = Math.min(a[2], b[2]), hi = Math.max(a[2], b[2]), cuts = marks.filter(z => z > lo + 1e-4 && z < hi - 1e-4).map(z => { const f = (z - a[2]) / (b[2] - a[2]), v = a.map((q, i) => i === 3 || i === 8 ? q : q + (b[i] - q) * f); v[0] = X; v[2] = z; return [f, v] }).sort((p, q) => p[0] - q[0]).map(q => q[1]), line = [a, ...cuts, b]
  return line.slice(1).map((v, i) => [line[i], v, c])
}).map(t => t.map(v => { if (!onSeam(v)) return v; const y = H.at(X, v[2]) + (RAISE.get(v[3]) ?? 0); if (Math.abs(v[1] - y) > .07) return v; const c = v.slice(); c[1] = y; return c }))
for (const kind of ['ground', 'paint']) {
  const all = []; for (let i = -5; i <= 4; i++) for (let j = -5; j <= 4; j++) for (const t of readMesh(`${IN}/world/${kind}/t_${i}_${j}.bin`, i, j)) { const p = half(moved(t), 0, X, -1); if (p.length > 2) all.push(...fan(p)) }
  if (kind === 'ground') { // open ground between the end of the bake and the end of its tiles, on squares of 16 m
    const v = (x, z) => { const nx = (N.at(x - 4, z) - N.at(x + 4, z)) / 8, nz = (N.at(x, z - 4) - N.at(x, z + 4)) / 8, l = Math.hypot(nx, nz, 1); return [x, N.at(x, z), z, 17, 235, Math.round(nx / l * 127), Math.round(nz / l * 127), 255, 90] }, lines = (a, b, extra) => [...new Set([...Array.from({ length: Math.round((b - a) / 16) + 1 }, (_, k) => a + k * 16), ...extra.filter(q => q > a && q < b)])].sort((p, q) => p - q), xs = lines(FX, -2304, [T.x0]), zs = lines(FZ0, FZ1, [T.z0, T.z1])
    for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < zs.length; j++) { const x = (xs[i] + xs[i + 1]) / 2, z = (zs[j] + zs[j + 1]) / 2; if (x > T.x0 && z > T.z0 && z < T.z1) continue; const a = v(xs[i], zs[j]), b = v(xs[i], zs[j + 1]), c = v(xs[i + 1], zs[j]), d = v(xs[i + 1], zs[j + 1]); all.push([a, b, c], [c, b, d]) }
  }
  const tiles = tiled(all); let n = 0
  for (const [k, l] of tiles) {
    const [i, j] = k.split('_').map(Number); if (i > -9) throw new Error('ground past the seam')
    if (i < -9) { write(`${OUT}/world/${kind}/t_${k}.bin`, meshBytes(l, i, j), true); n++; continue }
    const f = `${kind}/t_${k}.bin`, old = existsSync(`${HW}/${f}`) || existsSync(`${KEEP}/${f}.gz`) ? readMesh(before(f), i, j) : [], stay = []
    for (const t of old) for (const p of [half(t, 0, X, 1), half(half(t, 0, X, -1), 2, T.z0, -1), half(half(t, 0, X, -1), 2, T.z1, 1)]) if (p.length > 2) stay.push(...fan(p))
    const fine = z => j * TILE + Math.round((z - j * TILE) / TILE * 65535) / 65535 * TILE /* the steps in which the file keeps places: both sides have to round alike */, snap = t => t.map(v => { if (!onSeam(v)) return v; const c = v.slice(); c[0] = X; c[2] = fine(v[2]); return c }); if (kind === 'ground') { for (const q of [stay, l]) q.forEach((t, k) => { q[k] = snap(t) }) }
    const marks = [...new Set([...[...stay, ...l].flat().filter(onSeam).map(v => v[2]), ...Array.from({ length: 257 }, (_, k) => fine(j * TILE + k))])], A = kind === 'ground' ? welded(stay, marks) : stay, C = kind === 'ground' ? welded(l, marks) : l, both = [...A, ...C]; if (kind === 'ground') both.push(...lips(A), ...lips(C)); write(`${HW}/${f}`, meshBytes(both, i, j), true)
  }
  if (kind === 'paint') for (let i = Math.floor(T.x0 / TILE); i < -9; i++) for (let j = Math.floor(T.z0 / TILE); j <= Math.floor(T.z1 / TILE); j++) if (!tiles.has(i + '_' + j)) write(`${OUT}/world/paint/t_${i}_${j}.bin`, meshBytes([], i, j), true) // no lines there; the file says so, instead of an error
  note(kind, n, 'tiles,', all.length, 'triangles')
}
const surfaces = new Map(); { const src = new Map(); for (let i = -5; i <= 4; i++) for (let j = -5; j <= 4; j++) src.set(i + '_' + j, read(`${IN}/world/surf/t_${i}_${j}.bin`))
  const at = (a, b) => { if (a < T.x0 * 4 || b < T.z0 * 4 || b >= T.z1 * 4) return 17; const x = a - SX * 4, z = b - SZ * 4, t = src.get(Math.floor(x / 1024) + '_' + Math.floor(z / 1024)); return t ? t[(((z % 1024) + 1024) % 1024) * 1024 + ((x % 1024) + 1024) % 1024] : 0 } // quarter metres
  for (let i = Math.floor(T.x0 / TILE); i <= -9; i++) for (let j = Math.floor(T.z0 / TILE); j <= Math.floor(T.z1 / TILE); j++) {
    const f = `surf/t_${i}_${j}.bin`, t = i === -9 ? Buffer.from(read(before(f))) : Buffer.alloc(1048576); let any = 0
    for (let b = 0; b < 1024; b++) for (let a = 0; a < 1024; a++) { const u = i * 1024 + a, v = j * 1024 + b; if (u >= X * 4 || i === -9 && (v < T.z0 * 4 || v >= T.z1 * 4)) continue; const s = at(u, v); if (s) any++; t[b * 1024 + a] = s }
    if (any) { write(`${i === -9 ? HW : OUT + '/world'}/${f}`, t, true); surfaces.set(i + '_' + j, t) }
  }
  note('surfaces', surfaces.size, 'tiles')
}
const surface = (x, z) => surfaces.get(Math.floor(x / TILE) + '_' + Math.floor(z / TILE))?.[Math.floor((z - Math.floor(z / TILE) * TILE) * 4) * 1024 + Math.floor((x - Math.floor(x / TILE) * TILE) * 4)] ?? 0

// ---- decks and roads
const r2 = v => Math.round(v * 100) / 100, dist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2])
const HR = json(before('roads.json')), GR = json(IN + '/world/roads.json'), HD = json(before('decks.json')), GD = json(IN + '/world/decks.json')
for (const e of GR.edges) e.pts = e.pts.map(p => [p[0] + SX, p[1], p[2] + SZ]); GR.nodes = GR.nodes.map(n => [n[0] + SX, n[1], n[2] + SZ, n[3]]); for (const d of GD) d.pts = d.pts.map(p => [p[0] + SX, p[1], p[2] + SZ])
/** Ends of HITEC City's roads at the seam, with the road that ends there. */
const ends = HR.nodes.map((n, i) => ({ i, n })).filter(q => q.n[3] & 8 && q.n[0] < X + 12 && q.n[2] > T.z0 && q.n[2] < T.z1).map(q => ({ ...q, e: HR.edges.findIndex(e => e.a === q.i || e.b === q.i) }))
const nearestOn = (p, q) => { let best = { d: 1e9 }, s = 0; for (let k = 0; k + 1 < p.length; k++) { const a = p[k], b = p[k + 1], dx = b[0] - a[0], dz = b[2] - a[2], l2 = dx * dx + dz * dz || 1e-9, t = Math.min(1, Math.max(0, ((q[0] - a[0]) * dx + (q[2] - a[2]) * dz) / l2)), c = a.map((v, i) => v + (b[i] - v) * t), d = dist(c, q); if (d < best.d) best = { d, k, t, c, s: s + Math.sqrt(l2) * t }; s += Math.sqrt(l2) } return best }
const long = p => p.reduce((s, q, k) => k ? s + dist(q, p[k - 1]) : 0, 0)
// Flyovers that cross the seam: each run of Gachibowli's decks starts at the end of HITEC City's deck and leads down to its own landing.
/** Ends of ramps that run into the lane beside them: there the two are one road, so the last 17 m lie level with it. By the node of HITEC City at the seam. */ const MERGES = new Set([5221])
const keepD = [], runs = [], strip = [] // strip: new roads over the seam
const add = GR.edges.length
for (const { i, n, e } of ends.filter(q => HR.edges[q.e].bridge || /Flyover/.test(HR.edges[q.e].name))) {
  const E = HR.edges[e], stubs = GD.filter(d => d.name === E.name && d.edge === undefined).map(d => ({ d, q: nearestOn(d.pts, n) })).filter(q => q.q.d < 9).sort((a, b) => a.q.d - b.q.d)
  const out = E.b === i, fits = stubs.filter(({ d, q }) => { const a = d.pts[q.k], b = d.pts[q.k + 1], p = E.pts, u = out ? [p.at(-1)[0] - p.at(-2)[0], p.at(-1)[2] - p.at(-2)[2]] : [p[1][0] - p[0][0], p[1][2] - p[0][2]]; return (b[0] - a[0]) * u[0] + (b[2] - a[2]) * u[1] > 0 })
  if (!fits.length) { note('NO DECK for', E.name, n.map(r2).join()); continue }
  const { d, q } = fits[0], used = new Set([d]), along = out // does Gachibowli's deck lead away from the seam in the order of its points?
  let first = out ? [q.c, ...d.pts.slice(q.k + 1)] : [...d.pts.slice(0, q.k + 1), q.c]; if (dist(first[0], first[1]) < .3) first.splice(1, 1); if (dist(first.at(-1), first.at(-2)) < .3) first.splice(-2, 1)
  const cut = out ? q.s : 0, len = long(first); if (d.fill) d.fill = d.fill.map(([a, b]) => [r2(Math.max(0, a - cut)), r2(Math.min(len, b - cut))]).filter(([a, b]) => b > a + 1); if (d.fill && !d.fill.length) delete d.fill
  d.pts = first; const chain = [{ d, s: 0 }]; let tip = out ? first.at(-1) : first[0], s = len
  for (;;) { const m = GD.find(o => !used.has(o) && o.name === d.name && dist(along ? o.pts[0] : o.pts.at(-1), tip) < 1); if (!m) break; used.add(m); chain.push({ d: m, s }); s += long(m.pts); tip = along ? m.pts.at(-1) : m.pts[0] }
  const side = [n[0] - q.c[0], n[2] - q.c[2]], up = n[1] - (q.c[1] + lift(q.c[0], q.c[2])), reach = Math.min(s - 4, 260), shift = v => { const t = 1 - smooth(v / 60); return [side[0] * t, side[1] * t] }
  runs.push({ name: d.name, node: i, chain, total: s, up, side, reach, out, w: HD.find(o => (o.edges ?? [o.edge]).includes(e))?.w ?? d.w })
  /** where a point of this run goes; `v`: metres from the seam */ const put = (p, v) => { const [a, b] = shift(v), x = p[0] + a, z = p[2] + b; const y = p[1] + lift(p[0], p[2]) + up * (1 - smooth(v / reach)); if (!MERGES.has(i)) return [x, y, z]; const g = ground(x, z) + .02; return [x, g + (y - g) * smooth((s - v - 17) / 24), z] }
  for (const c of chain) { const l = long(c.d.pts); let m = 0; const was = c.d.pts.slice(), edges = c.d.edges ?? (c.d.edge !== undefined ? [c.d.edge] : [])
    // points every 6 m, so that the new slope is a curve and not a few long ramps
    const fine = []; was.forEach((p, k) => { if (k) { const o = was[k - 1], g = dist(o, p), parts = Math.max(1, Math.ceil(g / 6)); for (let t = 1; t <= parts; t++) fine.push(o.map((v, i) => v + (p[i] - v) * t / parts)) } else fine.push(p) })
    const at = p => c.s + (along ? p : l - p); c.old = fine; c.d.pts = fine.map((p, k) => { if (k) m += dist(p, fine[k - 1]); return put(p, at(m)) }); c.d.done = true
    for (const id of edges) { const r = GR.edges[id]; r.pts = r.pts.map(p => { const o = nearestOn(was, p); return o.d < 6 ? put(p, at(o.s)) : [p[0], p[1] + lift(p[0], p[2]), p[2]] }); r.done = true } }
  strip.push({ deck: d, node: i, tip: along ? d.pts.at(-1) : d.pts[0], out, E })
}
// Both bakes ended their flyovers at the seam, HITEC City's still climbing, Gachibowli's already on the way down: a crest one would feel. From `u` metres before the seam to `v` metres behind it the road is one
// even curve, a cubic that meets the old slope at both ends. This is the only place where a road of HITEC City itself is moved: up to 100 m of deck, down by 3.7 m at most.
const ROUND = new Map([[1579, [100, 1e9]], [1580, [100, 1e9]], [5270, [90, 110]], [5629, [90, 110]], [4883, [40, 60]], [5221, [20, 79]]]), carried = [] // carried: deck lines with their old and new heights, for what stands on them
const heightAt = (p, s) => { let k = 1, c = 0; for (; k < p.length - 1; k++) { const l = dist(p[k], p[k - 1]); if (c + l >= s) break; c += l } const l = dist(p[k], p[k - 1]) || 1; return p[k - 1][1] + (p[k][1] - p[k - 1][1]) * (s - c) / l }
for (const r of runs) {
  const want = ROUND.get(r.node), e = HR.edges[ends.find(q => q.i === r.node).e], decks = HD.filter(d => (d.edges ?? [d.edge]).includes(HR.edges.indexOf(e))), H0 = r.out ? [...e.pts].reverse() : e.pts, G0 = r.chain.flatMap((c, k) => { const l = r.out ? c.d.pts : [...c.d.pts].reverse(); return k ? l.slice(1) : l })
  if (want) {
    const u = Math.min(want[0], long(H0) - 12), v = Math.min(want[1], r.total - 6), y0 = heightAt(H0, u), y1 = heightAt(G0, v), m0 = (heightAt(H0, u - 6) - heightAt(H0, u + 6)) / 12, m1 = want[1] > 1e8 ? (heightAt(G0, v + 5) - heightAt(G0, v)) / 5 : (heightAt(G0, v + 6) - heightAt(G0, v - 6)) / 12, L = u + v
    const curve = s => { const t = Math.min(1, Math.max(0, (s + u) / L)), a = t * t, b = a * t; return y0 * (2 * b - 3 * a + 1) + m0 * L * (b - 2 * a + t) + y1 * (3 * a - 2 * b) + m1 * L * (b - a) }
    const bent = (list, far, sign, start = 0) => { let s = start; const old = list.map(p => p.slice()); list.forEach((p, k) => { if (k) s += dist(p, list[k - 1]); if (s < far) p[1] = curve(sign * s) }); return old }, inland = p => (r.out ? [...p].reverse() : p)
    const dense = p => { const f = []; p.forEach((q, k) => { if (k) { const o = p[k - 1], n = s0(k) < u + 12 ? Math.max(1, Math.ceil(dist(o, q) / 6)) : 1; for (let t = 1; t <= n; t++) f.push(o.map((v, i) => v + (q[i] - v) * t / n)) } else f.push(q.slice()) }); function s0(k) { let s = 0; for (let i = 1; i <= k; i++) s += dist(p[i], p[i - 1]); return s - dist(p[k], p[k - 1]) } return f }
    { const l = dense(inland(e.pts)); bent(l, u, -1); e.pts = inland(l).map(p => p.map(r2)); const n = HR.nodes[r.node]; n[1] = r2(curve(0)) } for (const d of decks) { const l = dense(inland(d.pts)), old = bent(l, u, -1); d.pts = inland(l).map(p => p.map(r2)); carried.push({ w: d.w, pts: l.map((p, k) => [p[0], p[2], old[k][1], p[1]]) }) }
    for (const c of r.chain) { const l = r.out ? c.d.pts : [...c.d.pts].reverse(); bent(l, v, 1, c.s); for (const id of c.d.edges ?? (c.d.edge !== undefined ? [c.d.edge] : [])) { const q = GR.edges[id]; for (const p of q.pts) { const o = nearestOn(c.d.pts, p); if (o.d < 3) p[1] = o.c[1] } } }
    note('  ', r.name, 'rounded over', Math.round(L), 'm; HITEC City side lower by', (heightAt(H0, 0) - curve(0)).toFixed(2), 'm at the seam')
  }
  for (const c of r.chain) carried.push({ w: c.d.w, pts: c.old.map((p, k) => [p[0], p[2], p[1], c.d.pts[k][1], true]) })
}
/** What stands on one of these decks goes up or down with it; undefined: it does not stand on one. `raw`: a height as Gachibowli's bake has it, not yet lifted. */
const riding = (x, z, y, raw) => { for (const c of carried) { if (!!c.pts[0][4] !== raw) continue; for (let k = 0; k + 1 < c.pts.length; k++) { const a = c.pts[k], b = c.pts[k + 1], dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz || 1, t = ((x - a[0]) * dx + (z - a[1]) * dz) / l; if (t < -.02 || t > 1.02) continue; const d = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); if (d > c.w / 2 + .6) continue; const was = a[2] + (b[2] - a[2]) * t; if (Math.abs(y - was) < 1.4) return y + (a[3] + (b[3] - a[3]) * t) - was } } }
for (const d of GD) { if (d.done) { delete d.done; keepD.push(d); continue } const inside = d.pts.some(p => p[0] < X); if (d.pts.every(p => p[0] > X - 1)) continue; if (d.pts.some(p => p[0] > X + 1)) { note('deck left out past the seam:', d.id); if (!inside) continue } d.pts = d.pts.map(p => [p[0], p[1] + lift(p[0], p[2]), p[2]]); keepD.push(d) }
for (const e of GR.edges) { if (!e.done) e.pts = e.pts.map(p => [p[0], p[1] + lift(p[0], p[2]), p[2]]); delete e.done }
GR.nodes.forEach((n, i) => { const e = GR.edges.find(e => e.bridge && (e.a === i || e.b === i)); if (e) { const p = e.a === i ? e.pts[0] : e.pts.at(-1); n[0] = p[0]; n[1] = p[1]; n[2] = p[2] } else n[1] += lift(n[0], n[2]) })
// Nodes of HITEC City that this file refers to: [number here, number there].
const join = [], mine = new Map(), guest = i => { let k = mine.get(i); if (k === undefined) { mine.set(i, k = GR.nodes.length); const n = HR.nodes[i]; GR.nodes.push([n[0], n[1], n[2], 0]); join.push([k, i]) } return k }
const rim = GR.nodes.map((n, i) => ({ i, n })).filter(q => q.n[3] & 8 && Math.abs(q.n[0] + 2295) < 12), taken = new Set()
const template = i => GR.edges.find(e => e.a === i || e.b === i)
for (const s of strip) { // the flyovers
  const run = runs.find(r => r.node === s.node), p = run.chain.flatMap((c, k) => { const l = s.out ? c.d.pts : [...c.d.pts].reverse(); return k ? l.slice(1) : l }), g = rim.filter(q => nearestOn(p, q.n).d < 1.5 && Math.abs(nearestOn(p, q.n).c[1] - q.n[1]) < 1.5).sort((a, b) => nearestOn(p, a.n).d - nearestOn(p, b.n).d)[0]; if (!g) { note('no road of Gachibowli at the end of', s.deck.id); continue }
  // The deck may go on past the node (the area ended at x = -2295, its decks a little later): the road takes the part up to the node.
  const q = nearestOn(p, g.n), pts = [...p.slice(0, q.k + 1), g.n.slice(0, 3)]; if (dist(pts.at(-1), pts.at(-2)) < .5 && pts.length > 2) pts.splice(-2, 1)
  const t = template(g.i); pts[0] = HR.nodes[s.node].slice(0, 3); if (!s.out) pts.reverse(); taken.add(g.i); g.n[3] &= ~8
  const id = GR.edges.push({ ...t, a: s.out ? guest(s.node) : g.i, b: s.out ? g.i : guest(s.node), pts, w: Math.min(t.w, s.E.w), lanes: Math.min(t.lanes, s.E.lanes), bridge: true }) - 1
  for (const c of run.chain) { if (c.s < q.s - 1 && c.d.edge === undefined) { c.d.edge = id; c.d.edges = [id] } }
}
{ // the streets, from the map of the strip
  const src = json(IN + '/seam-roads.json'), x = q => (q[0] - 78.383) * 106212, z = q => -(q[1] - 17.438) * 110668, WX = B.x0 * 0 + SX + B.x1, EX = X - .4, CLS = { motorway: 'trunk', living_street: 'residential', footway: 'foot', path: 'foot', pedestrian: 'foot', steps: 'foot', unknown: 'service' }, nodes = new Map(); let made = 0, loose = []
  const nodeOf = (id, p) => { let k = nodes.get(id); if (k === undefined) { nodes.set(id, k = GR.nodes.length); GR.nodes.push([r2(p[0]), 0, r2(p[2]), 0]) } return k }
  /** the end of a road at the rim of one of the two areas */ const rimOf = (list, p, name, foot) => list.filter(q => !taken.has(q.key ?? q.i) && Math.abs(q.n[2] - p[2]) < (foot ? 6 : 9)).map(q => ({ q, d: Math.abs(q.n[2] - p[2]) + ((q.t.cls === 'foot') !== foot ? 6 : 0) - (name && q.t.name === name ? 3 : 0) })).filter(o => o.d < 9).sort((a, b) => a.d - b.d)[0]?.q
  const GE = rim.map(q => ({ ...q, t: template(q.i), key: 'g' + q.i })), HE = ends.filter(q => !HR.edges[q.e].bridge).map(q => ({ ...q, t: HR.edges[q.e], key: 'h' + q.i })), jobs = []
  for (const s of src.segments) {
    if (/Flyover/.test(s.name)) continue; const p = s.pts.map(q => [x(q), 0, z(q)]), cum = [0]; for (let k = 1; k < p.length; k++) cum.push(cum[k - 1] + dist(p[k], p[k - 1])); const len = cum.at(-1), at = v => { let k = 0; while (k < p.length - 2 && cum[k + 1] < v) k++; const t = (v - cum[k]) / (cum[k + 1] - cum[k] || 1); return p[k].map((q, i) => q + (p[k + 1][i] - q) * t) }
    const stops = s.at.map(([id, t]) => ({ id, v: t * len })); for (let k = 0; k + 1 < p.length; k++) for (const [line, id] of [[WX, 'W'], [EX, 'E']]) if ((p[k][0] - line) * (p[k + 1][0] - line) < 0) stops.push({ id, v: cum[k] + (cum[k + 1] - cum[k]) * (line - p[k][0]) / (p[k + 1][0] - p[k][0]) })
    for (const q of stops) { const c = at(q.v); if (Math.abs(c[0] - WX) < 1.5 && GE.some(g => dist(g.n, c) < 1.5)) q.id = 'W'; else if (Math.abs(c[0] - EX) < 1.5 && HE.some(g => dist(g.n, c) < 1.5)) q.id = 'E' }
    stops.sort((a, b) => a.v - b.v); for (let k = 0; k + 1 < stops.length; k++) { const A = stops[k], C = stops[k + 1], mid = at((A.v + C.v) / 2); if (C.v - A.v < .6 || mid[0] < WX || mid[0] > EX || mid[2] < SZ + B.z0 || mid[2] > SZ + B.z1) continue; jobs.push({ s, A, C, pts: [at(A.v), ...p.filter((_, i) => cum[i] > A.v + .3 && cum[i] < C.v - .3), at(C.v)] }) }
  }
  for (const j of jobs.sort((a, b) => +!!b.s.name - +!!a.s.name)) for (const [k, end] of [['A', j.pts[0]], ['C', j.pts.at(-1)]]) { // rims first, so that every road finds its own
    const q = j[k], foot = CLS[j.s.cls] === 'foot'; if (q.id !== 'W' && q.id !== 'E') continue; const hit = rimOf(q.id === 'W' ? GE : HE, end, j.s.name, foot); if (hit) { taken.add(hit.key); q.hit = hit; q.node = q.id === 'W' ? hit.i : guest(hit.i); if (q.id === 'W') hit.n[3] &= ~8 } else loose.push(`${j.s.cls} ${j.s.name} ${q.id} ${r2(end[0])},${r2(end[2])}`) }
  for (const j of jobs) {
    const foot = CLS[j.s.cls] === 'foot', t = j.A.hit?.t ?? j.C.hit?.t, cls = t?.cls ?? CLS[j.s.cls] ?? j.s.cls; if (j.s.cls === 'unknown' && !t) continue
    const a = j.A.node ?? nodeOf(j.A.id === 'W' || j.A.id === 'E' ? 'end' + made + 'a' : j.A.id, j.pts[0]), b = j.C.node ?? nodeOf(j.C.id === 'W' || j.C.id === 'E' ? 'end' + made + 'b' : j.C.id, j.pts.at(-1)); if (a === b) continue
    // The drawing of the strip is the map's own line; the ends move onto the nodes of the two areas over the last 15 m.
    let p = j.pts; { const f = []; p.forEach((q, k) => { if (k) { const o = p[k - 1], g = Math.max(1, Math.ceil(dist(o, q) / 8)); for (let t = 1; t <= g; t++) f.push(o.map((v, i) => v + (q[i] - v) * t / g)) } else f.push(q) }); p = f }
    const len = long(p); let v = 0; const NA = GR.nodes[a], NB = GR.nodes[b], da = [NA[0] - p[0][0], NA[2] - p[0][2]], db = [NB[0] - p.at(-1)[0], NB[2] - p.at(-1)[2]], fade = Math.min(15, len / 2)
    const was = p; p = p.map((q, k) => { if (k) v += dist(q, was[k - 1]); const u = 1 - smooth(v / fade), w = 1 - smooth((len - v) / fade); return [q[0] + da[0] * u + db[0] * w, 0, q[2] + da[1] * u + db[1] * w] }).map(q => [q[0], ground(q[0], q[2]), q[2]])
    const mid = p[p.length >> 1], sf = surface(mid[0], mid[2]), plain = { trunk: [10, 3, 60], primary: [9.7, 3, 50], secondary: [7.4, 2, 40], tertiary: [7.4, 2, 40], residential: [j.s.back ? 4 : 6, j.s.back ? 1 : 2, 30], service: [4.8, 2, 20], foot: [1.8, 0, 5] }[cls] ?? [4.8, 2, 20]
    // As wide as it is drawn: the two areas may give the same road different widths.
    const wide = p.slice(1, -1).map((q, k) => { const o = p[k], r = p[k + 2], l = Math.hypot(r[0] - o[0], r[2] - o[2]) || 1, nx = -(r[2] - o[2]) / l, nz = (r[0] - o[0]) / l, side = s => { let d = 0; while (d < 9) { const c = surface(q[0] + nx * s * (d + .25), q[2] + nz * s * (d + .25)); if (!(c >= 1 && c <= 4) && c !== 12) break; d += .25 } return d }; return 2 * Math.min(side(1), side(-1)) }).filter(v => v > 1.5).sort((u, v) => u - v), drawn = wide[Math.floor(wide.length * .1)] ?? 99
    GR.edges.push({ a, b, pts: p, w: r2(Math.max(cls === 'foot' ? 1.2 : 3, Math.min(t?.w ?? plain[0], cls === 'foot' ? 99 : drawn))), lanes: t?.lanes ?? plain[1], oneway: t?.oneway ?? j.s.back, cls, name: t?.name || j.s.name, layer: 0, bridge: false, tunnel: false, kmh: t?.kmh ?? plain[2], surf: sf >= 1 && sf <= 4 || sf === 12 ? sf : t?.surf ?? 2 }); made++
  }
  const deg = new Map(); for (const e of GR.edges) for (const k of [e.a, e.b]) deg.set(k, (deg.get(k) ?? 0) + 1); for (const [, k] of nodes) { GR.nodes[k][1] = ground(GR.nodes[k][0], GR.nodes[k][2]); if (deg.get(k) === 1) GR.nodes[k][3] |= 4 }
  const openH = HE.filter(q => !taken.has(q.key)), openG = GE.filter(q => !taken.has(q.key) && !taken.has(q.i))
  note('streets over the strip', made, '; ends without a partner:', loose.length); for (const l of loose) note('   map end', l); for (const q of openH) note('   HITEC City road ends', q.t.cls, q.t.name, r2(q.n[2]), 'node', q.i); for (const q of openG) { note('   Gachibowli road ends', q.t.cls, q.t.name, r2(q.n[2]), 'node', q.i); q.n[3] = q.n[3] & ~8 | 4 }
  about.shut = openH.map(q => q.i)
}
// The made-up turning point at the east end of DLF Road: the road goes on now.
const turn = GR.edges.findIndex(e => e.oneway && e.w === 5 && e.lanes === 1 && Math.abs(e.pts[0][0] + 2320.5) < 1.5 && Math.abs(e.pts[0][2] + 1149.2) < 1.5 && long(e.pts) < 12); if (turn < 0) note('the turning point of DLF Road was not found'); else GR.edges[turn].gone = true
{ // Out with it; numbers behind it move up by one, in the decks as well.
  const no = []; let n = 0; GR.edges.forEach((e, i) => { no[i] = e.gone ? -1 : n++ }); GR.edges = GR.edges.filter(e => !e.gone); for (const d of keepD) { if (d.edge !== undefined) d.edge = no[d.edge]; if (d.edges) d.edges = d.edges.map(k => no[k]) } about.no = no
}
for (const e of GR.edges) { e.pts = e.pts.map(p => p.map(r2)); const A = GR.nodes[e.a], C = GR.nodes[e.b]; for (const [n, p] of [[A, e.pts[0]], [C, e.pts.at(-1)]]) if (dist(n, p) > .2 || Math.abs(n[1] - p[1]) > .2) note('road end off its node', e.name, n.map(r2), p) }
writeJson(OUT + '/world/roads.json', { join, dead: about.shut, nodes: GR.nodes.map(n => [r2(n[0]), r2(n[1]), r2(n[2]), n[3]]), edges: GR.edges })
{ // HITEC City's deck is 11.5 m wide where Gachibowli's is 9.9: four short pieces take it down, or a parapet would stand in the lane.
  const out = []; for (const d of keepD) { d.pts = d.pts.map(p => p.map(r2)); const r = runs.find(r => r.chain[0].d === d); if (!r || Math.abs(r.w - d.w) < .25) { out.push(d); continue }
    let p = r.out ? d.pts : [...d.pts].reverse(); const n = 4, fill = d.fill && !r.out ? d.fill.map(([a, b]) => [long(d.pts) - b, long(d.pts) - a]) : d.fill; let s = 0
    for (let k = 0; k <= n && p.length > 1; k++) { const take = k < n ? 2 : p.length, part = p.slice(0, take), l = long(part), f = fill?.map(([a, b]) => [r2(Math.max(0, a - s)), r2(Math.min(l, b - s))]).filter(([a, b]) => b > a + .5), piece = { ...d, id: d.id + '-w' + k, w: r2(r.w + (d.w - r.w) * (k + 1) / (n + 1)), pts: r.out ? part : [...part].reverse() }; if (k === n) piece.w = d.w; delete piece.fill; if (f?.length) piece.fill = r.out ? f : f.map(([a, b]) => [r2(l - b), r2(l - a)]); out.push(piece); p = p.slice(take - 1); s += l } }
  const ids = new Set(HD.map(d => d.id)); for (const d of out) if (ids.has(d.id)) d.id = 'g-' + d.id; writeJson(OUT + '/world/decks.json', out)
  writeFileSync(HW + '/roads.json', JSON.stringify(HR)); const stay = HD.filter(d => !(d.edge === undefined && d.pts.every(p => west(p[0], p[2]) || p[0] < X + 12) && d.pts.some(p => west(p[0], p[2])))); writeFileSync(HW + '/decks.json', JSON.stringify(stay)); note('decks', out.length, '; HITEC City lets go of', HD.filter(d => !stay.includes(d)).map(d => d.id).join())
  for (const r of runs) { const p = r.chain.flatMap(c => r.out ? c.d.pts : [...c.d.pts].reverse()); let g = 0; for (let k = 1; k < p.length; k++) { const l = dist(p[k], p[k - 1]); if (l > 1) g = Math.max(g, Math.abs(p[k][1] - p[k - 1][1]) / l) } note('  ', r.name, 'node', r.node, 'raised', r2(r.up), 'm, moved', r2(Math.hypot(...r.side)), 'm, over', Math.round(r.reach), 'of', Math.round(r.total), 'm; steepest', (g * 100).toFixed(1), '%, lands at', p.at(-1).map(r2).join()) }
}

// ---- houses
{ const mid = p => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length], ring = p => p.map(q => [r2(q[0] + SX), r2(q[1] + SZ)]), HB = JSON.parse(read(before('buildings/all.json')).toString()), stay = HB.filter(b => !west(...mid(b.p))), ids = new Set(stay.map(b => b.id))
  const inside = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c }
  const cuts = existsSync(IN + '/seam-houses.json') ? json(IN + '/seam-houses.json').cut ?? {} : {}; let past = 0, twice = 0; const near = stay.filter(b => b.p.some(q => q[0] < X + 60)), out = []
  for (const b of json(IN + '/world/buildings/all.json')) { const p = ring(b.p), [x, z] = mid(p); if (x >= X) { past++; continue } if (ids.has(b.id) || p.some(q => near.some(o => inside(o.p, ...q))) || near.some(o => o.p.some(q => inside(p, ...q)))) { twice++; continue } if (cuts[b.id]) { cuts[b.id].forEach((q, k) => out.push({ ...b, id: k ? b.id + '.' + 'bcde'[k - 1] : b.id, p: q, y: r2(b.y + lift(x, z)) })); continue } out.push({ ...b, p, ...(b.holes ? { holes: b.holes.map(ring) } : {}), y: r2(b.y + lift(x, z)) }) }
  const between = existsSync(IN + '/seam-houses.json') ? json(IN + '/seam-houses.json').houses : []; for (const b of between) { const y = b.p.flatMap((q, k) => { const o = b.p[(k + 1) % b.p.length]; return [ground(...q), ground((q[0] + o[0]) / 2, (q[1] + o[1]) / 2)] }), lo = Math.min(...y), dy = Math.max(...y) - lo; const { id, p, h, ...rest } = b; out.push({ id, p, y: r2(lo), ...(dy > .3 ? { dy: Math.round(dy * 10) / 10 } : {}), h, ...rest }) }
  note('houses of the strip', between.length); writeJson(OUT + '/world/buildings/all.json', out); writeFileSync(HW + '/buildings/all.json', JSON.stringify(stay)); note('houses', out.length, '; past the seam', past, '; stood twice', twice, '; HITEC City gives', HB.length - stay.length)
  const outline = (list, dx, dz) => { const l = list.map(b => b.p).filter(p => p.length > 2 && p.length < 256), o = Buffer.alloc(2 + l.reduce((s, p) => s + 1 + p.length * 4, 0)); let a = o.writeUInt16LE(l.length, 0); for (const p of l) { a = o.writeUInt8(p.length, a); for (const q of p) { a = o.writeInt16LE(Math.round((q[0] - dx) * 8), a); a = o.writeInt16LE(Math.round((q[1] - dz) * 8), a) } } return o }
  write(OUT + '/footprints.bin', outline(out, SX, SZ), true) // counted from the middle of the area: 16 bits reach 4 km
  { const k = `${KEEP}/footprints.bin.gz`; if (!existsSync(k)) copyFileSync('public/assets/ui/footprints.bin', k); const b = read(k), n = b.readUInt16LE(0), l = []; let a = 2; for (let i = 0; i < n; i++) { const m = b.readUInt8(a++), p = []; for (let j = 0; j < m; j++, a += 4) p.push([b.readInt16LE(a) / 8, b.readInt16LE(a + 2) / 8]); if (!west(...mid(p))) l.push({ p }) } write('public/assets/ui/footprints.bin', outline(l, 0, 0), true) }
}
// ---- street furniture and plants
{ // Gachibowli's furniture ends at x = -2295, where its roads ended; HITEC City's went on over the strip, beside the same streets. So there HITEC City's stays, on the new heights, unless it would stand in a lane.
  const was = readProps(before('scatter/props.bin')), lane = (x, z) => [[0, 0], [.6, 0], [-.6, 0], [0, .6], [0, -.6]].some(([a, b]) => { const s = surface(x + a, z + b); return s >= 1 && s <= 4 }), stay = []; let out = readProps(IN + '/world/scatter/props.bin').map(r => { const x = r[1] + SX, z = r[3] + SZ; r = r.slice(); r[1] = x; r[2] = r2(riding(x, z, r[2], true) ?? r[2] + lift(x, z)); r[3] = z; if (SIGNAL.has(r[0]) && r[8] >= 0) r[8] = about.no[r[8]] ?? -1; return r }).filter(r => r[1] < X), out0 = 0
  for (const r of was) { if (!west(r[1], r[3])) { if (r[1] < X + 160) { const y = riding(r[1], r[3], r[2], false); if (y !== undefined) r[2] = r2(y) } stay.push(r); continue } if (r[1] < SX + B.x1 || r[0] !== 100 && lane(r[1], r[3])) { out0++; continue } const q = r.slice(); q[2] = r2(q[2] + ground(q[1], q[3]) - H.at(q[1], q[3])); stay.push(q); const n = out.length; if (r[0] !== 100) out = out.filter(o => o[1] < SX + B.x1 || Math.hypot(o[1] - q[1], o[3] - q[3]) > 6) }
  write(OUT + '/world/scatter/props.bin', propsBytes(out)); write(HW + '/scatter/props.bin', propsBytes(stay)); note('furniture', out.length, '; HITEC City gives', out0)
  const P = json(IN + '/world/scatter/props_places.json'), place = o => ({ ...o, x: r2(o.x + SX), z: r2(o.z + SZ), ...(o.y !== undefined ? { y: r2(o.y + lift(o.x + SX, o.z + SZ)) } : {}), edge: about.no[o.edge] ?? -1 }); writeJson(OUT + '/world/scatter/props_places.json', { ...P, gates: P.gates.map(place).filter(o => o.x < X), stops: P.stops.map(place).filter(o => o.x < X) })
  copyFileSync(IN + '/world/scatter/props_names.json', OUT + '/world/scatter/props_names.json')
}
{ const h = unpackPlants(own(read(before('scatter/plants_all.bin')))), g = unpackPlants(own(read(IN + '/world/scatter/plants_all.bin'))), C = 32, x0 = Math.floor(T.x0 / C) * C, x1 = Math.ceil(X / C) * C, z0 = Math.floor(T.z0 / C) * C, z1 = Math.ceil(T.z1 / C) * C, mx = (x1 - x0) / C, mz = (z1 - z0) / C, cells = Array.from({ length: mx * mz }, () => [])
  // The column of cells through which the seam runs belongs to Gachibowli's list, so that every cell has one owner. In HITEC City's list a plant that goes keeps its line and loses its kind: the others draw their lots by their number.
  const each = (o, f) => { let i = 0; for (let c = 0; c < o.many.length; c++) for (const end = i + o.many[c]; i < end; i++) f(i, o.x0 + (c % o.nx) * C + (o.px[i] + .5) / 8, o.z0 + Math.floor(c / o.nx) * C + (o.pz[i] + .5) / 8) }, into = (o, i, x, z, y) => { const a = Math.floor((x - x0) / C), b = Math.floor((z - z0) / C); cells[b * mx + a].push([x - x0 - a * C, z - z0 - b * C, y, o.kind[i], o.turn[i], o.scale[i], o.lop[i]]) }; let gone = 0, over = 0; h.kind = h.kind.slice()
  each(h, (i, x, z) => { if (x >= x1 || z < T.z0 || z > T.z1) return; if (x < X) gone++; else { over++; into(h, i, x, z, h.y[i]) } h.kind[i] = 0; h.lop[i] = 0 })
  each(g, (i, x, z) => { x += SX; z += SZ; if (x < X && z > T.z0 && z < T.z1) into(g, i, x, z, g.y[i] + Math.round(lift(x, z) * 50)) }); const all = cells.flat(), col = (k, f = v => v) => Uint8Array.from(all, r => f(r[k])), eighth = v => Math.min(255, Math.max(0, Math.floor(v * 8)))
  const green = new Uint8Array(288 * 320); for (let b = 0; b < 320; b++) for (let a = 0; a < 288; a++) { const x = x0 + a * 16 + 8 - SX, z = z0 + b * 16 + 8 - SZ; green[b * 288 + a] = g.green[Math.min(319, Math.max(0, Math.floor((z + 2560) / 16))) * 288 + Math.min(287, Math.max(0, Math.floor((x + 2304) / 16)))] }
  const out = { n: all.length, x0, z0, nx: mx, nz: mz, many: Uint16Array.from(cells, c => c.length), px: col(0, eighth), pz: col(1, eighth), y: Int32Array.from(all, r => r[2]), kind: col(3), turn: col(4), scale: col(5), lop: Uint16Array.from(all, r => r[6]), green, rings: [], floors: [] }
  write(OUT + '/world/scatter/plants_all.bin', packPlants(out)); write(HW + '/scatter/plants_all.bin', packPlants(h)); note('plants', out.n, '; HITEC City gives', gone, 'and lends', over) }
// ---- lists: water, speed breakers, the map, the crowd, the sounds
const pair = q => [r2(q[0] + SX), r2(q[1] + SZ)]
writeJson(OUT + '/world/water.json', json(IN + '/world/water.json').map(w => ({ ...w, rings: w.rings.map(r => r.map(pair)) }))); writeJson(OUT + '/world/bumps.json', json(IN + '/world/bumps.json').map(b => [r2(b[0] + SX), r2(b[1] + SZ), ...b.slice(2)]).filter(b => b[0] < X)); copyFileSync(IN + '/world/towers.json', OUT + '/world/towers.json')
{ const m = json(IN + '/map.json'), P = o => ({ ...o, x: r2(o.x + SX), z: r2(o.z + SZ) }), flat = r => r.map((v, k) => r2(v + (k % 2 ? SZ : SX))); writeJson(OUT + '/map.json', { ...m, places: m.places.map(P), areas: m.areas.map(P), water: m.water.map(flat), parks: m.parks.map(flat), metro: m.metro.map(flat) }) }
{ const c = json(IN + '/crowd.json'), at = (a, b) => ({ x: (a + .5) * c.cell + SX, z: (b + .5) * c.cell + SZ }), grid = new Map(), move = (l, k = 0) => l.map(q => { q = q.slice(); q[k] = r2(q[k] + SX); q[k + 1] = r2(q[k + 1] + SZ); return q }); for (const g of c.grid) { const p = at(g[0], g[1]); if (p.x < X) { const i = Math.floor(p.x / c.cell), j = Math.floor(p.z / c.cell); grid.set(i + '_' + j, [i, j, ...g.slice(2)]) } }
  writeJson(OUT + '/crowd.json', { ...c, grid: [...grid.values()], gates: move(c.gates), bus: move(c.bus), metro: move(c.metro), parks: move(c.parks), it: move(c.it), shore: move(c.shore), ...(c.paths ? { paths: c.paths.map(p => [p[0], ...p.slice(1).map((v, k) => r2(v + (k % 2 ? SZ : SX)))]) } : {}) }) }
{ const m = json(IN + '/audio/places.json'), g = read(IN + '/audio/places.bin.gz'), x0 = Math.floor(T.x0 / 32) * 32, z0 = Math.floor(T.z0 / 32) * 32, nx = Math.ceil((-2304 - x0) / 32), nz = Math.ceil((T.z1 - z0) / 32), o = Buffer.alloc(nx * nz * m.ch); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = Math.min(m.nx - 1, Math.max(0, Math.floor((x0 + i * 32 + 16 - SX - m.x0) / 32))), b = Math.min(m.nz - 1, Math.max(0, Math.floor((z0 + j * 32 + 16 - SZ - m.z0) / 32))); g.copy(o, (j * nx + i) * m.ch, (b * m.nx + a) * m.ch, (b * m.nx + a + 1) * m.ch) }
  writeJson(OUT + '/audio/places.json', { ...m, x0, z0, nx, nz, points: m.points.map(p => [p[0], r2(p[1] + SX), r2(p[2] + SZ), ...p.slice(3)]).filter(p => p[1] < X) }); write(OUT + '/audio/places.bin.gz', o, true) }
copyFileSync(IN + '/city-intro.bin', OUT + '/city-intro.bin')
// ---- far away: the picture from above on the tiles of the city; the horizon stays round its own middle
{ const I = [...surfaces.keys()].map(k => k.split('_').map(Number)), i0 = Math.min(...I.map(q => q[0])), j0 = Math.min(...I.map(q => q[1])), ni = -9 - i0 + 1, nj = Math.max(...I.map(q => q[1])) - j0 + 1, P = Array.from({ length: 32 }, (_, k) => meanColour(k)), w = ni * 128, h = nj * 128, im = Buffer.alloc(w * h * 3), enc = v => Math.min(255, Math.max(0, Math.round((v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055) * 255)))
  for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) { const t = surfaces.get((i + i0) + '_' + (j + j0)); for (let b = 0; b < 128; b++) for (let a = 0; a < 128; a++) { const c = [0, 0, 0]; if (!t) P[15].forEach((v, k) => { c[k] = v * 64 }); else for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) { let s = t[(b * 8 + v) * 1024 + a * 8 + u]; s = s === 21 ? 1 : s === 0 ? 15 : s; for (let k = 0; k < 3; k++) c[k] += P[s][k] } im.set(c.map(v => enc(v / 64)), ((j * 128 + b) * w + i * 128 + a) * 3) } }
  const pic = () => sharp(im, { raw: { width: w, height: h, channels: 3 } }); mkdirSync(OUT + '/world/far', { recursive: true }); await pic().webp({ quality: 78, effort: 6 }).toFile(OUT + '/world/far/overview.webp'); await pic().resize(w / 2, h / 2).webp({ quality: 72, effort: 6 }).toFile(OUT + '/world/far/overview.s.webp')
  writeJson(OUT + '/world/far/far.json', { overview: { i: i0, j: j0, ni, nj }, middle: [SX, SZ] }); for (const f of ['ring.webp', 'ring.s.webp', 'ring.bin', 'blocks.bin']) copyFileSync(`${IN}/world/far/${f}`, `${OUT}/world/far/${f}`) }
// ---- the lists of files
const files = (dir, at = '') => readdirSync(dir + at, { withFileTypes: true }).flatMap(f => f.isDirectory() ? files(dir, at + '/' + f.name) : [at + '/' + f.name]), entry = p => [statSync(p).size, createHash('sha1').update(readFileSync(p)).digest('hex').slice(0, 12)]
{ const m = json(HW + '/manifest.json'), some = Object.values(m.files)[0]; note('manifest entry', JSON.stringify(some)); for (const f of files(HW + '/')) { const k = f.replace(/^\//, ''); if (m.files[k] && m.files[k][0] !== statSync(`${HW}/${k}`).size || /^(ground|paint|surf)\/t_-9_/.test(k) || /decks|roads\.json|all\.json|plants_all|props\.bin/.test(k)) if (m.files[k]) m.files[k] = entry(`${HW}/${k}`) } writeFileSync(HW + '/manifest.json', JSON.stringify(m)) }
writeJson(OUT + '/world/manifest.json', { files: Object.fromEntries(files(OUT + '/world').map(f => f.replace(/^\//, '')).filter(f => f !== 'manifest.json').sort().map(f => [f, entry(`${OUT}/world/${f}`)])) })
