// Nothing solid in the lanes of Gachibowli, and room at every place where one stops. Houses, landmarks, props and plants come from their own code (ride-world.ts).
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadWorld, tags, toX, toZ } from './gachibowli-world.ts'
const { Router } = await import('../src/game/route.ts'), { Atlas, halt } = await import('../src/game/atlas.ts'), SECRETS = (await import('../src/game/secrets.ts')).SECRETS.filter(s => s.id.startsWith('g-')), { start } = await import('../src/districts/active.ts'), { TAG0 } = await import('./ride-world.ts')
const W = await loadWorld(), { roads, solids, ground } = W, r = new Router(roads), atlas = new Atlas(r)
/** nearest thing that a rider at height y would touch: metres and what */
function near(x: number, z: number, y: number, reach = 6): [number, string] {
  const q = solids.query(x, z, reach), d = solids.data; let gap = 99, who = ''
  for (let i = 0; i < q.n; i++) { const k = q.idx[i] * 10; if (d[k + 6] > y + 1.6 || d[k + 7] < y + 0.25) continue; const ax = d[k + 1] - x, az = d[k + 2] - z, dx = d[k + 3] - d[k + 1], dz = d[k + 4] - d[k + 2], f = Math.max(0, Math.min(1, -(ax * dx + az * dz) / (dx * dx + dz * dz || 1))), g = Math.hypot(ax + dx * f, az + dz * f) - d[k + 5]; if (g < gap) { gap = g; who = tags[d[k + 8] - TAG0] ?? String(d[k + 8]) } }
  return [gap, who]
}
test('the middle and the left lane of every road are free', t => {
  const by = new Map<string, string[]>(); let metres = 0, main = 0
  for (const e of roads.edges.slice(roads.from[1]![1])) { if (e.cls === 'foot' || e.tunnel) continue; const big = !['service', 'residential'].includes(e.cls)
    for (let i = 1; i < e.pts.length; i++) { const a = e.pts[i - 1], b = e.pts[i], L = Math.hypot(b[0] - a[0], b[2] - a[2]); if (L < 0.01) continue; metres += L; const nx = -(b[2] - a[2]) / L, nz = (b[0] - a[0]) / L
      for (let s = 0; s < L; s += 1) for (const o of big ? [0, -e.w / 2 + 1.2, e.w / 2 - 1.2] : [0]) { const x = a[0] + (b[0] - a[0]) * s / L + nx * o, z = a[2] + (b[2] - a[2]) * s / L + nz * o, y = a[1] + (b[1] - a[1]) * s / L; if (x > -2240 || x < -4705 || z < -1698 || z > 702) continue; const [g, who] = near(x, z, y, 3); if (g < 0.45) { const k = who.replace(/ [vwr][\da-f]+$/, ''), l = by.get(k) ?? []; l.push(`${e.name || e.cls} ${x.toFixed(0)},${z.toFixed(0)} ${who}`); by.set(k, l); if (big) main++ } } } }
  t.diagnostic(`${(metres / 1000).toFixed(0)} km looked at`); for (const [k, l] of by) t.diagnostic(`${k}: ${l.length} m, e.g. ${[l[0], l[l.length >> 1], l.at(-1)].join(' | ')}`)
  assert.ok(main === 0, `${main} m of the larger roads are blocked`); assert.ok([...by.values()].reduce((s, l) => s + l.length, 0) < 40, 'lanes blocked')
})
test('room at every stop, every find and the start', () => {
  const bad: string[] = []; for (const [id, h] of atlas.halts) { if (h.x > -2230) continue; const [g, who] = near(h.x, h.z, h.y); if (g < 0.8) bad.push(`${id}: ${who} ${g.toFixed(1)} m`) }
  for (const s of SECRETS) { const h = halt(r, s.id, s.x, s.z), [g, who] = near(h.x, h.z, h.y); if (g < 0.8) bad.push(`find ${s.id}: ${who}`) }
  const x = toX(start.lon), z = toZ(start.lat), [g, who] = near(x, z, ground.base(x, z)); if (g < 1.5) bad.push('start: ' + who); assert.deepEqual(bad, [])
})
