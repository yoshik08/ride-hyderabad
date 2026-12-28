// Do the wheels stand on the real ground, also where roads meet? Every link and every turn of the map, and vehicles on the move at two places.
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { Ground } from '../src/core/ground.ts'
import { Net, roadSurface } from '../src/traffic/net.ts'
import { Signals } from '../src/traffic/signals.ts'
import { SIGNALS } from '../src/traffic/places.ts'
import { TrafficSim } from '../src/traffic/sim.ts'
import { loadGraph, marks } from './traffic-soak.ts'

const W = fileURLToPath(new URL('../public/world/', import.meta.url)), skip = !existsSync(W + 'height.bin') && 'no baked world'
class Tiles extends Map<string, Uint8Array> { get(k: string) { let t = super.get(k); if (!t) { const f = W + `surf/t_${k}.bin`; t = existsSync(f) ? new Uint8Array(readFileSync(f)) : new Uint8Array(1024 * 1024); super.set(k, t) } return t } }
function world() {
  const G = new Ground(), json = (f: string) => JSON.parse(readFileSync(W + f, 'utf8')), meta = json('height.json'), b = readFileSync(W + (meta.file ?? 'height.bin')); G.setHeights(meta, new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)); G.setDecks(json('decks.json')); G.surf = new Tiles()
  const net = new Net(loadGraph(W + 'roads.json'), SIGNALS), S = roadSurface(G); net.setSurface(S); return { net, S }
}
test('a wheel stands within 5 cm of the ground on every link and turn', { skip }, () => {
  const { net, S } = world(), p = { x: 0, y: 0, z: 0, tx: 0, tz: 0, lo: 0, hi: 0, slope: 0 }; for (let j = 0; j < net.junctions.length; j++) if (!net.junctions[j].built) net.build(j)
  for (const con of [0, 1]) { let n = 0, off = 0; for (let e = 0; e < net.ns; e++) { if (net.con[e] !== con || !con && net.flag[e] & 1 || con && net.rough(e) > 0.6) continue; for (let s = 1.3; s < net.len[e]; s += 3.7) { net.at(e, s, 0, p); const lo = p.lo, w = p.hi - p.lo; for (const u of [0.1, 0.35, 0.6, 0.9]) { net.at(e, s, lo + w * u, p); n++; if (Math.abs(p.y - S(p.x, p.z, p.y)) > 0.05) off++ } } } assert.ok(off / n < 0.002, `${con ? 'turns' : 'links'}: ${off} of ${n} places more than 5 cm off`) }
})
for (const [name, x, z] of [['the start', 389, 639], ['Mindspace', -616, -170]] as const) test('vehicles roll on the ground at ' + name, { skip }, () => {
  const { net, S } = world(), s = new TrafficSim(net, new Signals(net), 150, 2); marks(s); s.me.x = x; s.me.z = z; s.world.hour = 18; s.populate(); s.warm(10); let n = 0, off = 0, below = 0
  for (let k = 0; k < 30 * 20; k++) { s.step(1 / 30); if (k % 10) continue; for (let i = 0; i < s.cap; i++) { if (!s.on[i]) continue; const t = s.types[s.type[i]], a = t.L / 2 - t.fo, w = t.two ? 0 : t.W * 0.42, hx = s.hx[i], hz = s.hz[i]; for (const f of [a, a - t.wb]) for (const r of w ? [-w, w] : [0]) { const y = s.y[i] + s.pitch[i] * f - s.bank[i] * r, q = y - S(s.x[i] + hx * f - hz * r, s.z[i] + hz * f + hx * r, y); n++; if (Math.abs(q) > 0.05) off++; if (q < -0.05) below++ } } }
  assert.ok(n > 5000, 'wheels ' + n); assert.ok(off / n < 0.008, `${off} of ${n} wheels more than 5 cm off`); assert.ok(below / n < 0.005, `${below} of ${n} wheels in the ground`)
})
