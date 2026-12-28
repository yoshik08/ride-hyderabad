#!/usr/bin/env node
// Where people gather: gates, bus stops, metro stations, parks, and a 64 m grid of how many places to eat, shop and work there are.
// Reads data/raw (OSM, ODbL; Overture places, CDLA-Permissive-2.0) and writes src/people/places.json. Run: node src/people/bake/places.mjs
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
const local = process.env.HYD_DISTRICT || ''
const region = local ? JSON.parse(readFileSync(new URL(`../../districts/${local}.json`, import.meta.url), 'utf8')) : null
const { x0, z0, x1, z1 } = region?.bounds ?? { x0:-2230, x1:2230, z0:-2435, z1:2435 }
const LAT0 = region?.lat ?? 17.438, LON0 = region?.lon ?? 78.383, MX = 106212, MZ = 110668, X = lon => (lon - LON0) * MX, Z = lat => -(lat - LAT0) * MZ, r1 = v => Math.round(v * 10) / 10
const inside = (x, z) => x > x0 && x < x1 && z > z0 && z < z1
const raw = f => readFileSync(new URL('../../../data/raw/' + (local ? local + '/' : '') + f, import.meta.url), 'utf8')
const nodes = JSON.parse(raw('osm_nodes.json')); const N = (nodes.elements ?? nodes).filter(n => n.tags && inside(X(n.lon), Z(n.lat)))
const land = JSON.parse(raw('osm_land.json')); const LAND = (land.elements ?? land).filter(e => e.geometry?.length > 2).map(e => ({ t: e.tags ?? {}, p: e.geometry.map(q => [X(q.lon), Z(q.lat)]) }))
const pip = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c }
const edgeDist = (p, x, z) => { let b = 1e9; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const dx = p[i][0] - p[j][0], dz = p[i][1] - p[j][1], L = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - p[j][0]) * dx + (z - p[j][1]) * dz) / L)); b = Math.min(b, Math.hypot(x - p[j][0] - dx * t, z - p[j][1] - dz * t)) } return b }
const IT = LAND.filter(l => l.t.landuse === 'commercial' && !/car|wines|gym/i.test(l.t.name ?? ''))
// Overture places on a grid
const C = 64, food = new Map(), shop = new Map(), work = new Map(), add = (m, x, z, w) => { const k = Math.floor(x / C) + ',' + Math.floor(z / C); m.set(k, (m.get(k) ?? 0) + w) }
const F = /restaurant|cafe|coffee|tea_|bakery|food|dessert|ice_cream|juice|bar$|pub|cafeteria|snack/, S = /store|shop|mall|market|salon|pharmacy|boutique|cinema|movie|gym|bank|atm/, W = /software|information_tech|corporate|it_service|coworking|business|commercial_ind|financial/
for (const l of raw('ov_place.json').split('\n')) { if (!l) continue; const p = JSON.parse(l); if (!p.geom || (p.confidence ?? 0) < 0.5) continue; const [lon, lat] = p.geom.coordinates, x = X(lon), z = Z(lat); if (!inside(x, z)) continue; const k = p.taxonomy?.primary ?? p.basic_category ?? ''; if (F.test(k)) add(food, x, z, 1); else if (S.test(k)) add(shop, x, z, 1); if (W.test(k)) add(work, x, z, 1) }
for (const n of N) { const t = n.tags, x = X(n.lon), z = Z(n.lat); if (/restaurant|cafe|fast_food|food_court|ice_cream/.test(t.amenity ?? '')) add(food, x, z, 1); if (t.shop) add(shop, x, z, 1); if (t.office) add(work, x, z, 1) }
const keys = new Set([...food.keys(), ...shop.keys(), ...work.keys()]), grid = [...keys].map(k => { const [i, j] = k.split(',').map(Number); return [i, j, Math.min(30, Math.round(food.get(k) ?? 0)), Math.min(30, Math.round(shop.get(k) ?? 0)), Math.min(30, Math.round(work.get(k) ?? 0))] }).sort((a, b) => a[0] - b[0] || a[1] - b[1])
// Gates: OSM barriers. Those on the edge of (or inside) an IT campus count as IT gates.
const gates = N.filter(n => /^(gate|lift_gate)$/.test(n.tags.barrier ?? '')).map(n => { const x = X(n.lon), z = Z(n.lat); const c = IT.find(l => pip(l.p, x, z) || edgeDist(l.p, x, z) < 25); return [r1(x), r1(z), c ? 1 : 0] })
const uniq = (a, d) => a.filter((p, i) => !a.slice(0, i).some(q => Math.hypot(p[0] - q[0], p[1] - q[1]) < d))
const bus = uniq(N.filter(n => n.tags.highway === 'bus_stop').map(n => [r1(X(n.lon)), r1(Z(n.lat)), n.tags.name ?? '']), 12)
const metro = uniq(N.filter(n => n.tags.railway === 'station').map(n => [r1(X(n.lon)), r1(Z(n.lat)), n.tags.name ?? '']), 60)
const parks = LAND.filter(l => /^(park|garden)$/.test(l.t.leisure ?? '')).map(l => { const x = l.p.reduce((s, q) => s + q[0], 0) / l.p.length, z = l.p.reduce((s, q) => s + q[1], 0) / l.p.length; return [r1(x), r1(z), Math.round(Math.max(...l.p.map(q => Math.hypot(q[0] - x, q[1] - z)))), l.t.name ?? ''] }).filter(p => inside(p[0], p[1]))
const it = IT.map(l => { const x = l.p.reduce((s, q) => s + q[0], 0) / l.p.length, z = l.p.reduce((s, q) => s + q[1], 0) / l.p.length; return [r1(x), r1(z), Math.round(Math.max(...l.p.map(q => Math.hypot(q[0] - x, q[1] - z)))), l.t.name ?? ''] }).filter(p => inside(p[0], p[1]) && p[2] > 30)
// The shore of Durgam Cheruvu, thinned, for egrets and walkers.
const lake = LAND.filter(l => l.t.natural === 'water').sort((a, b) => b.p.length - a.p.length).map(l => ({ n: l.t.name ?? '', p: l.p })).filter(l => l.p.some(q => inside(...q)) && l.p.reduce((s, q, i) => s + Math.hypot(q[0] - l.p[(i + 1) % l.p.length][0], q[1] - l.p[(i + 1) % l.p.length][1]), 0) > 400)
const shore = []; for (const l of lake) { let d = 1e9, last = l.p[0]; for (const q of l.p) { d += Math.hypot(q[0] - last[0], q[1] - last[1]); last = q; if (d > 25) { shore.push([r1(q[0]), r1(q[1])]); d = 0 } } }
const out = { from: 'OpenStreetMap contributors (ODbL 1.0); Overture Maps places (CDLA-Permissive-2.0). Made by src/people/bake/places.mjs', cell: C, grid, gates, bus, metro, parks, it, shore }
writeFileSync(new URL(local ? `../../../${existsSync(new URL(`../../../data/areas/${local}/area.json`, import.meta.url)) ? 'data/areas' : 'public'}/${local}/crowd.json` : '../places.json', import.meta.url), JSON.stringify(out))
console.log('grid', grid.length, 'gates', gates.length, 'IT gates', gates.filter(g => g[2]).length, 'bus', bus.length, 'metro', metro.map(m => m.join(' ')).join('; '), 'parks', parks.length, 'it', it.map(i => i[3] + ' ' + i[2]).join(', '), 'shore', shore.length, 'lakes', lake.map(l => l.n))
