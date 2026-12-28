// Where a road leaves the map, only the rider is held back. Run: node --test tests/traffic-border.test.ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadGraph, soak, worldFile } from './traffic-soak.ts'
import { rim } from '../src/core/geo.ts'

test('vehicles drive out over the border, none stops there', { skip: !worldFile }, () => {
  const g = loadGraph(worldFile!), n = g.nodes.map((q: any, i: number) => ({ q, i })).filter(({ q }: any) => q[3] & 8), wide = (i: number) => g.edges.reduce((a: number, e: any) => e.b === i || e.a === i && !e.oneway ? Math.max(a, e.cls === 'foot' ? 0 : e.w) : a, 0), at = n.sort((a: any, b: any) => wide(b.i) - wide(a.i))[0].q
  let out = 0, worst = 0; const seen = new Set<string>()
  const r = soak('border', g, at[0] * 0.985, at[2] * 0.985, 150, { hour: 18, seed: 1, dt: 1 / 30, each: (s: any) => { for (let i = 0; i < s.cap; i++) if (s.on[i]) { const d = -rim(s.x[i], s.z[i]); if (d > 5) seen.add(i + '_' + s.born[i]); if (d > out) out = d; if (s.mode[i] === 3 && d > -6) worst = Math.max(worst, s.still[i]) } } })
  console.log('left', seen.size, 'farthest', out.toFixed(0), 'm; stood at the border', worst.toFixed(0), 's; overlaps', r.overlaps); assert.ok(seen.size > 3, 'vehicles that left: ' + seen.size); assert.ok(worst < 1, 'stood at the border for ' + worst); assert.equal(r.overlaps, 0)
})
