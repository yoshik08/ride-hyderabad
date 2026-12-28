#!/usr/bin/env node
// Compares a landmark's geometry with its mapped outlines and sourced heights.  npm run accuracy -- inorbit [ikea ...]   (no argument: all)
// Builds the model in Node, looks straight down on it at 0.5 m, and measures. Exit code 1 if a gate in docs/ACCURACY.md fails.
import { existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import sharp from 'sharp'
import region from '../src/districts/miyapur.json' with { type: 'json' }
// Named models select the correct district automatically. Without names,
// keep the original HITEC City run, or use --miyapur for its own batch.
const requested = process.argv.slice(2).filter(s => s !== '--miyapur')
const districtDir = 'src/districts/miyapur/landmarks'
const inDistrict = id => existsSync(`${districtDir}/${id}/index.ts`)
const miyapur = process.argv.includes('--miyapur') || requested.some(inDistrict)
if (miyapur && requested.some(id => !inDistrict(id))) {
  console.error('Run one district at a time. Unknown Miyapur model:', requested.filter(id => !inDistrict(id)).join(', '))
  process.exit(2)
}
const models = miyapur ? districtDir : 'src/landmarks'
const world = miyapur ? 'public/miyapur/world' : 'public/world'
const LAT0 = miyapur ? region.lat : 17.438, LON0 = miyapur ? region.lon : 78.383, MX = 106212, MZ = 110668, S = 0.5
const ids = requested.length ? requested : readdirSync(models, { withFileTypes: true }).filter(d => d.isDirectory() && !d.name.startsWith('zz')).map(d => d.name)
const OUTLINES = miyapur ? 'data/raw/miyapur/osm_buildings.json' : 'data/raw/osm_buildings.json'; if (!existsSync(OUTLINES)) { console.error(`The mapped outlines are missing (${OUTLINES}). Fetch them once, about 8 MB from OpenStreetMap:\n  node tools/fetch-osm.mjs ${miyapur ? '--miyapur ' : ''}buildings`); process.exit(2) }
const osm = new Map(JSON.parse(readFileSync(OUTLINES, 'utf8')).elements.map(e => [`${e.type}/${e.id}`, e]))
const ring = g => g.map(p => [(p.lon - LON0) * MX, -(p.lat - LAT0) * MZ])
const outer = e => e.geometry ? [ring(e.geometry)] : (e.members ?? []).filter(m => m.role !== 'inner' && m.geometry).map(m => ring(m.geometry)), inner = e => (e.members ?? []).filter(m => m.role === 'inner' && m.geometry).map(m => ring(m.geometry))
let hm = null; if (existsSync(world + '/height.json')) { const m = JSON.parse(readFileSync(world + '/height.json', 'utf8')), b = readFileSync(world + '/' + (m.file ?? 'height.bin')); hm = { ...m, h: new Int16Array(b.buffer, b.byteOffset, b.byteLength >> 1) } }
const base = (x, z) => { if (!hm) return 0; const u = Math.min(hm.nx - 1.001, Math.max(0, (x - hm.x0) / hm.step)), v = Math.min(hm.nz - 1.001, Math.max(0, (z - hm.z0) / hm.step)), i = u | 0, j = v | 0, a = u - i, c = v - j, k = j * hm.nx + i, h = hm.h; return ((h[k] * (1 - a) + h[k + 1] * a) * (1 - c) + (h[k + hm.nx] * (1 - a) + h[k + hm.nx + 1] * a) * c) / 100 }
const all = readdirSync('docs/research/landmarks').filter(f => f.endsWith('.json')).map(f => JSON.parse(readFileSync('docs/research/landmarks/' + f, 'utf8')))
// Budgets of the large campuses, agreed with the lead; every other landmark has 3,000 and 45,000.
const FAR = { mindspace: 4000, /* three places a good way apart: 2885, 778 and 256 */ orion: 4000 }, NEAR = { 'cable-bridge': 90000, mindspace: 80000, 'mindspace-south': 70000, 'knowledge-city': 60000, bhooja: 95000 }, list = p => [p.osm ?? []].flat().filter(k => osm.has(k)), grade = (p, k) => typeof p.evidence === 'object' ? p.evidence?.[k] ?? '?' : p[k + '_evidence'] ?? p.evidence ?? '?'
// Match the renderer's district selection in the Node-only worker context.
if (miyapur) Object.defineProperty(globalThis, 'self', { value: { name: 'hyd:miyapur' }, configurable: true })
const vite = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } })
let failed = 0
try {
  const decks = miyapur ? JSON.parse(readFileSync(world + '/decks.json', 'utf8')) : []
  const { Mesher } = await vite.ssrLoadModule('/src/core/mesh.ts'), ctx = { ground: { base, decks, at: (x, z) => ({ y: base(x, z), nx: 0, ny: 1, nz: 0, surface: 1, deck: -1 }) }, env: { hour: 16, night: 0 }, quality: { level: 2, p: {} }, params: new URLSearchParams(), rng: s => { let a = s || 1; const n = () => (a = Math.imul(a, 48271) >>> 0) / 4294967296; return { next: n, range: (x, y) => x + (y - x) * n(), int: k => Math.floor(n() * k), pick: l => l[Math.floor(n() * l.length)], chance: p => n() < p, weighted: () => 0 } } }
  const jobs = []
  for (const folder of ids) {
    const source = `${models}/${folder}/index.ts`
    if (!existsSync(source)) { console.log(`${folder}: no model yet`); continue }
    const mod = await vite.ssrLoadModule('/' + source)
    if (miyapur && mod.each) {
      for (const l of mod.each) jobs.push({ id: l.id, folder, l })
    } else jobs.push({ id: folder, folder, l: mod.default })
  }
  for (const { id, folder, l } of jobs) {
    // A campus may be split between two models: a part with `by` belongs to that landmark, whichever facts file it stands in.
    const f = `docs/research/landmarks/${folder}.json`, lent = all.filter(d => d.id !== id).flatMap(d => (d.parts ?? []).filter(p => p.by === id)); if (!existsSync(f) && !lent.length) { console.log(`${id}: no facts file ${f}`); failed++; continue }
    const facts = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : { id, iouGate: false, facts: [] }, names = new Set((facts.parts ?? []).map(p => p.name)); facts.parts = [...(facts.parts ?? []).filter(p => !p.by || p.by === id), ...lent.filter(p => !names.has(p.name))]
    const y0 = base(l.at[0], l.at[1]), R = Math.ceil(l.r + 12), N = Math.ceil(2 * R / S), top = new Float32Array(N * N).fill(-1e9), notes = []
    const once = k => { const m = new Mesher(), at = []; for (const f of [l[k]?.bind(l), ...(k === 'near' ? l.parts : k === 'close' ? l.closeParts : null) ?? []]) { if (!f) continue; const t = performance.now(); f(m, ctx, y0); at.push(performance.now() - t) } return { m, at } }
    // The rider feels the longest piece, not the sum. The second run counts: the first one also pays for compiling the code.
    const run = k => { once(k); const { m, at } = once(k); return { m, ms: at.reduce((a, b) => a + b, 0), long: Math.max(0, ...at), n: at.length } }, near = run('near'), far = run('far'), close = run('close')
    const layers = [...near.m.b]
    // The line is visible through the ventilation slot. The ground worker
    // renders the slab under the tracks, not the station's own mesh.
    // Include the actual section between the platform ends in the scan,
    // but charge its triangles to the ground only, as the game does.
    if (miyapur && id === 'miyapur-metro') {
      const { buildDecks, STATIONS } = await vite.ssrLoadModule('/src/ground/deck.ts')
      const [ax, az, bx, bz] = STATIONS[0], dx = bx - ax, dz = bz - az
      const along = (x, z) => ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)
      for (const { mesh } of buildDecks(decks, [], base).chunks) {
        const pos = mesh.pos, idx = []
        for (let i = 0; i < mesh.index.length; i += 3) {
          const tri = mesh.index.subarray(i, i + 3)
          const s = tri.reduce((sum, j) => sum + along(pos[j*3], pos[j*3+2]), 0) / 3
          if (s >= 0 && s <= 1) idx.push(...tri)
        }
        if (idx.length) layers.push({ pos: pos.map((v, i) => v - [l.at[0], y0, l.at[1]][i%3]), idx, ni: idx.length })
      }
    }
    for (const b of layers) for (let t = 0; t < b.ni; t += 3) { // rasterise from above, keep the highest point of each cell
      const P = i => [b.pos[i * 3], b.pos[i * 3 + 1], b.pos[i * 3 + 2]]
      const A = P(b.idx[t]), B = P(b.idx[t + 1]), C = P(b.idx[t + 2]), X = p => (p[0] + R) / S, Z = p => (p[2] + R) / S, ax = X(A), az = Z(A), bx = X(B), bz = Z(B), cx = X(C), cz = Z(C), D = (bx - ax) * (cz - az) - (cx - ax) * (bz - az); if (Math.abs(D) < 1e-6) continue
      for (let j = Math.max(0, Math.floor(Math.min(az, bz, cz))); j <= Math.min(N - 1, Math.ceil(Math.max(az, bz, cz))); j++) for (let i = Math.max(0, Math.floor(Math.min(ax, bx, cx))); i <= Math.min(N - 1, Math.ceil(Math.max(ax, bx, cx))); i++) {
        const px = i + .5, pz = j + .5, u = ((px - ax) * (cz - az) - (cx - ax) * (pz - az)) / D, v = ((bx - ax) * (pz - az) - (px - ax) * (bz - az)) / D; if (u < 0 || v < 0 || u + v > 1) continue; const y = A[1] + (B[1] - A[1]) * u + (C[1] - A[1]) * v, k = j * N + i; if (y > top[k]) top[k] = y } }
    const inside = (rs, x, z) => { let c = false; for (const r of rs) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c }
    // `outline: false`: the map still shows a building that is gone; heights are measured inside it, the overlap is not judged.
    // `ring` with `ringWhy`: a corrected outline in world metres where the map is proven wrong (roofs of tall buildings traced from slanted pictures lie beside the foot). It is judged by the same gates, and how far it departs from the map is always printed.
    const moved = p => Array.isArray(p.ring?.[0]) && p.ring.length > 2, parts = (facts.parts ?? []).filter(p => list(p).length || moved(p)), want = new Uint8Array(N * N), cells = parts.map(() => [])
    parts.forEach((p, q) => { const es = list(p).map(k => osm.get(k)), o = moved(p) ? [p.ring] : es.flatMap(outer), h = moved(p) ? [] : es.flatMap(inner); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = l.at[0] - R + (i + .5) * S, z = l.at[1] - R + (j + .5) * S; if (inside(o, x, z) && !inside(h, x, z)) { want[j * N + i] = p.outline === false ? Math.max(want[j * N + i], 2) === 2 && want[j * N + i] !== 1 ? 2 : 1 : 1; cells[q].push(j * N + i) } } })
    // A raised block with its own outline (`"roof": true`, `local`: ring in world metres, `height` above the ground) is measured inside that outline, and those cells are left out of the part below it.
    const blocks = (facts.parts ?? []).filter(p => p.roof && p.height && Array.isArray(p.local?.[0]) && p.local.length >= 3), own = new Uint8Array(N * N), blockCells = blocks.map(p => { const c = []; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (inside([p.local], l.at[0] - R + (i + .5) * S, l.at[1] - R + (j + .5) * S)) { own[j * N + i] = 1; c.push(j * N + i) } return c })
    const LOW = facts.solidAbove ?? 3; let both = 0, model = 0, mapped = 0; for (let k = 0; k < N * N; k++) { const a = top[k] > LOW, b = want[k] === 1; if (a && want[k] !== 2) model++; if (b) mapped++; if (a && b) both++ }
    const iou = both / Math.max(1, model + mapped - both), row = [`${id}:`, parts.length ? `footprint IoU ${iou.toFixed(3)} (covers ${(100 * both / Math.max(1, mapped)).toFixed(0)}%, outside ${(100 * (model - both) / Math.max(1, model)).toFixed(0)}%)` : 'no mapped outline given']
    parts.forEach((p, q) => { if (!moved(p)) return; if (!(p.ringWhy?.length > 60)) notes.push(`${p.name}: a corrected outline needs its evidence in ringWhy`)
      const o = list(p).flatMap(k => outer(osm.get(k))), c = new Set(cells[q]); if (!o.length) return row.push(`${p.name}: outline of its own, not on the map: ${p.ringWhy ?? '?'}`)
      let n = 0, a = 0, mx = 0, mz = 0, rx = 0, rz = 0; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = l.at[0] - R + (i + .5) * S, z = l.at[1] - R + (j + .5) * S, r = c.has(j * N + i); if (r) { rx += x; rz += z } if (inside(o, x, z)) { n++; mx += x; mz += z; if (r) a++ } }
      row.push(`${p.name}: corrected outline, centre ${n ? Math.hypot(rx / c.size - mx / n, rz / c.size - mz / n).toFixed(1) : '?'} m from the map's, overlap with it ${(a / Math.max(1, n + c.size - a)).toFixed(2)}: ${p.ringWhy ?? '?'}`) })
    if (facts.iouGate !== false && parts.length && iou < (facts.iouGate ?? 0.9)) notes.push(`footprint IoU below ${facts.iouGate ?? 0.9}`)
    // Without a gate on the whole, each block has to fill nine tenths of its own outline.
    if (facts.iouGate === false) parts.forEach((p, q) => { if (p.outline === false || !cells[q].length) return; const c = cells[q].filter(k => top[k] > LOW).length / cells[q].length; row.push(`${p.name}: fills ${(100 * c).toFixed(0)}% of its outline`); if (c < 0.9) notes.push(`${p.name} fills ${(100 * c).toFixed(0)}% of its outline`) })
    const X0 = k => l.at[0] - R + (k % N + .5) * S, Z0 = k => l.at[1] - R + (Math.floor(k / N) + .5) * S, mean = c => { let s = 0, n = 0; for (let i = 0; i < c.length; i += 7) { s += base(X0(c[i]), Z0(c[i])); n++ } return n ? s / n : y0 }
    // Height: against the world height of the roof where the facts give one (roofY), else above the ground at the landmark's centre; for a block more than
    // 150 m from there above the mean ground inside its own outline, because campuses lie on slopes.
    ;[...parts, ...blocks].forEach((p, q) => {
      if (!p.height) return; const c = q < parts.length ? cells[q].filter(k => !own[k]) : blockCells[q - parts.length], hs = c.map(k => top[k]).filter(v => v > LOW).sort((a, b) => a - b), high = hs.length ? y0 + hs[Math.floor(hs.length * .8)] : NaN
      const far0 = c.length ? Math.hypot(X0(c[c.length >> 1]) - l.at[0], Z0(c[c.length >> 1]) - l.at[1]) : 0, wantY = p.roofY ?? (far0 > 150 ? mean(c) : y0) + p.height, off = Math.abs(high - wantY), g = String(grade(p, 'height')), tol = Math.max(p.height * .05, g === 'measured' ? 1 : 4); if (Number.isNaN(high)) { row.push(`${p.name}: nothing stands there`); notes.push(`${p.name} is missing`); return }
      row.push(`${p.name} ${(p.height + high - wantY).toFixed(1)} m (sourced ${p.height}${p.roofY ? `, roof at y ${high.toFixed(1)} against ${p.roofY}` : ''}, ${g})`); if (off > tol) notes.push(`${p.name}: ${(high - wantY).toFixed(1)} m off, ${tol.toFixed(1)} allowed`)
    })
    row.push(`tris far ${far.m.tris} near ${near.m.tris} close ${close.m.tris}, near ${near.ms.toFixed(0)} ms in ${near.n} pieces, longest ${near.long.toFixed(1)}, close ${close.n} pieces, longest ${close.long.toFixed(1)}`); if (far.m.tris > (FAR[id] ?? 3000)) notes.push(`far over ${FAR[id] ?? 3000} triangles`); if (near.m.tris > (NEAR[id] ?? 45000)) notes.push(`near over ${NEAR[id] ?? 45000} triangles`); if (near.long > (near.n > 1 ? 12 : 40)) notes.push(near.n > 1 ? 'a near piece slower than 12 ms' : 'near() slower than 40 ms')
    const g = facts.facts ?? [], c = k => [...g, ...(facts.parts ?? [])].filter(v => v.evidence === k).length; row.push(`evidence: ${['measured', 'counted', 'estimated', 'guess'].map(k => `${c(k)} ${k}`).join(', ')}`)
    const px = Buffer.alloc(N * N * 3); for (let k = 0; k < N * N; k++) { const a = top[k] > LOW, b = want[k] === 1; px.set(a && b ? [90, 170, 90] : a ? [220, 80, 60] : b ? [70, 110, 220] : [24, 24, 28], k * 3) } mkdirSync('shots/accuracy', { recursive: true }); await sharp(px, { raw: { width: N, height: N, channels: 3 } }).png().toFile(`shots/accuracy/${id}.png`)
    console.log(row.join('\n   ')); if (notes.length) { failed++; console.log('   NOT YET: ' + notes.join('; ')) } else console.log(miyapur && !parts.length ? '   budget only, no outline or height verified' : '   passes the measured gates'); console.log(`   plan: shots/accuracy/${id}.png (green both, red model only, blue map only)`)
  }
} finally { await vite.close() }
process.exit(failed ? 1 : 0)
