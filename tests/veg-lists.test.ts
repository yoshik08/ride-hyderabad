// The lists that src/veg/index.ts hands to the graphics chip, with and without the trial `?veg=cut`: nothing may go missing that can be seen or that throws a visible shadow. No browser.
import { everyBin } from './land.ts'
import { unpackPlants } from '../src/veg/pack.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
registerHooks({ resolve: (s, c, next) => { if (/^\.\.?\//.test(s) && !/\.\w+$/.test(s) && c.parentURL) { const u = new URL(s + '.ts', c.parentURL); if (existsSync(fileURLToPath(u))) return next(u.href, c) } return next(s, c) } })
const A = 'public/assets/veg/', W = 'public/world/', ab = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer
if (existsSync(A + 'veg.json') && existsSync(W + 'scatter/plants_all.bin')) test('veg lists', async t => {
  const { PerspectiveCamera, Vector3, MeshBasicMaterial } = await import('three/webgpu'), { default: veg } = await import('../src/veg/index.ts'), { limits, sunAxes, inCascade } = await import('../src/veg/limits.ts'), { sunAt } = await import('../src/core/env.ts'), { BARKED, CHUNK, decode, unfold, Packer } = await import('../src/veg/expand.ts')
  const meta = JSON.parse(readFileSync(A + 'veg.json', 'utf8')); BARKED.from = meta.bark0; const models = decode(ab(gunzipSync(readFileSync(A + 'models.bin.gz')))), table = new Int32Array(models.length * 6); let at = 0
  models.forEach((p, i) => { for (const l of [0, 1, 2] as const) { const n = unfold(new Packer(new Uint32Array((Math.ceil(p.q[l] / CHUNK) * CHUNK + 40) * 16)), p, l, meta.fits), c = Math.ceil(n / CHUNK); table[i * 6 + l * 2] = at; table[i * 6 + l * 2 + 1] = c; at += c * CHUNK * 4 } })
  const raw = everyBin('world/scatter/plants_all.bin').map(unpackPlants)
  /** A system without graphics: planting read, lists at hand. */
  const make = (parts: string[]) => {
    const v = new (veg as any).constructor(), on = new Set(parts), cut = on.has('cut'), mat = new MeshBasicMaterial(), list = (stride: number, max: number) => ({ a: new Float32Array(stride * max), n: 0, max, flush() {} }); void mat
    v.d = { meta, table }; v.trial = on; v.lv = limits(on); v.sorts = cut || on.has('sort'); v.culls = v.pics = cut; v.part = cut ? 0.75 : 1; v.read(raw, 1); v.chunks = list(8, 8192); v.shade = list(8, 4096); v.farShade = list(1, 16000); return v
  }
  const look = (v: any, x: number, y: number, z: number, h: number) => { const c = new PerspectiveCamera(68, 2268 / 1339, 0.1, 7000); c.position.set(x, y, z); c.lookAt(x + Math.sin(h), y - 0.07, z - Math.cos(h)); c.updateMatrixWorld(); c.getWorldDirection(v.fwd); v.planes(c, 0.09); return c }
  const old = make([]), sorted = make(['sort']), cut = make(['cut']), PLACES = [[51, 376, 120], [1385, 1204, 291], [-286, 1542, 130], [380, 625, 118], [7, 31, 119]], ground = (x: number, z: number) => { let b = 0, d = 1e9; for (let i = 0; i < old.n; i++) { const q = (old.x[i] - x) ** 2 + (old.z[i] - z) ** 2; if (q < d) { d = q; b = i } } return old.y[b] }
  const pieces = (l: any) => Array.from({ length: l.n }, (_, i) => Array.from(l.a.subarray(i * 8, i * 8 + 8)).join()).sort(), spots = PLACES.map(([x, z, h]) => [x, ground(x, z) + 1.7, z, h * Math.PI / 180])
  await t.test('sorting changes the order and nothing else, nearest first', () => { for (const [x, y, z, h] of spots) { old.closeUp(look(old, x, y, z, h)); sorted.closeUp(look(sorted, x, y, z, h)); assert.ok(old.chunks.n > 50); assert.deepEqual(pieces(sorted.chunks), pieces(old.chunks)); const a = sorted.chunks.a, d = (i: number) => Math.hypot(a[i * 8] - x, a[i * 8 + 1] - y, a[i * 8 + 2] - z); for (let i = 1; i < sorted.chunks.n; i++) assert.ok(d(i) > d(i - 1) - 0.05) } })
  await t.test('every plant that reaches into the near shadow map casts there, also 5 m further on', () => {
    for (const hour of [8, 12.5, 16.4]) for (const [x, y, z, h] of spots) {
      const s = sunAt(hour, undefined, new Vector3()), c = look(cut, x, y, z, h); cut.casters(c, s); assert.ok(cut.shade.n < cut.shade.max, 'list full'); const has = new Set<string>(), a = cut.shade.a; for (let i = 0; i < cut.inNear; i++) has.add(a[i * 8] + ',' + a[i * 8 + 2])
      const ax = sunAxes(s.x, s.y, s.z); let seen = 0; for (const go of [0, 4.9]) { const px = x + Math.sin(h) * go, pz = z - Math.cos(h) * go, cx = px + Math.sin(h) * 18, cz = pz - Math.cos(h) * 18
        for (let i = 0; i < cut.n; i++) { const H = cut.hh[i], D = Math.hypot(cut.x[i] - x, cut.z[i] - z); if (H < 1 || D > 100 || cut.lv.shade(H, D) < 0) continue; if (!inCascade(ax, cut.x[i] - cx, cut.y[i] + H / 2 - y, cut.z[i] - cz, H * 0.6, 26, false)) continue; seen++; assert.ok(has.has(cut.x[i] + ',' + cut.z[i]), `${hour} h: ${cut.x[i]} ${cut.z[i]} h ${H}`) } } assert.ok(seen > 0)
    }
  })
  await t.test('every tree within 180 m casts into the middle map as a picture, and none twice', () => { for (const [x, , z] of spots) { cut.farShadows(x, z); const F = cut.farShade, all = new Set(F.a.subarray(0, F.n)), mid = new Set(F.a.subarray(0, cut.inMid)); assert.equal(all.size, F.n); for (let i = 0; i < cut.n; i++) if (cut.hh[i] > 2.8 && Math.hypot(cut.x[i] - x, cut.z[i] - z) < 180) assert.ok(mid.has(i)); old.farShadows(x, z); assert.equal(old.farShade.n < 16000 ? F.n : 16000, old.farShade.n) } })
  await t.test('what the lists cost the main thread', () => { for (const [n, v] of [['old', old], ['cut', cut]] as const) { const ms: Record<string, number[]> = { close: [], shade: [] }; for (let r = 0; r < 12; r++) for (const [x, y, z, h] of spots) { const c = look(v, x, y, z, h + r * 0.05), s = sunAt(16.4, undefined, new Vector3()); let a = performance.now(); v.closeUp(c); ms.close.push(performance.now() - a); a = performance.now(); if (v === cut) v.casters(c, s); else v.shadows(c); ms.shade.push(performance.now() - a) } console.log(`# ${n}: ` + Object.entries(ms).map(([k, a]) => { a.sort((p, q) => p - q); return `${k} ${a[a.length >> 1].toFixed(3)} ms, most ${a.at(-1)!.toFixed(3)}` }).join('; ')) } })
  await t.test('how full the lists are', () => { for (const [x, y, z, h] of spots) { const c = look(cut, x, y, z, h); cut.stat.over = old.stat.over = 0; cut.casters(c, sunAt(16.4, undefined, new Vector3())); look(old, x, y, z, h); old.shadows(c); console.log(`# ${x.toFixed(0)}, ${z.toFixed(0)}: casters old ${old.shade.n} of 4096 pieces, ${old.stat.over} plants left out; cut ${cut.shade.n}, in the near map ${cut.inNear}, left out ${cut.stat.over}`); assert.equal(cut.stat.over, 0) } })
})
