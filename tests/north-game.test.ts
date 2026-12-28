// Places and errands of Kondapur, Hafeezpet and Erragadda on the roads of the joined city, and room to stop at each.
import assert from 'node:assert/strict'
import test from 'node:test'
import { cityRoads } from './land.ts'
import { RoadGraph } from '../src/core/roads.ts'
import { rim } from '../src/core/geo.ts'
import { Router } from '../src/game/route.ts'
import { Atlas, halt } from '../src/game/atlas.ts'
import { OF_AREA, PLACES } from '../src/game/places.ts'
import { KONDAPUR_JOBS } from '../src/districts/kondapur/jobs.ts'
import { HAFEEZPET_JOBS } from '../src/districts/hafeezpet/jobs.ts'
import { ERRAGADDA_JOBS } from '../src/districts/erragadda/jobs.ts'
import { JOBS } from '../src/game/jobs.ts'
import { AWARDS } from '../src/game/awards.ts'
const g = new RoadGraph(); g.load(cityRoads()); const r = new Router(g), atlas = new Atlas(r), home = halt(r, 'home', -60, 254)
const HERE = [...OF_AREA.kondapur!, ...OF_AREA.hafeezpet!, ...OF_AREA.erragadda!]
test('every place and errand can be ridden to and back from', t => {
  const bad: string[] = []; for (const p of HERE) { const h = atlas.get(p.id); t.diagnostic(`${p.id}: ${h.off.toFixed(0)} m from the road`); if (rim(p.x, p.z) < 20) bad.push(p.id + ' outside'); if (h.off > 150) bad.push(`${p.id} ${h.off.toFixed(0)} m from the road`); if (!r.find(home, h) || !r.find(h, home)) bad.push(p.id + ' cut off') }
  for (const j of [...KONDAPUR_JOBS, ...HAFEEZPET_JOBS, ...ERRAGADDA_JOBS]) { let a = atlas.get(j.from), len = 0; for (const s of j.to) { const b = atlas.get(s.at), q = r.find(a, b); if (!q) { bad.push(`${j.id}: no way to ${s.at}`); break } len += q.len; a = b } t.diagnostic(`${j.id} ${len.toFixed(0)} m`); if (len < 250 || len > 8000) bad.push(`${j.id} is ${len.toFixed(0)} m long`) } assert.deepEqual(bad, [])
})
test('names are used once in the whole city', () => { for (const l of [PLACES, JOBS, AWARDS] as readonly (readonly { id: string }[])[]) assert.equal(new Set(l.map(q => q.id)).size, l.length) })
test('room at every stop', async () => { const { loadWorld } = await import('./ride-world.ts'), W = await loadWorld(), bad: string[] = []; for (const p of HERE) { const h = atlas.get(p.id), q = W.solids.query(h.x, h.z, 0.7), d = W.solids.data; for (let i = 0; i < q.n; i++) { const k = q.idx[i] * 10; if (d[k + 6] > h.y + 1.6 || d[k + 7] < h.y + 0.25) continue; const ex = d[k + 3] - d[k + 1], ez = d[k + 4] - d[k + 2], f = Math.max(0, Math.min(1, ((h.x - d[k + 1]) * ex + (h.z - d[k + 2]) * ez) / (ex * ex + ez * ez || 1))); if (Math.hypot(d[k + 1] + ex * f - h.x, d[k + 2] + ez * f - h.z) - d[k + 5] < 0.7) bad.push(p.id) } } assert.deepEqual(bad, []) })
test('every street name has room on the sheet of name boards', async t => { const { boardNames } = await import('../src/props/pack.ts'), { NAMES } = await import('../src/props/atlas-layout.ts'), { everyJson } = await import('./land.ts'), q: any = boardNames(everyJson('world/scatter/props_names.json').map((n: any) => n.names)); t.diagnostic(`${q.names.length} of ${NAMES.max}`); assert.ok(q.names.length <= NAMES.max) })
