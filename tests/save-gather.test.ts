// Three saves of three areas become the one save of the city, and none of the old ones is touched.
import assert from 'node:assert/strict'
import test from 'node:test'
import { fresh, gather, KEY, OLD, read, write } from '../src/game/save.ts'
const H = { v: 1, vehicle: 'cycle', at: { x: 100, y: 20, z: 200, heading: 90 }, hour: 9, rupees: 1000, streak: 2, bestStreak: 6, jobs: { 'chai-police': { n: 2, best: 90 }, one: { n: 1, best: 10 } }, places: ['police', 'bridge'], secrets: ['ball'], awards: ['first', 'placesAll'], trials: { 'sprint/bullet': { t: 100, splits: [], ghost: '' } }, metres: 5000, top: 20, near: 3, falls: 1, taught: true }
const G = { v: 1, vehicle: 'bullet', at: { x: -329, y: 60, z: -897, heading: 130 }, hour: 17, rupees: 300, streak: 1, bestStreak: 9, jobs: { 'chai-police': { n: 1, best: 80 }, 'dosa-dlf': { n: 1, best: 70 } }, places: ['police', 'dlf'], secrets: ['ball', 'kite'], awards: ['first', 'placesAll', 'fit'], trials: { 'dlf/bullet': { t: 80, splits: [], ghost: '' } }, metres: 2000, top: 25, near: 1, falls: 2, taught: false }
const M = { v: 1, vehicle: 'scooter', at: { x: 600, y: 10, z: -50, heading: 0 }, hour: 8, rupees: 50, streak: 0, bestStreak: 1, jobs: { 'science-fair': { n: 1, best: 60 } }, places: ['mdav'], secrets: ['ball'], awards: ['all-jobs'], trials: {}, metres: 700, top: 12, near: 0, falls: 0, taught: true }
const shop = (o: Record<string, unknown>) => { const m = new Map(Object.entries(o).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)])); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, removeItem: (k: string) => { m.delete(k) } } }
test('what was earned in the three areas is added up, and names that two of them used stay apart', () => {
  const s = gather(H, G, M); assert.equal(s.rupees, 1350); assert.equal(s.metres, 7700); assert.equal(s.top, 25); assert.equal(s.bestStreak, 9); assert.equal(s.vehicle, 'cycle'); assert.ok(s.taught)
  assert.deepEqual(new Set(s.places), new Set(['police', 'bridge', 'gachibowli-police', 'dlf', 'mdav'])); assert.deepEqual(new Set(s.secrets), new Set(['ball', 'g-ball', 'g-kite', 'm-ball'])); assert.deepEqual(new Set(s.awards), new Set(['first', 'placesAll', 'g-placesAll', 'fit', 'm-all-jobs']))
  assert.equal(s.jobs['chai-police'].n, 2); assert.equal(s.jobs['chai-gachibowli-police'].n, 1); assert.ok(s.jobs['science-fair'] && s.trials['dlf/bullet'] && s.trials['sprint/bullet']); assert.deepEqual(s.at, H.at); assert.deepEqual(s.north, M.at)
})
test('who only ever rode in Gachibowli wakes up where that ride ended', () => { const s = gather(null, G, null); assert.equal(s.at!.x, -329 - 3505); assert.equal(s.at!.z, -897 - 498); assert.equal(s.vehicle, 'bullet') })
test('the old saves are read once, stay as they are, and nothing broken comes in', () => {
  const st = shop({ [OLD.hitec]: H, [OLD.gachibowli]: G, [OLD.miyapur]: '{"v":1,' }), was = new Map(st.m), s = read(st); assert.equal(s.rupees, 1300); s.rupees = 1; assert.ok(write(st, s)); assert.equal(read(st).rupees, 1); for (const [k, v] of was) assert.equal(st.m.get(k), v); assert.ok(st.m.has(KEY)); assert.deepEqual(read(shop({})), fresh())
})
test('the ghost of a course in Gachibowli moves with its road', async () => {
  const { Ghost, Recorder } = await import('../src/game/trials.ts'), r = new Recorder(); for (let t = 0; t < 20; t += 0.25) r.add(t, -329 + t * 5, 60, -897 + t * 3, 120, 0); const s = gather(null, { ...G, trials: { 'oldbombay/bullet': { t: 80, splits: [], ghost: r.encode() } } }, null), g = Ghost.decode(s.trials['oldbombay/bullet'].ghost, { x: -3834, z: -1395 })!, o = { x: 0, y: 0, z: 0, heading: 0, lean: 0 }
  g.at(10, o); assert.ok(Math.hypot(o.x - (-329 + 50 - 3505), o.z - (-897 + 30 - 498)) < 0.2, `${o.x}, ${o.z}`)
})
