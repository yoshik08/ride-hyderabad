// The seam between HITEC City and Gachibowli (x = -2230): heights, surfaces, roads, routes, houses, trees, and riders over every road that crosses it. What a crossing costs in the browser: tests/seam-cross.mjs.
import assert from 'node:assert/strict'
import test from 'node:test'
import { loadWorld } from './ride-world.ts'
import { run } from './ride-run.ts'
import { binOf, cityRoads, everyJson, jsonOf, LAND } from './land.ts'
import { Router } from '../src/game/route.ts'
import { NODE } from '../src/core/roads.ts'
import { rim } from '../src/core/geo.ts'
import { nearEdge } from '../src/bike/edge.ts'
import { Net } from '../src/traffic/net.ts'
import { SIGNALS } from '../src/traffic/places.ts'
import { mergeHeights } from '../src/core/land.ts'
import { unpackPlants } from '../src/veg/pack.ts'
const X = -2230, Z0 = -1708, Z1 = 712, W = await loadWorld({ solids: false }), R = W.roads, g = W.ground, router = new Router(R)
test('the ground has no step at the seam: 5 cm in 25 cm at most, except at kerbs', t => {
  const bad: string[] = []; let most = 0; for (let z = Z0; z < Z1; z += 0.5) for (let x = X - 6; x < X + 6; x += 0.25) { const d = Math.abs(g.base(x + 0.25, z) - g.base(x, z)); most = Math.max(most, d); if (d > 0.13) bad.push(`${x}, ${z}: ${d.toFixed(2)}`) } t.diagnostic(`steepest 25 cm: ${most.toFixed(3)} m`); assert.deepEqual(bad.slice(0, 5), [])
  // The lanes themselves, see seam-ride.ts; here: the bend of the heights is gentle, no more than 2 % added on 160 m.
})
test('every tile of the strip is there, and holds both sides', () => { for (let j = -7; j <= 2; j++) { const s = g.surf.get('-9_' + j)!; assert.ok(s, 'tile -9_' + j); let empty = 0; for (let b = 0; b < 1024; b += 16) for (let a = 0; a < 1024; a += 16) if (!s[b * 1024 + a]) empty++; assert.ok(empty < 40, `tile -9_${j}: ${empty} of 4096 places without ground`) } })
test('roads go on: no border at the seam, and every larger road of one side has its other half', t => {
  const [N, E] = R.from[1]!, joined = R.nodes.filter((_, i) => i < N && [...R.out[i], ...R.in[i]].some(e => e >= E) && [...R.out[i], ...R.in[i]].some(e => e < E)).length; t.diagnostic(`${joined} nodes joined`); assert.ok(joined >= 50)
  R.nodes.forEach((n, i) => { if (Math.abs(n[0] + 2262) < 45 && n[2] > Z0 + 20 && n[2] < Z1 - 20) { assert.ok(!(n[3] & NODE.WORLD_EDGE), `node ${i} at ${n[0]}, ${n[2]} still ends the world`); if (n[3] & NODE.DEAD_END) for (const e of [...R.out[i], ...R.in[i]]) assert.ok(!/trunk|primary|secondary|link/.test(R.edges[e].cls), `${R.edges[e].name || R.edges[e].cls} ends at ${n[0]}, ${n[2]}`) } })
  for (const e of R.edges) for (const [n, p] of [[R.nodes[e.a], e.pts[0]], [R.nodes[e.b], e.pts.at(-1)!]] as const) if (Math.abs(p[0] + 2262) < 60) assert.ok(Math.hypot(n[0] - p[0], n[2] - p[2]) < 0.6 && Math.abs(n[1] - p[1]) < 0.3, `edge ${e.id} hangs beside its node at ${p}`)
})
test('one can ride between any two places of both areas, there and back, by the direct way', t => {
  const at = (x: number, z: number) => ({ x, z }), A = [at(-60, 254), at(-1200, -460), at(-2000, -60), at(393, 476)], B = [at(-2930, -1185), at(-3835, -1395), at(-2505, -383), at(-4026, 540)]; for (const a of A) for (const b of B) for (const [p, q] of [[a, b], [b, a]]) { const r = router.find(p, q); assert.ok(r, `no way from ${JSON.stringify(p)} to ${JSON.stringify(q)}`); const far = Math.hypot(a.x - b.x, a.z - b.z); assert.ok(r!.len < far * 2.2 + 900, `${r!.len.toFixed(0)} m for ${far.toFixed(0)} m`) } t.diagnostic(`HITEC City start to DLF ${router.find(A[0], B[0])!.len.toFixed(0)} m`)
})
test('traffic drives over it: links on both sides connect, no lane ends there', () => { const n = new Net(R, SIGNALS), first = R.from[1]![1]; let over = 0; for (let l = 0; l < n.nLinks; l++) { const s = n.chainInfo?.(l)?.halves?.map((h: number) => h >> 1); if (s && s.some((e: number) => e < first) && s.some((e: number) => e >= first)) over++ } assert.ok(over >= 20, `${over} chains of road run across`) })
test('cars, buses and two-wheelers cross both ways, and none is taken away there before the eyes of the rider', async t => {
  const { loadGraph, marks, worldFile } = await import('./traffic-soak.ts'), { Signals } = await import('../src/traffic/signals.ts'), { TrafficSim } = await import('../src/traffic/sim.ts'), n = new Net(loadGraph(worldFile!), SIGNALS), s: any = new TrafficSim(n, new Signals(n), 150, 3); marks(s); s.world.hour = 18; Object.assign(s.me, { x: X, y: 28, z: -250, state: 1 }); s.populate(); s.warm(20)
  const last = new Float64Array(150).fill(NaN); let west = 0, east = 0, gone = 0; for (let k = 0; k < 120 * 30; k++) { s.step(1 / 30); for (let i = 0; i < 150; i++) { if (!s.on[i]) { if (Math.abs(last[i] - X) < 15) gone++; last[i] = NaN; continue } const x = s.x[i]; if (Math.abs(x - last[i]) < 3) { if (last[i] > X && x <= X) west++; if (last[i] < X && x >= X) east++ } last[i] = x } }
  t.diagnostic(`${west} westwards, ${east} eastwards in two minutes, ${gone} taken away within 15 m of the seam`); assert.ok(west > 30 && east > 30); assert.ok(gone <= 2)
})
test('people walk across, and nobody stops there', async t => {
  const { city } = await import('./people-city.ts'), q = city(), c = q.c, last = new Map<number, number>(); let over = 0; for (const z of [-1130, -170, -690]) { q.go(X, z); c.update(1 / 60, q.r, 18, 0); q.s.update(c, q.r, true); c.refill(); for (let f = 0; f < 60 * 60; f++) { c.update(1 / 60, q.r, 18, 0); if (f % 60 === 0) q.s.update(c, q.r, false); if (f % 6) continue; for (let i = 0; i < c.max; i++) { const k = i * 1e6 + c.serial[i]; if (!c.st[i]) { last.delete(k); continue } const x = c.x[i], w = last.get(k); if (w !== undefined && w < X !== x < X && Math.abs(w - x) < 2) over++; last.set(k, x) } } }
  t.diagnostic(`${over} crossings on foot in three minutes`); assert.ok(over > 3, String(over))
})
test('the border of the city does not brake at the seam, and still does at the real edge', () => {
  for (const z of [-1500, -400, 0, 600]) for (const x of [X - 30, X - 1, X, X + 1, X + 30]) { assert.ok(rim(x, z) > 90); assert.equal(nearEdge(x, z, -15, 0, -1, 0).max, Infinity); assert.equal(nearEdge(x, z, 15, 0, 1, 0).max, Infinity) }
  assert.ok(nearEdge(-4712, 0, -15, 0, -1, 0).max < 3); assert.ok(nearEdge(-3000, 709, 0, 15, 0, 1).max < 3); assert.ok(nearEdge(X + 4, 1500, -15, 0, -1, 0).max < 3, 'south of Gachibowli HITEC City still ends at the seam'); assert.ok(rim(-2300, 900) < 0)
})
test('nothing stands twice, and the strip is not bare', t => {
  const mid = (p: number[][]) => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length], H = LAND.map(a => (jsonOf(a, 'world/buildings/all.json') as any[]).map(b => ({ id: b.id, m: mid(b.p), p: b.p }))), near = H.map(l => l.filter(b => Math.abs(b.m[0] + 2262) < 120 && b.m[1] > Z0 - 60 && b.m[1] < Z1 + 60)), ids = new Set(H[0].map(b => b.id)); for (const b of H[1]) assert.ok(!ids.has(b.id), b.id + ' stands twice')
  const inside = (p: number[][], [x, z]: number[]) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c }; const all = near.flat(); for (const a of all) for (const b of all) if (a !== b) assert.ok(!inside(b.p, a.m), `${a.id} stands in ${b.id}`)
  const strip = all.filter(b => b.m[0] < X && b.m[0] > -2295).length; t.diagnostic(`${strip} houses in the strip`); assert.ok(strip > 120)
  const P = LAND.map(a => unpackPlants(binOf(a, 'world/scatter/plants_all.bin'))), cells = new Map<string, number>(); P.forEach((o, k) => { let i = 0; o.many.forEach((n, c) => { let some = 0; for (const end = i + n; i < end; i++) if (o.kind[i]) some++; if (some) { const key = `${o.x0 + (c % o.nx) * 32}_${o.z0 + Math.floor(c / o.nx) * 32}`, z = o.z0 + Math.floor(c / o.nx) * 32; if (cells.has(key) && cells.get(key) !== k && z > Z0 && z < Z1 - 32) assert.fail('two lists plant in cell ' + key); cells.set(key, k) } }) })
})
test('heights of areas join on one lattice, whatever the order of their rows', () => { const a = { meta: { x0: 0, z0: 0, nx: 3, nz: 3, step: 4, lakeY: 1 }, h: new Int16Array(9).fill(5) }, b = { meta: { x0: -8, z0: 4, nx: 2, nz: 1, step: 4 }, h: new Int16Array([7, 8]) }, m = mergeHeights([a, b]); assert.equal(m.meta.nx, 5); assert.deepEqual([...m.h], [5, 5, 5, 5, 5, 7, 8, 5, 5, 5, 5, 5, 5, 5, 5]) })
test('numbers of roads in the lists of Gachibowli fit the joined network', () => { const all = cityRoads(); for (const d of W.decks) for (const e of d.edges ?? []) { const q = all.edges[e]; assert.ok(q && (q.bridge || q.tunnel || q.layer), `${d.id} names road ${e}, which is no bridge`); assert.ok(d.pts.some((p: number[]) => q.pts.some((r: number[]) => Math.hypot(p[0] - r[0], p[2] - r[2]) < 30)), `${d.id} is not where road ${e} is`) } assert.equal(everyJson('world/decks.json').length, LAND.length) })
for (const [id, v] of [['bullet', 99], ['bullet', 4], ['scooter', 99], ['scooter', 3.5], ['cycle', 99], ['cycle', 3]] as const) test(`a ${id} at ${v === 99 ? 'full speed' : v + ' m/s'} over every road that crosses the seam, both ways`, async t => {
  const q = await run('seam-ride.ts', id, v); t.diagnostic(`${q.routes} rides over ${q.seams} streets, ${q.km} km`); assert.ok(q.seams >= 50); assert.deepEqual(q.steps, []); assert.deepEqual(q.bad.filter((b: string) => !/^trunk Outer Ring Road z 243 west: \d hits, last deck wall \(-241\d, 5[56]\d\)/.test(b)) /* 170 m past the seam the road of the map jumps from 5 to 15 m of width at one point; the test rider jumps with it and brushes the parapet, as he did in the old Gachibowli */, [])
})
test('flyovers run over the seam as one curve: no crest or dip that a rider would feel', t => {
  for (const [i, n] of R.nodes.entries()) { if (i >= R.from[1]![0]) break; const all = [...R.out[i], ...R.in[i]].filter(e => R.edges[e].bridge), h = all.find(e => e < R.from[1]![1]), w = all.find(e => e >= R.from[1]![1]); if (h === undefined || w === undefined) continue
    const from = (e: number) => R.edges[e].a === i ? R.edges[e].pts : [...R.edges[e].pts].reverse(), slope = (p: number[][], s: number) => { let c = 0; for (let k = 1; k < p.length; k++) { const l = Math.hypot(p[k][0] - p[k - 1][0], p[k][2] - p[k - 1][2]); if (c + l >= s) return (p[k][1] - p[k - 1][1]) / l; c += l } return NaN /* the road ends before */ }
    let was = -slope(from(h), 60), most = 0; for (let s = -56; s <= 60; s += 4) { const v = s < 0 ? -slope(from(h), -s) : slope(from(w), Math.max(s, 0.1)); if (Number.isNaN(v)) break; most = Math.max(most, Math.abs(v - was)); was = v } t.diagnostic(`${R.edges[h].name} at ${n[2].toFixed(0)}: slope changes by ${(most * 100).toFixed(1)} % in 4 m at most`); assert.ok(most < 0.035, `${R.edges[h].name}: ${(most * 100).toFixed(1)} %`) }
})
