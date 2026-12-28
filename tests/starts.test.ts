// Every start of the one city: on a road, looking along it on the left side, and free ahead.
import assert from 'node:assert/strict'
import test from 'node:test'
import { loadWorld } from './ride-world.ts'
import { DISTRICTS, LAND, STARTS } from '../src/districts/active.ts'
import { toX, toZ } from '../src/core/geo.ts'
const W = await loadWorld()
for (const a of LAND) test(`the ride begins on a road in ${a.name}`, t => {
  const s = STARTS[a.district], x = toX(s.lon), z = toZ(s.lat), h = s.heading * Math.PI / 180, dx = Math.sin(h), dz = -Math.cos(h); let best = { d: 1e9, i: 0, turn: 9, w: 0, name: '', side: 0 }
  for (const e of W.roads.edges) { if (e.cls === 'foot') continue; for (let k = 0; k + 1 < e.pts.length; k++) { const p = e.pts[k], q = e.pts[k + 1], ex = q[0] - p[0], ez = q[2] - p[2], l = Math.hypot(ex, ez); if (l < 0.01) continue; const f = Math.max(0, Math.min(1, ((x - p[0]) * ex + (z - p[2]) * ez) / (l * l))), d = Math.hypot(p[0] + ex * f - x, p[2] + ez * f - z); if (d < best.d) { let c = (ex * dx + ez * dz) / l; if (!e.oneway) c = Math.abs(c); best = { d, i: e.id, turn: Math.acos(Math.min(1, Math.max(-1, c))) * 180 / Math.PI, w: e.w, name: e.name, side: (dx * (z - p[2] - ez * f) - dz * (x - p[0] - ex * f)) } } } }
  t.diagnostic(`${best.name}: ${best.d.toFixed(1)} m from the middle of a road ${best.w} m wide, ${best.turn.toFixed(0)} degrees off`); assert.ok(best.d < best.w / 2 - 0.4, 'not on the road'); assert.ok(W.roads.edges[best.i].oneway || best.side < -0.5, 'on the wrong side'); assert.ok(best.turn < 25, 'looks across the road, or against the traffic')
  const S = W.solids.data, y = W.ground.base(x, z); for (let m = 0; m <= 25; m += 0.5) { const u = x + dx * m, v = z + dz * m, q = W.solids.query(u, v, 0.6); for (let i = 0; i < q.n; i++) { const k = q.idx[i] * 10; if (S[k + 6] > y + 2.2 || S[k + 7] < y + 0.25) continue; const ex = S[k + 3] - S[k + 1], ez = S[k + 4] - S[k + 2], f = Math.max(0, Math.min(1, ((u - S[k + 1]) * ex + (v - S[k + 2]) * ez) / (ex * ex + ez * ez || 1))); assert.ok(Math.hypot(S[k + 1] + ex * f - u, S[k + 2] + ez * f - v) - S[k + 5] > 0.5, `something solid ${m} m ahead`) } }
})
test('every area of the menu has a start', () => { for (const d of DISTRICTS) assert.ok(STARTS[d.id], d.name) })
