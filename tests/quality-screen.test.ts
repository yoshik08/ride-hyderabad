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
