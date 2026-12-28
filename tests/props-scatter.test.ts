import { unzip } from './land.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { PROPS, PROP0 } from '../src/core/kinds.ts'
import { gunzipSync } from 'node:zlib'
import { Packed } from '../src/props/pack.ts'
import { bits } from '../src/props/signals.ts'
const dir = (process.env.HYD_PROPS ?? 'public/world/scatter') + '/' /* a rehearsal: HYD_PROPS=<folder> */, file = dir + 'props.bin', P = existsSync(file) ? (() => { const b = unzip(readFileSync(file)); return new Packed(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer) })() : null, rows: number[][] = P ? [...P.tiles.keys()].flatMap(k => P.rows(k)) : [], kind = (r: number[]) => PROPS[r[0] - PROP0] as string
const skip = rows.length ? false : 'no baked scatter'
test('every row names a known kind and has sane numbers', { skip }, () => { for (const r of rows) { assert.ok(kind(r), 'kind ' + r[0]); assert.ok(r.length >= 8 && r.every(Number.isFinite), JSON.stringify(r)); assert.ok(r[2] > -30 && r[2] < 130 && r[0] === PROP0 || r[5] > 0.3 && r[5] < 4, JSON.stringify(r)) } })
test('cables are not longer than a span', { skip }, () => { for (const r of rows) if (kind(r) === 'wire') assert.ok(r[5] < 420 && r[8] >= 1 && r[8] <= 12, JSON.stringify(r)) })
test('name boards point into the list of names', { skip }, () => { const n = JSON.parse(readFileSync(dir + 'props_names.json', 'utf8')).names; assert.ok(n.length <= 104); for (const r of rows) if (kind(r) === 'name_board') assert.ok(r[8] >= 0 && r[8] < n.length); for (const [te, en] of n) { assert.match(te, /[\u0c00-\u0c7f]/, en); assert.match(en, /[A-Za-z]/) } })
test('nothing is scattered in front of landmarks that dress their own street', { skip }, () => {
  const d = 'data/dossier/clear/'; if (!existsSync(d)) return
  for (const f of readdirSync(d).filter(f => f.endsWith('.json'))) { const c = JSON.parse(readFileSync(d + f, 'utf8')); for (const ring of c.props ?? []) for (const r of rows) { const k = kind(r); if (k === 'wire' || k.startsWith('lamp_') || (c.keepProps ?? []).includes(k)) continue; let on = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if (ring[i][1] > r[3] !== ring[j][1] > r[3] && r[1] < (ring[j][0] - ring[i][0]) * (r[3] - ring[i][1]) / (ring[j][1] - ring[i][1]) + ring[i][0]) on = !on; assert.ok(!on, `${k} at ${r[1]}, ${r[3]} inside ${c.id}`) } }
})
test('signal lamps: one colour, digits count down', () => { assert.equal(bits(0, 45) & 7, 1); assert.equal(bits(2, 9) & 7, 4); assert.equal(bits(1, 3) & 7, 2); assert.equal(bits(0, 45) >> 5 & 127, 0x66); assert.equal(bits(0, 45) >> 12 & 127, 0x6d); assert.equal(bits(2, 9) >> 5 & 127, 0) })
const near2 = (P: number[][], x: number, z: number, a = 0, b = 1) => { let m = [1e9, 0]; for (let i = 0; i + 1 < P.length; i++) { const p = P[i], q = P[i + 1], ux = q[a] - p[a], uz = q[b] - p[b], L = ux * ux + uz * uz || 1, t = Math.max(0, Math.min(1, ((x - p[a]) * ux + (z - p[b]) * uz) / L)), d = Math.hypot(x - p[a] - ux * t, z - p[b] - uz * t); if (d < m[0]) m = [d, i + t] } return m }
test('lamps on flyovers stand on the parapet or beside it, never in a lane', { skip }, () => {
  const D = JSON.parse(readFileSync('public/world/decks.json', 'utf8')).filter((d: any) => d.level > 0 && d.kind !== 'metro'), bad: string[] = []; let on = 0
  for (const d of D) { const X = d.pts.map((p: number[]) => p[0]), Z = d.pts.map((p: number[]) => p[2]), r = d.w, x0 = Math.min(...X) - r, x1 = Math.max(...X) + r, z0 = Math.min(...Z) - r, z1 = Math.max(...Z) + r
    for (const q of rows) { if (q[1] < x0 || q[1] > x1 || q[3] < z0 || q[3] > z1 || !kind(q).startsWith('lamp_')) continue; const [m, at] = near2(d.pts, q[1], q[3], 0, 2), i = Math.floor(at), a = d.pts[i], b = d.pts[Math.min(i + 1, d.pts.length - 1)], y = a[1] + (b[1] - a[1]) * (at - i); if (Math.abs(q[2] - y) > 1.6 || m > d.w / 2 + 1.5) continue; on++; if (m < d.w / 2 - 0.45) bad.push(`${kind(q)} ${q[1].toFixed(1)},${q[3].toFixed(1)} ${d.id} ${(d.w / 2 - m).toFixed(2)} m inside`) } }
  assert.ok(on > 100, 'lamps on decks: ' + on); assert.deepEqual(bad, [])
})
test('no large hoarding within 115 m of a landmark building', { skip }, () => {
  const dir = 'public/world/buildings/', L: number[][][] = []; for (const f of readdirSync(dir).filter(f => /^t_.*\.json$/.test(f))) for (const b of JSON.parse(readFileSync(dir + f, 'utf8'))) if (b.lm) L.push([...b.p, b.p[0]])
  assert.ok(L.length > 20); const bad: string[] = []; for (const q of rows) if (kind(q).startsWith('hoarding')) for (const P of L) { const m = near2(P, q[1], q[3])[0]; if (m < 115) { bad.push(`${kind(q)} ${q[1].toFixed(0)},${q[3].toFixed(0)} ${m.toFixed(0)} m`); break } } assert.deepEqual(bad, [])
})
test('gates and bus stops for traffic lie on their road edge and look along it', { skip }, () => {
  const f = dir + 'props_places.json'; if (!existsSync(f)) return; const P = JSON.parse(readFileSync(f, 'utf8')), E = JSON.parse(readFileSync('public/world/roads.json', 'utf8')).edges, bad: string[] = []
  const at = (e: number, s: number) => { const p = E[e].pts; for (let i = 0; i + 1 < p.length; i++) { const dx = p[i + 1][0] - p[i][0], dz = p[i + 1][2] - p[i][2], l = Math.hypot(dx, dz); if ((s <= l && l > 0) || i + 2 === p.length) return [p[i][0] + dx * s / (l || 1), p[i][2] + dz * s / (l || 1), Math.atan2(dx, -dz) * 180 / Math.PI]; s -= l } return [NaN, NaN, NaN] }
  for (const k of ['gates', 'stops']) for (const g of P[k]) { const [x, z, h] = at(g.edge, g.s), d = Math.hypot(x - g.x, z - g.z), a = Math.abs(((h + (g.dir > 0 ? 0 : 180) - g.h + 180) % 360 + 360) % 360 - 180); if (!(d < 12) || !(a < 25)) bad.push(`${k} ${g.x},${g.z} ${d.toFixed(1)} m ${a.toFixed(0)} deg`) }
  const ids = new Set(rows.filter(r => kind(r) === 'boom_post').map(r => `b${Math.floor(r[1])}_${Math.floor(r[3])}`)); for (const g of P.gates) if (!ids.has(g.id)) bad.push('no boom ' + g.id); assert.ok(P.gates.length > 40 && P.stops.length > 30); assert.deepEqual(bad, [])
})
test('nobody sells anything on a median', { skip }, () => {
  // By the map: a point to the right of two one-way carriageways that run against each other lies on the median, because traffic keeps left. And by the ground: the median's own surfaces.
  const E = JSON.parse(readFileSync('public/world/roads.json', 'utf8')).edges.filter((e: any) => e.oneway && ['trunk', 'primary', 'secondary', 'tertiary'].includes(e.cls) && !e.bridge && !e.layer), C = 32, cells = new Map<string, number[][]>()
  for (const e of E) { let left = e.pts.reduce((s: number, p: number[], i: number) => i ? s + Math.hypot(p[0] - e.pts[i - 1][0], p[2] - e.pts[i - 1][2]) : 0, 0), at = 0; const len = left
    for (let i = 1; i < e.pts.length; i++) { const [a, , b] = e.pts[i - 1], [c, , d] = e.pts[i], L = Math.hypot(c - a, d - b); for (let s = 1; s < L; s += 2) { const w = at + s; if (w < 1 || w > len - 1) continue; const x = a + (c - a) * s / L, z = b + (d - b) * s / L, k = Math.floor(x / C) + ',' + Math.floor(z / C); let l = cells.get(k); if (!l) cells.set(k, l = []); l.push([x, z, (c - a) / L, (d - b) / L, e.w]) } at += L } }
  const between = (x: number, z: number) => { const D: number[][] = []; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const q of cells.get(Math.floor(x / C) + i + ',' + (Math.floor(z / C) + j)) ?? []) { const dx = x - q[0], dz = z - q[1], along = dx * q[2] + dz * q[3], right = dz * q[2] - dx * q[3]; if (Math.abs(along) < 1.2 && right > 0 && right < q[4] / 2 + 12) D.push(q) } return D.some(a => D.some(b => a[2] * b[2] + a[3] * b[3] < -0.8)) }
  const trade = /^(tea_stall|tiffin_cart|fruit_cart|coconut_cart|pan_shop|juice_stand|chaat_cart|mirchi_cart|flower_stall|stall_shut|umbrella_stand|atm|shrine|cycle_stand|bike_dock)$/, bad: string[] = []; let n = 0
  for (const r of rows) { const k = kind(r); if (!trade.test(k)) continue; n++; if (between(r[1], r[3])) bad.push(`${k} ${r[1].toFixed(0)},${r[3].toFixed(0)}`) }
  assert.ok(n > 1500, 'stalls: ' + n); assert.equal(bad.length, 0, `${bad.length} of ${n} stand on a median: ${bad.slice(0, 12).join('; ')}`)
})
test('wide things keep their whole foot out of the lanes', { skip }, () => {
  // half width and half depth of the foot; a hand (0.25 m) of play, as in tests/ride-solids.ts
  const W: Record<string, [number, number]> = { pylon: [1.55, 1.55], rail_median: [1.2, 0], rail_arch: [1.2, 0], rail_foot: [1.2, 0], road_work: [2.1, 0.7], transformer: [1.5, 0.8], tea_stall: [0.95, 0.47], pan_shop: [0.97, 0.67], tea_kiosk: [2.7, 1.2], cabin: [1, 1] }
  const E = JSON.parse(readFileSync('public/world/roads.json', 'utf8')).edges.filter((e: any) => e.cls !== 'foot' && !e.bridge && !e.layer && !e.tunnel), C = 24, cells = new Map<string, number[]>(), bad: string[] = [], D = Math.PI / 180, segs: number[][] = []
  for (const e of E) for (let i = 0; i + 1 < e.pts.length; i++) { const a = e.pts[i], b = e.pts[i + 1], n = segs.push([a[0], a[2], b[0], b[2], e.w / 2, a[1]]) - 1, r = 9; for (let x = Math.floor((Math.min(a[0], b[0]) - r) / C); x <= Math.floor((Math.max(a[0], b[0]) + r) / C); x++) for (let z = Math.floor((Math.min(a[2], b[2]) - r) / C); z <= Math.floor((Math.max(a[2], b[2]) + r) / C); z++) { const k = x + ',' + z; (cells.get(k) ?? cells.set(k, []).get(k)!).push(n) } }
  for (const r of rows) { const w = W[kind(r)]; if (!w) continue; const c = Math.cos(r[4] * D), s = Math.sin(r[4] * D); let worst = 0
    for (const u of [-1, -0.5, 0, 0.5, 1]) for (const v of w[1] ? [-1, 0, 1] : [0]) { const x = r[1] + u * w[0] * c - v * w[1] * s, z = r[3] + u * w[0] * s + v * w[1] * c; for (const i of cells.get(Math.floor(x / C) + ',' + Math.floor(z / C)) ?? []) { const [ax, az, bx, bz, h, y] = segs[i], dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz, t = L ? ((x - ax) * dx + (z - az) * dz) / L : -1; if (t <= 0 || t >= 1 || Math.abs(y - r[2]) > 1.6) continue; worst = Math.max(worst, h - Math.hypot(ax + dx * t - x, az + dz * t - z)) } }
    if (worst > 0.25) bad.push(`${kind(r)} ${r[1]},${r[3]} ${worst.toFixed(2)} m`) }
  assert.equal(bad.length, 0, `${bad.length}: ${bad.slice(0, 12).join(' | ')}`)
})
test('things with a place of their own: kiosk under the tube bridge, no pole under the Mindspace portal', { skip }, () => {
  const k = rows.filter(r => kind(r) === 'tea_kiosk'); assert.equal(k.length, 1); assert.ok(Math.hypot(k[0][1] - 201.4, k[0][3] - 457.2) < 0.1)
  assert.deepEqual(rows.filter(r => /^(lamp|pole)_/.test(kind(r)) && r[1] > -557 && r[1] < -546 && r[3] > -357 && r[3] < -320).map(r => [kind(r), r[1], r[3]]), [])
})
// Rules of 25 December. They hold from the first placement run that has them (it is the first with a painted arch); the pack of 24 December breaks them.
const later = skip || (rows.some(r => kind(r) === 'lane_arch') ? false : 'placed before 25 December')
test('nothing stands inside a pier', { skip: later }, async () => { const { piers } = await import('./props-piers.mjs' as string), P: number[][] = await piers(); for (const r of rows) { const k = kind(r); if (k === 'wire' || k === 'kite' || k === 'bunting') continue; for (const p of P) assert.ok(!(Math.hypot(r[1] - p[0], r[3] - p[1]) < p[2] && r[2] > p[3] - 1.5 && r[2] < p[4]), `${k} at ${r[1]}, ${r[3]}`) } })
test('food stalls have seats beside them, and each kind seen in a photo stands somewhere', { skip: later }, () => { const n = (...k: string[]) => rows.filter(r => k.includes(kind(r))).length; assert.ok(n('stool', 'chair') > 1.5 * n('tea_stall', 'tiffin_cart', 'chaat_cart', 'mirchi_cart', 'fastfood')); assert.equal(n('auto_stand'), 1); for (const k of ['median_box', 'fastfood', 'idli_bike', 'banana_table', 'helmet_rack', 'police_kiosk', 'gate_mirror', 'plot_notice', 'nopark_board']) assert.ok(n(k) > 0, k) })
