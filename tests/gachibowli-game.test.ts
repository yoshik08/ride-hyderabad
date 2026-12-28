// Places, errands, courses and finds of Gachibowli on the roads of the joined city.
import test from 'node:test'
import assert from 'node:assert/strict'
import { toX, toZ } from './gachibowli-world.ts'
const { rim } = await import('../src/core/geo.ts'), { cityRoads } = await import('./land.ts')
const { RoadGraph } = await import('../src/core/roads.ts'), { Router, join } = await import('../src/game/route.ts'), { Atlas, halt } = await import('../src/game/atlas.ts')
const { OF_AREA } = await import('../src/game/places.ts'), { GACHIBOWLI_JOBS: JOBS } = await import('../src/districts/gachibowli/jobs.ts'), SECRETS = (await import('../src/game/secrets.ts')).SECRETS.filter(s => s.id.startsWith('g-')), { GACHIBOWLI_TRIALS: TRIALS } = await import('../src/districts/gachibowli/routes.ts'), { VIA, course, medals, viaSpots } = await import('../src/game/trials.ts')
const PLACES = OF_AREA.gachibowli!
const { start } = await import('../src/districts/active.ts'), { END, LESSONS } = await import('../src/game/first.ts'), { AWARDS } = await import('../src/game/awards.ts')
const g = new RoadGraph(); g.load(cityRoads()); const r = new Router(g), atlas = new Atlas(r), home = halt(r, 'home', toX(start.lon), toZ(start.lat))
test('every place, find and job can be ridden to and back from', t => {
  const bad: string[] = [], inside = (p: { x: number; z: number }) => rim(p.x, p.z) > 20; assert.equal(new Set(PLACES.map(p => p.id)).size, PLACES.length)
  for (const p of PLACES) { const h = atlas.get(p.id); t.diagnostic(`${p.id}: ${h.x.toFixed(0)},${h.z.toFixed(0)}, ${h.off.toFixed(0)} m off`); if (!inside(p)) bad.push(p.id + ' outside'); if (h.off > 110) bad.push(`${p.id} ${h.off.toFixed(0)} m from the road`); if (!r.find(home, h) || !r.find(h, home)) bad.push(p.id + ' cut off'); if (!p.fact || p.fact.length > 150 || (p.te && !/^[\u0C00-\u0C7F\u200C\s.-]+$/.test(p.te))) bad.push(p.id + ' words') }
  for (const s of SECRETS) { const h = halt(r, s.id, s.x, s.z); if (h.off > 12) bad.push(`find ${s.id} ${h.off.toFixed(0)} m off`); if (!inside(s) || !r.find(home, h) || !r.find(h, home)) bad.push('find ' + s.id + ' cut off') }
  for (const j of JOBS) { let a = atlas.get(j.from), len = 0; for (const s of j.to) { const b = atlas.get(s.at), q = r.find(a, b); if (!q) { bad.push(`${j.id}: no way to ${s.at}`); break } len += q.len; a = b } t.diagnostic(`${j.id} ${len.toFixed(0)} m`); if (len < 250 || len > 5500) bad.push(`${j.id} is ${len.toFixed(0)} m long`) }
  assert.deepEqual(bad, [])
})
test('courses have no gap and a sensible length', t => {
  for (const d of TRIALS) { const legs = r.chain(viaSpots(d), 'scooter', VIA); assert.ok(legs, d.id + ' has a gap'); const c = course(d, legs), R = join(legs); t.diagnostic(`${d.id} ${R.len.toFixed(0)} m, ${c.gates.length} gates, ${JSON.stringify(medals(c.route, 'scooter'))}`); assert.ok(R.len > 800 && R.len < 6500, d.id + ' ' + R.len)
    for (let i = 2; i + 2 < R.n; i++) { const a = Math.atan2(R.x[i] - R.x[i - 1], R.z[i] - R.z[i - 1]), b = Math.atan2(R.x[i + 1] - R.x[i], R.z[i + 1] - R.z[i]); assert.ok(1 - Math.cos(a - b) < 1.9, `${d.id} turns on the spot at ${R.cum[i].toFixed(0)} m`) } }
})
test('the first ride leads along the road it starts on', t => {
  const e = halt(r, 'end', END.x, END.z), q = r.find(home, e)!, n = g.nearest(toX(start.lon), toZ(start.lat), 20)!, off = Math.abs(((start.heading - n.heading * 180 / Math.PI) % 360 + 540) % 360 - 180); t.diagnostic(`${q.len.toFixed(0)} m, starts ${n.dist.toFixed(1)} m from the middle, ${off.toFixed(0)} degrees off`)
  assert.ok(q.len > 600 && q.len < 1800 && n.dist < 4 && off < 12); assert.match(LESSONS[0].text, /DLF/); assert.ok(AWARDS.every(a => !/Miyapur/.test(a.name + a.text)), 'an award names another district'); assert.equal(new Set(AWARDS.map(a => a.id)).size, AWARDS.length)
})
