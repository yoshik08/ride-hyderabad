// The living part of the street furniture without a browser: the real Town on the real pack, with the game's own solids and movers.
import { unzip } from './land.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import './props-loader.mjs'
const PACK = 'public/world/scatter/props.bin', skip = existsSync(PACK) ? false : 'no pack baked'
const { uniform } = await import('three/tsl'), { Vector2 } = await import('three/webgpu'), { Town } = await import('../src/props/town.ts'), { Field } = await import('../src/props/field.ts'), { buildLibrary } = await import('../src/props/kit.ts'), { SHAPES } = await import('../src/props/kinds/index.ts')
const { Solids } = await import('../src/core/solids.ts'), { Movers, MOVER } = await import('../src/core/movers.ts'), api = await import('../src/props/api.ts'), D = Math.PI / 180
const lib = buildLibrary(SHAPES)
function world() {
  const heard: string[] = [], ctx: any = {
    solids: new Solids(), movers: new Movers(), time: 0, scene: { add() {} }, quality: { level: 2 }, env: { hour: 11, night: 0, wet: 0, u: { wind: uniform(new Vector2()), time: uniform(0), night: uniform(0) } },
    player: { x: 1e5, y: 0, z: 1e5, vx: 0, vz: 0, speed: 0, heading: 0, mode: 'ride' }, bus: { emit: (_k: string, e: any) => heard.push(e.id) }, floor: 0, ground: { at: () => ({ y: ctx.floor, nx: 0, ny: 1, nz: 0, surface: 1, deck: -1 }) },
    roads: { from: [[0, 0]] }, assets: { bin: async () => { const b = unzip(readFileSync(PACK)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }, eachBin: async () => [await ctx.assets.bin()], each: async () => [] },
  }
  const F = new Field(lib), town: any = new Town(ctx, F), load = async (i: number, j: number, lod: number, on = true) => { await town.tile({ key: i + '_' + j, i, j, lod }, on) }
  const step = (s: number, dt = 1 / 60, each?: () => void) => { for (let t = 0; t < s; t += dt) { ctx.time += dt; each?.(); ctx.movers.flip(); town.update(dt); town.fixed(dt) } }
  return { ctx, F, town, load, step, heard }
}
const cell = (v: number) => Math.floor(v / 256), all = (t: any, k: string): any[] => [...t.tiles.values()].flatMap((T: any) => T[k])
const places = skip ? { stops: [], gates: [] } : JSON.parse(readFileSync('public/world/scatter/props_places.json', 'utf8'))
test('long shelters, which are drawn from afar, are handed to the crowd', { skip }, async () => {
  const w = world(), want = places.stops.filter((s: any) => s.kind === 'bus_shelter_long'); assert.ok(want.length > 20, 'long shelters in the pack: ' + want.length)
  for (const k of new Set<string>(want.map((s: any) => cell(s.x) + ',' + cell(s.z)))) { const [i, j] = k.split(',').map(Number); await w.load(i, j, 0) }
  const got = api.stops().filter(s => s.kind === 'bus_shelter_long'); for (const s of want) assert.ok(got.some(g => Math.hypot(g.x - s.x, g.z - s.z) < 0.1), `no shelter handed over at ${s.name}`)
  for (const k of w.town.tiles.keys()) await w.town.tile({ key: k, lod: 2 }, false); assert.equal(api.stops().length, 0)
})
test('a tile that goes far and comes back has the same lamps, stalls, seats and stops', { skip }, async () => {
  const w = world(), i = cell(201.4), j = cell(457.2), look = () => { const T = w.town.tiles.get(i + '_' + j); return [T.ids.map((l: any) => l.length), T.lamps.map((l: any) => l.length), T.seats.flat().length, T.stops.flat().length, T.booms.length, T.shops.map((s: any) => [s.kind, s.with.length, s.stools.length].join(' ')).sort(), api.stalls().length, api.seats().length, w.F.live] }
  await w.load(i, j, 0); const a = look(); assert.ok((a[5] as string[]).some(s => s.startsWith('tea_kiosk')), 'the kiosk stands'); assert.ok((a[1] as number[])[0] + (a[1] as number[])[1] > 3, 'lamps')
  for (let k = 0; k < 3; k++) { await w.load(i, j, 1); assert.equal(w.town.tiles.get(i + '_' + j).booms.length, 0); await w.load(i, j, 0) } assert.deepEqual(look(), a)
  await w.load(i, j, 2); assert.equal(w.F.live, 0, 'nothing left behind'); assert.equal(api.stalls().length, 0)
})
test('gate arms lift for a waiting car, for a 12 m bus and for the rider, and come down again', { skip }, async () => {
  for (const [name, half] of [['car', 2.1], ['bus', 6], ['rider', 0]] as [string, number][]) {
    const w = world(), g = places.gates[7]; await w.load(cell(g.x), cell(g.z), 0); const b = all(w.town, 'booms').find(q => Math.hypot(q.x - g.x, q.z - g.z) < 0.1); assert.ok(b, 'boom of the list'); const r = b.ah * D, h = b.heading * D, mx = b.ax + Math.cos(r) * b.len / 2, mz = b.az + Math.sin(r) * b.len / 2, P = w.ctx.player
    if (half) { P.x = b.x + 90; P.z = b.z } else { P.x = mx - Math.sin(h) * 5; P.z = mz + Math.cos(h) * 5 } P.y = b.y; w.step(0.6); if (half) assert.equal(b.up, 0, name)
    const at = half + 1.2, put = () => { if (half) w.ctx.movers.add(mx - Math.sin(h) * at, b.y, mz + Math.cos(h) * at, h, half, 1, 2, 0, 0, MOVER.VEHICLE, 9000, 5) }
    w.step(3.5, 1 / 60, put); assert.equal(b.up, 1, name + ' waits before an open gate'); assert.equal(b.solid, false, name); P.x = b.x + 90; P.z = b.z; w.step(6); assert.equal(b.up, 0, name + ' has gone, the arm is down'); assert.equal(b.solid, true)
  }
})
test('a stall spills when the machine touches it, even at the 2.4 m/s a kerb leaves, and not when somebody rides past', { skip }, async () => {
  const w = world(); await w.load(cell(-300), cell(300), 0); await w.load(cell(-900), cell(-600), 0); await w.load(cell(201.4), cell(457.2), 0); const shops = all(w.town, 'shops').filter(s => s.spill && s.open && s.kind !== 'pan_shop'); assert.ok(shops.length > 3, 'stalls ' + shops.length); let told = 0; const off = api.onHit(() => { told++ })
  const pass = (s: any, side: boolean, v: number) => { const h = s.heading * D, P = w.ctx.player, fx = side ? Math.cos(h) : Math.sin(h), fz = side ? Math.sin(h) : -Math.cos(h), ox = side ? -Math.sin(h) * (s.hd + 0.75) : 0, oz = side ? Math.cos(h) * (s.hd + 0.75) : 0, n = w.town.spilled.length, stop = side ? 4 : -(s.hd + 1.1)
    s.cool = 0; w.ctx.floor = s.y; P.heading = Math.atan2(fx, -fz) / D; P.vx = fx * v; P.vz = fz * v; P.speed = v; P.y = s.y; let t = -5, near = 99; while (t < stop) { t += v / 60; P.x = s.x + ox + fx * t; P.z = s.z + oz + fz * t; w.step(0.001, 1 / 60); if (w.town.spilled.length > n) { near = -t - s.hd; break } } P.vx = P.vz = P.speed = 0; return [w.town.spilled.length - n, near] }
  for (const v of [2.44, 5, 12]) for (const s of shops.slice(0, 4)) { const [n, near] = pass(s, false, v); assert.ok(n >= 3, `${s.kind} at ${v} m/s gave ${n}`); assert.ok(near > 1.05 && near < 1.6 + v / 20, `goods fall ${near.toFixed(2)} m before the touch`); assert.equal(pass(s, true, v)[0], 0, 'riding past upsets nothing'); w.step(0.5) }
  assert.equal(told, 12, 'every vendor hears of it'); off(); w.step(27); assert.ok(w.town.bodies.n === 0, 'they come to rest: ' + w.town.bodies.n)
})
test('light goods in front of a wheel are knocked over; shutters and stools follow the hours', { skip }, async () => {
  const w = world(); await w.load(cell(-300), cell(300), 0); await w.load(cell(-900), cell(-600), 0); const F = w.F, i = F.kind.findIndex((k: number, q: number) => q < F.n && F.flag[q] === 1 && ['crate', 'bin_wet', 'stool', 'cone'].includes(F.names[k])), P = w.ctx.player; assert.ok(i >= 0); const x = F.a[i * 12], z = F.a[i * 12 + 2]
  w.ctx.floor = F.a[i * 12 + 1]; Object.assign(P, { x, y: F.a[i * 12 + 1], z: z + 0.9, vx: 0, vz: -4, speed: 4, heading: 0 }); w.step(0.1); assert.ok(w.town.bodies.has(i), F.names[F.kind[i]] + ' is pushed'); Object.assign(P, { x: x + 25, vz: 0, speed: 0 }); w.step(6); assert.ok(Math.hypot(F.a[i * 12] - x, F.a[i * 12 + 2] - z) > 0.15)
  const n = () => all(w.town, 'shops').filter(s => s.open).length, day = n(); w.ctx.env.hour = 3; w.step(12); assert.equal(n(), 0); for (const s of all(w.town, 'shops')) { if (s.roll >= 0) assert.ok(s.shut > 0.98, 'shutter down'); for (const q of s.with) assert.equal(F.flag[q], 2, 'goods are taken in') } w.ctx.env.hour = 11; w.step(4); assert.equal(n(), day)
})
test('street lamps follow the clock: a minute at an ordinary dusk, within about a second when the T key runs it, at once on a jump', { skip }, async () => {
  const { Env } = await import('../src/core/env.ts'), { dusk } = await import('../src/props/lightgrid.ts'), i = cell(-60), j = cell(250)
  const go = async (from: number) => { const w = world(), env = new Env(); env.set({ hour: from }); env.update(0, 0); Object.assign(w.ctx, { env }); Object.assign(w.ctx.player, { x: -60, z: 250 }); w.town.lots = [] /* the landmarks' own lamps are found by vite */; await w.load(i, j, 0); let t = 0; const run = (s: number, until = () => false) => { const t0 = t; for (; t - t0 < s && !until(); t += 1 / 60) { env.update(1 / 60, t); w.town.update(1 / 60) } return t - t0 }; run(0.1); return { w, env, run, lit: () => dusk.value as number } }
  { const { env, run, lit } = await go(16); assert.equal(lit(), 0); env.skip(19.5, 3.5); run(3.5); const late = run(5, () => lit() === 1); assert.ok(late < 1.3, `lamps burn ${late.toFixed(2)} s after the clock has stopped`); run(1); assert.equal(env.skipping, false); env.skip(7.2, 3.5); run(3.5 + 1.3); assert.equal(lit(), 0, 'off again in the morning') }
  { const { w, env, run, lit } = await go(16); while (env.night < 0.3) { env.set({ hour: env.hour + 0.005 }); env.update(0, 0); w.town.update(0) } run(5); assert.ok(lit() > 0.05 && lit() < 0.12, 'one after the other at dusk: ' + lit()); run(56); assert.equal(lit(), 1) }
  { const { env, run, lit } = await go(16); env.set({ hour: 21 }); run(0.05); assert.equal(lit(), 1, 'at once from the menu'); env.set({ hour: 11 }); run(0.05); assert.equal(lit(), 0) }
})
test('a tile is filled once, whatever is asked for while it is being filled', { skip }, async () => {
  const w0 = world(), key = (lod: number) => ({ key: '0_1', i: 0, j: 1, lod }), look = (w: any) => { const T = w.town.tiles.get('0_1'); return [w.F.live, T.ids.map((l: any) => l.length), T.lamps.map((l: any) => l.length), T.seats.flat().length, T.booms.length, T.shops.length, w.ctx.solids.count] }
  await w0.town.tile(key(0), true); const want = look(w0); assert.ok(want[0] as number > 100)
  for (const [name, lods, slow] of [['middle, near while the pack loads', [1, 0], true], ['near, middle, near while the pack loads', [0, 1, 0], true], ['near, middle, near while it is filled', [1, -1, 0, 1, 0], false], ['gone and back', [0, 2, 0], true], ['near twice', [0, 0], true]] as [string, number[], boolean][]) {
    const w = world(), bin = w.ctx.assets.bin; if (slow) w.ctx.assets.bin = async () => { await new Promise(f => setTimeout(f, 30)); return bin() }
    let all: Promise<void>[] = []; for (const l of lods) if (l < 0) { await Promise.all(all); all = [] } else { all.push(w.town.tile(key(l), l < 2)); await new Promise(f => setTimeout(f, 0)) } await Promise.all(all); for (let k = 0; k < 50 && w.town.tiles.get('0_1').busy; k++) await w.town.tiles.get('0_1').busy; assert.deepEqual(look(w), want, name); await w.town.tile(key(2), false); assert.equal(w.F.live, 0, name + ': gone'); assert.equal(w.ctx.solids.count, 0, name + ': solids gone')
  }
})
test('a pack that does not load is asked for again', { skip }, async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const said: string[] = []; t.mock.method(console, 'warn', (...a: unknown[]) => { said.push(a.join(' ')) })
  const w = world(), bin = w.ctx.assets.bin; let asked = 0; w.ctx.assets.bin = async () => { if (++asked < 3) throw new Error('offline'); return bin() }
  const k = (i: number) => ({ key: i + '_1', i, j: 1, lod: 1 }); await Promise.all([w.town.tile(k(0), true), w.town.tile(k(1), true)]); assert.equal(asked, 1, 'both tiles wait for the same file'); assert.equal(w.F.live, 0); assert.equal(said.length, 1)
  const settle = async () => { for (let q = 0; q < 200; q++) { t.mock.timers.tick(1); await Promise.resolve() } }; t.mock.timers.tick(2000); await settle(); assert.equal(asked, 2); t.mock.timers.tick(4000); await settle(); assert.equal(asked, 3); assert.ok(w.F.live > 50, 'and there they stand: ' + w.F.live); assert.equal(said.length, 2)
})
