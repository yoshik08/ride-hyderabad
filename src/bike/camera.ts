// Where the picture is taken from: chase, close chase, the rider's own eyes, and a film crew. Pure numbers, no three.js, so node tests run it.
// Angles as in physics.ts: heading clockwise from north, pitch up positive, roll right positive. All smoothing uses exact solutions of
// critically damped springs, so 60 and 120 frames a second give the same path. Nothing here shakes by itself: what shakes is the machine.
import { quat, type BikeOut, type GroundLike, type MoversLike, type SolidsLike } from './physics.ts'
import type { VehicleId } from './params.ts'
export type ViewMode = 'chase' | 'close' | 'ride' | 'cine'
export const VIEWS: readonly ViewMode[] = ['chase', 'close', 'ride', 'cine']
export interface CamPose { x: number; y: number; z: number; heading: number; pitch: number; roll: number; /** angle of the bars */ steer?: number }
export interface CamWorld { ground: GroundLike; solids?: SolidsLike | null; movers?: MoversLike | null }
export class CamOut { x = 0; y = 0; z = 0; heading = 0; pitch = 0; roll = 0; qx = 0; qy = 0; qz = 0; qw = 1; fov = 60; /** arm length, m */ arm = 0; /** the head is in the way: hide it */ inside = false }
const PI2 = Math.PI * 2, clamp = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v, ease = (t: number) => t * t * (3 - 2 * t), smooth = (a: number, b: number, v: number) => ease(clamp((v - a) / (b - a), 0, 1))
const wrap = (a: number) => { a %= PI2; return a > Math.PI ? a - PI2 : a < -Math.PI ? a + PI2 : a }
/** Critically damped spring, exact while the target holds still. */
export class Spring {
  x = 0; v = 0
  to(target: number, w: number, dt: number) { const d = this.x - target, k = this.v + w * d, e = Math.exp(-w * dt); this.x = target + (d + k * dt) * e; this.v = (this.v - w * k * dt) * e; return this.x }
  /** The same for an angle: takes the short way. */
  turn(target: number, w: number, dt: number) { this.x = target + wrap(this.x - target); return this.to(target, w, dt) }
  set(x: number) { this.x = x; this.v = 0; return x }
}
/** arm length, height of the point looked at, height of the arm's far end over that, how far to the right of the bike, lens */
const ARM: Record<VehicleId, Record<'chase' | 'close', readonly [number, number, number, number, number]>> = {
  cycle: { chase: [3.9, 1.12, .92, 0, 56], close: [2.35, 1.34, .42, .36, 60] }, scooter: { chase: [4.1, 1.06, .95, 0, 56], close: [2.45, 1.28, .45, .38, 60] }, bullet: { chase: [4.4, 1.04, .98, 0, 56], close: [2.6, 1.26, .48, .42, 60] },
}
/** on foot: over the right shoulder */ const FOOT = [3.7, 1.12, .62, .62, 58] as const
/** fists up: nearer and further to the side, so that his back does not hide whoever he hits; the same tilt */ const FIGHT = [2.9, 1.12, .486, 1.02, 58] as const
/** film shots: seconds, back, right, up, lens; 0 lens = stands beside the road and zooms */
const SHOTS = [[6, -3.4, 2.1, .75, 44], [7, 0, 4.2, 1.5, 0], [6, 2.0, -1.15, .42, 54], [6, .2, -3.4, .95, 46], [7, 8.5, 1.5, 5.2, 42], [6, -5.2, -1.6, 1.2, 34]] as const
type View = { x: number; y: number; z: number; h: number; p: number; r: number; f: number }
const view = (): View => ({ x: 0, y: 0, z: 0, h: 0, p: 0, r: 0, f: 60 })

export class CameraRig {
  readonly out = new CamOut(); private m: ViewMode = 'chase'; /** wider for tall windows */ aspect = 1.7; /** settings 0..1 */ tilt = 1; back = false
  private yaw = new Spring(); private cy = new Spring(); private lead = new Spring(); private roll = new Spring(); private fast = new Spring(); private arm = new Spring(); private lift = new Spring(); private floor = new Spring(); private side = new Spring(); private room = new Spring()
  private ey = new Spring(); private ep = new Spring(); private er = new Spring(); private grade = new Spring(); private film = new Spring(); private nod = new Spring()
  /** what is left of the last picture after a change of view, fading */ private rest = [new Spring(), new Spring(), new Spring(), new Spring(), new Spring(), new Spring(), new Spring()]; private left = 0
  private a = view(); private lx = 0; private ly = 0; private idle = 9; private backB = 0; private fresh = true; private shot = 0; private shotT = 0; private spot = { x: 0, y: 0, z: 0, on: false }; private crashed = false; private cx = 0; private cz = 0
  get mode() { return this.m }
  set mode(m: ViewMode) { if (m === this.m) return; this.m = m; this.lx = this.ly = 0; this.carry = !this.fresh && m !== 'cine'; this.shotT = 0; this.spot.on = false } private carry = false
  look(dx: number, dy: number) { if (dx === 0 && dy === 0) return; const all = this.m !== 'ride' || this.foot; this.lx = all ? wrap(this.lx + dx) : clamp(this.lx + dx, -2.5, 2.5); this.ly = clamp(this.ly - dy, all ? -1.25 : -.9, all ? .95 : .7); this.idle = 0 }
  /** After a teleport: start again, no gliding across the map. */ snap() { this.fresh = true }
  /** Keep the picture and glide to the new place (short jumps). */ glide() { this.carry = true }
  /** In the saddle again: looks ahead, whatever the hand had turned; the picture swings there. */ ahead() { this.lx = this.ly = 0; this.carry = true }
  /** Off the bike the keys go by the picture. What the hand has turned (lying on the road, on the parked bike) becomes its heading and the picture stays as it is.
   * Returns that heading, `h` for the film crew, whose picture does not turn with the hand. */
  face(h: number) { if (this.m !== 'cine') this.yaw.set(h = wrap(this.yaw.x + this.lx)); this.lx = 0; return h }

  /** eye: the rider's eyes in the frame of the machine. */
  update(dt: number, p: CamPose, o: BikeOut, w: CamWorld, eye: { x: number; y: number; z: number }) {
    dt = clamp(dt, 0, .1); const O = this.out, a = this.a; if (dt === 0 && !this.fresh && !this.carry) return O
    const ox = O.x, oy = O.y, oz = O.z, oh = O.heading, op = O.pitch, or = O.roll, of = O.fov, fresh = this.fresh, v = Math.abs(o.speed), crash = o.riderOff
    if (fresh) { this.lx = this.ly = 0; this.yaw.set(p.heading); this.cy.set(p.y); this.lead.set(0); this.roll.set(0); this.fast.set(0); this.arm.set(this.want()[0]); this.lift.set(0); this.floor.set(0); this.side.set(this.want()[3]); this.room.set(1); this.ey.set(p.y); this.ep.set(p.pitch); this.er.set(p.roll); this.grade.set(p.pitch); this.film.set(p.heading); this.nod.set(0); this.left = 0; this.shotT = 0; this.spot.on = false; this.cx = p.x; this.cz = p.z }
    this.idle += dt; if (this.idle > 1.2 && v > 1.2) { const k = Math.exp(-dt * 2.6); this.lx *= k; this.ly *= k }
    this.backB = clamp(this.backB + (this.back ? dt : -dt) * 4.5, 0, 1); const glance = this.lx + ease(this.backB) * Math.PI
    // somewhere between bike and rider once they part
    const follow = crash ? 1 - Math.exp(-dt * 7) : 1, tx = crash ? (o.riderX * .6 + p.x * .4) : p.x, tz = crash ? (o.riderZ * .6 + p.z * .4) : p.z; this.cx += (tx - this.cx) * follow; this.cz += (tz - this.cz) * follow
    if (this.crashed && !crash) { this.cx = p.x; this.cz = p.z } this.crashed = crash
    const climb = v * Math.sin(this.grade.to(p.pitch, 3, dt)), mode = crash && this.m === 'ride' ? 'chase' : this.m; O.inside = mode === 'ride' && Math.abs(this.left) < .35
    if (mode === 'ride') this.inHead(a, dt, p, o, eye, glance, climb, v, w); else if (mode === 'cine' && !crash) this.crew(a, dt, p, o, w, v); else this.behind(a, dt, p, o, w, glance, climb, v, crash)
    // a change of view: the difference to the last picture dies away in half a second
    const R = this.rest; if (this.carry && !fresh) { this.carry = false; this.left = 1; const s = [ox - a.x, oy - a.y, oz - a.z, wrap(oh - a.h), op - a.p, or - a.r, of - a.f]; if (Math.hypot(s[0], s[1], s[2]) > 25) this.left = 0; for (let i = 0; i < 7; i++) R[i].set(this.left ? s[i] : 0) }
    if (this.left > 0) { for (let i = 0; i < 7; i++) R[i].to(0, 9, dt); this.left = Math.max(0, this.left - dt * 1.4) } const k = this.left > 0 ? 1 : 0
    O.x = a.x + R[0].x * k; O.y = a.y + R[1].x * k; O.z = a.z + R[2].x * k; O.heading = wrap(a.h + R[3].x * k); O.pitch = clamp(a.p + R[4].x * k, -1.4, 1.2); O.roll = a.r + R[5].x * k; let f = a.f + R[6].x * k
    // phones held upright: keep 52 degrees across
    if (this.aspect < 1) f = Math.max(f, 2 * Math.atan(Math.tan(26 * Math.PI / 180) / this.aspect) * 180 / Math.PI)
    O.fov = clamp(f, 18, 100); this.fresh = false; quat(O.heading, O.pitch, O.roll, O); return O
  }
  /** the player walks */ foot = false; /** with his fists up */ fight = false; private vehicle: VehicleId = 'cycle'; set machine(id: VehicleId) { this.vehicle = id }
  private want(): readonly number[] { return this.foot ? this.fight ? FIGHT : FOOT : ARM[this.vehicle][this.m === 'close' ? 'close' : 'chase'] }

  private behind(a: View, dt: number, p: CamPose, o: BikeOut, w: CamWorld, glance: number, climb: number, v: number, crash: boolean) {
    const [len, aim, rise, right, lens] = this.want(), W = this.foot ? 18 : 4.2 + 2.4 * smooth(2, 10, v); let to = p.heading
    if (!crash) { if (v > 2.5) { const course = Math.atan2(o.vx, -o.vz); to += clamp(wrap(course - p.heading), -.6, .6) * .5 } to += this.lead.to(clamp(o.yawRate * .3, -.38, .38), 5, dt); if (this.foot) this.yaw.set(to) /* on foot the mouse is the camera: not a frame of lag */; else this.yaw.turn(to, W, dt) }
    const h = this.yaw.x + glance, low = clamp(this.ly, -1.2, .95), ty = this.cy.to((crash ? Math.min(p.y, o.riderY) : p.y) + climb * 2 / 11, 11, dt) + aim, far = len * (1 + .010 * v) + (crash ? 1.2 : 0), tilt = clamp(Math.atan2(rise, len) - low * .9, this.foot ? -.45 : -.3, 1.3), cs = Math.cos(tilt), sn = Math.sin(tilt)
    const sh = Math.sin(h), ch = Math.cos(h), off0 = this.side.to(right * (crash ? 0 : 1), this.foot && this.fight ? 11 : 5, dt), fx = this.cx, fz = this.cz, dx = -sh, dz = ch, q = far * cs
    let off = off0
    // walls: three rays side by side; the middle answer counts, so a lamp post does not pull the camera in
    let free = q + 1.1; const S = w.solids
    if (S) { const cast = (i: number) => { const x = fx - dz * .24 * i, z = fz + dx * .24 * i, r = S.ray(x, ty, z, dx, dz, q + 1.1); if (r >= q + 1.1) return S.ray(x, ty + sn * far * .9, z, dx, dz, q + 1.1); return S.ray(x, ty + r * sn / cs, z, dx, dz, q + 1.1) }, r0 = cast(-1), r1 = cast(0), r2 = cast(1); free = Math.max(Math.min(r0, r1), Math.min(Math.max(r0, r1), r2)); if (this.foot) free = Math.min(free, r1) /* on foot one stands still: a trunk or a post must not stay in front of him */ }
    // cars are looked over, buses and lorries hold the camera on this side
    const M = w.movers; let up = 0; const px = fx + dx * this.arm.x * cs + ch * off, pz = fz + dz * this.arm.x * cs + sh * off, y0 = ty + sn * this.arm.x
    if (M) for (let i = 0, d = M.d, n = M.n * M.stride; i < n; i += M.stride) {
      const ex = px - d[i], ez = pz - d[i + 2], R = d[i + 4] + 1.6; if (d[i + 9] > .5 || ex * ex + ez * ez > (R + 3) * (R + 3) || Math.abs(d[i + 1] - p.y) > 3) continue
      const sa = Math.sin(d[i + 3]), ca = Math.cos(d[i + 3]), top = d[i + 1] + d[i + 6]
      if (d[i + 6] < 2.05) { const u = Math.max(0, Math.abs(ex * sa - ez * ca) - d[i + 4]), s = Math.max(0, Math.abs(ex * ca + ez * sa) - d[i + 5]), k = 1 - smooth(.25, 1.5, Math.hypot(u, s)); up = Math.max(up, (top + .32 - y0) * k) }
      else { const bx = fx - d[i], bz = fz - d[i + 2], r = slab(bx * sa - bz * ca, bx * ca + bz * sa, dx * sa - dz * ca, dx * ca + dz * sa, d[i + 4] + .1, d[i + 5] + .1); if (r < free) free = r }
    }
    // hard limit a hand from the wall; the spring aims to stop earlier, so it seldom meets it
    const goal = clamp((free - .55) / cs, .35, far), hard = Math.max(.25, (free - .16) / cs); let d = this.arm.to(goal, goal < this.arm.x ? 13 : 3.4, dt); if (d > hard) { d = hard; this.arm.x = hard; if (this.arm.v > 0) this.arm.v = 0 } if (d < .25) { d = this.arm.x = .25; if (this.arm.v < 0) this.arm.v = 0 }
    // a wall beside the camera takes the sideways offset away, softly while there is room for it
    if (S && Math.abs(off) > .02) { const g = Math.sign(off), r = S.ray(fx + dx * d * cs, ty + sn * d, fz + dz * d * cs, ch * g, sh * g, Math.abs(off) + .5), k = Math.abs(off); off = g * Math.max(0, Math.min(k * this.room.to(clamp((r - .3) / k, 0, 1), 9, dt), r - .16)) } else this.room.to(1, 4, dt)
    const near = 1 - smooth(.5, 1.7, d), l = Math.max(0, this.lift.to(Math.max(0, up), up > this.lift.x ? 9 : 3, dt)); a.x = fx + dx * d * cs + ch * off * (1 - near); a.z = fz + dz * d * cs + sh * off * (1 - near); a.y = ty + sn * d + l + near * Math.max(.75, 2.06 - aim) /* over his head */
    // earth, decks and water below; a rider on a bridge keeps the camera above the deck even beyond its rail
    const g = w.ground.at(a.x, a.z, Math.max(p.y + .9, a.y - .6)).y, gy = Math.max(g < p.y + 3.5 ? g : -1e9, p.y - (o.deck >= 0 ? 0 : 30)) + .42, need = this.floor.to(Math.max(0, gy + .1 - a.y), 10, dt); a.y = Math.max(a.y + need, gy)
    const D = Math.max(.5, d * cs); a.h = h - Math.atan2(off * (1 - near) * .45, 6); a.p = Math.atan2(ty - a.y + (this.m === 'close' ? .22 : .30), D + (this.m === 'close' ? 3 : .6) * (1 - near) + .3 * near) /* squeezed against a wall or a bus it stands over his head: then down at him */; a.r = this.roll.to(crash ? 0 : p.roll * .14 * this.tilt, 6, dt) * Math.cos(glance)
    a.f = lens + this.fast.to(13 * smooth(3, 30, v), 2, dt); this.out.arm = d
  }

  /** how far the eye sits behind the real one so that bars and dial are in the picture, how far it looks down, and the lens, degrees */ private static BACK: Record<VehicleId, readonly [number, number, number]> = { cycle: [.22, -.54, 76], scooter: [.26, -.36, 72], bullet: [.24, -.30, 72] }
  /** The roadster's grips are low and close. With the bars far round (walking pace only) one hand goes down and the other stretches until shoulder and sleeve
   * would stand in the picture: the eye moves forward, looks a little further down, and the lens opens (numbers from the arm's joints, not by eye). */ private static HEAD = [-.03, -.04, 74] as const; private static LOCK = [.14, -.64, 85] as const; private lock = new Spring()
  private inHead(a: View, dt: number, p: CamPose, o: BikeOut, eye: { x: number; y: number; z: number }, glance: number, climb: number, v: number, w: CamWorld) {
    // legs and back take the buzz out of the road; what is left of a kerb arrives softened
    const lag = this.ey.to(p.y + climb * 2 / 16, 16, dt) - p.y, up = p.y + .09 * Math.tanh(lag / .09), r = this.er.to(p.roll, 18, dt), g = this.ep.to(p.pitch, 12, dt), sr = Math.sin(r), cr = Math.cos(r), sp = Math.sin(g), cp = Math.cos(g), sh = Math.sin(p.heading), ch = Math.cos(p.heading)
    const B = this.foot ? CameraRig.HEAD : CameraRig.BACK[this.vehicle], T = CameraRig.LOCK, q = this.lock.to(this.vehicle === 'cycle' && !this.foot ? smooth(.08, .42, Math.abs(p.steer ?? 0)) : 0, 7, dt), bk = B[0] + (T[0] - B[0]) * q, dn = B[1] + (T[1] - B[1]) * q, ez = eye.z + bk * (1 - smooth(.08, .4, Math.abs(this.lx) * .5 - Math.min(0, this.ly))) /* whoever looks down or aside sees with the real eyes, not past the shoulder */; let x = eye.x * cr + eye.y * sr; const y1 = eye.y * cr - eye.x * sr, y = y1 * cp - ez * sp, z = y1 * sp + ez * cp
    if (w.solids && Math.abs(x) > .1) { const s = Math.sign(x), free = w.solids.ray(p.x, p.y + 1.45, p.z, ch * s, sh * s, Math.abs(x) + .35) - .24; if (Math.abs(x) > free) x = s * Math.max(0, free) }
    a.x = p.x + ch * x - sh * z; a.z = p.z + sh * x + ch * z; a.y = up + y
    a.h = p.heading + this.lead.to(clamp(o.yawRate * .28, -.34, .34), 5, dt) + glance; a.p = this.grade.x * .75 + dn + this.ly + this.nod.to(clamp(o.gLong, -.9, .5) * .028, 8, dt); a.r = this.roll.to(p.roll * .36 * this.tilt, 9, dt) * Math.cos(glance); a.f = B[2] + (T[2] - B[2]) * q + this.fast.to(8 * smooth(4, 30, v), 2, dt); this.yaw.set(p.heading); this.cy.set(p.y); this.out.arm = 0
  }

  /** Six shots that follow each other; one that a wall would spoil is skipped. */
  private crew(a: View, dt: number, p: CamPose, o: BikeOut, w: CamWorld, v: number) {
    const sm = this.film.turn(p.heading, 1.8, dt), ty = this.cy.to(p.y, 8, dt); this.shotT += dt; let tries = 0
    for (;;) {
      const s = SHOTS[this.shot], sh = Math.sin(sm), ch = Math.cos(sm); let x, y, z
      if (s[4] === 0) { // stands at the kerb ahead and lets the bike go by
        const T = this.spot; if (!T.on) { const ahead = 10 + v * 2.2, hx = Math.sin(p.heading), hz = -Math.cos(p.heading); T.x = p.x + hx * ahead - hz * s[2]; T.z = p.z + hz * ahead + hx * s[2]; const g = w.ground.at(T.x, T.z, p.y + 1); T.y = (Math.abs(g.y - p.y) < 2 ? g.y : p.y) + s[3]; T.on = true } x = T.x; y = T.y; z = T.z
      } else { x = p.x - sh * s[1] + ch * s[2]; z = p.z + ch * s[1] + sh * s[2]; y = ty + s[3]; const g = w.ground.at(x, z, p.y + 1.2).y; if (g < p.y + 3 && y < g + .4) y = g + .4 }
      const ex = x - p.x, ez = z - p.z, D = Math.hypot(ex, ez), far = this.shotT > s[0] || (s[4] === 0 && (D > 46 || (this.shotT > 1 && ex * o.vx + ez * o.vz < 0 && D > 20))), wall = D > .1 && w.solids ? w.solids.ray(p.x, p.y + 1.2, p.z, ex / D, ez / D, D + .4) < D + .35 : false
      if ((far || wall) && tries++ < SHOTS.length) { this.shot = (this.shot + 1) % SHOTS.length; this.shotT = 0; this.spot.on = false; continue }
      a.x = x; a.y = y; a.z = z; a.h = Math.atan2(-ex, ez); a.p = Math.atan2(ty + .95 - y, D); a.r = 0; a.f = s[4] || clamp(2 * Math.atan(1.9 / Math.max(3, D)) * 180 / Math.PI, 16, 52); this.out.arm = D; return
    }
  }
}
/** Distance along a ray (x, z; dx, dz) to a box of half sizes a, b round the origin; 1e9 if missed or if the ray starts inside. */
function slab(x: number, z: number, dx: number, dz: number, a: number, b: number) {
  const ix = 1 / (Math.abs(dx) < 1e-6 ? 1e-6 : dx), iz = 1 / (Math.abs(dz) < 1e-6 ? 1e-6 : dz), t0 = Math.min((-a - x) * ix, (a - x) * ix), t1 = Math.max((-a - x) * ix, (a - x) * ix), u0 = Math.min((-b - z) * iz, (b - z) * iz), u1 = Math.max((-b - z) * iz, (b - z) * iz), n = Math.max(t0, u0), f = Math.min(t1, u1); return n > 0 && n < f ? n : 1e9
}
