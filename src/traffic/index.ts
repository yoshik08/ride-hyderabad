// Cars, autos, two-wheelers, buses. sim.ts decides, draw.ts draws, this file joins them to the game.
import type { Ctx, System } from '../core/types'
import { Fresh, NEW, SEATED } from './fresh'
import { Harm, TORN } from './harm'
import { Hurts } from './blows'
import { KIND } from './glb'
import { MOVER } from '../core/movers'
import type { AudioApi, EngineKind } from '../audio/api'
import { TrafficDraw, FXK, PLATES, plateShapes } from './draw'
import { loadLibrary, type Library } from './library'
import { crewOf, dressBox, dressPerson, dressPlate, dressVehicle, foodPaint, foodSeed, paintAt } from './looks'
import { mark } from './mark'
import { CAR, Metro, metroShapes, Rolling } from './metro'
import { Net, roadSurface } from './net'
import { bind, bindBlows, trains, type Thrown } from './api'
import { packets } from './thin'
import { SIGNALS } from './places'
import { Parked } from './parked'
import { kerbPlaces } from '../core/spots'
import { loadMarks, VEHICLE_KINDS } from '../people/marks'
import { sortMarks } from './stands'
import { Signals } from './signals'
import { AREA, K, TYPES, dive } from './types'
import { MODE, TrafficSim } from './sim'
import { hypot2, hypot3 } from '../core/hypot.ts'

const SEATS = 3, NK = TYPES.length, TWO_PI = Math.PI * 2, HORN: Record<string, string> = { hatch: 'car', sedan: 'car', suv: 'car', lcv: 'car', van: 'bus' }, HUM: Record<string, EngineKind> = { hatch: 'car', sedan: 'car', suv: 'car', lcv: 'car', van: 'bus' }
let S: TrafficSim | null = null, D: TrafficDraw | null = null, L: Library, cap = 0, drawMs = 0, jx = 1e9, jz = 1e9, frameNo = 0, setHum: ((id: number, k: EngineKind) => void) | null = null, sound: AudioApi | null = null, M: Metro | null = null, cab = -1, mid2 = -1, /** open cars and their two sets of leaves: cab right, cab left, middle */ openCar = new Int16Array(9), signalT = 0
/** what the springs and the eye remember of each vehicle */
let fresh: Fresh, head: Float32Array, turn: Float32Array, bp: Float32Array, br: Float32Array, lean: Float32Array, rolled: Float32Array, steer: Float32Array, brake: Float32Array, lodOf: Uint8Array, /** drawn with the finest model now */ fine: Uint8Array, /** packets of the thinned level it was drawn with */ bits: Uint8Array
/** its row in the damage table, and who is out: 1 the driver, 2 everybody */ let hurtOf: Uint8Array, away: Uint8Array; const harm = new Harm(); /** what lies on the road or has burnt out */ let W: Hurts | null = null
/** people on it: shape, seat and headgear, SEATS a vehicle */
let who: Int16Array, seat: Int8Array, gear: Uint8Array, /** how far a bus's front door is open, 0 to 1 */ door: Float32Array
/** Real bodies from the crowd's pack for riders and pillions nearer than REAL metres; each borrows a slot while it is near. */
const SLOTS = 110, REAL = [60, 80, 100, 110], CLIP: Record<string, string> = { 'p-scooter': 'ride_scooter', 'p-bike': 'ride_bike', 'p-classic': 'ride_classic', 'p-cycle': 'ride_cycle', 'p-auto': 'drive_auto', 'p-pillion': 'pillion', 'p-aside': 'pillion_side', 'p-sit': 'sit_chair' }, CHAIR = { x: 0, y: 0, z: 0 } // sit_chair has its origin on the floor, 0.45 m under the seat; a rickshaw's cushion ends 6 cm over its seat point and 40 cm over the floor: soles sink 4 cm in, nothing hovers
let bodies: import('../people/riders').Riders | null = null, slot: Int16Array, /** shirts of the crowd's delivery man */ shirts: number[] = [], own = new Int32Array(SLOTS).fill(-1), used = new Int32Array(SLOTS).fill(-9), clip: string[] = [], dressed = 0
/** The bodies are an extra: whatever goes wrong with them, the simple figures take over and traffic goes on. */
function lost(e: unknown) { bodies = null; console.warn('traffic: simple riders,', e) }
/** The slot of person o, dressed; -1 if none is free or enough were dressed in this frame. */
function body(o: number, u: number) {
  const q = slot[o]; if (q >= 0 && own[q] === o) { used[q] = frameNo; return q } if (dressed > 3) return -1
  for (let k = 0; k < SLOTS; k++) if (used[k] < frameNo - 1) { own[k] = o; used[k] = frameNo; slot[o] = k; dressed++; const job = o % SEATS, id = L.shapes[who[o]].id, food = !!(gear[o] & 8), seed = Math.floor(u * 0x3fffffff) + job * 7919; bodies!.dress(k, { fem: id.endsWith('-f'), seed: food ? foodSeed(seed, shirts) : seed, helmet: !!(gear[o] & 1), delivery: food }); return k } return -1
}
/** Where a point of the vehicle is in the world: the same turns as in the shader. */
const at = { x: 0.5, y: 0.5, z: 0.5 }
function place(v: Float32Array, c: { x: number; y: number; z: number }) { const cx = c.x, cy = c.y, cz = c.z, h = v[3], g = v[4] + v[6], lean = v[5] + v[7], cl = Math.cos(lean), sl = Math.sin(lean), cg = Math.cos(g), sg = Math.sin(g), ch = Math.cos(h), sh = Math.sin(h), a = cx * cl + cy * sl, b = cy * cl - cx * sl, e = b * cg - cz * sg, f = b * sg + cz * cg; at.x = v[0] + a * ch - f * sh; at.y = v[1] + e; at.z = v[2] + a * sh + f * ch }
const cam = { px: 0.5, py: 0.5, pz: 0.5, m: new Float32Array(16), th: 0.5, tw: 0.5 }
const RIDER: Record<string, string> = { scooter: 'p-scooter', bike_commuter: 'p-bike', bike_classic: 'p-classic', bicycle: 'p-cycle', auto: 'p-auto' } // not the goods three-wheeler: its cab is closed and its panes are dark, as on every lorry; a driver nobody can see only put his toes through the sheet metal

/** Somebody on seat k of vehicle i. */
function sit(ctx: Ctx, i: number, k: number, at: number, id: string, woman: boolean, job: number) {
  const s = S!, o = i * SEATS + k; who[o] = L.byId.get(id + (woman ? '-f' : '')) ?? -1; seat[o] = at; gear[o] = dressPerson(D!.pal, cap + o, s.seed[i] + k * 0.371, woman, job, s.area[s.sg[i * 4]] === AREA.SIDE, ctx.env.hour > 10 && ctx.env.hour < 17)
}
/** The passengers of an auto. Also when somebody has got in or out: the vehicle and its driver stay as they are. */
function fill(i: number, ctx: Ctx) {
  const s = S!, u = s.seed[i], r = (k: number) => { const v = Math.sin(u * 613.7 + k * 41.17) * 24634.63; return v - Math.floor(v) }; for (let k = 1; k < SEATS; k++) who[i * SEATS + k] = slot[i * SEATS + k] = -1
  const n = s.fare[i] < 4 ? Math.min(SEATS - 1, s.fare[i]) : r(6) < 0.35 ? 0 : r(6) < 0.7 ? 1 : 2; for (let k = 0; k < n; k++) sit(ctx, i, 1 + k, n === 1 && r(7) < 0.5 ? 2 : 1 + k, 'p-sit', r(8 + k) < 0.45, 3); D!.palDirty = true
}
/** A new vehicle in place i: paint, plate, and who sits on it. */
function dress(i: number, ctx: Ctx) {
  const s = S!, d = D!, t = TYPES[s.type[i]], u = s.seed[i], r = (k: number) => { const v = Math.sin(u * 613.7 + k * 41.17) * 24634.63; return v - Math.floor(v) }, sh = L.shapes[s.type[i]], side = s.area[s.sg[i * 4]] === AREA.SIDE, hot = ctx.env.hour > 10 && ctx.env.hour < 17
  harm.clear(hurtOf[i]); hurtOf[i] = away[i] = 0; W?.forget(i); head[i] = Math.atan2(s.hx[i], -s.hz[i]); turn[i] = bp[i] = br[i] = lean[i] = steer[i] = brake[i] = door[i] = 0; rolled[i] = r(1) * 3; lodOf[i] = 9; dressVehicle(d.pal, i, t, u, s.tag[i]); for (const k of [0, 1]) { const q = k ? sh.plates.rear : sh.plates.front; if (q) dressPlate(d.pal, cap * (1 + SEATS + k) + i, t, u, s.tag[i], q.w / q.h < 3) } d.palDirty = true
  for (let k = 0; k < SEATS; k++) who[i * SEATS + k] = slot[i * SEATS + k] = -1; const pose = RIDER[t.model]; if (t.car) dressPerson(d.pal, cap + i * SEATS, u, r(9) < 0.12, 0, side, hot); /* who drives it */ if (!pose) return
  const c = crewOf(t, u, ctx.env.hour, sh.seats.length > 1, !!sh.box); sit(ctx, i, 0, 0, pose, c.woman, t.key === 'auto' || t.key === 'lcv' ? 2 : c.food ? 4 : 0); if (c.pillion) sit(ctx, i, 1, 1, c.pillion === 3 ? 'p-aside' : 'p-pillion', c.pillion > 1, 1)
  if (t.key === 'auto') fill(i, ctx)
}
/** In the picture? r is the size of the thing. */
const inView = (x: number, y: number, z: number, r: number) => { const m = cam.m, dx = x - cam.px, dy = y - cam.py, dz = z - cam.pz, w = -(dx * m[8] + dy * m[9] + dz * m[10]); return w > -r && Math.abs(dx * m[0] + dy * m[1] + dz * m[2]) < w * cam.tw + r * 1.4 && Math.abs(dx * m[4] + dy * m[5] + dz * m[6]) < w * cam.th + r * 1.4 }
function eye(ctx: Ctx) { const c = ctx.camera; c.updateMatrixWorld(); cam.m.set(c.matrixWorld.elements); cam.px = cam.m[12]; cam.py = cam.m[13]; cam.pz = cam.m[14]; cam.th = Math.tan(c.fov * Math.PI / 360); cam.tw = cam.th * c.aspect }

/** What holds for the whole picture: seconds since the last, darkness, pixels a metre at one metre, sizes for the levels of detail, reach of the real bodies. */
let dtF = 0, nightF = 0, HF = 0, nearF = 0, midF = 0, realF = 0, litF = false
/** Of the vehicle being drawn: distance, how much of it is there, its indicator now, change of heading. */
const P = new Float64Array(4), pDIST = 0, pFADE = 1, pON = 2, pDH = 3

/** The light of the headlamps on the road, in strips lengthwise, each edge on the ground there: a flat pool would be cut off where the road rises through it. */
function pool(d: TrafficDraw, i: number, t: (typeof TYPES)[number]) {
  const v = d.v, w = d.w, x = v[0], y = v[1], z = v[2], h = v[3], dist = P[pDIST], sn = Math.sin(h), cs = Math.cos(h), cold = S!.seed[i] * 5 % 1 > 0.55, G0 = ground!, len = t.two ? 5.5 : 9, k = 0.1 * nightF * P[pFADE] * Math.min(1, (75 - dist) / 25), N = dist < 32 ? 5 : 2, a0 = S!.hl[i] - 0.4, st = len * 2 / N
  let hit = G0.at(x + sn * (a0 + len), z - cs * (a0 + len), y + 1); w[14] = Math.max(-0.12, Math.min(0.12, -(hit.nx * cs + hit.nz * sn) / Math.max(0.5, hit.ny))); hit = G0.at(x + sn * a0, z - cs * a0, y + 0.5); let ya = hit.y
  w[4] = t.two ? 1.7 : 3; w[5] = st / 2; w[6] = h; w[8] = (cold ? 0.88 : 1) * k; w[9] = (cold ? 0.95 : 0.83) * k; w[10] = (cold ? 1 : 0.58) * k; w[11] = 0
  for (let q = 0; q < N; q++) { const a = a0 + st * (q + 1), yb = G0.at(x + sn * a, z - cs * a, ya + 0.5).y, m = a - st / 2; w[0] = x + sn * m; w[1] = (ya + yb) / 2; w[2] = z - cs * m; w[7] = (yb - ya) / st; w[12] = -1 + 2 * q / N; w[13] = -1 + 2 * (q + 1) / N; d.strip(FXK.POOL); ya = yb }
}
/** One glowing lamp; size and colour are in d.w. `mid`: far away the pair melts into one in the middle. */
function glow(d: TrafficDraw, l: { x: number; y: number; z: number }, mid: boolean) { const v = d.v, w = d.w, h = v[3], sn = Math.sin(h), cs = Math.cos(h), lx = mid ? 0 : l.x; w[0] = v[0] + lx * cs - l.z * sn; w[1] = v[1] + l.y - Math.tan(v[4]) * l.z; w[2] = v[2] + lx * sn + l.z * cs; d.quad(FXK.GLOW) }
/** Glow round lamps and the light they throw on the road. By day only brake lights and indicators glow, faintly. */
function lights(d: TrafficDraw, i: number, sh: number, seen: boolean, ind: number) {
  const q = L.shapes[sh], t = TYPES[sh], v = d.v, w = d.w, dist = P[pDIST], fade = P[pFADE], night = nightF, brk = brake[i], dim = 0.18 + 0.82 * night; if (night > 0.3 && dist < 75 && t.key !== 'cycle') pool(d, i, t); if (!seen || dist > 260) return
  // How far the camera stands to the front: lamps shine that way.
  const face = ((cam.px - v[0]) * Math.sin(v[3]) - (cam.pz - v[2]) * Math.cos(v[3])) / Math.max(1, dist), one = dist > 45, mid = one && !t.two; w[5] = w[6] = w[7] = w[11] = 0
  if (face > 0.05 && night > 0.15 && t.key !== 'cycle') { const k = 0.85 * night * fade * face * face, cold = S!.seed[i] * 5 % 1 > 0.55, l = q.head; w[4] = (t.two ? 0.17 : 0.21) + Math.min(dist, 12) * 0.014 + dist * 0.006; w[8] = (cold ? 0.88 : 1) * k; w[9] = (cold ? 0.95 : 0.83) * k; w[10] = (cold ? 1 : 0.58) * k; for (let n = 0; n < l.length; n++) { if (l[n].y > 1.6 || harm.dark(hurtOf[i], l[n].x, l[n].y, l[n].z)) continue; glow(d, l[n], mid); if (one) break } }
  if (face < 0.1) { const k = (0.22 * night + 0.6 * brk * dim) * fade * Math.min(1, 0.35 - face); if (k > 0.02) { const l = q.tail; w[4] = (t.two ? 0.13 : 0.19) + 0.03 * brk + dist * 0.005; /* not further than a hand's breadth round the lamp */ w[8] = k; w[9] = 0.05 * k; w[10] = 0.02 * k; for (let n = 0; n < l.length; n++) { if (harm.dark(hurtOf[i], l[n].x, l[n].y, l[n].z)) continue; glow(d, l[n], mid); if (one) break } } }
  if (P[pON]) { const k = 0.5 * dim * fade, l = q.ind; w[4] = 0.17 + dist * 0.004; w[8] = k; w[9] = 0.42 * k; w[10] = 0.03 * k; for (let n = 0; n < l.length; n++) if ((ind === 2 || (ind < 0 ? l[n].x < 0 : l[n].x > 0)) && l[n].z < 0 === face > 0) glow(d, l[n], false) }
}
/** Body movement: eased, so that thinking every other frame does not show. */
function sway(i: number, t: (typeof TYPES)[number]) {
  const s = S!, dt = dtF, v = s.v[i], e = 1 - Math.exp(-dt * 7), e2 = 1 - Math.exp(-dt * 11), rate = Math.max(-1.6, Math.min(1.6, P[pDH] / dt)); turn[i] += (rate - turn[i]) * e2; rolled[i] += v * dt; const lat = turn[i] * v, a = Math.max(-6, Math.min(4, s.acc[i]))
  const lock = t.two ? 0.12 + Math.min(v, 3) * 0.08 : 0.6 /* the hands of a rider do not follow the bars: 4 cm off at 0.12 */
  steer[i] += (Math.max(-lock, Math.min(lock, Math.atan2(t.wb * turn[i], Math.max(v, 0.7)))) - steer[i]) * e2
  if (!t.two) lean[i] = Math.atan(s.bank[i])
  if (t.two) lean[i] += (Math.max(-0.6, Math.min(0.6, Math.atan(lat / 9.8))) - lean[i]) * e; else { bp[i] += (dive(a, t.big) - bp[i]) * e; br[i] += (Math.max(-0.07, Math.min(0.07, -lat * (t.key === 'auto' ? 0.02 : 0.013))) - br[i]) * e }
  brake[i] += ((s.acc[i] < -0.35 || v < 0.15 && (s.seed[i] * 7 % 1) < 0.6 ? 1 : 0) - brake[i]) * Math.min(1, dt * 14)
}
function caster(row: number, shape: number, lod: number) { if (nCast < CAST) { cast[nCast * 2] = row; cast[nCast++ * 2 + 1] = lod + shape * 4 } }
/** A real body on seat c, if one is free. */
function rider(i: number, o: number, sh: number, c: { x: number; y: number; z: number }, t: (typeof TYPES)[number], seen: boolean, shade: boolean) {
  const b = body(o, S!.seed[i]), v = D!.v; if (b < 0) return false; if (clip[who[o]] === 'sit_chair') { CHAIR.x = c.x; CHAIR.y = c.y - 0.385; CHAIR.z = c.z; c = CHAIR } place(v, c)
  bodies!.put(b, at.x, at.y, at.z, v[3], v[4] + bp[i], lean[i] + br[i], clip[who[o]], t.key === 'cycle' ? rolled[i] / 5.2 : (S!.time * 0.21 + S!.seed[i] * 9) % 1, Math.max(-0.7, Math.min(0.7, turn[i] * 0.8)), seen ? 1.3 * HF / Math.max(1, P[pDIST]) : 0, shade && t.two && nightF < 0.97); return true
}
/** Riders, pillions, drivers and passengers of vehicle i. */
function crew(i: number, sh: number, t: (typeof TYPES)[number], l: number, seen: boolean, shade: boolean) {
  const d = D!, v = d.v, seats = L.shapes[sh].seats; v[8] = v[9] = 0; v[15] = 1; v[19] = 0
  for (let k = 0; k < SEATS; k++) {
    const o = i * SEATS + k, w = who[o]; if (w < 0 || away[i] === 2) break; if (!k && away[i]) continue; const c = seats[seat[o]] ?? seats[0]; if (!c) break
    if (bodies && P[pDIST] < realF && clip[w] && (k < 2 || P[pDIST] < 45)) try { if (rider(i, o, sh, c, t, seen, shade)) continue } catch (e) { lost(e) }
    const f = gear[o]; v[12] = c.x; v[13] = c.y; v[14] = c.z; v[16] = f & 1; v[17] = f >> 1 & 1; v[18] = f >> 2 & 1; const r = d.put(w, cap + o); if (r < 0) break
    if (seen) d.add(r, w, l); if (shade && t.two) caster(r, w, P[pDIST] < 16 ? 1 : 2)
  }
  if (gear[i * SEATS] & 8) crate(d, L.shapes[sh].box, S!.seed[i], l, seen, shade)
}
/** The delivery box behind the seat of the vehicle in `v`. */
function crate(d: TrafficDraw, b: Library['shapes'][number]['box'], u: number, l: number, seen: boolean, shade: boolean) {
  if (!b) return; const v = d.v; v[8] = v[9] = v[16] = v[17] = v[18] = v[19] = 0; v[12] = b.x; v[13] = b.y; v[14] = b.z; v[15] = 1; const r = d.put(b.shape, cap * (3 + SEATS) + 1 + PARK + foodPaint(u)); if (r < 0) return; if (seen) d.add(r, b.shape, l); if (shade) caster(r, b.shape, 2)
}
/** Glass one can look through (`?glass=0` switches it off). */ let see = true
/** The person at the wheel of a car close by. */
function driver(i: number, w: number) { const d = D!, v = d.v; v[8] = v[9] = 0; v[16] = v[17] = v[18] = v[19] = 0; const r = d.put(w, cap + i * SEATS); if (r >= 0) d.add(r, w, 0) }
/** A two-wheeler that has lost its plate. */ const t2 = (i: number) => (harm.torn(hurtOf[i]) & TORN.PLATE) !== 0 || harm.burnt(hurtOf[i])
function plates(i: number, sh: number) {
  if (t2(i)) return; const d = D!, v = d.v, s = S!, front = (cam.px - v[0]) * s.hx[i] + (cam.pz - v[2]) * s.hz[i] > 0, k = front ? 0 : 1, q = k ? L.shapes[sh].plates.rear : L.shapes[sh].plates.front; if (!q) return; const sq = q.w / q.h < 3, p = PLATE[(sq ? 2 : 0) + (k ? 0 : 1)]
  v[8] = q.tilt ?? 0; v[9] = 0; v[12] = q.x; v[13] = q.y; v[14] = q.z + (k ? 0.012 : -0.012); v[15] = q.w / PLATES[sq ? 'square' : 'long'][0]; v[16] = v[17] = v[18] = v[19] = 0; d.hurt = hurtOf[i]; const r = d.put(p, cap * (1 + SEATS + k) + i); d.hurt = 0; if (r >= 0) d.add(r, p, 0)
}
/** The finest level is for the three nearest: their distances now (0 to 2), and the third one's in the last picture (3). */ const fineAt = [1e9, 1e9, 1e9, 1e9]
const rank3 = (d: number) => { const f = fineAt; if (d < f[0]) { f[2] = f[1]; f[1] = f[0]; f[0] = d } else if (d < f[1]) { f[2] = f[1]; f[1] = d } else if (d < f[2]) f[2] = d }
/** Finest levels come during the ride, one file at a time, the nearest kind first; unpacking is done by a worker. */
let wantD = 70, wantK = -1, cook: Worker | null = null, busy = false
function fetchNear(ctx: Ctx) {
  const sh = L.shapes[wantK]; if (busy || !sh?.nearFile || document.documentElement.dataset.ready !== '1') return; const k = wantK, file = sh.nearFile, fail = (e: unknown) => { busy = false; console.warn('[traffic]', file, e) }; sh.nearFile = undefined; busy = true
  if (!cook) { cook = new Worker(new URL('./near.worker.ts', import.meta.url), { type: 'module' }); cook.onerror = e => fail(e.message); cook.onmessage = e => { busy = false; if (e.data.near) { if (!D!.addNear(ctx.renderer, e.data.shape, e.data.near)) console.warn('[traffic] no room for the finest level of', L.shapes[e.data.shape].id) } else console.warn('[traffic]', e.data.error) } }
  ctx.assets.bin(file).then(b => cook!.postMessage({ shape: k, bytes: b }, [b]), fail)
}
/** Body `row` at level l; with `?thin=1` the middle and far levels lose triangles bit by bit with the size in the picture. `had`: packets it was drawn with last, 0 = not yet; returns those of now. */
function shell(d: TrafficDraw, row: number, sh: number, l: number, px: number, had: number) {
  const q = l > 0 ? L.shapes[sh].thin : undefined, raw = q ? packets(q.need, px) : -1; if (raw < 0) { d.add(row, sh, l); return 0 } const n = had && Math.abs(raw - had) < 0.7 ? had : Math.round(raw); d.first(row, q!.lod, n * 128); return n
}
function vehicle(i: number) {
  const s = S!, d = D!, sh = s.type[i], t = TYPES[sh], x = s.x[i], y = s.y[i], z = s.z[i], h = Math.atan2(s.hx[i], -s.hz[i]); let dh = h - head[i]; if (dh > Math.PI) dh -= TWO_PI; else if (dh < -Math.PI) dh += TWO_PI; head[i] = h; if (dtF > 0) { P[pDH] = dh; sway(i, t) }
  const dx = x - cam.px, dy = y + 0.8 - cam.py, dz = z - cam.pz, dist = Math.sqrt(dx * dx + dy * dy + dz * dz), R = s.hl[i] + 0.4, seen = inView(x, y + t.H / 2, z, R), shade = dist < 46 + R; if (!seen && !shade) return
  const fade = Math.min(1, (s.time - s.born[i]) / 0.9), st = W?.state[i], dead = W!.dead(st), ind = dead ? 0 : s.ind[i], on = ind !== 0 && (s.time * 1.4 + s.seed[i] * 3) % 1 < 0.5 ? 1.8 : 0, v = d.v; P[pDIST] = dist; P[pFADE] = fade; P[pON] = on
  v[0] = x; v[1] = y; v[2] = z; v[3] = h; v[4] = Math.atan(s.pitch[i]); v[5] = lean[i]; v[6] = bp[i]; v[7] = br[i]; v[8] = rolled[i]; v[9] = steer[i]; if (L.shapes[sh].doors?.length) { const open = s.mode[i] === MODE.DWELL && s.until[i] - s.time > 1 ? 1 : 0; door[i] = Math.max(0, Math.min(1, door[i] + (open ? dtF : -dtF) / 0.9)); v[9] += 4 * Math.round(door[i] * 64) } v[10] = fade; v[12] = v[13] = v[14] = 0; v[15] = 1
  v[16] = (litF ? 0.4 : 0) + brake[i] * 1.3; v[17] = litF ? 2.4 : t.two && t.key !== 'cycle' ? 0.5 : 0; /* two-wheelers burn their headlamp by day too */ v[18] = ind === -1 || ind === 2 ? on : 0; v[19] = ind > 0 ? on : 0; if (st) { W!.bend(st, v); if (dead) v[16] = v[17] = 0 } d.hurt = hurtOf[i]; const row = d.put(sh, i); d.hurt = 0; if (row < 0) return
  // Level of detail by size on the screen, with some slack so that it does not flicker.
  const px = Math.max(t.H, t.L * 0.5) * HF / Math.max(1, dist), l0 = lodOf[i]; let l = px > nearF ? 0 : px > midF ? 1 : 2; if (l0 < 3 && l !== l0) { const u = l > l0 ? px * 1.12 : px * 0.9; if ((u > nearF ? 0 : u > midF ? 1 : 2) === l0) l = l0 } lodOf[i] = l
  const best = L.shapes[sh].close; fine[i] = best && dist < (fine[i] ? 9 : 8) + t.L / 2 && dist < fineAt[3] + (fine[i] ? 0.4 : 0.01) ? 1 : 0; if (best && seen) rank3(dist); if (dist < wantD && L.shapes[sh].nearFile && !best) { wantD = dist; wantK = sh } if (seen) { if (!fine[i]) bits[i] = shell(d, row, sh, l, px, bits[i]); else if (see && (L.shapes[sh].driver !== undefined || t.key === 'auto' /* its driver is one of the crew */)) { d.glazed(row, best!, sh); if (L.shapes[sh].driver !== undefined && !away[i]) driver(i, L.shapes[sh].driver!) } else d.lodded(row, best!) } if (shade) caster(row, sh, dist < 16 ? 1 : 2)
  if (dist < 160 && who[i * SEATS] >= 0) crew(i, sh, t, l, seen, shade); if (seen && dist < 26) plates(i, sh); if (!dead && (litF || brake[i] > 0.3 || on)) lights(d, i, sh, seen, ind)
  if (seen && dist < 110) { const w = d.w, m = st && dead ? W!.aside(st) : 0; w[0] = v[0] + Math.cos(v[3]) * m; w[1] = y; w[2] = v[2] + Math.sin(v[3]) * m; w[4] = m ? 0.62 : t.W * 0.625 + 0.05; w[5] = s.hl[i] * 1.12; w[6] = v[3]; w[7] = v[4]; w[8] = w[9] = w[10] = 0; w[11] = (m ? 0.6 : t.two ? 0.42 : 0.9) * Math.min(1, (110 - dist) / 30) * fade * (st?.hop ? Math.max(0.1, 1 - st.hop.y) : 1); d.quad(FXK.SHADE) }
}
function draw(dt: number, ctx: Ctx) {
  const s = S!, d = D!, q = ctx.quality.level; dtF = dt; nightF = ctx.env.night; HF = ctx.quality.tall(ctx.renderer.domElement.height) / (2 * cam.th); nearF = [70, 95, 125, 150][q]; midF = [16, 20, 24, 28][q]; realF = REAL[q]; litF = nightF > 0.3 || ctx.env.rain > 0.4 || ctx.env.mist > 0.6
  fineAt[3] = fineAt[2]; fineAt[0] = fineAt[1] = fineAt[2] = 1e9; if (wantK >= 0) fetchNear(ctx); wantD = 70; wantK = -1
  d.begin(); nCast = 0; dressed = 0; try { bodies?.begin() } catch (e) { lost(e) }
  for (let i = 0; i < cap; i++) if (s.on[i]) { const f = fresh.ask(s, i); if (f === NEW) dress(i, ctx); else if (f === SEATED && TYPES[s.type[i]].key === 'auto') fill(i, ctx); vehicle(i) }
  if (M) metro(ctx, M, d); if (Q) parked(d, Q)
  d.shadows(); if (nightF < 0.97) for (let k = 0; k < nCast; k++) d.add(cast[k * 2], cast[k * 2 + 1] >> 2, cast[k * 2 + 1] & 3); d.end(); try { bodies?.end() } catch (e) { lost(e) }
}
const hum = new Rolling()
let yard:Metro|null=null
/** Trains: two bogies on the line hold each car. */
function metro(ctx: Ctx, m: Metro, d: TrafficDraw) {
  const v = d.v, all = m.update(S!.time, ctx.env.hour)
  const transfer=yard?.update(S!.time,ctx.env.hour)
  trains.length = all.length+(transfer?.length??0)
  for (let k = 0; k < trains.length; k++) {
    const branch=k>=all.length
    const line=branch ? yard! : m
    const t = trains[k] = branch ? transfer![k-all.length] : all[k]
    for (let c = -1; c <= 1; c++) {
      const s = t.s + c * (CAR.L + CAR.gap), a = line.point(s + CAR.bogie, line.side(s + CAR.bogie, t.dir)), ax = a.x, ay = a.y, az = a.z, b = line.point(s - CAR.bogie, line.side(s - CAR.bogie, t.dir)), x = (ax + b.x) / 2, y = (ay + b.y) / 2, z = (az + b.z) / 2, dist = hypot3(x - cam.px, y + 2 - cam.py, z - cam.pz); if (dist > 1500 || !inView(x, y + 2, z, 12)) continue
      const flip = c < 0 ? Math.PI : 0, g = Math.atan2(ay - b.y, CAR.bogie * 2) * (flip ? -1 : 1), front = c === t.dir ? 1 : 0, shut = c ? cab : mid2, px = 4 * HF / Math.max(1, dist), l = px > nearF ? 0 : px > midF ? 1 : 2; let sh = shut, turn = flip, o = -1
      if (t.open > 0 && dist < 90) { const right = (t.dir < 0) !== c < 0; /* the platform is on the left of the way */ if (c) o = right ? 0 : 3; else { o = 6; if (!right) turn = Math.PI } sh = openCar[o] } const s1 = turn === flip ? 1 : -1; v.fill(0); v[0] = x; v[1] = y; v[2] = z; v[3] = Math.atan2(ax - b.x, -(az - b.z)) + turn; v[4] = g * s1; v[10] = v[15] = 1; v[16] = c && !front ? 0.9 : 0; v[17] = front ? 1 + 2 * nightF : 0; v[18] = v[19] = t.open > 0 ? 1.2 : 0; /* amber lamps over the doors */ const row = d.put(sh, cap * (3 + SEATS)); if (row < 0) continue
      d.add(row, sh, l); if (o >= 0) for (const k of [1, 2]) { v[14] = (k === 1 ? -0.72 : 0.72) * t.open; const r = d.put(openCar[o + k], cap * (3 + SEATS)); if (r >= 0) d.add(r, openCar[o + k], 0) }
    }
  }
  if (sound) hum.step(trains, sound, cam.px, cam.pz)
}
let PLATE = [0, 0, 0, 0], ground: Ctx['ground'] | null = null
const PARK = 240; let Q: Parked | null = null, parkedSeen = -1
function parked(d: TrafficDraw, q: Parked) {
  const v = d.v, w = d.w, base = cap * (3 + SEATS) + 1, l = q.list; if (parkedSeen !== q.version) { parkedSeen = q.version; for (let k = 0; k < l.length; k++) dressVehicle(d.pal, base + k, TYPES[l[k].type], l[k].seed, 0); d.palDirty = true }
  v.fill(0); v[10] = v[15] = 1
  for (let k = 0; k < l.length; k++) {
    const s = l[k], t = TYPES[s.type], dx = s.x - cam.px, dy = s.y - cam.py, dz = s.z - cam.pz, dist = Math.sqrt(dx * dx + dy * dy + dz * dz), seen = inView(s.x, s.y + 0.7, s.z, t.L / 2), shade = dist < 30; if (!seen && !shade) continue
    v[0] = s.x; v[1] = s.y; v[2] = s.z; v[3] = s.h; v[4] = s.grade; v[5] = s.lean; const st = s.state; if (st) W!.bend(st, v); v[9] = t.two ? -0.5 : 0; const wail = s.alarm && S!.time < s.alarm && (S!.time * 1.6) % 1 < 0.5 ? 1.8 : 0; v[18] = v[19] = wail; d.hurt = s.hurt ?? 0; const r = d.put(s.type, base + k); d.hurt = 0; v[18] = v[19] = 0; if (r < 0) return
    const px = Math.max(t.H, t.L * 0.5) * HF / Math.max(1, dist); if (seen) s.bits = shell(d, r, s.type, px > nearF * 1.4 ? 0 : px > midF ? 1 : 2, px, s.bits ?? 0); if (shade) caster(r, s.type, 2); if (s.box) { crate(d, L.shapes[s.type].box, s.seed, px > nearF * 1.4 ? 0 : px > midF ? 1 : 2, seen, shade); v[12] = v[13] = v[14] = 0 }
    if (seen && dist < 70) { const m = st && W!.dead(st) ? W!.aside(st) : 0; w[0] = v[0] + Math.cos(v[3]) * m; w[1] = s.y; w[2] = v[2] + Math.sin(v[3]) * m; w[4] = m ? 0.62 : t.W * 0.62; w[5] = t.L * 0.56; w[6] = v[3]; w[7] = Math.tan(s.grade); w[8] = w[9] = w[10] = 0; w[11] = (m ? 0.6 : t.two ? 0.42 : 0.9) * (st?.hop ? Math.max(0.1, 1 - st.hop.y) : 1); d.quad(FXK.SHADE) }
  }
}
const CAST = 260, cast = new Int32Array(CAST * 2); let nCast = 0
/** Everybody near who could be run over: from the finished list of the last frame. */
let movers: Ctx['movers'] | null = null
const person = (i: number) => { const d = movers!.d, o = i * movers!.stride, k = d[o + 9]; if (k === MOVER.VEHICLE && d[o + 11] === OWN) S!.addBlock(d[o], d[o + 1], d[o + 2], Math.sin(d[o + 3]), -Math.cos(d[o + 3]), d[o + 4], d[o + 5]); else if (k === MOVER.PERSON || k === MOVER.ANIMAL) S!.addPerson(d[o], d[o + 1], d[o + 2], d[o + 7], d[o + 8], k === MOVER.ANIMAL ? Math.max(0.3, d[o + 4]) : 0.28) }
/** The rider's body after a fall. `fall` tells only where the crash was; the body slides on, up to 15 m, so its place is read from the lying figure itself (src/bike moves its matrix) until `up`; then the rider walks to the machine. Without the figure it is kept within 4 m of the machine. */
let bodyOn = 0, figure: { matrix: { elements: ArrayLike<number> } } | undefined
function fallen(ctx: Ctx, s: TrafficSim, dt: number) {
  if (s.me.state !== 2) { bodyOn = 0; figure = undefined; return } const b = s.body
  if (bodyOn === 1) { figure ??= ctx.scene.getObjectByName('bike-rider') as typeof figure; const e = figure?.matrix.elements; if (e && hypot2(e[12] - s.me.x, e[14] - s.me.z) < 20) { b.x = e[12]; b.y = s.me.y; b.z = e[14]; const X = s.me.x - b.x, Z = s.me.z - b.z, l = hypot2(X, Z); if (l > 0.2) { b.hx = X / l; b.hz = Z / l } s.addBody(); return } }
  const dx = s.me.x - b.x, dz = s.me.z - b.z, d = hypot2(dx, dz) || 1e-3, go = bodyOn === 1 ? d - 4 : Math.min(d - 0.8, 1.1 * dt); if (go > 0) { b.x += dx / d * go; b.z += dz / d * go; b.y = s.me.y } b.hx = dx / d; b.hz = dz / d; s.addBody()
}
/** The player's own machine while nobody sits on it (src/bike). */ const OWN = 1
/** Who sits on two-wheeler i, as they are drawn at this moment, for src/people: they are thrown off. The bodies belong to src/people/riders.ts; what they wear is read from its fields. */
function riders(i: number): Thrown[] {
  const s = S!, sh = s.type[i], t = TYPES[sh], out: Thrown[] = [], v = D!.v, R = bodies as any; v.fill(0); v[0] = s.x[i]; v[1] = s.y[i]; v[2] = s.z[i]; v[3] = head[i]; v[4] = Math.atan(s.pitch[i]); v[5] = lean[i]; v[6] = bp[i]; v[7] = br[i]; if (!R) return out
  for (let k = 0; k < 2; k++) {
    const o = i * SEATS + k, w = who[o]; if (w < 0) break; const c = L.shapes[sh].seats[seat[o]] ?? L.shapes[sh].seats[0], b = body(o, s.seed[i]); if (!c || b < 0) continue; if (R.who?.[b] && clip[w] !== 'pillion_side') R.dress(b, R.who[b], true)
    const food = !!(gear[o] & 8), seed = Math.floor(s.seed[i] * 0x3fffffff) + k * 7919; place(v, c); out.push({ x: at.x, y: at.y, z: at.z, h: v[3], pitch: v[4] + v[6], roll: v[5] + v[7], vx: s.vx[i], vz: s.vz[i], clip: clip[w], phase: t.key === 'cycle' ? rolled[i] / 5.2 % 1 : (s.time * 0.21 + s.seed[i] * 9) % 1, fem: L.shapes[w].id.endsWith('-f'), seed: food ? foodSeed(seed, shirts) : seed, mesh: R.mesh[b], look: (R.d.palette as Uint8Array).slice(b * 64, b * 64 + 64), lid: R.helmet[b] })
  } return out
}
const passengers = (i: number) => { let n = 0; for (let k = 1; k < SEATS; k++) if (who[i * SEATS + k] >= 0) n++; return n }
let wailT = 0
/** Alarms of parked cars that were hit. */
function alarms(ctx: Ctx, dt: number) { if ((wailT += dt) < 0.62 || !Q) return; wailT = 0; let n = 0; for (const q of Q.list) if (q.alarm && q.alarm > S!.time && n++ < 2) ctx.bus.emit('horn', { x: q.x, y: q.y + 0.8, z: q.z, kind: 'car', by: 'traffic' }) }
let gateList: (() => { id: string; x: number; z: number; up: number }[]) | null = null, boomNo = new Map<string, number>()
function people(ctx: Ctx, s: TrafficSim, dt: number) { s.beginPeople(); movers = ctx.movers; movers.each(s.me.x, s.me.z, 75, person); if (bodyOn) fallen(ctx, s, dt); if (Q) for (const q of Q.blocks) { const t = TYPES[q.type]; s.addBlock(q.x, q.y, q.z, Math.sin(q.h), -Math.cos(q.h), t.L / 2, t.W / 2) } }
/** Tells everybody else where vehicle i is. */
function report(i: number) { const s = S!, t = TYPES[s.type[i]], st = W?.state[i]; if (st?.hush) return /* half a second out of the list: its engine stops */; if (st?.fall && !st.fall.up) { const p = W!.spot(fresh.id(i))!; movers!.add(p.x, p.y, p.z, p.h, p.hl, p.hw, p.hh, 0, 0, MOVER.VEHICLE, t.mass, p.id); return } movers!.add(s.x[i], s.y[i], s.z[i], head[i], s.hl[i], s.hw[i], t.H, s.vx[i], s.vz[i], MOVER.VEHICLE, t.mass, fresh.id(i)) }
function me(ctx: Ctx, s: TrafficSim) {
  const p = ctx.player, m = s.me, free = p.mode === 'free' || (ctx.params.get('view') === 'free' && p.mode !== 'crash'), a = p.heading * Math.PI / 180; m.x = p.x; m.y = p.y; m.z = p.z; m.hx = Math.sin(a); m.hz = -Math.cos(a); m.vx = p.vx; m.vz = p.vz; m.state = free ? (ctx.camera.position.y - p.y < 3 && ctx.time > 0.5 ? 1 : 0) : /* a camera standing in the road is driven round, too */ p.mode === 'crash' ? 2 : 1
  if (p.mode === 'walk') { m.hl = m.hw = 0.3 } else { m.hl = p.vehicle === 'bullet' ? 1.07 : 0.9; m.hw = p.vehicle === 'cycle' ? 0.3 : 0.38 }
  s.world.hour = ctx.env.hour; s.world.rain = ctx.env.rain; s.world.wet = ctx.env.wet
}
const sys: System = {
  name: 'traffic', after: ['ground', 'props'],
  async init(ctx) {
    const { MeshoptDecoder } = await import('meshoptimizer'), lamp = await import('../props/lightgrid').then(m => m.lampLight, () => null)
    L = await loadLibrary(ctx.assets, MeshoptDecoder, [...metroShapes(), ...plateShapes()], ctx.params.get('thin') === '1' ? (await import('./thin.json')).default : null); if (L.missing.length) console.warn('[traffic] stand-ins for', L.missing.join(', '))
    const net = new Net(ctx.roads, SIGNALS), want = parseInt(ctx.params.get('cars') ?? ''); cap = Number.isFinite(want) ? Math.min(200, want) : Math.min(150, Math.round(ctx.quality.p.cars * 1.37))
    net.setSurface(roadSurface(ctx.ground))
    S = new TrafficSim(net, new Signals(net), cap, 1 + Math.abs(parseInt(ctx.params.get('seed') ?? '1')))
    const f = () => new Float32Array(cap); fresh = new Fresh(cap); head = f(); turn = f(); bp = f(); br = f(); lean = f(); rolled = f(); steer = f(); brake = f(); hurtOf = new Uint8Array(cap); away = new Uint8Array(cap); lodOf = new Uint8Array(cap); fine = new Uint8Array(cap); bits = new Uint8Array(cap); who = new Int16Array(cap * SEATS).fill(-1); seat = new Int8Array(cap * SEATS); gear = new Uint8Array(cap * SEATS); door = f(); slot = new Int16Array(cap * SEATS).fill(-1); own.fill(-1); used.fill(-9); bodies = null; clip = L.shapes.map(q => CLIP[q.id.replace(/-f$/, '')] ?? '')
    D = new TrafficDraw(ctx, L, cap * (3 + SEATS) + 1 + PARK + 2, lamp, harm); W = new Hurts({ s: S, lib: L, harm, fresh, ground: ctx.ground, bus: ctx.bus, parked: () => Q, head, lean, bp, br, hurtOf, away, riders, passengers, seen: (x, y, z) => inView(x, y + 0.6, z, 4) }); bindBlows(W); for (const k of [0, 1]) dressBox(D.pal, cap * (3 + SEATS) + 1 + PARK + k, k); const spots: any = await kerbPlaces(ctx.assets, ctx.roads).catch(() => null); mark(S, await ctx.assets.each<number[][]>('world/bumps.json').then(l => l.flatMap(b => b ?? []), () => []), ctx.ground.decks as any, spots?.stops, spots?.gates); boomNo = new Map(S.boomId.map((q, k) => [q, k])); void import('../props/api').then(m => { gateList = m.gates }).catch(() => {}); bind(S, (id, out) => { const i = fresh.place(id); return i >= 0 && !!S!.on[i] && paintAt(D!.pal, i, out) }); ground = ctx.ground; PLATE = ['plate-long', 'plate-long-f', 'plate-square', 'plate-square-f'].map(k => L.byId.get(k) ?? 0)
    const rail = ctx.ground.decks.find(d => d.kind === 'metro'); if (rail && ctx.params.get('metro') !== '0') { M = new Metro(rail.pts); cab = L.byId.get('metro-cab') ?? -1; mid2 = L.byId.get('metro-mid') ?? -1; ['cab-r', 'cab-ra', 'cab-rb', 'cab-l', 'cab-la', 'cab-lb', 'mid-r', 'mid-ra', 'mid-rb'].forEach((n, k) => { openCar[k] = L.byId.get('metro-' + n) ?? cab }) }
    const lead = ctx.ground.decks.find(d=>d.name==='Miyapur depot lead')
    if (M && rail && lead) {
      const {DepotTrain}=await import('../districts/miyapur/depot-train.ts')
      yard=new DepotTrain(rail,lead)
    }
    sound = await import('../audio/api').then(m => m.audio, () => null)
    see = ctx.params.get('glass') !== '0'
    if (ctx.params.get('parked') !== '0') Q = new Parked(ctx, S, [90, 150, 210, PARK][ctx.quality.level])
    if (ctx.params.get('marks') !== '0') { const m = sortMarks(net, await loadMarks('VEHICLES', VEHICLE_KINDS, 'traffic').catch(() => [])); S.setStands(m.stands); if (Q) Q.rows = m.rows }
    // Out of sight: outside the picture, or behind a wall. The ray is only asked about places where something wants to appear or vanish.
    S.seen = (x, y, z) => { if (!inView(x, y + 0.6, z, 4)) return false; const dx = x - cam.px, dz = z - cam.pz, l = hypot2(dx, dz) || 1; return l < 300 && ctx.solids.ray(cam.px, Math.min(cam.py, y + 1.5), cam.pz, dx / l, dz / l, l) > l - 5 }
    const s = S; ctx.bus.on('fall', e => { bodyOn = 1; s.body.x = e.x; s.body.y = e.y; s.body.z = e.z }); ctx.bus.on('up', e => { bodyOn = e.riding ? 0 : 2; if (bodyOn) { s.body.x = e.x; s.body.y = e.y; s.body.z = e.z } })
    ctx.bus.on('horn', e => { if (e.by === 'player') s.hear(e.x, e.z, true) }); ctx.bus.on('bell', e => s.hear(e.x, e.z, true))
    if (sound) setHum = (id, k) => sound!.mover(id, k)
  },
  update(dt, ctx) {
    const s = S; if (!s || !D) return; const t0 = performance.now(); eye(ctx); me(ctx, s); people(ctx, s, dt); if (gateList && boomNo.size && frameNo % 6 === 0) { s.boomUp.fill(1); for (const q of gateList()) { const k = boomNo.get(q.id); if (k !== undefined) s.boomUp[k] = (q.x - ctx.player.x) ** 2 + (q.z - ctx.player.z) ** 2 > 12000 ? 1 : q.up } } /* gates of tiles not loaded stand open, and so do those beyond 110 m: the props move arms within 120 m only */ if (++frameNo === 2) void import('../people/riders').then(async m => { const q = await m.riders(ctx, SLOTS), p = (await m.thePack(ctx)).pack, b = p.meshes.find(k => k.tags.includes('delivery')); shirts = b ? b.palettes.map(k => p.palettes[k][3]) : []; bodies = q }).catch(e => console.warn('traffic: own riders kept,', e)) // after the crowd, whose textures they share
    if (hypot2(s.me.x - jx, s.me.z - jz) > 60) s.arrive(); jx = s.me.x; jz = s.me.z
    if (dt > 0) { if (dt > 0.034) { s.step(dt / 2); s.step(dt / 2) } else s.step(dt) }
    if ((signalT += dt) > 0.25) { signalT = 0; for (const c of s.sig.list) { const q = s.sig.code(c); if (q !== c.last) { c.last = q; for (const n of c.nodes) ctx.bus.emit('signal', { node: n, state: q }) } } }
    alarms(ctx, dt); Q?.update(s.me.x, s.me.z); W?.step(dt); const t1 = performance.now(); draw(dt, ctx)
    for (let i = 0; i < cap; i++) if (s.on[i]) { report(i); if (setHum && (frameNo + i) % 60 === 0) { const t = TYPES[s.type[i]]; setHum(fresh.id(i), W?.dead(W.state[i]) ? 'none' : HUM[t.key] ?? (t.model === 'bike_classic' ? 'bullet' : t.key) as EngineKind) } }
    for (let k = 0; k < s.nHorn; k++) { const i = s.horns[k], t = TYPES[s.type[i]]; if (hypot2(s.x[i] - s.me.x, s.z[i] - s.me.z) > (t.big ? 160 : s.earshot)) continue /* nobody hears it over the traffic */; ctx.bus.emit('horn', { x: s.x[i], y: s.y[i] + 0.8, z: s.z[i], kind: t.model === 'bike_classic' ? 'bullet' : HORN[t.key] ?? t.key, by: 'traffic' }) } s.nHorn = 0
    drawMs = drawMs * 0.95 + (performance.now() - t1) * 0.05; void t0
  },
  stats() { const s = S; return { vehicles: s?.count ?? 0, want: s?.target ?? 0, sim: s?.ms ?? 0, draw: drawMs, tris: D?.tris ?? 0, packets: D?.nPk ?? 0, over: D?.full ?? 0, parked: Q?.list.length ?? 0, trains: trains.length } },
}
/** For tests and pictures. */
export const peek = () => ({ s: S, d: D, l: L, m: M, q: Q, b: bodies, w: W })
export default sys
void K; void MODE; void NK
