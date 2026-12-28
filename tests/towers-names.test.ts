// Real shop and tenant names on towers: every one finds its wall, keeps clear of the door and of its neighbours, and can be read.
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Mesher } from '../src/core/mesh.ts'
import { BASE, build, CLOSE, NEAR, plan } from '../src/towers/kit.ts'
import { bays, boardSize, clearSpot, frontsOn, lineWidth, lines } from '../src/towers/names.ts'
import { shape, trace } from '../src/towers/type.ts'
import type { Tower } from '../src/towers/recipe.ts'
const file = process.env.TOWERS ?? fileURLToPath(new URL('../public/world/towers.json', import.meta.url)), all = JSON.parse(readFileSync(file, 'utf8')).towers as Tower[], some = all.filter(t => t.fronts || t.tenants), ground = (t: Tower) => () => t.y

test('mapped shopfronts stand on their wall, side by side, and the door is not behind one', () => {
  for (const t of some.filter(t => t.fronts)) {
    const p = plan(t, ground(t)), F = frontsOn(p.ground.ring, t.fronts), n = [...F.values()].reduce((s, l) => s + l.length, 0); assert.equal(n, t.fronts!.length, `${t.id}: ${n} of ${t.fronts!.length} fronts found a wall`)
    for (const [id, l] of F) { const R = p.ground.ring.runs.find(r => r.id === id)!; l.forEach((q, i) => { assert.ok(q.a >= 0 && q.b <= R.L + 1e-6 && q.b - q.a > 1.6, `${t.id} ${q.n}: ${q.a.toFixed(1)} to ${q.b.toFixed(1)} of ${R.L.toFixed(1)}`); if (i) assert.ok(q.a >= l[i - 1].b - 1e-6, `${t.id}: ${q.n} covers ${l[i - 1].n}`) }); const d = p.door; if (d?.R.id === id) assert.ok(!l.some(q => q.a < d.s + 1 && q.b > d.s - 1), `${t.id}: the door is behind a shop`) }
  }
})
test('every name can be read: 11 cm capitals or larger on boards', () => {
  for (const t of some) for (const q of t.tenants ?? []) { const l = lines(q[0], (t.tenants!.length > 4 ? 4.6 / 2 : 3.2) - 0.34); assert.equal(l.map(v => v.t).join(' '), q[0]); for (const v of l) assert.ok(v.h >= 0.11, `${t.id} ${v.t}: ${v.h.toFixed(3)}`) }
  for (const t of some) if (t.tenants) assert.ok(boardSize(t.tenants, t.tenants.length > 4 ? 4.6 : 3.2).H < 3.4, t.id)
})
test('names add letters on the near levels only', () => {
  for (const t of some) { const tris = (q: Tower, lv: number) => { const m = new Mesher(); build(m, plan(q, ground(q)), lv, ground(q)); return m.tris }, bare = { ...t, fronts: undefined, tenants: undefined }; const add = [BASE, NEAR, CLOSE].map(l => tris(t, l) - tris(bare, l)); assert.ok(add[1] > 0, `${t.id}: nothing drawn`); assert.ok(add[0] < 4000 && add[1] < 6500, `${t.id}: ${add}`) }
})
test('small helpers', () => {
  assert.deepEqual(bays(10.8).map(b => [b.a, b.b]), [[0, 5.4], [5.4, 10.8]]); const b = bays(20, [{ a: 8, b: 12, n: 'X' }]); assert.equal(b[0].a, 0); assert.equal(b[b.length - 1].b, 20); for (let i = 1; i < b.length; i++) assert.ok(Math.abs(b[i].a - b[i - 1].b) < 1e-9)
  assert.equal(clearSpot([{ a: 4, b: 9 }], 6, 1, 20), 3); assert.equal(clearSpot([{ a: 0, b: 20 }], 6, 1, 20), null)
  assert.ok(lineWidth("Domino's", 1) > lineWidth('Dominos', 1)); assert.equal(lineWidth('Cromā', 1), lineWidth('CROMA', 1))
})
test('traced letters: ring with a hole, right way round, small error', () => {
  const W = 60, H = 60, px = new Uint8Array(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const r = Math.hypot(x - 30, y - 30); px[(y * W + x) * 4 + 3] = Math.max(0, Math.min(255, 127.5 + 255 * Math.min(24 - r, r - 12))) }
  const l = trace(px, W, H); assert.equal(l.length, 2); const s = shape(l, 30, 30, 1, 0.5); assert.equal(s.at.length, 3); let a = 0; for (let i = 0; i < s.tri.length; i += 3) { const [A, B, C] = s.tri.slice(i, i + 3), t = ((s.p[B * 2] - s.p[A * 2]) * (s.p[C * 2 + 1] - s.p[A * 2 + 1]) - (s.p[B * 2 + 1] - s.p[A * 2 + 1]) * (s.p[C * 2] - s.p[A * 2])) / 2; assert.ok(t > 0, 'faces look forward'); a += t }
  assert.ok(Math.abs(a / (Math.PI * (24 * 24 - 12 * 12)) - 1) < 0.06, `area ${a}`); assert.ok(s.p.length / 2 < 60, `${s.p.length / 2} points`)
})
