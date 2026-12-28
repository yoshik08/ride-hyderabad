// The seam in the east (x = 2230): Erragadda against HITEC City and, north of z = -2435, against Kondapur. As seam-north.ts for the seams in the north.
import assert from 'node:assert/strict'
import test from 'node:test'
import { loadWorld } from './ride-world.ts'
import { run } from './ride-run.ts'
import { binOf, jsonOf, LAND } from './land.ts'
import { inside } from './seam-north.ts'
import { Router } from '../src/game/route.ts'
import { NODE } from '../src/core/roads.ts'
import { rim } from '../src/core/geo.ts'
import { nearEdge } from '../src/bike/edge.ts'
import { Net } from '../src/traffic/net.ts'
import { SIGNALS } from '../src/traffic/places.ts'
import { unpackPlants } from '../src/veg/pack.ts'
const X = 2230, Z0 = -2656, Z1 = 332, W = await loadWorld({ solids: false }), R = W.roads, g = W.ground, K = LAND.findIndex(a => a.id === 'erragadda'), WEST = ['hitec', 'kondapur'].map(id => LAND.findIndex(a => a.id === id)), E0 = R.from[K]![1], of = (k: number, e: number) => e >= R.from[k]![1] && e < (R.from[k + 1]?.[1] ?? R.edges.length)
test('the ground has no step at the seam, nor where three areas meet', t => { let most = 0; const bad: string[] = []; for (let z = Z0 + 2; z < Z1 - 2; z += 0.5) for (let x = X - 6; x < X + 6; x += 0.25) { const d = Math.abs(g.base(x + 0.25, z) - g.base(x, z)); most = Math.max(most, d); if (d > 0.2 && g.surfaceAt(x, z) !== 21) bad.push(`${x}, ${z}: ${d.toFixed(2)}`) } t.diagnostic(`steepest 25 cm: ${most.toFixed(3)} m`); assert.deepEqual(bad.slice(0, 5), []) })
test('every tile on the seam holds both sides', () => { for (let j = -11; j <= 1; j++) { const s = g.surf.get('8_' + j)!; assert.ok(s); let empty = 0; for (let b = Math.max(0, (Z0 - j * 256) * 4); b < Math.min(1024, (Z1 - j * 256) * 4); b += 16) for (let a = 0; a < 1024; a += 16) if (!s[b * 1024 + a]) empty++; assert.ok(empty < 40, `tile 8_${j}: ${empty}`) } })
test('roads go on, and hang on their nodes', t => {
  let joined = 0; R.nodes.forEach((n, i) => { const E = [...R.out[i], ...R.in[i]]; if (E.some(e => of(K, e)) && E.some(e => WEST.some(k => of(k, e)))) joined++; if (Math.abs(n[0] - X) < 14 && n[2] > Z0 + 20 && n[2] < Z1 - 20) { assert.ok(!(n[3] & NODE.WORLD_EDGE), `node ${i} at ${n[0]}, ${n[2]} still ends the world`); if (n[3] & NODE.DEAD_END) for (const e of E) assert.ok(!/trunk|primary|secondary|tertiary|link/.test(R.edges[e].cls), `${R.edges[e].name} ends at ${n[0]}, ${n[2]}`) } }); t.diagnostic(`${joined} nodes joined`); assert.ok(joined >= 31)
  for (const e of R.edges) for (const [n, p] of [[R.nodes[e.a], e.pts[0]], [R.nodes[e.b], e.pts.at(-1)!]] as const) if (Math.abs(p[0] - X) < 60) assert.ok(Math.hypot(n[0] - p[0], n[2] - p[2]) < 0.6 && Math.abs(n[1] - p[1]) < 0.3, `edge ${e.id} hangs beside its node at ${p}`)
})
test('one can ride there from every older area, and back', () => { const r = new Router(R), at = ([x, z]: number[]) => ({ x, z }); for (const a of [[-60, 254], [-2930, -1185], [-1950, -3035], [1131, -5000]].map(at)) for (const b of [[5458, -1720], [4190, -2170], [2900, -1970], [4950, 200]].map(at)) for (const [p, q] of [[a, b], [b, a]]) { const w = r.find(p, q), far = Math.hypot(a.x - b.x, a.z - b.z); assert.ok(w, `no way ${JSON.stringify([p, q])}`); assert.ok(w!.len < far * 2.4 + 1500, `${w!.len.toFixed(0)} m for ${far.toFixed(0)} m ${JSON.stringify([p, q])}`) } })
test('traffic drives over it', async t => {
  const { loadGraph, marks, worldFile } = await import('./traffic-soak.ts'), { Signals } = await import('../src/traffic/signals.ts'), { TrafficSim } = await import('../src/traffic/sim.ts'), z0 = -2197 /* Allapur Road */, n = new Net(loadGraph(worldFile!), SIGNALS), s: any = new TrafficSim(n, new Signals(n), 150, 3); marks(s); s.world.hour = 18; Object.assign(s.me, { x: X, y: g.base(X, z0), z: z0, state: 1 }); s.populate(); s.warm(20)
  const last = new Float64Array(150).fill(NaN); let east = 0, west = 0, gone = 0; for (let k = 0; k < 120 * 30; k++) { s.step(1 / 30); for (let i = 0; i < 150; i++) { if (!s.on[i]) { if (Math.abs(last[i] - X) < 15 && Math.abs(s.z[i] - z0) < 70) gone++; last[i] = NaN; continue } const x = s.x[i]; if (Math.abs(x - last[i]) < 3) { if (last[i] < X && x >= X) east++; if (last[i] > X && x <= X) west++ } last[i] = x } } t.diagnostic(`${east} eastwards, ${west} westwards in two minutes, ${gone} taken away there`); assert.ok(east > 5 && west > 5); assert.ok(gone <= 2)
})
test('the border of the city does not brake at the seam, not even at its corner with Kondapur, and still does at the real edge', () => { for (const z of [Z0 + 130, -2436, -2435, -2434, -1200, Z1 - 130]) for (const x of [X - 30, X - 1, X, X + 1, X + 30]) { assert.ok(rim(x, z) > 90, `${x}, ${z}: ${rim(x, z)}`); assert.equal(nearEdge(x, z, 15, 0, 1, 0).max, Infinity); assert.equal(nearEdge(x, z, -15, 0, -1, 0).max, Infinity) } assert.ok(nearEdge(5732, -1200, 15, 0, 1, 0).max < 3); assert.ok(rim(2600, 400) < 0 && rim(2600, -2700) < 0) })
test('nothing stands twice', () => {
  const mid = (p: number[][]) => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length], B = [...WEST, K].map(k => (jsonOf(LAND[k], 'world/buildings/all.json') as any[]).map(b => ({ id: b.id, m: mid(b.p), p: b.p }))), ids = new Set(B.slice(0, 2).flat().map(b => b.id)); for (const b of B[2]) assert.ok(!ids.has(b.id), b.id + ' stands twice')
  const near = B.map(l => l.filter(b => Math.abs(b.m[0] - X) < 100 && b.m[1] > Z0 && b.m[1] < Z1)); for (const a of near.slice(0, 2).flat()) for (const b of near[2]) assert.ok(!inside(b.p, a.m) && !inside(a.p, b.m), `${a.id} and ${b.id}`)
  const cells = new Map<string, number>(); [...WEST, K].forEach(k => { const o = unpackPlants(binOf(LAND[k], 'world/scatter/plants_all.bin')); let i = 0; o.many.forEach((n, c) => { let some = 0; for (const end = i + n; i < end; i++) if (o.kind[i]) some++; const x = o.x0 + (c % o.nx) * 32, z = o.z0 + Math.floor(c / o.nx) * 32; if (some && x >= X - 32) { const key = `${x}_${z}`; assert.ok(!cells.has(key), 'two lists plant in cell ' + key); cells.set(key, k) } }) })
})
/** 100 m inside the area the corner of a real house stands 30 cm from the bend of a lane 3.4 m wide. */
const KNOWN = /last build w751771282 /
for (const [id, v] of [['bullet', 99], ['bullet', 4], ['scooter', 99], ['scooter', 3.5], ['cycle', 99], ['cycle', 3]] as const) test(`a ${id} at ${v === 99 ? 'full speed' : v + ' m/s'} over every road that crosses the seam, both ways`, async t => { const q = await run('seam-ride.ts', id, v, 'erragadda'); t.diagnostic(`${q.routes} rides over ${q.seams} streets, ${q.km} km`); assert.ok(q.seams >= 31); assert.deepEqual(q.steps, []); assert.deepEqual(q.bad.filter((b: string) => !KNOWN.test(b)), []) })
void E0
