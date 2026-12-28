import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { toX, toZ } from '../src/core/geo.ts'
import { BEGIN, END } from '../src/game/first.ts'
const read = (p: string) => { const b = readFileSync(p); return JSON.parse((b[0] === 0x1f ? gunzipSync(b) : b).toString()) }
/** Nearest carriageway: distance from its middle (left of it is negative), its direction, its half width. */
const lane = (x: number, z: number) => {
  let best = { d: 1e9, side: 0, heading: 0, half: 0, oneway: false }
  for (const e of read('public/world/roads.json').edges) if (e.cls !== 'service' && e.cls !== 'footway') for (let i = 0; i + 1 < e.pts.length; i++) {
    const [ax, , az] = e.pts[i], dx = e.pts[i + 1][0] - ax, dz = e.pts[i + 1][2] - az, l = Math.hypot(dx, dz) || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l / l)), ex = x - ax - dx * t, ez = z - az - dz * t, d = Math.hypot(ex, ez)
    if (d < best.d) best = { d, side: (dx * ez - dz * ex) / l, heading: (Math.atan2(dx, -dz) * 180 / Math.PI + 360) % 360, half: e.w / 2, oneway: e.oneway }
  }
  return best
}
test('the ride begins on the road, in the left half, riding with the traffic', () => {
  const r = lane(toX(BEGIN.lon), toZ(BEGIN.lat)), turn = Math.abs((r.heading - BEGIN.heading + 540) % 360 - 180)
  assert.ok(r.d < r.half - 0.8, `${r.d.toFixed(1)} m from the middle of a road ${r.half * 2} m wide`); assert.ok(r.oneway && turn < 8, `road runs ${r.heading.toFixed(0)}, rider faces ${BEGIN.heading}`); assert.ok(r.side < 0, 'left of the middle')
})
test('main.ts and the first ride agree on the start', () => { assert.match(readFileSync('src/core/main.ts', 'utf8'), /import \{[^}]*\bstart\b[^}]*\} from '\.\.\/districts\/active\.ts'[\s\S]*const home = start\b/); assert.deepEqual(BEGIN, { lat: 17.4357, lon: 78.382439, heading: 126 }) })
test('the first ride ends on the carriageway that leaves the Inorbit side', () => { const r = lane(END.x, END.z); assert.ok(r.d < r.half + 0.5, `${r.d.toFixed(1)} m off`); assert.ok(r.heading > 40 && r.heading < 110, `runs ${r.heading.toFixed(0)}`) })
