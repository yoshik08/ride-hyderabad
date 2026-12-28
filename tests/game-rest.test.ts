import test from 'node:test'
import assert from 'node:assert/strict'
import { Router, Follow, type Vehicle } from '../src/game/route.ts'
import { Ghost, HZ, Recorder, TRIALS, TrialRun, VIA, course, medals, viaSpots } from '../src/game/trials.ts'
import { fresh, read, repair, write } from '../src/game/save.ts'
import { Skill, clearance } from '../src/game/skill.ts'
import { Motion } from '../src/game/motion.ts'
import { AWARDS, earned, type Ride } from '../src/game/awards.ts'
import { SECRETS } from '../src/game/secrets.ts'
import { PLACES } from '../src/game/places.ts'
import { BEGIN, END, FirstRide } from '../src/game/first.ts'
import { toX, toZ } from '../src/core/geo.ts'
import { graph } from './game-graph.ts'
import { rideAlong, seconds } from './game-rider.ts'
const g = graph()!, r = g ? new Router(g) : null, skip = !r
const legsOf = (t: (typeof TRIALS)[0]) => { const q = r!.chain(viaSpots(t), 'scooter', VIA); assert.ok(q, t.id + ' has a gap'); return q }
test('trials: gates in order, sensible length, no doubled ground', { skip }, t => {
  for (const d of TRIALS) { const c = course(d, legsOf(d)); t.diagnostic(`${d.id}: ${c.route.len.toFixed(0)} m, ${c.gates.length} gates, scooter ${JSON.stringify(medals(c.route, 'scooter'))}, cycle ${JSON.stringify(medals(c.route, 'cycle'))}`); assert.ok(c.route.len > 900 && c.route.len < 6500, `${d.id}: ${c.route.len}`); for (let i = 1; i < c.gates.length; i++) assert.ok(c.gates[i].at > c.gates[i - 1].at + 60, `${d.id} gate ${i}`)
    const R = c.route; for (let i = 2; i + 2 < R.n; i++) { const a = Math.atan2(R.x[i] - R.x[i - 1], R.z[i] - R.z[i - 1]), b = Math.atan2(R.x[i + 1] - R.x[i], R.z[i + 1] - R.z[i]); assert.ok(1 - Math.cos(a - b) < 1.9, `${d.id} turns on the spot at ${R.cum[i].toFixed(0)} m`) } }
})
test('trials: a brisk rider gets bronze, a fast one silver, and all gates count', { skip }, () => {
  for (const d of TRIALS) for (const veh of ['cycle', 'scooter', 'bullet'] as Vehicle[]) {
    const c = course(d, legsOf(d)), m = medals(c.route, veh), run = new TrialRun(c, veh, null); run.count = 0; const go = (pace: number, side: number) => seconds(g, c.route, veh, { red: 0, pace, side, stopAt: false }); assert.ok(go(1.15, 0.35) < m.bronze, `${d.id}/${veh} bronze ${m.bronze} but brisk is ${go(1.15, 0.35)}`); assert.ok(go(1.5, 0.5) < m.silver, `${d.id}/${veh} silver ${m.silver} but fast is ${go(1.5, 0.5)}`); assert.ok(m.gold < m.silver && m.silver < m.bronze)
    let last = ''; for (const p of rideAlong(g, c.route, veh, { red: 0, stopAt: false })) { const e = run.update(1 / 30, p); if (e) last = e; if (run.phase === 'done') break } assert.equal(last, 'finish', `${d.id}/${veh} stopped at gate ${run.i} of ${c.gates.length}`); assert.equal(run.splits.length, c.gates.length)
    const text = run.rec.encode(); if (veh === 'scooter') assert.ok(text.length < 14000, `${d.id} ghost ${text.length}`); const gh = Ghost.decode(text, c.gates[0])!; assert.ok(gh && gh.n >= run.t * HZ * 0.98, d.id); const o = { x: 0, y: 0, z: 0, heading: 0, lean: 0 }; gh.at(gh.secs / 2, o); const f = new Follow(); f.set(c.route); let best = 1e9; for (let i = 0; i < c.route.n; i++) best = Math.min(best, Math.hypot(o.x - c.route.x[i], o.z - c.route.z[i])); assert.ok(best < 60, d.id)
  }
})
test('ghost: exact to a decimetre, turns through north, refuses rubbish', () => {
  const rec = new Recorder(); for (let t = 0; t < 60; t += 1 / 60) rec.add(t, 100 + Math.sin(t / 5) * 60, 3, -200 + t * 8, 350 + t * 3, Math.sin(t) * 0.4)
  const gh = Ghost.decode(rec.encode())!, o = { x: 0, y: 0, z: 0, heading: 0, lean: 0 }; for (let t = 1; t < 58; t += 3.25) { gh.at(t, o); assert.ok(Math.hypot(o.x - 100 - Math.sin(t / 5) * 60, o.z + 200 - t * 8) < 0.35); const dh = Math.abs(((o.heading - 350 - t * 3) % 360 + 540) % 360 - 180); assert.ok(dh < 2.5, `heading off by ${dh}`) }
  for (const bad of [null, 5, '', 'zzz', 'AAAAAAAAAAAAAAAAAAAAAAAA', '%%%%%%%%%%%%%%%%%%%%%%%', 'x'.repeat(50000)]) assert.equal(Ghost.decode(bad), null)
})
test('save: survives anything', () => {
  for (const bad of [undefined, null, 0, 'x', [], [1], { v: 9 }, { rupees: 'many', places: 'all', trials: [], jobs: { a: null }, at: { x: NaN } }, { hour: Infinity, vehicle: 'tank', at: { x: 1e9, y: 0, z: 0, heading: 0 }, places: [1, {}, 'lake', 'lake'], trials: { 'a/b': { t: 50, splits: ['x', 2], ghost: '<script>' } }, streak: -4, metres: '1' }]) { const s = repair(bad); assert.deepEqual(repair(JSON.parse(JSON.stringify(s))), s); assert.ok(Number.isFinite(s.rupees + s.hour + s.metres + s.streak) && s.streak >= 0 && ['cycle', 'scooter', 'bullet'].includes(s.vehicle)); assert.equal(s.at, null) }
  assert.deepEqual(repair({ places: [1, 'lake', 'lake'] }).places, ['lake']); assert.equal(repair({ trials: { 'a/b': { t: 50, splits: [], ghost: '<b>' } } }).trials['a/b'].ghost, '')
  assert.equal(Object.getPrototypeOf(repair(JSON.parse('{"jobs":{"__proto__":{"n":3}}}')).jobs), Object.prototype)
  const mem = new Map<string, string>(), store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v) }, removeItem: () => {} }; const s = fresh(); s.rupees = 120; s.at = { x: 10, y: 1, z: -20, heading: 90 }; assert.ok(write(store, s)); assert.deepEqual(read(store), s); mem.set('hyd3d.city', '{"v":1,'); assert.deepEqual(read(store), fresh())
  const full = { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('full') }, removeItem: () => {} }; assert.equal(write(full, s), false); assert.deepEqual(read(full), fresh()); assert.equal(write(null, s), false)
  let first = true; const small = { ...store, setItem: (k: string, v: string) => { if (first) { first = false; throw new Error('quota') } mem.set(k, v) } }; s.trials['a/scooter'] = { t: 60, splits: [], ghost: 'AAAA' }; assert.ok(write(small, s)); assert.equal(read(store).trials['a/scooter'].ghost, '')
})
test('near misses: count air, speed and staying upright, once per vehicle', () => {
  assert.ok(Math.abs(clearance(3, 0, 0, 0, 0, 2, 1) - 2) < 1e-6 && clearance(0, 0, 0, 0, 1, 2, 1) < 0 && Math.abs(clearance(0, -5, 0, 0, 0, 2, 1) - 3) < 1e-6 && Math.abs(clearance(5, 0, 0, 0, Math.PI / 2, 2, 1) - 3) < 1e-6)
  const go = (gap: number, speed: number, crash = false) => { const s = new Skill(), m = new Motion(), d = new Float32Array(12), mv = { d, stride: 12, each: (_x: number, _z: number, _r: number, f: (i: number) => void) => f(0) }, p = { x: 0, y: 0, z: 40, heading: 0, speed, lean: 0, mode: 'ride', vy: 0 }; d.set([0.36 + 0.9 + gap, 0, 0, Math.PI, 2, 0.9, 1.5, 0, 6, 0, 900, 7]); for (let t = 0; t < 8; t += 1 / 60) { p.z -= speed / 60; if (crash && p.z < -1) p.mode = 'crash'; m.update(p, 1 / 60); s.update(1 / 60, p, m, mv, true) } return s.near }
  assert.equal(go(0.4, 9), 1); assert.equal(go(1.4, 9), 0); assert.equal(go(-0.2, 9), 0); assert.equal(go(0.4, 1), 0); assert.equal(go(0.4, 9, true), 0)
})
test('smooth score: gentle stays high, jerky falls, and it recovers', () => {
  const ride = (jerk: boolean, s = new Skill(), m = new Motion()) => { const p = { x: 0, y: 0, z: 0, heading: 0, speed: 8, lean: 0, mode: 'ride', vy: 0 }; for (let t = 0; t < 90; t += 1 / 60) { p.speed = jerk ? 8 + 4 * Math.sin(t * 2.2) : 8 + Math.sin(t / 4); p.z -= p.speed / 60; m.update(p, 1 / 60); s.update(1 / 60, p, m, null, true) } return s }
  const a = ride(false), b = ride(true); assert.ok(a.smooth > 95, String(a.smooth)); assert.ok(b.smooth < 65, String(b.smooth)); assert.ok(ride(false, b).smooth > b.smooth * 0.99 && b.smooth > 80); assert.ok(Math.abs(a.metres - 720) < 25)
})
test('being set down elsewhere is not a jerk, a speed record or a distance', () => { const s = new Skill(), m = new Motion(), p = { x: 0, y: 0, z: 0, heading: 0, speed: 5, lean: 0, mode: 'ride', vy: 0 }; for (let i = 0; i < 60; i++) { p.z -= 5 / 60; m.update(p, 1 / 60); s.update(1 / 60, p, m, null, true) } const was = s.metres; p.x = 900; p.speed = 0; m.update(p, 1 / 60); s.update(1 / 60, p, m, null, true); assert.ok(m.jumped && m.long === 0); assert.equal(s.metres, was) })
test('awards: names are unique, each can be earned, none comes for free', () => {
  assert.equal(new Set(AWARDS.map(a => a.id)).size, AWARDS.length); const idle: Ride = { clean: 0, smooth: 100, metres: 0, hour: 16, wet: 0, speed: 0, still: 0, onBridge: false }; assert.equal(earned(fresh(), idle), null)
  const s = fresh(); s.places = PLACES.map(p => p.id); s.secrets = SECRETS.map(q => q.id); s.metres = 2e5; s.near = 99; s.falls = 2; s.rupees = 9000; s.bestStreak = 20; for (const t of TRIALS) s.trials[t.id + '/cycle'] = { t: 99, splits: [], ghost: '' }
  return import('../src/game/jobs.ts').then(({ JOBS }) => { for (const j of JOBS) s.jobs[j.id] = { n: 5, best: 0 }; const got: string[] = []; for (const ride of [{ ...idle, metres: 6000, clean: 6000, still: 70 }, { ...idle, onBridge: true, hour: 6.2 }, { ...idle, hour: 3.2, speed: 6 }]) for (let a = earned(s, ride); a; a = earned(s, ride)) { s.awards.push(a.id); got.push(a.id) } assert.equal(got.length, AWARDS.length, AWARDS.filter(a => !got.includes(a.id)).map(a => a.id).join()) })
})
test('first ride: about a kilometre past Inorbit, every hint, ends on the bridge', { skip }, t => {
  const start = { x: toX(BEGIN.lon), z: toZ(BEGIN.lat) }, q = r!.find(start, END, 'scooter', BEGIN.heading); assert.ok(q); t.diagnostic(`${q.len.toFixed(0)} m to mid-bridge`); assert.ok(q.len > 700 && q.len < 1200, String(q.len))
  for (const [veh, max] of [['scooter', 130], ['cycle', 260]] as [Vehicle, number][]) { const f = new FirstRide(), seen = ['go']; let T = 0, end = ''; for (const p of rideAlong(g, q, veh)) { T += 1 / 30; const s = f.view.teach, e = f.update(1 / 30, p, { throttle: 1, steer: s === 'steer' ? Math.sign(Math.sin(T * 4)) : 0, brake: s === 'brake' ? 0.5 : 0, horn: s === 'horn' }); if (e === 'next') seen.push(f.view.teach); if (e === 'end' || e === 'away') { end = e; break } } t.diagnostic(`${veh}: ${T.toFixed(0)} s`); assert.equal(end, 'end'); assert.deepEqual(seen, ['go', 'steer', 'brake', 'ride']); assert.ok(T < max, `${veh} took ${T}`) }
})
test('first ride lets go of someone who rides off elsewhere', () => { const f = new FirstRide(); let e = ''; for (let i = 0; i < 6000 && !e; i++) { const k = f.update(1 / 30, { x: toX(BEGIN.lon) - i * 0.3, z: toZ(BEGIN.lat), speed: 9 }, { throttle: 1, brake: 0, steer: 0, horn: false }); if (k === 'away') e = k } assert.equal(e, 'away') })
