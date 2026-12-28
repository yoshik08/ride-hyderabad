// What the game takes itself to run on, and what a phone gets.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { device, strong, type Facts } from '../src/core/device.ts'
import { Quality, presets } from '../src/core/quality.ts'
import { HAND, trim } from '../src/landmarks/hand.ts'
import { LIMIT, spot } from '../src/landmarks/plan.ts'
const f = (o: Partial<Facts>): Facts => ({ coarse: true, touch: 5, side: 390, memory: 0, ...o })
test('phones and tablets are known by finger and size', () => {
  assert.equal(device(f({})), 'phone'); assert.equal(device(f({ side: 360, memory: 4 })), 'phone')
  assert.equal(device(f({ side: 820 })), 'tablet'); assert.equal(device(f({ side: 744 })), 'tablet'); assert.equal(device(f({ side: 1024 })), 'tablet')
  assert.equal(device(f({ coarse: false, touch: 0, side: 982 })), null, 'laptop'); assert.equal(device(f({ coarse: false, touch: 10, side: 900 })), null, 'laptop with a touch screen')
  assert.equal(device(f({ side: 2160 })), null, 'touch wall'); assert.equal(device(f({ touch: 0 })), null, 'a television remote is coarse too')
})
test('a laptop keeps its presets; phone and tablet stay below them', () => {
  const p = presets(null), q = new Quality(); assert.deepEqual({ ...q.p, pixelRatio: 0 }, { ...p[2], pixelRatio: 0 }); assert.equal(q.p.pixelRatio, 1) /* the screen's own pixels, unless asked for more */; q.extra = true; assert.equal(q.p, p[2]); q.on(null); assert.equal(q.p, p[2]); assert.deepEqual(p.map(x => x.pixelRatio), [1, 1.15, 1.5, 2])
  for (const d of ['phone', 'tablet'] as const) { const h = presets(d); for (const x of h) assert.ok(x.pixelRatio <= 1.5); for (const k of ['near', 'mid', 'far', 'people', 'cars', 'trees'] as const) assert.ok(h[0][k] < p[0][k], k); assert.equal(h[0].shadow.filter(Boolean).length, 1); assert.deepEqual({ ...h[2], pixelRatio: 0 }, { ...p[2], pixelRatio: 0 }) }
  assert.ok(presets('phone', 2)[0].pixelRatio < presets('phone', 8)[0].pixelRatio)
})
test('automatic quality of a phone: 60 a second is enough, down fast, up slowly', () => {
  const q = new Quality(); q.level = 0; q.on('phone'); let n = 0
  for (let i = 0; i < 500; i++) q.tune(16.7); assert.equal(q.scale, 1); while (q.scale < 1.2) { q.tune(16.7); n++ } assert.ok(n > 1500, 'half a minute at least')
  n = 0; while (q.scale > 0.61) { q.tune(28); n++ } assert.ok(n < 150, `${n} pictures down to the lowest`); const top = q.scale; for (let i = 0; i < 900; i++) q.tune(16.7); assert.equal(q.scale, top, 'waits longer after a fall')
  q.auto = false; assert.equal(q.tune(40), false)
})
test('landmarks give way on a phone, the nearest stay', () => {
  assert.ok(HAND.phone.limit < LIMIT[2] / 2 && HAND.phone.limit < HAND.tablet.limit)
  const all = [20, 50, 90, 140].map((g, i) => ({ ...spot('p' + i, 0, 0, 40), gap: g, want: 1, due: 1 })), sum = trim(all, 12e3 + 4 * 42e3, 60e3, 40)
  assert.deepEqual(all.map(s => s.want), [1, 0, 0, 0]); assert.equal(sum, 12e3 + 42e3)
  const rest = [20, 50].map((g, i) => ({ ...spot('r' + i, 0, 0, 40), gap: g, want: 1, due: 1 })); trim(rest, 50e3, 60e3, 40); assert.deepEqual(rest.map(s => s.want), [1, 1], 'nothing goes while there is room')
})

test('iPhones with much memory are known by their screen, nothing else is', () => {
  const p = (side: number, long: number, ratio = 3, memory = 0, coarse = true) => strong({ coarse, touch: 5, side, long, ratio, memory })
  assert.ok(p(402, 874)); assert.ok(p(440, 956)); assert.ok(p(420, 912)); assert.ok(!p(393, 852), '6 and 8 GB share this one'); assert.ok(!p(375, 667, 2)); assert.ok(!p(402, 874, 3, 8), 'an Android phone says how much it has'); assert.ok(!p(402, 874, 3, 0, false)); assert.ok(!p(1032, 1376, 2))
})
test('a strong phone gets more, gives it back when frames run long, and after a fall', () => {
  const q = new Quality(); q.level = 0; q.strong = true; q.on('phone', 0, 0, true); const usual = presets('phone')[0], rich = q.p
  assert.ok(rich.samples === 4 && rich.pixelRatio > usual.pixelRatio && rich.near > usual.near && rich.people > usual.people); assert.deepEqual(presets('phone', 0, 0, true).slice(1), presets('phone').slice(1)); assert.deepEqual(presets(null, 0, 0, true), presets(null), 'never a computer')
  for (let i = 0; i < 700; i++) q.tune(16.7); assert.ok(q.rich && q.scale > 1); q.scale = 1; let n = 0; while (q.rich && n < 200) { q.tune(24); n++ } assert.ok(n < 90, `took ${n} pictures`); assert.deepEqual(q.p, usual); assert.equal(q.scale, 1); assert.ok(q.eased)
  q.choose(-1); assert.ok(q.rich); q.choose(0); assert.ok(!q.rich); assert.deepEqual(q.p, usual); q.on('phone', 0, 1, true); assert.ok(!q.rich); q.choose(-1); assert.ok(!q.rich && q.lean === 1)
  assert.equal(Quality.small('phone', 0, 0, -1, true), false); assert.equal(Quality.small('phone', 0, 1, -1, true), true)
})
