// The other tests of the crowd run in a city without a single wall. This one has them all.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const skip = !existsSync(fileURLToPath(new URL('../public/world/scatter/props.bin', import.meta.url))) && 'no baked world'
test('nobody walks against walls, posts and stalls: seven places of the real city with everything solid in it', { skip }, async t => {
  const { measure } = await import('./people-walls.ts'), m = await measure(30), share = 100 * m.pressed / m.walked; t.diagnostic(`${share.toFixed(2)} % of ${m.walked.toFixed(0)} s, longest ${m.longest} s ${m.worst.at(-1) ?? ''}`)
  assert.ok(m.walked > 3000, 'hardly anybody walked: this would prove nothing'); assert.ok(share < 0.3, `${share.toFixed(2)} % (28 December 2026: 0.44 before, see docs)`); assert.ok(m.longest <= 5 /* one single person; 3.5 to 4.5 s, other lots with every area that is joined. The share above is what counts */, `${m.worst.at(-1)}`)
})
