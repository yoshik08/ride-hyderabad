// Local names for the whole city, out of what names-fetch.mjs has fetched: quarters, junctions as people call them, second names of roads, and Telugu.   node tools/areas/names.mjs      -> src/ui/local.json
// Nothing is made up. Shops and blocks of flats that somebody entered as a quarter are left out by hand, and one spelling is put right (both below).
import { readFileSync, writeFileSync } from 'node:fs'
import { rim } from '../../src/core/geo.ts'
import { pretty } from '../../src/ui/map/client.ts'
import { RoadGraph } from '../../src/core/roads.ts'
import { cityRoads } from '../../tests/land.ts'
const read = k => JSON.parse(readFileSync(`data/raw/names/${k}.json`, 'utf8')).elements, X = o => Math.round((o - 78.383) * 106212), Z = l => Math.round(-(l - 17.438) * 110668), at = e => e.center ? [X(e.center.lon), Z(e.center.lat)] : [X(e.lon), Z(e.lat)]
const NOT = /interior|heights|complex/i, FIX = { 'Gachibowl Circle': 'Gachibowli Circle', 'eenadu colony': 'Eenadu Colony', 'jubilee gardens': 'Jubilee Gardens', 'Kukatpally Y junction': 'Kukatpally Y Junction', 'Jubilee Check Post Junction': 'Jubilee Hills Checkpost' }
const tidy = s => { s = s.split(';')[0].trim().replace(/\bJn\b\.?/, 'Junction').replace(/\bPS\b/, 'Police Station'); return FIX[s] ?? s }
const known = ['', 'gachibowli/', 'kondapur/', 'hafeezpet/', 'erragadda/'].map(a => JSON.parse(readFileSync(a ? `public/${a}map.json` : 'public/assets/ui/map.json', 'utf8'))), have = known.flatMap(m => [...m.areas, ...m.places]), near = (n, x, z, d) => have.some(q => q.name.toLowerCase().replace(/ /g, '') === n.toLowerCase().replace(/ /g, '') && Math.hypot(q.x - x, q.z - z) < d)
const quarters = [], junctions = []; let left = 0
for (const e of read('junctions')) {
  const t = e.tags, name = tidy(t.name), [x, z] = at(e); if (t.highway === 'bus_stop' || NOT.test(name)) continue; if (rim(x, z) < -250) { left++; continue }
  const te = t['name:te']?.trim(), row = { name, ...(te ? { te } : {}), x, z }
  if (t.place) { if (near(name, x, z, 1800) || quarters.some(q => q.name === name && Math.hypot(q.x - x, q.z - z) < 700)) continue; quarters.push({ ...row, pull: t.place === 'suburb' ? 120 : 0 }) } else { if (/ Road$/.test(name)) continue; const twin = junctions.find(q => q.name === name && Math.hypot(q.x - x, q.z - z) < 260); if (twin) { twin.n++; twin.x += (x - twin.x) / twin.n; twin.z += (z - twin.z) / twin.n; twin.te ??= te } else if (!near(name, x, z, 400)) junctions.push({ ...row, n: 1 }) }
}
// A second name counts as what people say when it is a name of its own, not another road that runs the same way or the number of the highway.
// Our bake writes some names its own way, so the name is that of our road where this one lies.
const G = new RoadGraph(); G.load(cityRoads()); const ours = e => { const many = {}; for (const p of e.geometry) { const x = X(p.lon), z = Z(p.lat); if (rim(x, z) < 0) continue; const r = G.nearest(x, z, 9, undefined, q => !!q.name); if (r) { const n = pretty(G.edges[r.edge].name); many[n] = (many[n] ?? 0) + 1 } } return Object.entries(many).sort((a, b) => b[1] - a[1])[0]?.[0] }
const also = {}, streets = {}; for (const e of read('roads')) { const t = e.tags, n = t.name && (t.alt_name || t.official_name || t['name:te']) && ours(e), a = (t.alt_name ?? t.official_name)?.split(';')[0].replace(/cirlce/, 'circle').replace(/\broad\b/, 'Road').replace(/\bcircle\b/, 'Circle'); if (!n) continue; if (t['name:te']) streets[n] ??= t['name:te']; if (a && !/Underpass|Flyover/.test(t.name + n) && !/Circle$/.test(n) && a !== n && pretty(a) !== n && !/Highway|Hi Tech|HITEC|^Road No/.test(a)) also[n] ??= a }
junctions.forEach(q => { q.x = Math.round(q.x); q.z = Math.round(q.z); delete q.n }); writeFileSync('src/ui/local.json', JSON.stringify({ from: 'OpenStreetMap contributors, ODbL', quarters, junctions, also, streets }, null, 0).replace(/\},\{/g, '},\n{') + '\n')
console.log(quarters.length, 'quarters,', quarters.filter(q => q.te).length, 'with Telugu;', junctions.length, 'junctions:', junctions.map(q => q.name).join(', ')); console.log('also', also); console.log('Telugu streets', Object.keys(streets).length, '; outside the city', left)
