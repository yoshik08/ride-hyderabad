// A virtual rider over every road that joins two areas, both ways:  node tests/seam-ride.ts <cycle|scooter|bullet> [fastest m/s] [gachibowli|kondapur|hafeezpet|erragadda]
// From 120 m before the seam to 200 m beyond it, on the lane this vehicle keeps to. Prints one JSON line: rides, faults, steps in the lane higher than 5 cm, solids met. Run by seam.test.ts.
import { Bike } from '../src/bike/physics.ts'
import type { VehicleId } from '../src/bike/params.ts'
import type { RoadGraph } from '../src/core/roads.ts'
import { loadWorld } from './ride-world.ts'
import { LAND } from '../src/districts/active.ts'
import { lineOf, rideLine, Watch, type Arc } from './ride-lib.ts'
const [id = 'bullet', most = '99', area = 'gachibowli'] = process.argv.slice(2) as [VehicleId, string, string], W = await loadWorld(), R = W.roads, A = LAND.findIndex(a => a.id === area), [n0, first] = R.from[A]!, last = R.from[A + 1]?.[1] ?? R.edges.length, own = (e: number) => e >= first && e < last, EAST = area === 'erragadda', NORTH = !EAST && area !== 'gachibowli', /** the area it is joined to */ B = area === 'hafeezpet' ? LAND.findIndex(a => a.id === 'kondapur') : 0, b0 = R.from[B]![1], b1 = R.from[B + 1]![1], K = LAND.findIndex(a => a.id === 'kondapur'), other = (e: number) => e >= b0 && e < b1 || EAST && e >= R.from[K]![1] && e < R.from[K + 1]![1], SEAM = area === 'hafeezpet' ? 4330 : 2435
/** metres from the seam, across it */ const away = (x: number, z: number) => EAST ? Math.abs(x - 2230) : NORTH ? Math.abs(z + SEAM) : Math.abs(x + 2262)
const heading = (R: RoadGraph, a: Arc, end: boolean) => { const p = R.edges[a.e].pts, k = end === a.back ? 0 : p.length - 2, h = Math.atan2(p[k + 1][0] - p[k][0], -(p[k + 1][2] - p[k][2])); return a.back ? h + Math.PI : h }, turn = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)))
/** Straight on from an arc until `far` metres are done; `forth` false: backwards, where the rider comes from. */
function on(a: Arc, far: number, forth: boolean): Arc[] {
  const out: Arc[] = []; let L = R.edges[a.e].len; while (L < far) { const e = R.edges[a.e], n = forth === a.back ? e.a : e.b, h = heading(R, a, forth); let best: Arc | null = null, bd = 0.9; for (const f of new Set([...R.out[n], ...R.in[n]])) { const q = R.edges[f]; if (f === a.e || q.cls === 'foot' || q.len < 1 || out.some(o => o.e === f)) continue; for (const back of q.oneway ? [false] : [false, true]) { if ((back ? forth ? q.b : q.a : forth ? q.a : q.b) !== n) continue; const d = turn(h, heading(R, { e: f, back }, !forth)); if (d < bd) { bd = d; best = { e: f, back } } } } if (!best) break; out.push(best); a = best; L += R.edges[best.e].len } return out
}
const routes: { r: Arc[]; name: string }[] = []
R.nodes.forEach((node, n) => {
  const all = [...new Set([...R.out[n], ...R.in[n]])].filter(e => R.edges[e].cls !== 'foot' && (own(e) || other(e))), east = all.filter(other), there = all.filter(own); if (!east.length || !there.length) return
  for (const a of all) for (const b of all) if (own(a) !== own(b)) for (const ab of [false, true]) for (const bb of [false, true]) { const p = R.edges[a], q = R.edges[b]; if (ab && p.oneway || bb && q.oneway || (ab ? p.a : p.b) !== n || (bb ? q.b : q.a) !== n) continue; const A = { e: a, back: ab }, B = { e: b, back: bb }; routes.push({ r: [...on(A, 120, false).reverse(), A, B, ...on(B, 200, true)], name: `${p.cls} ${p.name || q.name} ${NORTH ? `x ${Math.round(node[0])}` : `z ${Math.round(node[2])}`} ${own(b) ? 'in' : 'out'}` }) }
})
const b = new Bike(id), w = new Watch(W, b, id), steps: string[] = [], bad: string[] = []; let met = 0
for (const { r, name } of routes) {
  const l = lineOf(R, r, id); { const near = (i: number) => away(l.x[i], l.z[i]) < 205; let a = 0, c = l.x.length - 1; while (a < c && !near(a)) a++; while (c > a && !near(c)) c--; for (const k of ['x', 'y', 'z', 'e', 'cum', 'cap'] as const) (l as any)[k] = l[k].slice(a, c + 1) }
  for (let i = 0; i < l.cap.length; i++) l.cap[i] = Math.min(l.cap[i], +most)
  // The lane itself, every 10 cm within 80 m of the seam: no step a wheel would feel.
  let y = NaN; for (let i = 1; i < l.x.length; i++) { const k = 10; for (let j = 0; j < k; j++) { const x = l.x[i - 1] + (l.x[i] - l.x[i - 1]) * j / k, z = l.z[i - 1] + (l.z[i] - l.z[i - 1]) * j / k; if (away(x, z) > 110) { y = NaN; continue } const g = W.ground.at(x, z, (Number.isNaN(y) ? l.y[i - 1] : y) + 0.3).y; if (Math.abs(g - y) > 0.05 && steps.length < 40) steps.push(`${name}: ${(g - y).toFixed(3)} m at ${x.toFixed(1)}, ${z.toFixed(1)}`); y = g } }
  const f = w.faults.length, h = w.hits; rideLine(W, b, id, l, w, undefined, 900); met += w.hits - h; for (const q of w.faults.slice(f)) bad.push(`${name}: ${q.kind} ${q.by} (${q.x}, ${q.z}) ${q.note ?? ''}`); if (w.hits > h) bad.push(`${name}: ${w.hits - h} hits, last ${w.lastHit} (${b.out.x.toFixed(0)}, ${b.out.z.toFixed(0)})`)
}
void n0
console.log(JSON.stringify({ id, most: +most, routes: routes.length, seams: new Set(routes.map(r => r.name.replace(/ (in|out)$/, ''))).size, km: +(w.metres / 1000).toFixed(1), steps, met, bad }))
