// The player's bike: runs the physics at 120 steps a second, draws machine and rider between the steps, moves the camera, tells sound and
// the other systems what happens. See physics.ts for the forces, view.ts for the picture, rider.ts for the body, camera.ts for the views.
import { BufferGeometry, Mesh, Quaternion, Vector3 } from 'three/webgpu'
import { audio } from '../audio/api'
import { LAYER, type Ctx, type System } from '../core/types'
import { MOVER } from '../core/movers'
import type { Carrier } from '../districts/miyapur/cargo/index.ts'
import { MIYAPUR } from '../districts/active.ts'
import { easeTurn, paceLesson } from '../districts/miyapur/lesson.ts'
import { game } from '../game/store'
import { BOUNDS } from '../core/geo'
import { onPrefs, prefs, setPref } from '../ui/prefs'
import { CameraRig, VIEWS, type ViewMode } from './camera'
import { holdBack } from './edge'
import { PART, PARTS, roadster, type Model } from './cycle'
import { figure } from './figure'
import { readMachine, type Entry } from './load'
import { Bike, Bumps, CAUSE, EV, MODE, quat, type World } from './physics'
import { GetUp, type Lie } from './getup'
import type { VehicleId } from './params'
import { batMesh } from './bat'
import { foot as told, rider } from './api'
import { HIGH, OnFoot, REACH, wrap, type Wish, FIST, LUNGE } from './onfoot'
import { smash } from '../traffic/api'
import { Shards } from './shards'
import { Fx } from './fx'
import { HeadLamp } from './lamp'
import { early } from '../core/early'
import { Ragdoll } from './ragdoll'
import { armsFrom, personMaterial, readPerson, type Range } from './person'
import { ARM, B, Rig, SAVED } from './rig'
import { RiderPose } from './rider'
import { Look, Machine, body, carry, newPose } from './view'
const RAD = Math.PI / 180, IDS: VehicleId[] = ['cycle', 'scooter', 'bullet'], ONE = new Vector3(1, 1, 1), AT = new Vector3(), SH = new Vector3(), Q = new Quaternion()
const PLATE: Record<VehicleId, string> = { cycle: 'TG 07|0000', scooter: 'TG 07|HK 4163', bullet: 'TG 07|JB 2359' } // invented numbers; 07 is Ranga Reddy district, where the area lies
let parcels: Carrier | undefined
let C: Ctx, bike: Bike, world: World, look: Look, cam: CameraRig, man: RiderPose, doll: Ragdoll, fx: Fx, lamp: HeadLamp, manMesh: Mesh, manCast: Mesh, visor: Mesh | null = null, /** places in the index, see person.ts */ range: Range = [0, 0, 0, 0], mat: any, matB: any
const machines: Partial<Record<VehicleId, Machine>> = {}, making: Partial<Record<VehicleId, Promise<void>>> = {}, pose = newPose()
let entries: Entry[] = [], decoder: any = null, now: VehicleId = 'cycle', hit = 0, wx = NaN, wz = NaN, wh = NaN, hidden = false, toot = false, mode: ViewMode = 'chase', rpmMax = 0, downT = 0, aside = 0, /** the fall: heading before it, speed before it, how long he lies; keys let go since; wants up */ fell = { h: 0, v: 0, lie: 6, free: false, up: false }, stuck = 0, wink = 0, winkT = 0, turnT = 0, sx = 0, sy = 0, sz = 0, edgeT = -99
/** getting up: the body, the machine as it lies, where bar and saddle are; what the camera sees meanwhile */
const up = new GetUp(), lie = { x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0 }, holds = new Float64Array(9); let seen: any = null, jump = () => {}
// ---- off the bike
/** the walker, his bat; getting off: 0..1 of the way, -1 not; wants off as soon as the machine stands; on his way back to it, s; knocked down */
const foot = new OnFoot(), wish: Wish = { ahead: 0, right: 0, run: false, lock: false }, off = { t: -1, side: -1, want: false, back: 0, lean: 0, idle: 0, down: false, v: 0 }, F0 = new Float64Array(SAVED); let bat: ReturnType<typeof batMesh>, chips: Shards, stood: any = null, shake = 0, click = false, aimAt = NaN, /** seconds a finger has kept the brake on while the machine stood */ held = 0, /** the last blow he aimed; how far the person in front of him was, m */ swung = 0, aimD = 9, /** and how tall */ aimH = 1.68
/** the bike stands on its side stand, this far over to the left */ const STAND = -.13, /** metres: from how far he goes to it by himself, and where he stands beside it */ GETON = 3.2, BESIDE = .52
const beside = (side: number, out = BESIDE) => { const b = machines[now]!.model.rider.seat[2] - .12, s = Math.sin(pose.heading), c = Math.cos(pose.heading); return [pose.x + c * side * out - s * b, pose.z + s * side * out + c * b] }
/** Room to stand there: no wall, no car, no step. */
function room(x: number, z: number, y: number) {
  if (Math.abs(C.ground.at(x, z, y + .5).y - y) > .4) return false; const S = C.solids, D = S.data, q = S.query(x, z, .3); for (let m = 0; m < q.n; m++) { const o = q.idx[m] * 10; if (D[o + 6] > y + 1.6 || D[o + 7] < y + .35) continue; const ex = D[o + 3] - D[o + 1], ez = D[o + 4] - D[o + 2], w = Math.max(0, Math.min(1, ((x - D[o + 1]) * ex + (z - D[o + 2]) * ez) / (ex * ex + ez * ez || 1))); if (Math.hypot(D[o + 1] + ex * w - x, D[o + 2] + ez * w - z) < .28 + D[o + 5]) return false }
  let ok = true; C.movers.each(x, z, 8, i => { const d = C.movers.d, o = i * C.movers.stride, s = Math.sin(d[o + 3]), c = Math.cos(d[o + 3]), a = (x - d[o]) * s - (z - d[o + 2]) * c, l = (x - d[o]) * c + (z - d[o + 2]) * s; if (Math.abs(a) < d[o + 4] + .3 && Math.abs(l) < d[o + 5] + .3 && Math.abs(d[o + 1] - y) < 2) ok = false }); return ok
}
/** The machine stands: over the back with a leg, on the left if there is room, as everybody does. */
function getOff() {
  off.want = false; const l = beside(-1), r = beside(1); off.side = room(l[0], l[1], pose.y) ? -1 : room(r[0], r[1], pose.y) ? 1 : 0; if (!off.side) { C.bus.emit('toast', { text: 'No room to get off here', sub: 'Roll on a little.' }); return } off.t = 0; bike.input.throttle = bike.input.brake = 0
}
/** Both feet on the road: from here he walks. */
function stepOff() {
  const g = man.rig, p = beside(off.side, .46), yaw = pose.heading; off.t = -1; off.lean = off.side > 0 ? -STAND * .6 : STAND; g.save(F0); foot.start(p[0], C.ground.at(p[0], p[1], pose.y + .5).y, p[1], yaw, cam.face(yaw))
  // out of the machine's frame into the world's, then into the body's
  g.into(...frameOf(pose)); g.into(foot.x, foot.y, foot.z, 0, Math.sin(-yaw / 2), 0, Math.cos(yaw / 2)); g.save(foot.from); foot.left = 1; g.blend(F0, 1); cam.foot = true; cam.glide(); off.idle = 0; write()
}
/** The world seen from the machine, as Rig.into wants it. */
const frameOf = (p: { x: number; y: number; z: number; qx: number; qy: number; qz: number; qw: number }): [number, number, number, number, number, number, number] => { const q = Q.set(-p.qx, -p.qy, -p.qz, p.qw), v = AT.set(-p.x, -p.y, -p.z).applyQuaternion(q); return [v.x, v.y, v.z, q.x, q.y, q.z, q.w] }
/** Into the saddle: from where he stands beside it, or (`jump`) at once from wherever he is. */
function getOn(jump = false) {
  const side = Math.sign((foot.x - pose.x) * Math.cos(pose.heading) + (foot.z - pose.z) * Math.sin(pose.heading)) || -1, g = man.rig; foot.on = false; foot.swing = -1; foot.want = foot.out = 0; off.back = 0; off.t = -1; off.want = false; cam.foot = false; bike.input.throttle = bike.input.brake = bike.input.steer = 0
  if (jump) { const f = Math.hypot(foot.x - pose.x, foot.z - pose.z) > 25; man.snap(); man.mount = man.rise = 0; bike.reset(world, pose.x, pose.z, pose.heading, pose.y + .2); arrive(f); C.bus.emit('sound', { id: 'ui_ok', gain: .5 }); return }
  foot.pose(g); const h = foot.yaw / 2; g.into(...frameOf({ x: foot.x, y: foot.y, z: foot.z, qx: 0, qy: -Math.sin(h), qz: 0, qw: Math.cos(h) })); bike.reset(world, pose.x, pose.z, pose.heading, pose.y + .2); g.into(pose.x, pose.y, pose.z, pose.qx, pose.qy, pose.qz, pose.qw); g.save(man.lying); man.snap(); man.rise = .5; man.mount = 1; man.from = side; cam.glide(); write()
}
/** What stands in front of him within reach of the bat or, with a step, of the fists, nearest first: turns him to it. */
function target() {
  const d = C.movers.d, n = C.movers.stride, look = foot.cam, fist = foot.swing > 2, reach = fist ? FIST + LUNGE : REACH + .5; aimD = 9; aimH = 1.68; let best = 1.1, a = NaN; C.movers.each(foot.x, foot.z, 7, i => {
    const o = i * n, k = d[o + 9]; if (k === MOVER.ANIMAL || k === MOVER.PROP || k === 0 && d[o + 11] === 1 || Math.abs(d[o + 1] - foot.y) > 1.5) return; let x = d[o] - foot.x, z = d[o + 2] - foot.z
    if (k === MOVER.VEHICLE) { const s = Math.sin(d[o + 3]), c = Math.cos(d[o + 3]), al = Math.max(-d[o + 4], Math.min(d[o + 4], -x * s + z * c)), la = Math.max(-d[o + 5], Math.min(d[o + 5], -x * c - z * s)); x += al * s + la * c; z += -al * c + la * s }
    const D = Math.hypot(x, z); if (D > reach || D < .05) return; const h = Math.atan2(x, -z), t = Math.abs(wrap(h - look)), cost = t * .6 + D * .25 - (k === MOVER.PERSON ? .15 : 0); if (t < 1.35 && cost < best) { best = cost; a = h; aimD = k === MOVER.PERSON ? D : 9; if (k === MOVER.PERSON) aimH = d[o + 1] - foot.y + d[o + 6] } }); return a
}
/** The bat lands: on a person, a vehicle or a wall, whatever is nearest. */
function blow() {
  const s = Math.sin(foot.yaw), c = -Math.cos(foot.yaw), d = C.movers.d, n = C.movers.stride, fist = foot.swing > 2, y = foot.y + HIGH[Math.max(0, foot.swing)] + (fist ? foot.aimY : 0), b = C.bus; let who = -1, near = fist ? FIST + .16 : REACH + .15
  C.movers.each(foot.x, foot.z, 4, i => { const o = i * n; if (d[o + 9] !== MOVER.PERSON || Math.abs(d[o + 1] - foot.y) > 1.2) return; const x = d[o] - foot.x, z = d[o + 2] - foot.z, D = Math.hypot(x, z), al = x * s + z * c; if (D < near && al > .5 * D) { near = D; who = d[o + 11] } })
  if (fist) {
    const at = who >= 0 ? near - .12 : Math.min(FIST - .2, C.solids.ray(foot.x, foot.y + 1.3, foot.z, s, c, FIST)), x = foot.x + s * at, z = foot.z + c * at, k = foot.swing - 2
    if (who >= 0) { b.emit('sound', { id: 'punch', x, y, z, gain: .8 + .12 * k }); b.emit('bat', { x, y, z, dx: s, dz: c, person: who, power: .45 + .15 * k, fist: k }); foot.stick = .05; shake = .35 + .15 * k; rumble(.4 + .1 * k, 80); return }
    const car = smash(foot.x, foot.y + .82, foot.z, s, 0, c, FIST - .1, .12) ?? smash(foot.x, foot.y + .62, foot.z, s, 0, c, FIST - .1, .12); if (car) { b.emit('sound', { id: 'bump_soft', x: car.x, y: car.y, z: car.z, gain: .9 }); b.emit('bat', { x: car.x, y: car.y, z: car.z, dx: s, dz: c, car: car.id || undefined, ref: car.ref, power: .12, fist: k, thrown: car.thrown }); shake = .3; return }
    if (at < FIST - .2) { b.emit('sound', { id: 'bump_soft', x, y, z, gain: .6 }); shake = .25 } return
  }
  // three heights: windscreens and roofs of cars, doors and bonnets, bumpers; the way of the blow leans down a little
  const wall = C.solids.ray(foot.x, foot.y + 1, foot.z, s, c, REACH); let hitCar = null as ReturnType<typeof smash>; const most = Math.min(who < 0 ? REACH : near - .2, wall + .35), hs = foot.swing === 1 ? [1.66, 1.42, 1.1, .8] : foot.swing === 0 ? [1.02, .8, .6] : [.86, .68, 1.1]
  for (const h of hs) { const down = foot.swing === 1 ? -.42 : -.10, l = Math.hypot(1, down); hitCar = smash(foot.x, foot.y + h, foot.z, s / l, down / l, c / l, most * l, 1); if (hitCar) break }
  if (hitCar) { const q = hitCar, g = q.what === 'metal'; b.emit('sound', { id: 'hit_metal', x: q.x, y: q.y, z: q.z, gain: g ? 1 : .5 }); if (g) b.emit('sound', { id: 'bump_hard', x: q.x, y: q.y, z: q.z, gain: .8 }); else { b.emit('sound', { id: 'cup', x: q.x, y: q.y, z: q.z, gain: 1 }); if (q.broke) b.emit('sound', { id: 'crash', x: q.x, y: q.y, z: q.z, gain: .55 }); chips.burst(q.x, q.y, q.z, -s, -c, q.broke ? 26 : 9) } if (g) chips.burst(q.x, q.y, q.z, -s, -c, q.two ? 14 : 8, true); if (q.down) { b.emit('sound', { id: 'crash', x: q.x, y: q.y - .4, z: q.z, gain: .9 }); chips.burst(q.x, q.y, q.z, s, c, 16) } b.emit('bat', { x: q.x, y: q.y, z: q.z, dx: s, dz: c, car: q.id || undefined, ref: q.ref, power: 1, thrown: q.thrown }); foot.stick = q.down ? .085 : .06; shake = g ? 1.1 : .8; rumble(.8, 120); return }
  if (who >= 0) { const x = foot.x + s * near, z = foot.z + c * near; b.emit('sound', { id: 'bump_soft', x, y, z, gain: 1 }); b.emit('sound', { id: 'fall', x, y, z, gain: .45 }); b.emit('bat', { x: x - s * .15, y, z: z - c * .15, dx: s, dz: c, person: who, power: foot.swing === 1 ? 1.2 : 1 }); foot.stick = .07; shake = .9; rumble(.7, 110); return }
  if (wall < REACH - .1) { const x = foot.x + s * wall, z = foot.z + c * wall; b.emit('sound', { id: 'bump_hard', x, y, z, gain: .8 }); b.emit('bat', { x, y, z, dx: s, dz: c }); shake = .5; rumble(.5, 80) }
}
/** One fixed step on foot. */
function afoot(dt: number) {
  const i = C.input, first = mode === 'ride'; wish.ahead = i.throttle - i.brake; wish.right = i.steer; wish.run = i.enabled && (i.held('ShiftLeft') || i.held('ShiftRight')) || i.analogue && !i.override && i.throttle > .92; wish.lock = first
  if (off.back > 0) { // to the machine by himself
    off.back -= dt; const p = beside(Math.sign((foot.x - pose.x) * Math.cos(pose.heading) + (foot.z - pose.z) * Math.sin(pose.heading)) || -1), dx = p[0] - foot.x, dz = p[1] - foot.z, D = Math.hypot(dx, dz); if (D < .16 || off.back <= 0) { getOn(); return } const a = wrap(Math.atan2(dx, -dz) - foot.cam), k = Math.min(1, D * 1.6 + .15); wish.ahead = Math.cos(a) * k; wish.right = Math.sin(a) * k; wish.run = wish.lock = false
  } else if (first) { if (i.touch) { foot.cam = wrap(foot.cam + wish.right * 2.1 * dt); wish.right = 0 } } else if (i.touch && Math.abs(wish.right) > .05) foot.cam = wrap(foot.cam + wish.right * (wish.ahead < -.1 ? .5 : 1.25) * dt) // only a thumb steers the picture as well; with mouse or stick it would turn by itself
  foot.skip = off.back > 0 ? 1 : -1; if (foot.swing < 0) aimAt = NaN; else if (aimAt !== aimAt || foot.count !== swung) { aimAt = target() || foot.cam; if (foot.count !== swung) { swung = foot.count; const f = foot.swing > 2; if (f) foot.aimY = Math.max(-.45, Math.min(.1, aimH * .9 - 1.49)); if (f) foot.dash = aimD < 8 ? Math.max(0, Math.min(LUNGE, aimD - .82)) : .12; C.bus.emit('sound', { id: 'whoosh', x: foot.x, y: foot.y + 1.4, z: foot.z, gain: f ? .35 : .7 }) } }
  if (foot.step(dt, wish, { ground: C.ground, solids: C.solids, movers: C.movers, bounds: BOUNDS } as any, foot.swing >= 0 ? aimAt : NaN)) blow()
  if (foot.shove > 3.2) knocked()
}
/** A vehicle has driven into him: down he goes, like after a fall from the bike. */
function knocked() {
  const v = Math.hypot(foot.sx, foot.sz) || 1, k = Math.min(9, foot.shove * 1.1) / v; off.down = true; off.v = 0; foot.on = false; foot.swing = -1; downT = 0; const o = bike.out as any; o.riderX = foot.x; o.riderY = foot.y + .24; o.riderZ = foot.z; sx = foot.sx * k; sy = 1; sz = foot.sz * k
  foot.pose(man.rig); doll.start(man.rig, manMesh.matrix.elements, sx, sy, sz, 1 / 120); C.bus.emit('crash', { x: foot.x, y: foot.y + .5, z: foot.z, force: 4, with: 'vehicle' }); tell('fall', { x: foot.x, y: foot.y, z: foot.z, force: foot.shove, lies: 1.8 }); shake = 1; rumble(1, 300)
}
/** A vehicle has blown up near by: off his feet, or off the machine. */
function blasted(e: { x: number; y: number; z: number; reach: number }) {
  const on = foot.on, x = (on ? foot.x : pose.x) - e.x, z = (on ? foot.z : pose.z) - e.z, d = Math.hypot(x, z) || .01, k = Math.max(0, 1 - Math.max(0, d - 1.5) / (e.reach - 1.5)); shake = Math.max(shake, 5 * Math.max(0, 1 - d / 45)); rumble(Math.max(0, 1 - d / 40), 420); chips.burst(e.x, e.y + 1, e.z, x / d, z / d, 34); chips.burst(e.x, e.y + 1, e.z, -x / d, -z / d, 26, true)
  if (k < .12 || off.down) return; if (on) { foot.sx = x / d; foot.sz = z / d; foot.shove = 2.5 + 5 * k; knocked() } else if (off.t < 0 && C.player.mode === 'ride' && k > .25) bike.throw(x / d * (3 + 6 * k), z / d * (3 + 6 * k))
}
/** Lying on the road without the bike: slides, comes to rest, gets to his feet. */
function sprawl(dt: number) {
  const o = bike.out as any, v = Math.hypot(sx, sz), k = v > 0 ? Math.max(0, v - 6.5 * dt) / v : 0; sx *= k; sz *= k; const f = v * dt, free = v > .05 ? C.solids.ray(o.riderX, o.riderY + .2, o.riderZ, sx / v || 0, sz / v || 0, f + .4) : 9; if (free > f + .38) { o.riderX += sx * dt; o.riderZ += sz * dt } else sx = sz = 0
  o.riderY = C.ground.at(o.riderX, o.riderZ, o.riderY + .5).y + .24; doll.step(dt, o.riderX, o.riderY, o.riderZ, C.ground); downT += dt; const i = C.input
  if (downT > (i.throttle > .3 || i.brake > .3 ? 1 : 1.8) && (doll.still < .6 || downT > 3)) { doll.pose(man.rig, 1, o.riderX, o.riderY, o.riderZ); up.start(man.rig, o.riderX, o.riderY, o.riderZ, { x: o.riderX, y: o.riderY - .24, z: o.riderZ, heading: foot.yaw, pitch: 0, roll: 0 } as Lie, 0, foot.yaw, 0, 0, C.ground); up.rate = 1.45; doll.on = false; off.v = 1; downT = 0 }
}
const log: { on: boolean; rows: number[][] } = { on: false, rows: [] }

/** A vehicle, a wall or a post in the way of a bike standing at x, z with heading h (radians). */
const crowded = (x: number, y: number, z: number, h: number) => {
  const s = Math.sin(h), c = -Math.cos(h); for (const [dx, dz, r] of [[s, c, 2.4], [-s, -c, 1.1], [-c, s, .55], [c, -s, .55]]) if (C.solids.ray(x, y + .6, z, dx, dz, r) < r - .01) return true
  let hit = false; C.movers.each(x, z, 9, i => { const m = C.movers.d, o = i * C.movers.stride; if (Math.hypot(m[o] - x, m[o + 2] - z) < m[o + 4] + 2.2 && Math.abs(m[o + 1] - y) < 2.5) hit = true }); return hit
}
/** Metres to the border of the map, and whether somebody close to it looks out of the map. */
const inner = (x: number, z: number) => Math.min(x - BOUNDS.x0, BOUNDS.x1 - x, z - BOUNDS.z0, BOUNDS.z1 - z), outward = (x: number, z: number, h: number, near: number) => inner(x, z) < near && inner(x + Math.sin(h) * 5, z - Math.cos(h) * 5) < inner(x, z) - 1
/** Puts the bike on the nearest road, left side, right direction, where nobody stands, never at or beyond the border. */
function toRoad(x: number, z: number, heading: number, y: number, far = 140) {
  // close to the border and looking at it: R turns round as well, onto a road or lane that leads back in
  const out = outward(x, z, heading, 45); if (out) heading += Math.PI
  const R = C.roads, ok = (e: any) => e.cls !== 'foot' && e.len > 6 && !(out && e.oneway && inner(e.pts[e.pts.length - 1][0], e.pts[e.pts.length - 1][2]) < inner(e.pts[0][0], e.pts[0][2])), find = (m: number) => { const cx = Math.max(BOUNDS.x0 + m, Math.min(BOUNDS.x1 - m, x)), cz = Math.max(BOUNDS.z0 + m, Math.min(BOUNDS.z1 - m, z)); return R.nearest(cx, cz, far, y, ok) ?? R.nearest(cx, cz, 900, undefined, ok) }
  let n = find(12); for (const m of [30, 70, 150]) if (n && inner(n.x, n.z) < 9) n = find(m); if (!n) { bike.reset(world, x, z, heading, y + .3); return }
  const e = R.edges[n.edge], back = !e.oneway && Math.cos(n.heading - heading) < 0, side = Math.max(.7, e.oneway ? Math.min(e.w / 2 - 1, e.w * .3) : Math.min(e.w / 4 + .2, e.w / 2 - .7)) * (back ? 1 : -1), P = { edge: 0, s: 0, side: 0, dist: 0, x: 0, y: 0, z: 0, heading: 0 }
  for (const d of [0, 5, -5, 10, -10, 16, -16, 24, -24, 34, -34, 46, -46]) {
    const s = n.s + d; if ((s < 2 || s > e.len - 2) && d) continue; R.point(n.edge, s, side, P as any); if (inner(P.x, P.z) < 9 && d) continue; if (!crowded(P.x, P.y, P.z, P.heading + (back ? Math.PI : 0))) break
  }
  bike.reset(world, P.x, P.z, P.heading + (back ? Math.PI : 0), P.y + .4)
}
function arrive(snap = true) { foot.on = off.down = off.want = cam.foot = false; off.t = -1; off.back = 0; foot.out = foot.want = 0; bike.pose(1, pose); man.snap(); man.mount = man.rise = 0; doll.on = up.on = false; if (snap) cam.snap(); else cam.ahead(); write() }
function write() {
  const p = C.player, o = bike.out; p.x = wx = pose.x; p.y = pose.y; p.z = wz = pose.z; p.heading = wh = ((pose.heading / RAD) % 360 + 360) % 360; p.speed = o.speed; p.lean = pose.roll; p.vx = o.vx; p.vy = o.vy; p.vz = o.vz; p.vehicle = now; p.mode = o.mode === MODE.CRASH || up.on ? 'crash' : 'ride'
  if (foot.on) { p.x = wx = foot.x; p.y = foot.y; p.z = wz = foot.z; p.heading = wh = ((foot.yaw / RAD) % 360 + 360) % 360; p.speed = foot.speed; p.lean = 0; p.vx = foot.vx; p.vy = foot.vy; p.vz = foot.vz; p.mode = 'walk' } else if (off.down) { p.x = wx = up.on ? up.x : o.riderX; p.y = C.ground.at(p.x, up.on ? up.z : o.riderZ, pose.y + 1).y; p.z = wz = up.on ? up.z : o.riderZ; p.speed = Math.hypot(sx, sz); p.vx = sx; p.vy = 0; p.vz = sz; p.mode = 'crash' }
}
async function make(id: VehicleId) {
  await (making[id] ??= (async () => {
    let m: Model | null = null; const e = entries.find(v => v.id === 'player_' + id)
    if (id !== 'cycle' && e && decoder) try { const bytes = await C.assets.bin('assets/vehicles/' + e.file); await decoder.ready; m = readMachine(bytes, decoder, e, e.paints[id === 'bullet' ? 0 : 1] ?? '#0d0e10') } catch (err) { console.warn('[bike]', id, err) }
    const M = new Machine(m ?? roadster(), mat, matB); C.scene.add(M.mesh, M.haze); machines[id] = M
  })())
}
async function change(id: VehicleId) {
  await make(id); const M = machines[id]!, o = bike.out, on = now !== id; machines[now]?.show(false); now = id; bike.setVehicle(id); if (on) { bike.reset(world, o.x, o.z, o.heading, o.y + .3, Math.max(0, Math.min(8, o.speed))); doll.on = up.on = false; man.mount = man.rise = 0 }
  look.paint(PLATE[id], M.model.dial?.max ?? 120); man.fit(M.model); cam.machine = id; M.show(true); rpmMax = id === 'scooter' ? 9000 : id === 'bullet' ? 6600 : 0; C.player.vehicle = id
}
const NAME: Record<VehicleId, string> = { cycle: 'Cycle', scooter: 'Scooter', bullet: 'Motorbike' }
function setView(m: ViewMode) { mode = m; cam.mode = m }
const thing = (id: number, kind: number) => id < 0 ? kind === 99 ? 'kerb' : 'wall' : kind === MOVER.PERSON ? 'person' : kind === MOVER.ANIMAL ? 'animal' : kind === MOVER.PROP ? 'metal' : 'vehicle'
function events() {
  const o = bike.out, b = C.bus; let back = false
  for (let i = 0; i < o.eventCount; i++) {
    const e = o.events[i]
    if (e.type === EV.HIT || e.type === EV.KERB || e.type === EV.LAND) { hit = Math.max(hit, e.v); if (e.v > .5) rumble(Math.min(1, e.v / 5), 90) }
    if (e.type === EV.HIT && e.v > 1.2) b.emit('crash', { x: e.x, y: e.y, z: e.z, force: e.v, with: thing(e.a, e.b) })
    else if (e.type === EV.CRASH) { fell.h = o.heading; fell.v = Math.hypot(sx, sz); fell.lie = fell.v < 2.5 ? 1.6 : 2.2 + (e.v * 7.3) % .7; fell.free = fell.up = up.on = false; tell('fall', { x: o.x, y: o.y, z: o.z, force: Math.max(e.v, fell.v), lies: fell.lie }); doll.start(man.rig, manMesh.matrix.elements, sx, sy, sz, 1 / 120); fx.thud(o.surfR, o.x, o.y, o.z, sx, sz); rumble(1, 380); b.emit('crash', { x: o.x, y: o.y + .5, z: o.z, force: Math.max(4, Math.abs(o.speed), e.v), with: ['road', 'wall', 'vehicle', 'road', 'road', 'kerb', 'road', 'water'][e.a] ?? 'road' }) }
    else if (e.type === EV.SPLASH) { b.emit('splash', { x: e.x, y: e.y, z: e.z, force: Math.min(1, e.v / 6) }) }
    else if (e.type === EV.HORN) { if (now === 'cycle') b.emit('bell', { x: o.x, y: o.y + 1, z: o.z }); else b.emit('horn', { x: o.x, y: o.y + .8, z: o.z, kind: now, by: 'player' }) }
    else if (e.type === EV.RECOVER) { man.snap(); back = true; if (Math.hypot(o.x - pose.x, o.z - pose.z) > 12) cam.snap(); else cam.ahead() }
  }
  bike.clearEvents()
  // up again: physics.ts chose the place on the nearest road, but it does not look for traffic there
  if (back) { if (inner(o.x, o.z) < 8 || crowded(o.x, o.y, o.z, o.heading)) toRoad(o.x, o.z, o.heading, o.y); man.mount = 1; man.from = -1; man.rise = 0; tell('up', { x: o.x, y: o.y, z: o.z, riding: true })
    if (doll.on && Math.hypot(doll.p[0] - o.x, doll.p[2] - o.z) < 6) { bike.pose(1, pose); doll.pose(man.rig, 1, 0, 0, 0); man.rig.into(pose.x, pose.y, pose.z, pose.qx, pose.qy, pose.qz, pose.qw); man.rig.save(man.lying); man.rise = 1 } doll.on = false }
}

/** Not in core/bus.ts yet: `fall` { x, y, z, force, lies: seconds he will stay down if nobody presses a key } and `up` { x, y, z, riding: false = gets to his feet, true = in the saddle }. */
const tell = (k: 'fall' | 'up', e: object) => (C.bus as any).emit(k, e)
/** He gets up and the machine with him, on the spot; if there is no way on from there, physics.ts puts both on the nearest road. */
function rise() {
  const o = bike.out, R = C.roads, on = bike as any; for (const k of ['x', 'y', 'z', 'heading', 'pitch', 'roll'] as const) lie[k] = o[k]; const st = o.steer, tired = on.wBal
  const n = R.nearest(o.x, o.z, 30, o.y, (e: any) => e.cls !== 'foot'), e = n && R.edges[n.edge], want = n && e && n.dist < e.w / 2 + 1 ? n.heading + (!e.oneway && Math.cos(n.heading - fell.h) < 0 ? Math.PI : 0) + (!e.oneway && outward(o.x, o.z, fell.h, 14) ? Math.PI : 0) : fell.h, turn = Math.atan2(Math.sin(want - o.heading), Math.cos(want - o.heading)); let h = NaN, tx = o.x, tz = o.z
  // on the spot, or pulled back from the wall a step (1.6 m at most), pointing the way it was going or as near to it as there is room
  const list = Math.abs(turn) < .7 ? [0, turn, turn + .8, turn - .8, turn + 1.6, turn - 1.6, turn + 2.4, turn - 2.4, Math.PI] : [turn, turn + .5, turn - .5, turn + 1, turn - 1, turn + 1.7, turn - 1.7, turn + 2.4, turn - 2.4, turn + Math.PI]
  for (let r = 0; r < 1.7 && h !== h; r += .4) for (let c = 0; c < (r ? 8 : 1) && h !== h; c++) { const a = o.heading + Math.PI + (c + 1 >> 1) * (c & 1 ? 1 : -1) * Math.PI / 4, x = o.x + Math.sin(a) * r, z = o.z - Math.cos(a) * r, y = C.ground.at(x, z, o.y + .3).y; if (Math.abs(y - o.y) > .4) continue; for (const d of list) if (on.wayOn(x, z, y, o.heading + d)) { h = o.heading + d; tx = x; tz = z; break } }
  const ax = o.riderX, ay = o.riderY, az = o.riderZ, m = machines[now]!.model.rider, zb = (m.gripR[2] + m.seat[2] + .16) / 2; if (doll.on) doll.pose(man.rig, 1, ax, ay, az)
  if (h === h && doll.on) {
    up.start(man.rig, ax, ay, az, lie, st, h, zb, m.seat[2] - .12, C.ground); const dx = lie.x - up.x, dz = lie.z - up.z, d = Math.hypot(dx, dz) || 1e-3
    if (d > 16 || Math.abs(up.y - lie.y) > 1.4 || C.solids.ray(up.x, up.y + .7, up.z, dx / d, dz / d, d) < d - .3) h = NaN // a wall or a storey between the two
  } else h = NaN
  if (h === h) { bike.reset(world, tx, tz, h, lie.y + .3); if (Math.hypot(o.x - tx, o.z - tz) > .6 || Math.abs(o.y - lie.y) > .8) h = NaN }
  if (h === h) { on.wBal = tired; bike.clearEvents(); up.rate = fell.up ? 1.75 : 1.45; fell.free = false; doll.on = false; tell('up', { x: up.x, y: up.y, z: up.z, riding: false }) } else { up.on = false; jump() }
}
/** The machine stands, he stands beside it: from here rider.ts swings the leg over. `pose` is the standing machine. */
function mountUp() {
  const g = man.rig, h = -up.yaw / 2, s = Math.sin(h), c = Math.cos(h); up.pose(g, holds)
  // out of the body's frame into the world's, then into the machine's
  g.into(-(up.x * Math.cos(up.yaw) + up.z * Math.sin(up.yaw)), -up.y, -(-up.x * Math.sin(up.yaw) + up.z * Math.cos(up.yaw)), 0, -s, 0, c); g.into(pose.x, pose.y, pose.z, pose.qx, pose.qy, pose.qz, pose.qw); g.save(man.lying)
  man.snap(); man.rise = .34; man.mount = 1; man.from = up.side; up.on = false; cam.ahead(); tell('up', { x: pose.x, y: pose.y, z: pose.z, riding: true })
}

/** What the mirrors need: where their glass is, and the four nearest things that follow, as seen from between them. */
function mirrors(M: Machine) {
  const m = C.movers, d = m.d, L = look, sh = Math.sin(pose.heading), ch = Math.cos(pose.heading); let my = pose.y + 1.1; for (let k = 0; k < 2; k++) { const c = M.glassAt[k]; if (!c) continue; carry(L.dq, PART.mirL + k, c, AT); AT.applyMatrix4(M.mesh.matrix); L.mirror[k].set(AT.x, AT.y, AT.z, k ? .07 : -.07); my = AT.y }
  for (let k = 0; k < 4; k++) { near[k] = 1e9; L.behind[k].set(0, 0, -9, 0) }
  m.each(pose.x - sh * 34, pose.z + ch * 34, 36, i => { const o = i * m.stride, dx = d[o] - pose.x, dz = d[o + 2] - pose.z, back = -(dx * sh - dz * ch) - d[o + 4]; if (back < 2.5 || Math.abs(d[o + 1] - pose.y) > 6) return; let k = 3; if (back >= near[3]) return; while (k > 0 && near[k - 1] > back) { near[k] = near[k - 1]; L.behind[k].copy(L.behind[k - 1]); k-- } near[k] = back; L.behind[k].set((dx * ch + dz * sh) / back, d[o + 5] / back, (d[o + 1] + d[o + 6] - my) / back, (my - d[o + 1]) / back * (d[o + 11] & 1 ? -1 : 1)) })
  L.behind.reverse() // the farthest is painted first
}
const near = [0, 0, 0, 0]
/** where the bat hangs on his back, rest pose: a point, and the way of the barrel */ const BACK = [.15, 1.50, .155, -.42, -.90, .05]
/** what the camera follows on foot */ const walker = { x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0, steer: 0, speed: 0, bob: 0 }
/** Keys while he is off the bike. */
function walkKeys(i: Ctx['input']) {
  if (i.pressed('KeyR')) { getOn(true); return } if (i.pressed('KeyF')) { if (told.near) off.back = 1.6; else C.bus.emit('toast', { text: `Your ride is ${Math.round(told.far)} m away`, sub: 'Walk up to it and press F, or press R to be on it at once.' }) } if (off.back > 0 && (wish.run || i.hop)) off.back = 0
  if (i.pressed('KeyQ')) foot.draw(); if (i.pressed('Space')) foot.jump(); if (click || i.click || i.pressed('KeyG')) foot.hit(); if (i.pressed('KeyV')) setPref('camera', mode === 'ride' ? 'chase' : 'ride')
}
/** On his feet again after a car knocked him down: walks on. */
function onFeet() { up.pose(man.rig, holds); foot.start(up.x, up.y, up.z, up.yaw, cam.face(foot.cam)); man.rig.save(foot.from); foot.left = 1; up.on = off.down = false; cam.foot = true; cam.glide(); tell('up', { x: foot.x, y: foot.y, z: foot.z, riding: true }) }
/** Gamepad motors, where there are any. */
function rumble(k: number, ms: number) { const g = C.input.analogue && !C.input.override ? navigator.getGamepads?.().find(p => p?.connected) : null; void (g as any)?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: k, weakMagnitude: Math.min(1, k * 1.3) })?.catch?.(() => {}) }

const sys: System = {
  name: 'bike', first: true,
  async init(ctx) {
    C = ctx; const p = ctx.player, want = (ctx.params.get('vehicle') || prefs.vehicle || p.vehicle || 'bullet') as VehicleId, id = IDS.includes(want) ? want : 'bullet'
    const [list, bumps, dec, who] = await Promise.all([ctx.assets.json('assets/vehicles/vehicles.json').catch(() => null), ctx.assets.json('world/bumps.json').catch(() => []), import('three/addons/libs/meshopt_decoder.module.js').catch(() => null), ctx.params.get('rider') === 'old' ? null : ctx.assets.bin('assets/people/rider.glb').then(b => readPerson(b as any, !!ctx.quality.small)).catch(e => { console.warn('[bike] rider.glb', e); return null })])
    if (MIYAPUR) { const { Carrier } = await import('../districts/miyapur/cargo/index.ts'); parcels=new Carrier(ctx) }
    entries = ((list as any)?.vehicles ?? []).filter((v: any) => v.player); decoder = (dec as any)?.MeshoptDecoder ?? null
    world = { ground: ctx.ground, solids: ctx.solids, movers: ctx.movers, roads: ctx.roads as any, bumps: new Bumps(Array.isArray(bumps) ? bumps : []), moverAge: 0, wet: 0, windX: 0, windZ: 0 }
    bike = new Bike(id, true); cam = new CameraRig(); seen = Object.create(bike.out, { riderOff: { value: true }, riderX: { value: 0, writable: true }, riderY: { value: 0, writable: true }, riderZ: { value: 0, writable: true } })
    // after a fall physics.ts puts the bike on the nearest road by itself. Here he gets up where he lies; that jump is kept for the lake and for places with no way on
    jump = bike.recover.bind(bike); bike.recover = () => { if (bike.out.mode !== MODE.CRASH || bike.out.cause === CAUSE.WATER) jump() }; man = new RiderPose(who?.rig); if (who) { man.eyeAt[0] = .038; man.eyeAt[1] = .072 } doll = new Ragdoll(man.rig); fx = new Fx(ctx); lamp = new HeadLamp(); if (!(ctx.params.get('cut') ?? '').includes('lamp')) ctx.scene.add(lamp, lamp.target); look = new Look(ctx); mat = look.material(); matB = look.material(true)
    let g: BufferGeometry, skin = mat
    let spare: Rig | undefined
    rider.showPose = (frame, pose) => {
      if (!spare) {
        spare = new Rig(man.rig.R)
        spare.grip.set(man.rig.grip)
        spare.knuckle.set(man.rig.knuckle)
      }
      pose(spare)
      spare.write(look.dq, PARTS * 2)
      look.air.value.z = 0
      bat.show(false)
      if (visor) visor.visible = false
      const [start, , end] = range
      for (const mesh of [manMesh, manCast]) {
        mesh.visible = true
        mesh.matrix.copy(frame)
        mesh.matrixWorldNeedsUpdate = true
        if (end > start) mesh.geometry.setDrawRange(start, end - start - (manMesh.geometry.userData.bag ?? 0))
      }
    }
    if (who) { early(ctx, who.maps.color, who.maps.normal, who.maps.orm); g = who.geo; skin = personMaterial(look, who.maps); range = who.range; if (who.visor) { visor = body(who.visor, personMaterial(look, null), 'bike-visor'); visor.castShadow = false; visor.layers.set(LAYER.MAIN); visor.renderOrder = 4; ctx.scene.add(visor) } }
    else { const k = figure({ shirt: 0x6b2a38, trousers: 0x3c4a63, shoes: 0x2a2b2e, helmet: 0x17191c, bag: 0x1b1d21, skin: 0x8a5a3c, open: false }); g = k.geometry(); range = [0, k.cut, g.index!.count, g.index!.count] }
    const full = new BufferGeometry(); for (const n in g.attributes) full.setAttribute(n, g.attributes[n]); full.setIndex(g.index); full.boundingSphere = g.boundingSphere
    manMesh = body(g, skin, 'bike-rider'); manMesh.castShadow = false; manMesh.layers.set(LAYER.MAIN); manCast = body(full, skin, 'bike-rider-shadow'); manCast.layers.set(LAYER.SHADOW_NEAR); ctx.scene.add(manMesh, manCast); bat = batMesh(); chips = new Shards(ctx); ctx.scene.add(bat.mesh, bat.cast); audio.mover(1, 'none'); stood = Object.create(bike.out, Object.fromEntries(['speed', 'yawRate', 'vx', 'vz', 'gLong', 'steerWish', 'leanWish', 'deck'].map(k => [k, { value: k === 'deck' ? -1 : 0, writable: true }])))
    // a short click without dragging swings the bat; dragging looks round, as on the bike
    { const el = ctx.renderer.domElement; let t = 0, x = 0, y = 0; el.addEventListener('pointerdown', (e: PointerEvent) => { t = e.button === 0 && e.pointerType === 'mouse' && ctx.params.get('mouse') === 'drag' ? performance.now() : 0; x = e.clientX; y = e.clientY }); el.addEventListener('pointerup', (e: PointerEvent) => { if (t && performance.now() - t < 260 && Math.hypot(e.clientX - x, e.clientY - y) < 6) click = true; t = 0 }) }
    now = id; await change(id)
    bike.reset(world, p.x, p.z, p.heading * RAD, p.y + .3) // where main.ts put the player
    const pick = (s: string | null) => VIEWS.includes(s as ViewMode) ? s as ViewMode : null; setView(pick(ctx.params.get('cam')) ?? pick(ctx.params.get('view')) ?? pick(prefs.camera) ?? 'chase')
    onPrefs((q, what) => { if (what === 'camera') setView(pick(q.camera) ?? 'chase') }); ctx.bus.on('blast', blasted); ctx.bus.on('view', e => { const m = pick(e.mode); if (m) setView(m) }); ctx.bus.on('vehicle', e => { const i = (e as any).id as VehicleId; if (IDS.includes(i) && i !== now) void change(i) })
    if (p.mode !== 'free') arrive(); (window as any).__bike = { foot, off, told, bike, cam, man, log, look, world, pose, view: setView, vehicle: change, bumps: (l: number[][]) => { world.bumps = new Bumps(l) } }
  },
  fixed(dt, ctx) {
    if (ctx.player.mode === 'free') return; const I = bike.input, i = ctx.input
    I.throttle = i.throttle; I.brake = i.brake; I.steer = i.steer; I.analogue = i.analogue; I.agile = i.override ? 1 : prefs.steerSense; I.bite = i.override ? 1 : prefs.brakeSense; I.hop = i.hop && now === 'cycle'; I.brakeR = i.hop && now !== 'cycle' && !foot.on ? 1 : 0; I.sprint = i.enabled && (i.held('ShiftLeft') || i.held('ShiftRight')) ? 1 : 0; I.horn = i.enabled && (i.held('KeyH') || toot); toot = false
    // a finger that stays on the brake after the machine has stopped wants to go back; with keys the brake is pressed anew for that (physics.ts)
    if (i.touch && !i.override && I.brake > .5 && !foot.on && bike.out.mode === MODE.RIDE) { if (Math.abs(bike.out.speed) < .3) held += dt; if (held > .35) I.reverse = true } else { held = 0; I.reverse = false }
    if (foot.on) { afoot(dt); return } if (off.down) { if (doll.on) sprawl(dt); return } if (off.want) { I.throttle = I.sprint = 0; I.hop = false; I.brake = Math.abs(bike.out.speed) > .25 ? 1 : 0; if (i.throttle > .3) off.want = false } else if (off.t >= 0) { I.throttle = I.brake = I.steer = I.sprint = 0; I.hop = false }
    const O0 = bike.out; if (up.on) { I.throttle = I.brake = I.steer = I.sprint = 0; I.hop = false; if (i.throttle > .3 || i.brake > .3 || i.hop) { if (fell.free) up.rate = 1.9 } else fell.free = true } if (O0.mode === MODE.RIDE && holdBack(I, O0.x, O0.z, O0.vx, O0.vz, O0.heading) && ctx.time - edgeT > 20) { edgeT = ctx.time; ctx.bus.emit('toast', { text: 'The map ends here', sub: 'Hyderabad goes on. Turn round, or press R.' }) }
    if (MIYAPUR && game.first && O0.mode === MODE.RIDE && !up.on && off.t<0) {
      paceLesson(I,O0.x,O0.z,O0.heading,O0.speed)
      easeTurn(I,O0.x,O0.z,O0.heading,O0.yawRate)
    }
    world.wet = ctx.env.wet; world.windX = ctx.env.wind.x; world.windZ = ctx.env.wind.y; const O = bike.out; if (O.mode === MODE.RIDE) { sx = O.vx; sy = O.vy; sz = O.vz } bike.step(dt, world); world.moverAge = (world.moverAge ?? 0) + dt; if (O.eventCount) events()
    if (O.mode === MODE.CRASH) {
      // he lies until a key is pressed anew (not the one held in the fall), else about three seconds (owner, 25 December 2026: up a little faster); the wreck has to lie still first, but not for ever
      downT += dt; const key = i.throttle > .3 || i.brake > .3 || i.hop, calm = Math.hypot(O.vx, O.vz) < .5 && doll.still < .6; if (!key) fell.free = true; else if (fell.free) fell.up = true; const due = fell.up ? .9 : fell.lie; if (downT > due && (calm || downT > due + 1)) { downT = 0; rise(); events() }
    } else downT = 0
    if (doll.on) {
      doll.beside(O.x, O.z, O.heading, O.roll < 0 ? -1 : 1); let a = doll.clear(O.riderX, O.riderZ); const c = Math.cos(O.heading), s = Math.sin(O.heading), d = Math.abs(a) // not through a wall
      if (d > .01 && ctx.solids.ray(O.riderX, O.riderY + .3, O.riderZ, c * Math.sign(a), s * Math.sign(a), d + .4) < d + .39) a = 0; aside += (a - aside) * Math.min(1, dt * 12); doll.step(dt, O.riderX + c * aside, O.riderY, O.riderZ + s * aside, ctx.ground)
    } else aside = 0
  },
  update(dt, ctx) {
    const p = ctx.player, o = bike.out, i = ctx.input, M = machines[now]; if (!M) return
    if (p.mode === 'free') { if (!hidden) { hidden = true; parcels?.hide(); M.show(false); fx.hide(); lamp.set(0, 0, 0, 0, 0, 0, -1); manMesh.visible = manCast.visible = false; if (visor) visor.visible = false; audio.setEngine('none', 0, 0) } wx = NaN; return }
    if (hidden || wx !== p.x || wz !== p.z || wh !== p.heading) { hidden = false; M.show(true); bike.reset(world, p.x, p.z, p.heading * RAD, p.y + .3); arrive() } manMesh.visible = manCast.visible = true
    const free = o.mode === MODE.RIDE && !up.on && !doll.on && man.mount <= 0; told.on = foot.on; told.can = free && off.t < 0 && !foot.on; told.bat = foot.on && foot.want > 0
    const walking = foot.on || off.down /* R means the saddle there, not the road as well */
    if (i.enabled && foot.on) walkKeys(i); else if (i.enabled && off.down) { if (i.pressed('KeyR')) getOn(true) } else if (i.enabled && i.pressed('KeyF') && told.can) off.want = !off.want; if (off.want && free && Math.abs(o.speed) < .3 && Math.abs(pose.roll) < .3) getOff(); click = false
    if (i.enabled && !walking && off.t < 0) { if (i.pressed('KeyR')) if (o.mode === MODE.CRASH && !fell.up) fell.up = true /* first press: up, here; second: back to the road */; else { toRoad(o.x, o.z, o.heading, o.y); arrive(Math.hypot(o.x - pose.x, o.z - pose.z) > 12) } if (i.pressed('KeyH')) toot = true; if (i.pressed('KeyV')) setPref('camera', mode === 'ride' ? 'chase' : 'ride') /* comes back through onPrefs */; if (i.pressed('KeyB') && o.mode !== MODE.CRASH) { const id = IDS[(IDS.indexOf(now) + 1) % IDS.length]; setPref('vehicle', id); C.bus.emit('vehicle', { id }); C.bus.emit('toast', { text: NAME[id], sub: 'Press again for the next' }) } cam.look(i.lookX, i.lookY) } else if (i.enabled) { if (foot.on) { foot.cam = wrap(foot.cam + i.lookX); cam.look(0, i.lookY) } else cam.look(i.lookX, i.lookY) } i.lookX = i.lookY = 0; cam.back = i.enabled && i.held('KeyC')
    world.moverAge = 0; bike.pose(ctx.alpha, pose); if (off.down) { if (up.on) { up.step(dt, up as any, ctx.ground); if (up.t > 1.02) onFeet() } } else if (up.on) { const ready = up.step(dt, pose, ctx.ground); if (ready) mountUp(); else up.machine(pose) }
    if (foot.on || off.down || off.t >= 0) { const k = off.t >= 0 ? Math.min(1, off.t) : 1; if (off.t < 0) { pose.roll = off.lean; pose.steer = .32 * k } else pose.roll += ((off.side > 0 ? -STAND * .6 : STAND) - pose.roll) * k; quat(pose.heading, pose.pitch, pose.roll, pose) } if (foot.on) foot.walk(dt, { ground: C.ground } as any); write()
    told.far = Math.hypot(foot.x - pose.x, foot.z - pose.z); told.near = foot.on && told.far < GETON
    if (foot.on || off.down) ctx.movers.add(pose.x, pose.y, pose.z, pose.heading, .95, .32, 1.1, 0, 0, MOVER.VEHICLE, 180, 1)
    // pushing and going nowhere (a bank too steep, a wall, soft ground): say what helps
    if (!(MIYAPUR && game.first?.teach==='steer') && i.enabled && (i.throttle > .4 || i.brake > .4) && Math.abs(o.speed) < .5 && o.mode === MODE.RIDE && !up.on) { stuck += dt; if (stuck > 3.5) { stuck = -12; ctx.bus.emit('toast', { text: 'Stuck?', sub: 'R puts you back on the road.' }) } } else if (Math.abs(o.speed) > 1 || stuck > 0) stuck = 0
    // ---- machine and rider
    const v0 = Math.abs(o.speed); M.dt = dt; M.pose(look.dq, pose, o, 0); if (o.foot && v0 < 1) { const g = ctx.ground.at(pose.x + Math.cos(pose.heading) * o.foot * .33, pose.z + Math.sin(pose.heading) * o.foot * .33, pose.y + .3).y - pose.y; man.step = Math.abs(g) < .3 ? g : 0 } if (off.t >= 0) { off.t += dt / .85; man.mount = Math.min(1, off.t); man.from = off.side; man.pose(look.dq, pose, o, 0, 0); if (off.t >= 1) stepOff() } else if (!doll.on && !up.on && !foot.on && !off.down) man.pose(look.dq, pose, o, dt, 0); AT.set(pose.x, pose.y, pose.z); Q.set(pose.qx, pose.qy, pose.qz, pose.qw)
    for (const m of [M.mesh, M.haze, manMesh]) { m.matrix.compose(AT, Q, ONE); m.matrixWorldNeedsUpdate = true }
    parcels?.pose(ctx,game.goal,now,M.mesh.matrix)
if (doll.on) { AT.set(o.riderX, o.riderY, o.riderZ); doll.pose(man.rig, ctx.alpha, AT.x, AT.y, AT.z); man.rig.write(look.dq, PARTS * 2); manMesh.matrix.makeTranslation(AT.x, AT.y, AT.z); manMesh.matrixWorldNeedsUpdate = true }
    else if (up.on) { const r = M.model.rider, own = up.side > 0 ? r.gripR : r.gripL, off = up.side > 0 ? r.gripL : r.gripR; carry(look.dq, PART.steer, own, AT).applyMatrix4(M.mesh.matrix).toArray(holds, 0); AT.set(up.side * .06, r.seat[1] + .02, r.seat[2] + .16).applyMatrix4(M.mesh.matrix).toArray(holds, 3); carry(look.dq, PART.steer, off, AT).applyMatrix4(M.mesh.matrix).toArray(holds, 6); up.pose(man.rig, holds); man.rig.write(look.dq, PARTS * 2); Q.set(0, Math.sin(-up.yaw / 2), 0, Math.cos(up.yaw / 2)); manMesh.matrix.compose(AT.set(up.x, up.y, up.z), Q, ONE); manMesh.matrixWorldNeedsUpdate = true }
    if (foot.on) { foot.pose(man.rig, mode === 'ride' ? -.1 : 0, mode === 'ride'); man.rig.write(look.dq, PARTS * 2); Q.set(0, Math.sin(-foot.yaw / 2), 0, Math.cos(foot.yaw / 2)); manMesh.matrix.compose(AT.set(foot.x, foot.y, foot.z), Q, ONE); manMesh.matrixWorldNeedsUpdate = true; const P = man.rig.P, h = B.head * 3, E = man.eye, k = 1 - Math.exp(-dt * 14); E.x += (P[h] * .6 - E.x) * k; E.y += (P[h + 1] + man.eyeAt[0] - E.y) * k; E.z += (P[h + 2] - man.eyeAt[1] - E.z) * k }
    // the bat: in his hand, or slantwise on his back, wherever the back is
    { const b = foot.bat, g = man.rig; if (foot.on && b.held) bat.put(manMesh.matrix, b.x, b.y, b.z, b.dx, b.dy, b.dz); else { const c = B.chest, R = g.R, P = g.P, q = g.Q; Q.set(q[c * 4], q[c * 4 + 1], q[c * 4 + 2], q[c * 4 + 3]); AT.set(BACK[0] - R[c * 3], BACK[1] - R[c * 3 + 1], BACK[2] - R[c * 3 + 2]).applyQuaternion(Q); SH.set(BACK[3], BACK[4], BACK[5]).applyQuaternion(Q); bat.put(manMesh.matrix, AT.x + P[c * 3], AT.y + P[c * 3 + 1], AT.z + P[c * 3 + 2], SH.x, SH.y, SH.z) } }
    manCast.matrix.copy(manMesh.matrix); manCast.matrixWorldNeedsUpdate = true
    // ---- lamps, wheels, wind
    const night = ctx.env.night, dark = Math.max(night, ctx.env.cover * .7), L = look, v = Math.abs(o.speed), motor = now !== 'cycle', blur = Math.min(1, Math.max(0, (v - 3.5) / 5))
    // indicators: on by themselves when the bars are held over at town speed, for as long as the turn lasts. guess: riders here often leave them off
    const st = i.steer, hard = Math.abs(st) > .5 && v < 11 && motor; turnT = hard ? turnT + dt : 0; if (turnT > .3) { wink = Math.sign(st); winkT = 2.4 } else if ((winkT -= dt) <= 0) wink = 0
    const on = wink && (ctx.time * 1.4) % 1 < .55 ? 3.2 + 4 * dark : 0
    const out = foot.on || off.down; L.lamp.value.set(out ? 0 : motor ? 1.6 + 7 * dark : dark > .2 ? Math.min(5, v * 1.2) : 0, out ? 0 : (motor ? .12 + dark : 0) + (o.brake > .05 && motor ? 2.6 + 1.5 * dark : 0), wink === -1 ? on : 0, wink === 1 ? on : 0); L.air.value.set(o.airSpeed, (L.air.value.y + dt * (6 + o.airSpeed * 2.2)) % 6283, 0, .035 + .055 * dark)
    L.move.value.set(pose.crank * M.model.chain, blur, blur, .28); L.ahead.value.set(Math.sin(pose.heading), 0, -Math.cos(pose.heading))
    if (dt > 0) mirrors(M)
    chips.update(); fx.update(dt, pose, o, M.model.pivot[4][2] - M.model.pivot[3][2], M.model.rF, M.model.rR)
    // the head lamp turns with the bars; a bicycle's dynamo gives little, and nothing at rest
    if (dark > .06 && !out) { carry(look.dq, 1, M.model.head, AT); AT.applyMatrix4(M.mesh.matrix); const h = pose.heading + pose.steer * .8, e = pose.pitch - .035, on = (motor ? 1 : .32 * Math.min(1, v / 3)) * Math.min(1, (dark - .06) * 1.6) * (o.mode === MODE.CRASH ? .5 : 1); lamp.set(on, AT.x, AT.y, AT.z, Math.sin(h) * Math.cos(e), Math.sin(e), -Math.cos(h) * Math.cos(e)) } else lamp.set(0, 0, 0, 0, 0, 0, -1)
    // ---- camera
    cam.aspect = ctx.camera.aspect; cam.fight = foot.on && foot.guard > .5; if (foot.on) { walker.x = foot.x; walker.y = foot.y; walker.z = foot.z; walker.heading = foot.cam } if (up.on) { seen.riderX = up.x; seen.riderY = up.y + .24; seen.riderZ = up.z } const c = cam.update(dt, foot.on ? walker as any : pose, foot.on ? stood : up.on || off.down ? (off.down && !up.on ? (seen.riderX = o.riderX, seen.riderY = o.riderY, seen.riderZ = o.riderZ) : 0, seen) : o, world, man.eye), k = ctx.camera; if (shake > .01) { shake *= Math.exp(-dt * 11); const a = ctx.time * 61; c.x += Math.sin(a) * .018 * shake; c.y += Math.sin(a * 1.3) * .022 * shake; c.z += Math.cos(a * .9) * .018 * shake } k.position.set(c.x, c.y, c.z); k.quaternion.set(c.qx, c.qy, c.qz, c.qw); if (Math.abs(k.fov - c.fov) > .01) { k.fov = c.fov; k.updateProjectionMatrix() } k.updateMatrixWorld(); bat.show(manMesh.visible && !(c.inside && !(foot.on && foot.bat.held))); L.air.value.z = c.inside ? 1 : 0; if (c.inside) for (let s = 0; s < 2; s++) { const P = man.rig.P, e = (s ? B.fore + ARM : B.fore) * 3, u = (s ? B.uparm + ARM : B.uparm) * 3; AT.set(P[e], P[e + 1], P[e + 2]).applyMatrix4(manMesh.matrix).applyMatrix4(k.matrixWorldInverse); SH.set(P[u], P[u + 1], P[u + 2]).applyMatrix4(manMesh.matrix).applyMatrix4(k.matrixWorldInverse); const t = armsFrom(SH, AT, Math.tan(k.fov * RAD / 2)), A = L.arms.value, q = 1 - Math.exp(-dt * 5) /* down at once, before the opening shows; back up slowly */; if (s) A.y = t < A.y ? t : A.y + (t - A.y) * q; else A.x = t < A.x ? t : A.x + (t - A.x) * q } const [bare, lap, neck, end] = range, face = now === 'bullet' && bare > 0, a = face ? 0 : bare, z = motor && !face ? end : neck; manMesh.geometry.setDrawRange(c.inside ? bare : a, c.inside ? lap - bare : z - a); manCast.geometry.setDrawRange(a, z - a) // full-face on the motorbike, open on the scooter, none on a roadster, as in the street
    if (mode !== 'ride' && c.arm < 1.2) { const P = man.rig.P, h = B.head * 3; AT.set(P[h], P[h + 1] + .1, P[h + 2]).applyMatrix4(manMesh.matrix); if (Math.hypot(AT.x - c.x, AT.y - c.y, AT.z - c.z) < .3) manMesh.visible = false /* the lens would be inside his head */ } if (visor) { visor.visible = manMesh.visible && (range[0] ? now === 'bullet' : motor) && !c.inside; visor.matrix.copy(manMesh.matrix); visor.matrixWorldNeedsUpdate = true }
    // ---- sound
    if (foot.on || off.down) audio.setEngine('none', 0, 0); else if (motor) audio.setEngine(now as 'scooter' | 'bullet', o.rpm, o.throttle > .02 ? o.throttle : -Math.min(1, v / 12)); else audio.setEngine('cycle', 0, 0)
    audio.setBike(v, o.cadence, !o.pedalling && v > .5, o.brake, o.surfR, Math.max(o.skidF, o.skidR), hit); hit = 0
    if (log.on) log.rows.push([ctx.time, o.speed, pose.roll, pose.y, c.arm, c.x, c.y, c.z, pose.x, pose.z, c.heading, c.pitch, c.roll, c.fov, o.gVert, o.mode, pose.heading])
  },
  stats: () => ({ gear: bike?.out.gear ?? 0, rpm: Math.round(bike?.out.rpm ?? 0), rpmMax, kmh: Math.round(Math.abs(bike?.out.speed ?? 0) * 3.6), faults: bike?.faults ?? 0 }),
}
export default sys
