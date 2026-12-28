// node --test tests/ui-day.test.ts
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { ahead, MOMENTS, nextAfter, onArc, RISE, SET } from '../src/ui/moments.ts'

test('T goes through all eight moments in order and round again', () => {
  let h = 6.2; const seen = [] as string[]; for (let i = 0; i < 9; i++) { const m = nextAfter(h); seen.push(m.id); h = m.hour }
  assert.deepEqual(seen, ['morning', 'noon', 'afternoon', 'sunset', 'evening', 'night', 'late', 'sunrise', 'morning'])
})
test('always forward, over midnight too', () => {
  assert.equal(nextAfter(21).id, 'late'); assert.equal(ahead(21, 2), 5); assert.equal(nextAfter(23.99).id, 'late'); assert.equal(nextAfter(0).id, 'late'); assert.equal(nextAfter(2).id, 'sunrise')
  for (let h = 0; h < 24; h += .05) { const g = ahead(h, nextAfter(h).hour); assert.ok(g > .2 && g < 7, `${h}: ${g}`) }
})
test('a moment that is almost here is passed over', () => { assert.equal(nextAfter(8.75).id, 'noon'); assert.equal(nextAfter(8.5).id, 'morning') })
test('the disc moves in small steps, also at midnight, and changes from sun to moon only at the horizon', () => {
  let was = onArc(0); for (let h = .02; h <= 24.0001; h += .02) { const a = onArc(h); if (a.day === was.day) assert.ok(a.at - was.at >= 0 && a.at - was.at < .004, `at ${h}`); else assert.ok(was.at > .99 && a.at < .01, `at ${h}`); was = a }
  assert.ok(onArc(RISE).day && !onArc(SET).day); assert.equal(MOMENTS.filter(m => onArc(m.hour).day).length, 5)
})
test('the opening puts its arrow where the ride begins, in every district', () => {
  const page = readFileSync('index.html', 'utf8'), code = readFileSync('src/districts/active.ts', 'utf8')
  for (const [, id, lat, lon, heading] of code.matchAll(/^  (''|\w+): \{ lat: ([\d.]+), lon: ([\d.]+), heading: (\d+) \}/gm)) {
    const want = [lat, lon, heading].join(','); if (id === "''") { assert.ok(page.includes(`: '${want}')`), 'HITEC City'); continue }
    const region = JSON.parse(readFileSync(`src/districts/${id}.json`, 'utf8')), m = page.match(new RegExp(id + ": \\['[^']+', '[^']+', ([\\d.]+), ([\\d.]+), '([^']+)'\\]"))!; assert.ok(m, id); assert.equal(m[3], want, id); assert.deepEqual([+m[1], +m[2]], [region.lat, region.lon], id)
  }
})
test('Sunrise shows a sun, Evening a moon', () => { assert.ok(onArc(6.2).day && onArc(17.5).day); assert.ok(!onArc(18.6).day && !onArc(2).day) })
