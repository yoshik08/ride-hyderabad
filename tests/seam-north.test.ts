// The seam between HITEC City and Kondapur (z = -2435): as tests/seam.test.ts for the one in the west.
import assert from 'node:assert/strict'
import test from 'node:test'
import { loadWorld } from './ride-world.ts'
import { run } from './ride-run.ts'
import { binOf, jsonOf, LAND } from './land.ts'
import { Router } from '../src/game/route.ts'
import { NODE } from '../src/core/roads.ts'
import { rim } from '../src/core/geo.ts'
import { nearEdge } from '../src/bike/edge.ts'
import { Net } from '../src/traffic/net.ts'
import { SIGNALS } from '../src/traffic/places.ts'
import { unpackPlants } from '../src/veg/pack.ts'
const Z = -2435, W = await loadWorld({ solids: false }), R = W.roads, g = W.ground, K = LAND.findIndex(a => a.id === 'kondapur'), [N0, E0] = R.from[K]!, hitecE = R.from[1]![1]
test('the ground has no step at the seam', t => { let most = 0; const bad: string[] = []; for (let x = -2228; x < 2228; x += 0.5) for (let z = Z - 6; z < Z + 6; z += 0.25) { const d = Math.abs(g.base(x, z + 0.25) - g.base(x, z)); most = Math.max(most, d); if (d > 0.2 && g.surfaceAt(x, z) !== 21) bad.push(`${x}, ${z}: ${d.toFixed(2)}`) } t.diagnostic(`steepest 25 cm: ${most.toFixed(3)} m`); assert.deepEqual(bad.slice(0, 5), []) })
test('every tile on the seam holds both sides', () => { for (let i = -9; i <= 8; i++) { const s = g.surf.get(i + '_-10')!; assert.ok(s); let empty = 0; for (let b = 0; b < 1024; b += 16) for (let a = i === -9 ? 304 : 0; a < (i === 8 ? 720 : 1024); a += 16) if (!s[b * 1024 + a]) empty++; assert.ok(empty < 40, `tile ${i}_-10: ${empty}`) } })
test('roads go on, and hang on their nodes', t => {
  let joined = 0; R.nodes.forEach((n, i) => { const E = [...R.out[i], ...R.in[i]], over = E.some(e => e < hitecE) && E.some(e => e >= E0); if (over) joined++; if (Math.abs(n[2] - Z) < 14 && Math.abs(n[0]) < 2210) { assert.ok(!(n[3] & NODE.WORLD_EDGE), `node ${i} at ${n[0]} still ends the world`); if (n[3] & NODE.DEAD_END) for (const e of E) assert.ok(!/trunk|primary|secondary|tertiary|link/.test(R.edges[e].cls), `${R.edges[e].name} ends at ${n[0]}, ${n[2]}`) } }); t.diagnostic(`${joined} nodes joined, first of the area ${N0}`); assert.ok(joined >= 50)
  for (const e of R.edges) for (const [n, p] of [[R.nodes[e.a], e.pts[0]], [R.nodes[e.b], e.pts.at(-1)!]] as const) if (Math.abs(p[2] - Z) < 60) assert.ok(Math.hypot(n[0] - p[0], n[2] - p[2]) < 0.6 && Math.abs(n[1] - p[1]) < 0.3, `edge ${e.id} hangs beside its node at ${p}`)
})
test('one can ride between all three areas, there and back', t => { const r = new Router(R), at = (x: number, z: number) => ({ x, z }); for (const a of [at(-60, 254), at(-1800, -1500), at(-2930, -1185)]) for (const b of [at(-1950, -3035), at(-951, -3649), at(230, -3400), at(1237, -4181)]) for (const [p, q] of [[a, b], [b, a]]) { const w = r.find(p, q), far = Math.hypot(a.x - b.x, a.z - b.z); assert.ok(w, `no way ${JSON.stringify([p, q])}`); assert.ok(w!.len < far * 2.4 + 1500, `${w!.len.toFixed(0)} m for ${far.toFixed(0)} m ${JSON.stringify([p, q])}`) } t.diagnostic(`start to HITEX ${r.find(at(-60, 254), at(-951, -3649))!.len.toFixed(0)} m`) })
test('traffic drives over it', async t => {
  const { loadGraph, marks, worldFile } = await import('./traffic-soak.ts'), { Signals } = await import('../src/traffic/signals.ts'), { TrafficSim } = await import('../src/traffic/sim.ts'), n = new Net(loadGraph(worldFile!), SIGNALS), s: any = new TrafficSim(n, new Signals(n), 150, 3); marks(s); s.world.hour = 18; Object.assign(s.me, { x: -1766, y: 30, z: Z, state: 1 }); s.populate(); s.warm(20)
  const last = new Float64Array(150).fill(NaN); let up = 0, down = 0, gone = 0; for (let k = 0; k < 120 * 30; k++) { s.step(1 / 30); for (let i = 0; i < 150; i++) { if (!s.on[i]) { if (Math.abs(last[i] - Z) < 15 && Math.abs(s.x[i] + 1766) < 120) gone++; last[i] = NaN; continue } const z = s.z[i]; if (Math.abs(z - last[i]) < 3) { if (last[i] > Z && z <= Z) up++; if (last[i] < Z && z >= Z) down++ } last[i] = z } } t.diagnostic(`${up} northwards, ${down} southwards in two minutes, ${gone} taken away there`); assert.ok(up > 15 && down > 5 /* southwards only the underpass is near */); assert.ok(gone <= 2)
})
test('the border of the city does not brake at the seam, and still does at the real edge', () => { for (const x of [-2100, -662, 200, 2100]) for (const z of [Z - 30, Z - 1, Z, Z + 1, Z + 30]) { assert.ok(rim(x, z) > 90, `${x}, ${z}: ${rim(x, z)}`); assert.equal(nearEdge(x, z, 0, -15, 0, -1).max, Infinity); assert.equal(nearEdge(x, z, 0, 15, 0, 1).max, Infinity) } assert.ok(nearEdge(0, -4327, 0, -15, 0, -1).max < 3); assert.ok(rim(-2300, -3000) < 0) })
test('nothing stands twice', () => {
  const mid = (p: number[][]) => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length], B = [LAND[0], LAND[K]].map(a => (jsonOf(a, 'world/buildings/all.json') as any[]).map(b => ({ id: b.id, m: mid(b.p), p: b.p }))), ids = new Set(B[0].map(b => b.id)); for (const b of B[1]) assert.ok(!ids.has(b.id), b.id + ' stands twice')
  const inside = (p: number[][], [x, z]: number[]) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c }, near = B.map(l => l.filter(b => Math.abs(b.m[1] - Z) < 100)); for (const a of near[0]) for (const b of near[1]) assert.ok(!inside(b.p, a.m) && !inside(a.p, b.m), `${a.id} and ${b.id}`)
  const cells = new Map<string, number>(); [0, K].forEach(k => { const o = unpackPlants(binOf(LAND[k], 'world/scatter/plants_all.bin')); let i = 0; o.many.forEach((n, c) => { let some = 0; for (const end = i + n; i < end; i++) if (o.kind[i]) some++; if (some) { const key = `${o.x0 + (c % o.nx) * 32}_${o.z0 + Math.floor(c / o.nx) * 32}`; assert.ok(!cells.has(key), 'two lists plant in cell ' + key); cells.set(key, k) } }) })
})
/** What the test rider touches there stood or lay like that in HITEC City before the join: a house at the corner of a lane 3.4 m wide, and two lines of Hitex Road on top of each other. */
const KNOWN = /last build w356548251 |^tertiary Hitex Road x -6\d\d (west|east): fall: lowside - \(-6\d\d(\.\d)?, -23\d\d/
for (const [id, v] of [['bullet', 99], ['bullet', 4], ['scooter', 99], ['scooter', 3.5], ['cycle', 99], ['cycle', 3]] as const) test(`a ${id} at ${v === 99 ? 'full speed' : v + ' m/s'} over every road that crosses the seam, both ways`, async t => { const q = await run('seam-ride.ts', id, v, 'kondapur'); t.diagnostic(`${q.routes} rides over ${q.seams} streets, ${q.km} km`); assert.ok(q.seams >= 48); assert.deepEqual(q.steps, []); assert.deepEqual(q.bad.filter((b: string) => !KNOWN.test(b)), []) })
