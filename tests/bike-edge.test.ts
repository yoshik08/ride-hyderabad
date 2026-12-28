import test from 'node:test'
import assert from 'node:assert/strict'
import { Bike, IDS, DT, clear, world } from './bike-lib.ts'
import { holdBack, nearEdge } from '../src/bike/edge.ts'
import { BOUNDS, rim } from '../src/core/geo.ts'
import { LAND } from '../src/districts/active.ts'
const EAST = LAND.find(a => a.id === 'erragadda')!.bounds
/** metres to the real border: the city is no rectangle */
const dist = (b: Bike) => rim(b.out.x, b.out.z)
const go = (b: Bike, w: ReturnType<typeof world>, s: number, steer = 0) => { let low = 1e9; for (let n = 0; n < s / DT; n++) { clear(b); b.input.throttle = 1; b.input.sprint = 1; b.input.steer = steer; holdBack(b.input, b.out.x, b.out.z, b.out.vx, b.out.vz, b.out.heading); b.step(DT, w); low = Math.min(low, dist(b)); assert.equal(b.out.mode, 0, 'stays on the wheels') } return low }

for (const id of IDS) for (const wet of [0, 1]) test(`${id}: flat out at the border, ${wet ? 'wet' : 'dry'}: stops short of it and can turn round`, t => {
  for (const [x, z, h] of [[0, BOUNDS.z0 + 700, 0], [BOUNDS.x1 - 700, -1200, 90], [BOUNDS.x1 - 420, EAST.z1 - 420, 135] /* the south-eastern corner of Erragadda */, [BOUNDS.x0 + 300, -900, -60]] as const) {
    const w = world({ wet }), b = new Bike(id); b.reset(w, x, z, h * Math.PI / 180, 1e9, 6); const low = go(b, w, 150); assert.ok(low > 5, `came to ${low.toFixed(2)} m from the border at heading ${h}`); assert.ok(dist(b) < 30, 'gets close to it all the same')
    // now round: bars over until it points inwards, then straight on
    const inward = () => { const hx = Math.sin(b.out.heading), hz = -Math.cos(b.out.heading), dx = x - b.out.x, dz = z - b.out.z; return (hx * dx + hz * dz) / Math.hypot(dx, dz) }
    let back = 1e9, n = 0; while (inward() < 0.8 && n++ < 60) back = Math.min(back, go(b, w, 0.5, 1)); assert.ok(n < 60, 'turned round within 30 s'); assert.ok(back > 0.5, `turning round came to ${back.toFixed(2)} m`)
    go(b, w, 12); assert.ok(dist(b) > 40, `rides away again: ${dist(b).toFixed(0)} m`); t.diagnostic(`heading ${h}: stops at ${low.toFixed(1)} m, ${back.toFixed(1)} m while turning (${(n / 2).toFixed(0)} s)`)
  }
})
test('no hindrance away from the border or along it', () => {
  assert.equal(nearEdge(0, 0, 30, 0, 1, 0).max, Infinity); assert.equal(nearEdge(BOUNDS.x1 - 20, 0, 0, 20, 0, 1).max, Infinity); assert.equal(nearEdge(BOUNDS.x1 - 5, 0, -8, 0, -1, 0).max, Infinity)
  const I = { throttle: 1, brake: 0, sprint: 1, steer: 0 }; assert.equal(holdBack(I, BOUNDS.x1 - 5, 0, -8, 0, -Math.PI / 2), false); assert.deepEqual(I, { throttle: 1, brake: 0, sprint: 1, steer: 0 })
})
