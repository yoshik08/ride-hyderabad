// The near ground, fitted to the height grid that feet and wheels stand on (src/ground/build.ts refine(), ?fit). node --test tests/ground-fit.test.ts
import { unzip } from './land.ts'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { groundMesh, Locator, refine, shadeRoads, trodden, unpack, type GroundMesh } from '../src/ground/build.ts'
import { toneOf } from '../src/ground/tones.ts'
import { Ground } from '../src/core/ground.ts'
import { SURFACES } from '../src/core/surfaces.ts'

const W = fileURLToPath(new URL('../public/world/', import.meta.url)), real = existsSync(W + 'ground'), read = (f: string) => { const b = unzip(readFileSync(W + f)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer }
const WALK = new Set(['asphalt', 'asphalt_old', 'concrete', 'dirt', 'shoulder', 'footpath', 'median', 'median_hard', 'path', 'plaza']), key: string[] = [], raise: number[] = []; for (const s of SURFACES) { key[s.id] = s.key; raise[s.id] = s.raise }
/** Metres of edges that belong to one triangle only, by place: a gap or a T-shaped joint makes this grow. */
const open = (m: GroundMesh) => { const e = new Map<string, number>(), p = m.pos, at = (v: number) => `${Math.round(p[v * 3] * 500)},${Math.round(p[v * 3 + 1] * 500)},${Math.round(p[v * 3 + 2] * 500)}`; for (let t = 0; t < m.index.length; t += 3) for (let k = 0; k < 3; k++) { const a = m.index[t + k], b = m.index[t + (k + 1) % 3], A = at(a), B = at(b); if (A === B) continue; const q = A < B ? A + '|' + B : B + '|' + A, l = Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 2] - p[b * 3 + 2]); if (e.has(q)) e.set(q, 0); else e.set(q, l) } let s = 0; for (const l of e.values()) s += l; return s }
const plan = (m: GroundMesh) => { let s = 0; const p = m.pos; for (let t = 0; t < m.index.length; t += 3) { const [a, b, c] = [0, 1, 2].map(k => m.index[t + k] * 3); s += (p[b] - p[a]) * (p[c + 2] - p[a + 2]) - (p[b + 2] - p[a + 2]) * (p[c] - p[a]) } return Math.abs(s) / 2 }

test('fitted tiles: at most 3 cm between what is drawn and what is ridden, no gaps, same area', { skip: !real }, t => {
  const G = new Ground(); G.setHeights(JSON.parse(readFileSync(W + 'height.json', 'utf8')), new Int16Array(read('height.bin'))); const h = (x: number, z: number) => G.base(x, z)
  for (const [i, j] of [[1, 1], [-1, 1], [-2, -2], [-1, -6]]) {
    const s = new Uint8Array(read(`surf/t_${i}_${j}.bin`)), m = groundMesh(unpack(read(`ground/t_${i}_${j}.bin`), i, j), true), before = m.index.slice(), f = refine(m, h, trodden(s, i, j)); assert.deepEqual(m.index, before, 'the mesh handed in stays as it was')
    const share = (g: GroundMesh) => { const l = new Locator(g, i * 256, j * 256); let n = 0, off = 0; for (let z = 0.61; z < 256; z += 2) for (let x = 0.37; x < 256; x += 2) { const c = Math.floor(z * 4) * 1024 + Math.floor(x * 4), id = s[c]; if (!WALK.has(key[id]) || [2, -2, 2048, -2048].some(q => raise[s[c + q]] !== raise[id])) continue; if (!l.find(i * 256 + x, j * 256 + z)) continue; n++; if (Math.abs(l.y - h(i * 256 + x, j * 256 + z) - raise[id]) > 0.03) off++ } return off / n }
    const a = share(m), b = share(f), g0 = open(m), g1 = open(f); t.diagnostic(`tile ${i} ${j}: more than 3 cm off ${(a * 100).toFixed(2)} % -> ${(b * 100).toFixed(2)} %, triangles ${m.index.length / 3} -> ${f.index.length / 3}, open edges ${g0.toFixed(0)} -> ${g1.toFixed(0)} m`)
    assert.ok(b < 0.002, `${(b * 100).toFixed(2)} % of the walked ground is off`); assert.ok(g1 < g0 + 4, `open edges grew from ${g0.toFixed(1)} to ${g1.toFixed(1)} m`); assert.ok(Math.abs(plan(f) - plan(m)) < 1, 'the area changed')
  }
})

test('light and dark roads: Knowledge City Road is lighter than the rest, nothing but tarmac carries a tone', { skip: !real }, () => {
  const E = JSON.parse(readFileSync(W + 'roads.json', 'utf8')).edges.map((e: any) => ({ name: e.name, pts: e.pts, w: e.w, surf: e.surf ?? 1, flat: !e.bridge && !e.tunnel && !(e.layer > 0), tone: toneOf(e) })), here = (i: number, j: number) => E.filter((e: any) => e.flat && e.surf === 1 && e.pts.some((p: number[]) => Math.floor(p[0] / 256) === i && Math.floor(p[2] / 256) === j))
  const m = shadeRoads(groundMesh(unpack(read('ground/t_-2_2.bin'), -2, 2), true), here(-2, 2)), tones: number[] = []; for (let v = 0; v < m.nv; v++) { const t = m.b[v * 4 + 3] / 65535 * 4; if (m.a[v * 4] !== 1) assert.equal(t, 0); else tones.push(t) }
  tones.sort((a, b) => a - b); assert.ok(tones[0] > 0.79 && tones.at(-1)! < 1.7, `${tones[0]} to ${tones.at(-1)}`); assert.ok(tones.filter(t => t > 1.35).length > tones.length * 0.2, 'Dallas Centre Road, the light road of this tile (1.4), is missing')
  const plain = groundMesh(unpack(read('ground/t_-8_-8.bin'), -8, -8), true), b = plain.b.slice(); shadeRoads(plain, here(-8, -8)); assert.deepEqual(plain.b, b, 'a tile without a listed road stays as it was')
})
