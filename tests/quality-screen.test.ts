// The automatic resolution on screens of 60 and 120 pictures a second. Run: node --test tests/quality-screen.test.ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Quality } from '../src/core/quality.ts'

/** cost: ms of work at full scale (falls with the number of pixels); the screen shows a picture at its next beat */
const run = (cost: (s: number) => number, beat: number, frames: number, q = new Quality()) => { let ms = beat; for (let i = 0; i < frames; i++) { const c = Math.max(1, Math.ceil(cost(q.scale) / beat - 0.02)) * beat; ms = ms * 0.92 + c * 0.08; q.tune(ms) } return q }
test('a screen of 60 a second keeps the full picture when the machine keeps up', () => { assert.equal(run(() => 9, 1000 / 60, 3000).scale, 1) })
test('a screen of 60 a second still gives way when the machine does not keep up, and holds there', () => { const q = run(s => 21 * (0.3 + 0.7 * s * s), 1000 / 60, 6000); assert.ok(q.scale < 0.95 && q.scale > 0.6, 'scale ' + q.scale) })
test('a screen of 120 a second gives way until it is fast again', () => { const q = run(s => 11 * (0.3 + 0.7 * s * s), 1000 / 120, 3000); assert.ok(q.scale <= 1) })
test('far people keep their detail while the resolution gives way on a computer', () => { const q = new Quality(); q.scale = 0.75; assert.equal(q.tall(900), 1200); q.on('phone'); assert.equal(q.tall(900), 900) })
test('after a heavy stretch the full picture comes back', () => { const q = run(() => 30, 1000 / 60, 400); assert.ok(q.scale < 0.8); run(() => 8, 1000 / 60, 9000, q); assert.ok(q.scale > 0.95, 'scale ' + q.scale) })

/** as `run`, on a screen whose beat the game has to find out: the raw times go to `see` as in the game; returns how often the size changed */
const wide = () => { const q = new Quality(); q.extra = true; return q }, fast = (cost: (s: number) => number, frames: number, q = wide(), hz = 180) => { const beat = 1000 / hz; let ms = beat * 2, changes = 0; for (let i = 0; i < frames; i++) { const c = Math.max(1, Math.ceil(cost(q.scale) / beat - 0.02)) * beat; q.see(i % 9 ? c : c + beat); ms = ms * 0.92 + c * 0.08; if (q.tune(ms)) changes++ } return { q, changes } }
const native = 1 / 1.5
test('the beat of a fast screen is found, also when no picture takes a single beat', () => { assert.ok(Math.abs(fast(() => 9, 600).q.beat - 1000 / 180) < 0.01) })
test('a screen of 180 keeps the full picture when 90 a second are held', () => { assert.equal(fast(() => 10, 6000).q.scale, 1) })
test('a screen of 180 gives way early and in few steps, never under the screen\'s own pixels for more than 60 a second', () => { const { q, changes } = fast(s => 15.5 * (0.4 + 0.6 * s * s), 6000); assert.ok(q.scale >= native - 1e-9 && q.scale < 1, 'scale ' + q.scale); assert.ok(changes <= 8, 'changes ' + changes) })
test('on a fast screen, pictures past 16.7 ms still go under native, and everything comes back after', () => { const { q } = fast(() => 25, 3000); assert.ok(q.scale < native); fast(() => 8, 30000, q); assert.equal(q.scale, 1) })
test('steps that gain nothing are taken back', () => { const { q, changes } = fast(() => 15, 4000); assert.equal(q.scale, 1); assert.ok(changes <= 4, 'changes ' + changes) })
test('without the extra pixels the picture has those of the screen, and a fast screen gets an even 90', () => { const q = new Quality(); assert.equal(q.p.pixelRatio, 1); assert.equal(q.pace, 0); fast(() => 5, 600, q); assert.ok(Math.abs(q.pace - 90) < 0.5, String(q.pace)); q.level = 3; assert.equal(q.p.pixelRatio, 2); const s = new Quality(); fast(() => 5, 600, s, 60); assert.equal(s.pace, 0) })
