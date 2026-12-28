// Bakes the small city of the loading screen: public/world (read only) -> public/assets/ui/city-intro.bin. Run: node tools/heavy.mjs cpu -- node tools/intro-map.mjs
// Real footprints, heights, roads and water, rounded to half a metre. All numbers are zigzag varints, points are steps from the one before; index.html reads it.
import fs from 'node:fs'
import { gunzipSync } from 'node:zlib'
const local = process.argv.find(a => /^--(miyapur|gachibowli|kondapur|hafeezpet|erragadda)$/.test(a))?.slice(2) ?? ''
// an area of the joined city lies in data/areas, in its own metres
const own = local && fs.existsSync(new URL(`../data/areas/${local}/area.json`, import.meta.url)) ? `../data/areas/${local}/` : `../public/${local}/`, unzip = b => b[0] === 0x1f && b[1] === 0x8b ? gunzipSync(b) : b
const W = new URL(local ? own + 'world/' : '../public/world/', import.meta.url), J = f => JSON.parse(fs.readFileSync(new URL(f, W), 'utf8'))
const C = local ? [0,0] : [(78.382439 - 78.383) * 106212, -(17.4357 - 17.438) * 110668], R = local ? 2150 : 1650, out = [], q = v => Math.round(v * 2)
const put = v => { v = v < 0 ? -v * 2 - 1 : v * 2; while (v > 127) { out.push(v & 127 | 128); v = Math.floor(v / 128) } out.push(v) }
const far = p => Math.hypot(p[0] - C[0], p[1] - C[1])
// Douglas-Peucker
const slim = (p, e) => { if (p.length < 3) return p; const a = p[0], b = p.at(-1), dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); let m = 0, k = 0; for (let i = 1; i < p.length - 1; i++) { const d = l ? Math.abs((p[i][0] - a[0]) * dz - (p[i][1] - a[1]) * dx) / l : Math.hypot(p[i][0] - a[0], p[i][1] - a[1]); if (d > m) { m = d; k = i } } return m > e ? [...slim(p.slice(0, k + 1), e).slice(0, -1), ...slim(p.slice(k), e)] : [a, b] }
const ring = (p, e) => { if (p.length < 5) return p; let k = 1; for (let i = 1; i < p.length; i++) if (Math.hypot(p[i][0] - p[0][0], p[i][1] - p[0][1]) > Math.hypot(p[k][0] - p[0][0], p[k][1] - p[0][1])) k = i; const r = [...slim(p.slice(0, k + 1), e).slice(0, -1), ...slim([...p.slice(k), p[0]], e).slice(0, -1)]; return r.length > 2 ? r : p }
const area = p => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1] } return s / 2 }
let lx = 0, lz = 0; const pts = p => { for (const a of p) { const x = q(a[0]), z = q(a[1]); put(x - lx); put(z - lz); lx = x; lz = z } }, size = {}; let mark = 0; const done = k => { size[k] = out.length - mark; mark = out.length }
// ground, every 48 m
const H = J('height.json'), raw = unzip(fs.readFileSync(new URL('height.bin', W))), hs = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + H.nx * H.nz * 2)), S = 12, nx = Math.floor((H.nx - 1) / S) + 1, nz = Math.floor((H.nz - 1) / S) + 1
let lo = 1e9, hi = -1e9; for (const v of hs) { if (v < lo) lo = v; if (v > hi) hi = v } console.log('height raw', lo, hi)
const U = hi > 3000 ? .01 : .1; put(nx); put(nz); put(H.x0); put(H.z0); put(S * H.step); let l = 0; for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const v = q(hs[j * S * H.nx + i * S] * U); put(v - l); l = v } done('ground')
const wat = J('water.json').filter(w => !/pit/.test(w.name)).flatMap(w => w.rings.map(r => ({ y: w.y, r: ring(r, 2.5) }))); put(wat.length); for (const w of wat) { put(q(w.y)); put(w.r.length); pts(w.r) } done('water')
const rd = J('roads.json').edges.filter(e => !e.tunnel && e.w >= 5 && Math.min(...e.pts.map(p => far([p[0], p[2]]))) < (e.w >= 9 ? 2300 : R)).sort((a, b) => a.layer - b.layer); put(rd.length); let ly = 0
for (const e of rd) { const p = slim(e.pts.map(p => [p[0], p[2], p[1]]), 1.2); put(q(e.w)); put(e.layer > 0 || e.bridge ? 1 : 0); put(p.length); for (const a of p) { pts([a]); const y = q(a[2]); put(y - ly); ly = y } } done('roads')
const all = J('buildings/all.json'), styles = {}, keys = {}; const bs = all.map(b => ({ b, d: far(b.p[0]), a: Math.abs(area(b.p)) })).filter(({ b, d, a }) => b.h > 2 && (d < R && a > (d < 700 ? 12 : 45) || b.h > 24 && d < 2500)).sort((a, b) => a.d - b.d)
put(bs.length); let tall = []; for (const { b, d, a } of bs) { styles[b.style] = (styles[b.style] ?? 0) + 1; for (const k in b) keys[k] = (keys[k] ?? 0) + 1; if (b.h > 60) tall.push([b.style, b.h, b.name ?? '']); const r = ring(b.p, d < 500 ? .5 : 1.2); if (area(r) < 0) r.reverse(); put(r.length); put(/^it_/.test(b.style) ? 1 : /shed|canopy|net/.test(b.style) ? 2 : /brick/.test(b.style) ? 3 : 0); put(q(b.y)); put(q(b.h)); pts(r) } done('buildings')
fs.writeFileSync(new URL(local ? own + 'city-intro.bin' : '../public/assets/ui/city-intro.bin', import.meta.url), Buffer.from(out)); console.log(out.length, 'bytes', size, bs.length, 'buildings', rd.length, 'roads', nx, nz, JSON.stringify(styles), JSON.stringify(keys), JSON.stringify(tall.slice(0, 12)))
