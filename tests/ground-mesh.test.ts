import { fileURLToPath } from 'node:url'
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { groundMesh, infoRaster, Locator, merge, OV, paintMesh, skirt, unpack, type GroundMesh } from '../src/ground/build.ts'
import { decals } from '../src/ground/decals.ts'
import { Ground, landings, type Deck } from '../src/core/ground.ts'
import { buildDecks, inSpan, STATIONS, withRoads } from '../src/ground/deck.ts'
import { meanColour } from '../src/ground/looks.ts'
import { synthTile } from '../src/ground/synth.ts'
import { depths, inside, sheet } from '../src/water/shape.ts'
import { waveTile } from '../src/water/waves.ts'
import { SURF } from '../src/core/surfaces.ts'

const W = fileURLToPath(new URL('../public/world/', import.meta.url)), real = existsSync(W + 'ground'), read = (f: string) => { const b = readFileSync(W + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer }
/** Share of triangles whose winding disagrees with their stored normals (those would be culled, or lit from behind). */
const wrong = (m: GroundMesh) => { let bad = 0, n = 0; const p = m.pos, I = m.index; for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, k = I[t] * 4, ax = p[b] - p[a], ay = p[b + 1] - p[a + 1], az = p[b + 2] - p[a + 2], bx = p[c] - p[a], by = p[c + 1] - p[a + 1], bz = p[c + 2] - p[a + 2], nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, l = Math.hypot(nx, ny, nz); if (l < 1e-5) continue; n++; if ((nx * m.nrm[k] + ny * m.nrm[k + 1] + nz * m.nrm[k + 2]) / l < -12) bad++ } return bad / Math.max(1, n) }

const tiles = real ? readdirSync(W + 'ground').filter(f => /^t_/.test(f)) : []
test('a made-up tile: every triangle faces its own normal, paint lies on the road', () => {
  const s = synthTile(0, 0), m = groundMesh(unpack(s.ground, 0, 0)), at = new Locator(m, 0, 0), paint = paintMesh(unpack(s.paint, 0, 0), at); assert.equal(wrong(m), 0); assert.ok(paint.nv > 100)
  for (let v = 0; v < paint.nv; v++) { assert.ok(at.find(paint.pos[v * 3], paint.pos[v * 3 + 2])); const d = paint.pos[v * 3 + 1] - at.y; assert.ok(d > -0.002 && d < 0.02, `paint ${d.toFixed(3)} m off the road`) }
})
test('paint lies on roads below y = 0 as well', () => { // it floated at y = 0 there: white lines through the cars at Dallas Centre Road, 7 m up at the lake
  const s = synthTile(0, 0), low = (b: ArrayBuffer) => { const c = b.slice(0), d = new DataView(c); d.setFloat32(12, d.getFloat32(12, true) - 200, true); return unpack(c, 0, 0) }, r = low(s.paint), m = groundMesh(low(s.ground)), paint = paintMesh(r, new Locator(m, 0, 0))
  let worst = 0; for (let v = 0; v < paint.nv; v++) worst = Math.max(worst, Math.abs(paint.pos[v * 3 + 1] - r.y[v])); assert.ok(worst < 0.13, `${worst.toFixed(2)} m off`)
})
test('real tiles: winding, attributes, and no steps between neighbours', { skip: !real }, t => {
  const files = tiles.filter((_f, k) => k % 9 === 0), rim = new Map<string, number[]>(); let tris = 0, worst = 0
  const col = (i: number, j: number) => { const r = unpack(read(`ground/t_${i}_${j}.bin`), i, j), E: [number, number][] = []; for (let v = 0; v < r.nv; v++) if (Math.abs(r.x[v] - (i + 1) * 256) < 0.01) E.push([r.z[v], r.y[v]]); return E.sort((a, b) => a[0] - b[0]) }, left = (i: number, j: number) => { const r = unpack(read(`ground/t_${i}_${j}.bin`), i, j), E: [number, number][] = []; for (let v = 0; v < r.nv; v++) if (Math.abs(r.x[v] - i * 256) < 0.01) E.push([r.z[v], r.y[v]]); return E }
  for (const f of files) { const [i, j] = f.slice(2, -4).split('_').map(Number), m = groundMesh(unpack(read('ground/' + f), i, j)); tris += m.index.length / 3; assert.ok(wrong(m) < 0.002, `${f}: ${(wrong(m) * 100).toFixed(2)} % of triangles wound the wrong way`) }
  for (const [i, j] of [[0, 1], [1, 2], [-2, 0], [2, 2], [-3, 3]]) { const a = col(i, j), b = left(i + 1, j); for (const [z, y] of b) { const same = a.filter(q => Math.abs(q[0] - z) < 0.006); if (same.length) worst = Math.max(worst, Math.min(...same.map(q => Math.abs(q[1] - y)))) } }
  assert.ok(worst < 0.01, `step of ${worst.toFixed(3)} m between tiles`); void rim; t.diagnostic(`${files.length} tiles, ${tris} triangles, largest step ${(worst * 1000).toFixed(1)} mm`)
})
test('a thin shoulder keeps one sign of distance across its width', () => {
  const s = new Uint8Array(1024 * 1024).fill(SURF.soil); for (let z = 0; z < 1024; z++) for (let x = 0; x < 1024; x++) { const d = (x - z * 0.6 - 300) / 4; s[z * 1024 + x] = d < 0 ? SURF.soil : d < 0.6 ? SURF.shoulder : SURF.asphalt_old }
  const r = infoRaster(s, () => 0, 0, 0); let n = 0, bad = 0; for (let k = 0; k < 512 * 512; k++) if (r[k * 4] === SURF.shoulder) { n++; if (r[k * 4 + 2] < 128) bad++ } assert.ok(n > 300); assert.equal(bad, 0)
})
test('painted blocks keep their half metre along every kerb side', { skip: !real }, () => {
  let len = 0, off = 0; for (const f of tiles.filter((_f, k) => k % 9 === 0)) { const [i, j] = f.slice(2, -4).split('_').map(Number), m = groundMesh(unpack(read('ground/' + f), i, j))
    for (let t = 0; t < m.index.length; t += 3) { if (m.a[m.index[t] * 4] !== 9 && m.a[m.index[t] * 4] !== 10 || m.nrm[m.index[t] * 4 + 1] > 100) continue
      for (let e = 0; e < 3; e++) { const p = m.index[t + e], q = m.index[t + (e + 1) % 3], L = Math.hypot(m.pos[p * 3] - m.pos[q * 3], m.pos[p * 3 + 2] - m.pos[q * 3 + 2]); if (L < 0.1) continue; const k = Math.abs(m.b[p * 4] - m.b[q * 4]) / 65535 * 64 / L; len += L; if (k < 0.8 || k > 1.25) off += L } } }
  assert.ok(off <= len * 0.002, `${off.toFixed(0)} of ${len.toFixed(0)} m`) })
test('skirt hangs down on all four sides and merge keeps every part', () => { const s = synthTile(0, 0), m = groundMesh(unpack(s.ground, 0, 0)), k = skirt(m, 0, 0, 5), all = merge([m, k]); assert.equal(all.nv, m.nv + k.nv); assert.equal(all.index.length, m.index.length + k.index.length); let lo = 1e9; for (let v = 1; v < k.nv * 3; v += 3) lo = Math.min(lo, k.pos[v]); assert.ok(lo < -5) })
test('road marks are repeatable and stay on asphalt', () => {
  const s = synthTile(0, 0), m = groundMesh(unpack(s.ground, 0, 0)), at = new Locator(m, 0, 0), e = [{ pts: [[116, 0, 4], [116, 0, 250]] as [number, number, number][], w: 9.8, cls: 'secondary', surf: 1, oneway: true, flat: true, a: 0, b: 1 }], a = decals(e, [0], 0, 0, at), b = decals(e, [0], 0, 0, at); assert.ok(a.nv > 20); assert.deepEqual(a.pos, b.pos)
  for (let v = 0; v < a.nv; v++) { assert.ok(a.a[v * 4] >= 36, 'mark id'); assert.ok(a.pos[v * 3] > 109 && a.pos[v * 3] < 122, `mark at x ${a.pos[v * 3]}`) }
})
test('decks: sound geometry, piers clear of the roads below, no barrier where a landmark draws it', { skip: !real }, t => {
  const D = JSON.parse(readFileSync(W + 'decks.json', 'utf8')), decks = D.decks ?? D, R = JSON.parse(readFileSync(W + 'roads.json', 'utf8')), under = R.edges.filter((e: any) => !e.bridge && !e.tunnel && !(e.layer > 0) && e.cls !== 'foot').map((e: any) => ({ pts: e.pts, w: e.w }))
  const m = JSON.parse(readFileSync(W + 'height.json', 'utf8')), h = new Int16Array(read('height.bin')), height = (x: number, z: number) => h[Math.max(0, Math.min(m.nz - 1, Math.round((z - m.z0) / m.step))) * m.nx + Math.max(0, Math.min(m.nx - 1, Math.round((x - m.x0) / m.step)))] / 100
  const o = buildDecks(decks, under, height); let tris = 0; for (const c of o.chunks) { tris += c.mesh.index.length / 3; for (const v of c.mesh.pos) assert.ok(Number.isFinite(v)); for (const v of c.mesh.index) assert.ok(v < c.mesh.nv); assert.ok(wrong(c.mesh) < 0.01, `deck winding ${(wrong(c.mesh) * 100).toFixed(2)} %`) }
  let hit = 0; for (let k = 0; k < o.posts.length; k += 5) for (const e of under) for (let i = 0; i + 1 < e.pts.length; i++) { const [ax, , az] = e.pts[i], [bx, , bz] = e.pts[i + 1], L = (bx - ax) ** 2 + (bz - az) ** 2 || 1, f = Math.max(0, Math.min(1, ((o.posts[k] - ax) * (bx - ax) + (o.posts[k + 1] - az) * (bz - az)) / L)); if (Math.hypot(o.posts[k] - ax - (bx - ax) * f, o.posts[k + 1] - az - (bz - az) * f) < e.w / 2) { hit++; break } }
  let deep = 0; for (let k = 0; k < o.posts.length; k += 5) for (const d of decks) for (let i = 0; i + 1 < d.pts.length; i++) { const [ax, ay, az] = d.pts[i], [bx, by, bz] = d.pts[i + 1], L = (bx - ax) ** 2 + (bz - az) ** 2 || 1, f = Math.max(0, Math.min(1, ((o.posts[k] - ax) * (bx - ax) + (o.posts[k + 1] - az) * (bz - az)) / L)), y = ay + (by - ay) * f; if (y < o.posts[k + 4] - 1 && y > o.posts[k + 3] && Math.hypot(o.posts[k] - ax - (bx - ax) * f, o.posts[k + 1] - az - (bz - az) * f) < d.w / 2 + o.posts[k + 2]) { deep++; break } }
  assert.equal(hit, 0, 'pier in a road'); assert.equal(deep, 0, 'pier through a lower deck'); for (const v of o.walls) assert.ok(Number.isFinite(v)); t.diagnostic(`${decks.length} decks, ${tris} triangles, ${o.piers} piers (${o.portals} of them portals), ${o.walls.length / 6} walls, ${o.ms.toFixed(0)} ms`); void inSpan
})
test('decks: no open edge above a drop', { skip: !real }, t => {
  const D = JSON.parse(readFileSync(W + 'decks.json', 'utf8')), decks: any[] = D.decks ?? D, m = JSON.parse(readFileSync(W + 'height.json', 'utf8')), h = new Int16Array(read('height.bin')), height = (x: number, z: number) => h[Math.max(0, Math.min(m.nz - 1, Math.round((z - m.z0) / m.step))) * m.nx + Math.max(0, Math.min(m.nx - 1, Math.round((x - m.x0) / m.step)))] / 100
  const o = buildDecks(decks, [], height), W2 = o.walls, near = (px: number, pz: number, ax: number, az: number, bx: number, bz: number) => { const L = (bx - ax) ** 2 + (bz - az) ** 2 || 1, f = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (pz - az) * (bz - az)) / L)); return [Math.hypot(px - ax - (bx - ax) * f, pz - az - (bz - az) * f), f] }
  const grid = new Map<string, number[]>(); for (let k = 0; k < W2.length; k += 6) for (let i = Math.floor(Math.min(W2[k], W2[k + 2]) / 16 - 0.2); i <= Math.floor(Math.max(W2[k], W2[k + 2]) / 16 + 0.2); i++) for (let j = Math.floor(Math.min(W2[k + 1], W2[k + 3]) / 16 - 0.2); j <= Math.floor(Math.max(W2[k + 1], W2[k + 3]) / 16 + 0.2); j++) { const q = i + '_' + j, l = grid.get(q); if (l) l.push(k); else grid.set(q, [k]) }
  const open: Record<string, number> = {}; let all = 0
  for (const d of decks) { if (d.kind === 'cable' || d.kind === 'metro' || (d.level ?? 1) < 0) continue // the cable bridge has its own rails, trains need none
    for (let i = 0; i + 1 < d.pts.length; i++) { const [ax, ay, az] = d.pts[i], [bx, by, bz] = d.pts[i + 1], L = Math.hypot(bx - ax, bz - az); if (L < 0.5) continue; const dx = (bx - ax) / L, dz = (bz - az) / L
      for (let s = 1; s < L; s += 2) for (const side of [-1, 1]) { const f = s / L, x = ax + dx * s, y = ay + (by - ay) * f, z = az + dz * s, w = d.w / 2, ex = x - dz * side * (w + 0.7), ez = z + dx * side * (w + 0.7); if (y - height(ex, ez) < 1) continue
        let held = false; for (const e of decks) { if (e === d || held) continue; for (let k = 0; k + 1 < e.pts.length && !held; k++) { const p = e.pts[k], q = e.pts[k + 1]; if (Math.abs(p[0] - ex) > 60 || Math.abs(p[2] - ez) > 60) continue; const [r, g] = near(ex, ez, p[0], p[2], q[0], q[2]); if (r < e.w / 2 + 0.4 && Math.abs(p[1] + (q[1] - p[1]) * g - y) < 1) held = true } } if (held) continue
        all += 2; const px = x - dz * side * w, pz = z + dx * side * w; let wall = false; for (const k of grid.get(Math.floor(px / 16) + '_' + Math.floor(pz / 16)) ?? []) { const [r] = near(px, pz, W2[k], W2[k + 1], W2[k + 2], W2[k + 3]); if (r < 1.6 && W2[k + 4] < y + 0.3 && W2[k + 5] > y + 0.6) { wall = true; break } } if (!wall) { open[d.id] = (open[d.id] ?? 0) + 2; if (process.env.EDGES) console.log(d.id, 'row', i, 'of', d.pts.length, 's', s.toFixed(1), '/', L.toFixed(1), side < 0 ? 'left' : 'right', 'at', x.toFixed(1), y.toFixed(1), z.toFixed(1), 'drop', (y - height(ex, ez)).toFixed(1)) } } } }
  const sum = Object.values(open).reduce((a, b) => a + b, 0); t.diagnostic(`${all} m of edge above a drop, ${sum} m without a wall ${JSON.stringify(open)}`); assert.ok(sum < all * 0.004, 'open edges')
})
test('a foot bridge that turns a corner: floor without a hole, railing round the outside, open between the parts', () => {
  const mk = (id: string, pts: [number, number, number][]): any => ({ id, kind: 'foot', name: '', pts, w: 2, thick: 0.5, rail: 'rail', walk: [0, 0], level: 1, surf: 12 }), D = [mk('a', [[0, 6, 0], [10, 6, 0]]), mk('b', [[10.3, 6, 0.8], [10.3, 1, 9]])]
  const G = new Ground(); G.setHeights({ x0: -40, z0: -40, nx: 41, nz: 41, step: 4 }, new Int16Array(41 * 41)); G.setDecks(D); assert.equal(landings(D).length, 1)
  const o = buildDecks(D, [], () => 0), W2 = o.walls, cross = (ax: number, az: number, bx: number, bz: number) => { for (let k = 0; k < W2.length; k += 6) { const [cx, cz, dx, dz, lo, hi] = W2.slice(k, k + 6), d = (bx - ax) * (dz - cz) - (bz - az) * (dx - cx); if (Math.abs(d) < 1e-12 || lo > 6.4 || hi < 6.4) continue; const t = ((cx - ax) * (dz - cz) - (cz - az) * (dx - cx)) / d, u = ((cx - ax) * (bz - az) - (cz - az) * (bx - ax)) / d; if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return true } return false }
  // Walk everywhere the railing lets one go, near the corner: never off the floor, and from one part to the other.
  const seen = new Set<string>(), go: [number, number][] = [[80, 0]]; let below = 0, there = false
  while (go.length) { const [i, j] = go.pop()!, k = i + '_' + j; if (seen.has(k)) continue; seen.add(k); const x = i / 10 + 0.013, z = j / 10 + 0.017; if (x < 6 || z > 3) { there ||= z > 3; continue } if (G.at(x, z, 6.3).deck < 0) { below++; continue } for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!cross(x, z, x + a / 10, z + b / 10)) go.push([i + a, j + b]) }
  assert.equal(below, 0, 'places where one falls'); assert.ok(there, 'the way down is open')
})
test('lakes: the sheet covers the outline, the middle is deep, dry land is not', { skip: !real }, () => {
  const bodies = JSON.parse(readFileSync(W + 'water.json', 'utf8')), m = JSON.parse(readFileSync(W + 'height.json', 'utf8')), g = { ...m, h: new Int16Array(read('height.bin')) }, S = bodies.map((b: any) => sheet(b)), d = depths(S, g); let deep = 0, n = 0
  const b = bodies[0], s = S[0]; assert.equal(b.name, 'Durgam Cheruvu'); assert.ok(s.area > 250000 && s.area < 450000, `${s.area} m2`)
  for (let x = s.box[0]; x < s.box[2]; x += 12) for (let z = s.box[1]; z < s.box[3]; z += 12) if (inside(b, x, z)) { n++; if (d[Math.round((z - m.z0) / m.step) * m.nx + Math.round((x - m.x0) / m.step)] > 40) deep++ } assert.ok(deep / n > 0.75, `${(deep / n * 100).toFixed(0)} % deeper than 0.6 m`); assert.equal(d[0], 0)
  for (const r of b.rings) for (const p of r) assert.ok(p[0] >= s.box[0] && p[0] <= s.box[2] && p[1] >= s.box[1] && p[1] <= s.box[3])
})
test('waves repeat without a seam and have unit slope', () => { const n = 128, w = waveTile(n), at = (x: number, z: number, c: number) => (w.data[(((z + n) % n) * n + (x + n) % n) * 4 + c] / 255 - 0.5) * 2 * w.slope; let v = 0, step = 0, seam = 0; for (let z = 0; z < n; z++) { for (let x = 0; x < n; x++) v += at(x, z, 0) ** 2 + at(x, z, 1) ** 2; for (let x = 1; x < n; x++) step = Math.max(step, Math.abs(at(x, z, 0) - at(x - 1, z, 0))); seam = Math.max(seam, Math.abs(at(0, z, 0) - at(n - 1, z, 0))) } assert.ok(Math.abs(Math.sqrt(v / n / n) - 1) < 0.03); assert.ok(seam <= step * 1.05) })
test('surface colours seen from afar are plausible', () => { for (const k of ['asphalt', 'soil', 'grass', 'plaza', 'scrub', 'footpath']) { const c = meanColour(SURF[k]); for (const v of c) assert.ok(v > 0.015 && v < 0.5, `${k} ${c}`) } const a = meanColour(SURF.asphalt), s = meanColour(SURF.soil); assert.ok(s[0] / s[2] > a[0] / a[2] * 1.3, 'soil warmer than asphalt') })
test('from below nobody sees the sky through a deck: a face looks down over its whole width, tunnels have a ceiling', { skip: !existsSync(W + 'decks.json') }, t => {
  const raw = JSON.parse(readFileSync(W + 'decks.json', 'utf8')), decks = (Array.isArray(raw) ? raw : raw.decks) as Deck[], hd = JSON.parse(readFileSync(W + 'height.json', 'utf8'))
  const o = buildDecks(decks, [], () => hd.lakeY - 30), grid = new Map<string, number[][]>(), C = 4
  for (const c of o.chunks) { if (c.cable) continue; const p = c.mesh.pos, I = c.mesh.index; for (let q = 0; q < I.length; q += 3) {
    const v = [0, 1, 2].map(i => I[q + i] * 3), T = v.flatMap(i => [p[i], p[i + 1], p[i + 2]]), ny = (T[5] - T[2]) * (T[6] - T[0]) - (T[3] - T[0]) * (T[8] - T[2]), l = Math.hypot((T[4] - T[1]) * (T[8] - T[2]) - (T[5] - T[2]) * (T[7] - T[1]), ny, (T[3] - T[0]) * (T[7] - T[1]) - (T[4] - T[1]) * (T[6] - T[0])); if (ny > -0.15 * l) continue
    const x = [T[0], T[3], T[6]], z = [T[2], T[5], T[8]]; for (let i = Math.floor(Math.min(...x) / C); i <= Math.floor(Math.max(...x) / C); i++) for (let j = Math.floor(Math.min(...z) / C); j <= Math.floor(Math.max(...z) / C); j++) { const k = i + '_' + j, g = grid.get(k); if (g) g.push(T); else grid.set(k, [T]) } } }
  const covered = (x: number, z: number, lo: number, hi: number) => (grid.get(Math.floor(x / C) + '_' + Math.floor(z / C)) ?? []).some(T => { const d = (T[3] - T[0]) * (T[8] - T[2]) - (T[6] - T[0]) * (T[5] - T[2]), a = ((x - T[0]) * (T[8] - T[2]) - (T[6] - T[0]) * (z - T[2])) / d, b = ((T[3] - T[0]) * (z - T[2]) - (x - T[0]) * (T[5] - T[2])) / d, e = -1e-3; if (a < e || b < e || a + b > 1 - e) return false; const y = T[1] + (T[4] - T[1]) * a + (T[7] - T[1]) * b; return y > lo && y < hi })
  let n = 0; const open: Record<string, number> = {}
  for (const d of decks) { if ((d as any).draw === false) continue; let s = 0; for (let k = 0; k + 1 < d.pts.length; k++) { const a = d.pts[k], b = d.pts[k + 1], l = Math.hypot(b[0] - a[0], b[2] - a[2]); if (l < 0.5) { s += l; continue } const m = s + l / 2, x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, z = (a[2] + b[2]) / 2, dx = (b[0] - a[0]) / l, dz = (b[2] - a[2]) / l, on = (r?: number[][]) => (r ?? []).some(q => m > q[0] + 0.5 && m < q[1] - 0.5), near = (r?: number[][]) => (r ?? []).some(q => m > q[0] - 0.5 && m < q[1] + 0.5); s += l
    const tunnel = d.kind === 'underpass'; if (tunnel ? !on(d.cover as any) : near(d.fill as any) || d.kind === 'cable' && inSpan(x, z)) continue
    for (const f of [-1, -0.5, 0.02, 0.5, 1]) { const h = f * (d.w / 2 - 0.12), X = x - dz * h, Z = z + dx * h; n++; if (!(tunnel ? covered(X, Z, y + 2, y + 60) : covered(X, Z, y - 4, y))) open[d.id] = (open[d.id] ?? 0) + 1 } } }
  const bad = Object.values(open).reduce((a, b) => a + b, 0); t.diagnostic(`${n} looks up from below, ${bad} see the sky ${JSON.stringify(open).slice(0, 300)}`); assert.ok(n > 1000); assert.ok(bad <= n * 0.001, `${bad} of ${n} open`)
})
test('metro stations: none of our piers inside or at the ends (the station brings its own), C1777 where the skywalk goes round it', { skip: !existsSync(W + 'decks.json') }, t => {
  const raw = JSON.parse(readFileSync(W + 'decks.json', 'utf8')), decks = (Array.isArray(raw) ? raw : raw.decks) as Deck[], R = JSON.parse(readFileSync(W + 'roads.json', 'utf8')), under = R.edges.filter((e: any) => !e.bridge && !e.tunnel && !(e.layer > 0) && e.cls !== 'foot').map((e: any) => ({ pts: e.pts, w: e.w }))
  const m = JSON.parse(readFileSync(W + 'height.json', 'utf8')), h = new Int16Array(read('height.bin')), height = (x: number, z: number) => h[Math.max(0, Math.min(m.nz - 1, Math.round((z - m.z0) / m.step))) * m.nx + Math.max(0, Math.min(m.nx - 1, Math.round((x - m.x0) / m.step)))] / 100
  const line = decks.filter(d => d.kind === 'metro'), o = buildDecks(line, under, height), far: number[] = []
  for (const [ax, az, bx, bz] of STATIONS) { const l = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / l, dz = (bz - az) / l; let a = 99, b = 99; for (let k = 0; k < o.posts.length; k += 5) { const u = (o.posts[k] - ax) * dx + (o.posts[k + 1] - az) * dz, v = Math.abs((o.posts[k] - ax) * dz - (o.posts[k + 1] - az) * dx); if (v > 18) continue; assert.ok(u < 0.5 || u > l - 0.5, `pier ${u.toFixed(1)} m inside a station of ${l.toFixed(0)} m`); if (u < 0.5) a = Math.min(a, -u); else b = Math.min(b, u - l) } assert.ok(a > 8 && b > 8, `a pier ${Math.min(a, b).toFixed(1)} m outside a station`); far.push(a, b) }
  let c = 99; for (let k = 0; k < o.posts.length; k += 5) c = Math.min(c, Math.hypot(o.posts[k] - 85.6, o.posts[k + 1] + 1132.4)); assert.ok(c < 0.4, `C1777 is ${c.toFixed(2)} m off`)
  t.diagnostic('last pier before and behind each station, m: ' + far.map(v => v.toFixed(1)).join(' '))
})
test('no false border where the nearest neighbour changes inside one surface', () => { // a lane with a kerb on one side and soil on the other
  const s = new Uint8Array(1024 * 1024).fill(SURF.soil); for (let z = 0; z < 1024; z++) for (let x = 0; x < 1024; x++) s[z * 1024 + x] = x < 300 ? SURF.soil : x < 330 ? SURF.asphalt : x < 340 ? SURF.kerb_yb : SURF.footpath
  const r = infoRaster(s, () => 0, 0, 0), N = 512; let jumps = 0, open = 0, marked = 0; for (let z = 1; z < N - 1; z++) for (let x = 1; x < N - 1; x++) { const k = z * N + x, o = r[k * 4] & 31; if (r[k * 4] > 31) marked++; const q = k + 1; if ((r[q * 4] & 31) !== o) continue; const a = r[k * 4 + 2], b = r[q * 4 + 2]; if ((a < 128) !== (b < 128) && Math.abs(a - b) > 40) { jumps++; if (r[k * 4] < 32 || r[q * 4] < 32) open++ } }
  assert.ok(jumps > 400, `${jumps} jumps`); assert.equal(open, 0); assert.ok(marked < N * N * 0.03, `${marked} cells marked`) })

test('decks: no barrier stands across the middle of a road', { skip: !real }, () => {
  const D = JSON.parse(readFileSync(W + 'decks.json', 'utf8')), m = JSON.parse(readFileSync(W + 'height.json', 'utf8')), h = new Int16Array(read('height.bin')), height = (x: number, z: number) => h[Math.max(0, Math.min(m.nz - 1, Math.round((z - m.z0) / m.step))) * m.nx + Math.max(0, Math.min(m.nx - 1, Math.round((x - m.x0) / m.step)))] / 100
  const E: any[] = JSON.parse(readFileSync(W + 'roads.json', 'utf8')).edges, drive = E.map((e, i) => ({ ...e, i })).filter(e => e.cls !== 'foot'), under = drive.map(e => ({ pts: e.pts, w: e.w, cls: e.cls, surf: e.surf ?? 1, oneway: e.oneway, flat: !e.bridge && !e.tunnel && !(e.layer > 0), a: e.a, b: e.b })).filter(e => e.flat)
  const w = buildDecks(withRoads(D.decks ?? D, E), under as any, height).walls, G = new Map<string, number[]>(), C = 16, bad: string[] = []
  for (let k = 0; k < w.length; k += 6) for (let i = Math.floor(Math.min(w[k], w[k + 2]) / C); i <= Math.floor(Math.max(w[k], w[k + 2]) / C); i++) for (let j = Math.floor(Math.min(w[k + 1], w[k + 3]) / C); j <= Math.floor(Math.max(w[k + 1], w[k + 3]) / C); j++) { const q = i + '_' + j, l = G.get(q); if (l) l.push(k); else G.set(q, [k]) }
  for (const e of drive) for (let i = 0; i + 1 < e.pts.length; i++) { const [ax, ay, az] = e.pts[i], [bx, by, bz] = e.pts[i + 1], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 4)); for (let q = 0; q < n; q++) {
    const x0 = ax + (bx - ax) * q / n, z0 = az + (bz - az) * q / n, x1 = ax + (bx - ax) * (q + 1) / n, z1 = az + (bz - az) * (q + 1) / n, y = ay + (by - ay) * (q + 0.5) / n
    for (const k of G.get(Math.floor((x0 + x1) / 2 / C) + '_' + Math.floor((z0 + z1) / 2 / C)) ?? []) { if (w[k + 4] > y + 0.8 || w[k + 5] < y + 0.25) continue; const side = (ux: number, uz: number, vx: number, vz: number, px: number, pz: number) => (vx - ux) * (pz - uz) - (vz - uz) * (px - ux), a = w[k], b = w[k + 1], c = w[k + 2], d = w[k + 3]
      if (side(x0, z0, x1, z1, a, b) * side(x0, z0, x1, z1, c, d) < 0 && side(a, b, c, d, x0, z0) * side(a, b, c, d, x1, z1) < 0) bad.push(`edge ${e.i} ${e.name ?? e.cls} at ${x0.toFixed(0)}, ${z0.toFixed(0)}`) } } }
  assert.deepEqual([...new Set(bad)], [])
})

test('decks: a deck that changes its surface is cut there, with joints in the concrete only', () => {
  const pts = Array.from({ length: 31 }, (_, i) => [i * 4, 6, 0] as [number, number, number]), d = { id: 'two', kind: 'flyover', name: '', pts, w: 10.4, thick: 1.6, rail: 'crash', walk: [0, 0], level: 1, surf: 3, surfs: [[0, 3], [70.5, 1]], edge: 0 }
  const o = buildDecks([d] as any, [], () => 0), x: Record<number, [number, number]> = {}; let up = 0
  for (const { mesh: m } of o.chunks) for (let t = 0; t < m.index.length; t += 3) { const v = [0, 1, 2].map(k => m.index[t + k]), id = m.a[v[0] * 4], X = v.map(k => m.pos[k * 3]), Z = v.map(k => m.pos[k * 3 + 2]); if (id !== 1 && id !== 3 && id !== OV.JOINT && id !== OV.GRATE || m.nrm[v[0] * 4 + 1] < 100) continue
    if ((Z[1] - Z[0]) * (X[2] - X[0]) - (X[1] - X[0]) * (Z[2] - Z[0]) <= 0) up++; if (id === OV.JOINT && Math.abs(X[1] - X[0]) < 0.6 && Math.abs(X[2] - X[0]) < 0.6) continue /* the bridge's own cross joints */; const r = x[id] ??= [1e9, -1e9]; r[0] = Math.min(r[0], ...X); r[1] = Math.max(r[1], ...X) }
  assert.equal(up, 0, 'faces that look down'); assert.ok(Math.abs(x[3][1] - 70.5) < 0.1, `concrete ends at ${x[3][1]}`); assert.ok(Math.abs(x[1][0] - 70.5) < 0.1, `asphalt starts at ${x[1][0]}`); assert.ok(x[OV.JOINT][1] <= 70.6, `joints reach ${x[OV.JOINT][1]}`); assert.ok(x[OV.GRATE][0] > 68 && x[OV.GRATE][1] < 70.5, 'the drain lies on the concrete side')
})
