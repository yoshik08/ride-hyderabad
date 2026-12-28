// The player off the bike: walks, runs, steps up kerbs, is stopped by walls, cars and people, punches, and swings a baseball bat. The body is posed
// by the same skeleton as on the bike (rig.ts); feet stand still on the road while the body moves over them. Pure numbers, no three.js.
// guess: speeds, poses and times are what looks and feels right in a game, not a measured film.
import { B, SAVED, type Rig } from './rig.ts'
import { hand } from './getup.ts'
const clamp = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v, ease = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t) }, mix = (a: number, b: number, k: number) => a + (b - a) * k
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
export const JOG = 2.6, RUN = 6.4, /** m/s upward: over a low wall, onto a bonnet */ JUMP = 4.3, R = .28, /** highest kerb or step he walks up, m */ STEP = .45, /** the bat: length, m */ BAT = .84, /** from the middle of the body to where the barrel lands */ REACH = 1.75
/** seconds: a whole swing, the moment of the blow, from when on the next one may start; to take the bat out or put it away */
export const SWING = .62, BLOW = .25, NEXT = .46, DRAW = .45
/** the same for a punch, and how far a fist gets from the middle of the body, m; he may lunge LUNGE further */
export const PUNCH = .42, LAND = .13, AGAIN = .27, FIST = 1.02, LUNGE = .7
export interface FootWorld {
  ground: { at(x: number, z: number, y: number): { y: number; surface?: number }; lakeY?: number; waterAt?(x:number,z:number,surface?:number):number }
  solids: { query(x: number, z: number, r: number): { n: number; idx: Int32Array }; data: Float32Array }
  movers: { d: Float32Array | Float64Array; n: number; stride: number }
  bounds: { x0: number; x1: number; z0: number; z1: number }; /** nearest place at least m metres inside a city that is no rectangle */ within?(x: number, z: number, m: number): { x: number; z: number }
}
/** What the player wants: ahead (+) or back, to the right (+), as seen by the camera. */
export interface Wish { ahead: number; right: number; run: boolean; /** the body looks where the camera looks (first person) */ lock: boolean }
/** Bat: hands x y z, way the barrel points x y z, chest turned to the right, bent forward, share of the left hand. */
type Hold = readonly number[]
const REST: Hold = [.25, 1.13, -.20, .16, .80, .58, 0, 0, 0], RUNS: Hold = [.33, .86, -.02, .25, .10, -.96, 0, 0, 0], /** where it hangs on the back */ BACKED: Hold = [.15, 1.52, .13, -.42, -.90, .08, .12, .04, 0]
/** the three swings: from the right, over the head, from the left; time, then a hold each */
const S3: readonly (readonly (readonly [number, Hold])[])[] = [
  [[0, REST], [.13, [.27, 1.20, .02, .50, .58, .64, .75, .05, 1]], [.20, [.30, 1.09, -.30, .95, .10, -.28, .30, -.06, 1]], [BLOW, [.03, 1.02, -.52, -.05, -.10, -.99, -.12, -.16, 1]], [.32, [-.20, 1.04, -.44, -.90, .02, -.43, -.55, -.12, 1]], [.42, [-.30, 1.12, -.20, -.72, .32, .61, -.78, -.04, 1]], [SWING, REST]],
  [[0, REST], [.14, [.09, 1.60, -.06, .10, .42, .90, .10, .10, 1]], [.20, [.06, 1.64, -.32, .02, .88, -.47, .04, -.04, 1]], [BLOW, [.02, 1.12, -.52, 0, .02, -1, 0, -.26, 1]], [.33, [0, .78, -.42, -.05, -.62, -.78, -.02, -.46, 1]], [.44, [.05, .84, -.36, .05, -.40, -.91, 0, -.30, 1]], [SWING, REST]],
  [[0, REST], [.13, [-.27, 1.18, -.04, -.55, .52, .65, -.75, .04, 1]], [.20, [-.28, 1.07, -.32, -.95, .08, -.30, -.32, -.06, 1]], [BLOW, [.02, 1.00, -.52, .05, -.12, -.99, .10, -.16, 1]], [.32, [.24, 1.04, -.42, .90, .02, -.43, .52, -.12, 1]], [.42, [.32, 1.10, -.18, .74, .30, .60, .72, -.04, 1]], [SWING, REST]],
]
/** Fists: left hand x y z, right hand x y z, chest turned to the right, bent forward. */
const GUARD: Hold = [-.11, 1.40, -.34, .16, 1.36, -.25, .22, -.07]
/** straight left, straight right, left hook */
const P3: readonly (readonly (readonly [number, Hold])[])[] = [
  [[0, GUARD], [.05, [-.16, 1.37, -.22, .16, 1.38, -.24, -.12, -.05]], [LAND, [.01, 1.49, -.68, .15, 1.40, -.22, .52, -.13]], [.18, [.01, 1.48, -.66, .15, 1.40, -.22, .50, -.13]], [PUNCH, GUARD]],
  [[0, GUARD], [.05, [-.13, 1.42, -.32, .23, 1.31, -.08, .55, -.03]], [LAND, [-.15, 1.40, -.22, 0, 1.49, -.70, -.62, -.18]], [.19, [-.15, 1.40, -.22, -.01, 1.47, -.67, -.60, -.18]], [PUNCH, GUARD]],
  [[0, GUARD], [.06, [-.42, 1.34, -.12, .15, 1.40, -.24, -.62, -.04]], [LAND, [.02, 1.50, -.56, .15, 1.40, -.23, .66, -.12]], [.20, [.24, 1.47, -.40, .16, 1.39, -.22, .98, -.12]], [PUNCH, GUARD]],
]
/** height at the blow, one per swing of the bat, then one per punch, m */ export const HIGH = [1.0, 1.15, .92, 1.49, 1.49, 1.50]

export class OnFoot {
  on = false; x = 0; y = 0; z = 0; vx = 0; vz = 0; vy = 0; /** heading of the body and of the camera, radians, 0 north, clockwise */ yaw = 0; cam = 0; air = false; /** m/s over the ground */ speed = 0
  /** 0 on the back .. 1 in the hand; what it is on the way to */ out = 0; want = 0; /** which swing, -1 none; seconds into it */ swing = -1; t = 0; private next = 0; private queued = false; private struck = true; private hot = 0; /** the bat bites: the swing stands still for so long, s */ stick = 0
  /** hands up, 0..1; blows begun so far; how far to step into this punch, m */ guard = 0; count = 0; dash = 0; /** how much higher or lower than usual this punch goes, m */ aimY = 0; private fist = 0; private G = new Float64Array(8)
  /** where the last frame's body stood relative to somebody or something that pushed it, m/s: a car that drives into him */ shove = 0; sx = 0; sz = 0; /** number of a vehicle he may walk into: his own bike while he gets on */ skip = -1
  private amp = 0; private phase = 0; private pace = .5; private mx = 0; private mz = -1; private foot = [0, 0]; private lean = 0; private breath = 0; private lx = 0; private lz = 0; private turn = 0
  /** the pose he came with, in the frame of the body, and how much of it is left */ readonly from = new Float64Array(SAVED); left = 0
  /** the bat in the frame of the body: middle of the right hand, way of the barrel, how much of it is in the hand */ readonly bat = { x: 0, y: 0, z: 0, dx: 0, dy: 1, dz: 0, held: 0 }
  private H = new Float64Array(9); private K = new Float64Array(9); private o = [0, 0]
  start(x: number, y: number, z: number, yaw: number, cam = yaw) { this.on = true; this.x = this.lx = x; this.y = y; this.z = this.lz = z; this.yaw = yaw; this.cam = cam; this.vx = this.vz = this.vy = this.speed = this.amp = this.phase = this.shove = this.turn = 0; this.swing = -1; this.stick = this.guard = this.dash = 0; this.air = false; this.struck = true; this.queued = false; this.foot[0] = this.foot[1] = 0 }
  /** Bat out, or back where it was. */
  draw(on = this.want === 0) { if (this.swing >= 0) return; this.want = on ? 1 : 0 }
  /** With the bat in the hand it swings, with empty hands he punches. Pressed during a blow the next one follows. */
  hit() {
    if (!this.on) return; const fists = !this.want && this.out <= 0; if (!fists && !(this.want && this.out >= 1)) { this.queued = true; return } if (this.swing >= 0 && this.t < (this.swing > 2 ? AGAIN : NEXT)) { this.queued = this.t > (fists ? .05 : .12); return }
    if (fists) { this.swing = 3 + this.fist; this.fist = this.hot > 0 ? (this.fist + 1) % 3 : 1; if (this.hot <= 0) this.swing = 3 } else { this.swing = this.next; this.next = (this.next + 1) % 3 } this.t = 0; this.struck = false; this.queued = false; this.hot = 3; this.dash = 0; this.count++
  }
  /** The bat was used a moment ago or is on its way. */ get angry() { return this.hot > 0 }

  /** Off the ground, with the way he has. */
  jump() { if (!this.on || this.air || this.swing >= 0) return; this.air = true; this.vy = JUMP }

  /** One fixed step. True at the moment the bat lands. */
  step(dt: number, w: Wish, W: FootWorld, face = NaN): boolean {
    this.hot = Math.max(0, this.hot - dt); this.out = clamp(this.out + (this.want ? dt : -dt) / DRAW, 0, 1); if (this.queued && (this.want ? this.out >= 1 : this.out <= 0) && (this.swing < 0 || this.t >= (this.swing > 2 ? AGAIN : NEXT))) this.hit()
    const fist = this.swing > 2, land = fist ? LAND : BLOW, runs = this.speed > 3.2 ? 0 : 1; this.guard = clamp(this.guard + (fist || this.hot > 0 && !this.want && this.out <= 0 && runs ? dt / .10 : -dt / .35), 0, 1)
    let blow = false; if (this.swing >= 0) { const was = this.t; if (this.stick > 0) this.stick -= dt; else this.t += dt; if (!this.struck && was < land && this.t >= land) this.struck = blow = true; if (this.t >= (fist ? PUNCH : SWING)) this.swing = -1 }
    let a = w.ahead, r = w.right; const l = Math.hypot(a, r), busy = this.swing >= 0; if (l > 1) { a /= l; r /= l } const go = Math.min(1, l) * (busy ? 1.1 : w.run ? RUN : JOG) * (w.lock && w.ahead < 0 ? .6 : 1)
    const dir = this.cam + (l > .05 ? Math.atan2(r, a) : 0), tx = Math.sin(dir) * go * +(l > .05), tz = -Math.cos(dir) * go * +(l > .05)
    // shoes on the road: he gets going and stops within a step
    if (!this.air) { const k = (l > .05 ? 13 : 16) * dt, ex = tx - this.vx, ez = tz - this.vz, d = Math.hypot(ex, ez); if (d <= k) { this.vx = tx; this.vz = tz } else { this.vx += ex / d * k; this.vz += ez / d * k } } else if (l > .05) { const k = 5 * dt; this.vx += clamp(tx - this.vx, -k, k); this.vz += clamp(tz - this.vz, -k, k) } // a little say in the air
    const aim = face === face ? face : w.lock ? this.cam : l > .05 && !busy ? dir : this.yaw, D = wrap(aim - this.yaw) * (1 - Math.exp(-dt * (busy ? 18 : 11))), top = (busy ? 14 : 9) * dt; this.yaw = wrap(this.yaw + clamp(D, -top, top)); this.turn += (clamp(D / dt, -3, 3) - this.turn) * (1 - Math.exp(-dt * 8))
    const into = fist && this.t < LAND ? this.dash / LAND * dt : 0; this.shove = 0; let nx = this.x + this.vx * dt + Math.sin(aim) * into, nz = this.z + this.vz * dt - Math.cos(aim) * into; const o = this.o; o[0] = nx; o[1] = nz; this.free(W, o); { const q = W.within ? W.within(o[0], o[1], 3) : { x: clamp(o[0], W.bounds.x0 + 3, W.bounds.x1 - 3), z: clamp(o[1], W.bounds.z0 + 3, W.bounds.z1 - 3) }; nx = q.x; nz = q.z }
    // a step too high or water too deep stops him; a drop lets him fall
    const next = W.ground.at(nx, nz, this.y + STEP), g = next.y
    const lake = W.ground.waterAt?.(nx,nz,next.surface) ?? W.ground.lakeY, wet = lake !== undefined && g < lake - .7 && this.y > g
    if (g - this.y > STEP || wet) { nx = this.x; nz = this.z; this.vx *= .2; this.vz *= .2 }
    const floor = W.ground.at(nx, nz, this.y + STEP).y; if (this.air) { this.vy -= 9.81 * dt; this.y += this.vy * dt; if (this.y <= floor) { this.y = floor; this.air = false; this.vy = 0 } } else if (this.y - floor > .5) { this.air = true; this.vy = 0 } else this.y += (floor - this.y) * (1 - Math.exp(-dt * 20))
    const px = nx - this.x, pz = nz - this.z, v = Math.hypot(px, pz) / dt; this.x = nx; this.z = nz; this.speed += (v - this.speed) * (1 - Math.exp(-dt * 20)); return blow
  }
  /** Moves a point out of walls, posts, vehicles and people. */
  private free(W: FootWorld, o: number[]) {
    const S = W.solids, lo = this.y + STEP - .1, hi = this.y + 1.7
    for (let it = 0; it < 3; it++) {
      let moved = false; const q = S.query(o[0], o[1], R + .1), D = S.data
      for (let m = 0; m < q.n; m++) {
        const i = q.idx[m] * 10; if (D[i + 6] > hi || D[i + 7] < lo) continue; let cx = D[i + 1], cz = D[i + 2]; if (D[i] === 0) { const ex = D[i + 3] - cx, ez = D[i + 4] - cz, u = clamp(((o[0] - cx) * ex + (o[1] - cz) * ez) / (ex * ex + ez * ez || 1), 0, 1); cx += ex * u; cz += ez * u }
        let dx = o[0] - cx, dz = o[1] - cz; const d = Math.hypot(dx, dz), r = R + (D[i] === 0 ? 0 : D[i + 5]); if (d >= r) continue
        // never through to the other side: the side he came from counts
        const bx = this.x - cx, bz = this.z - cz; if (d < 1e-5 || D[i] === 0 && dx * bx + dz * bz < 0) { const b = Math.hypot(bx, bz) || 1; dx = bx / b; dz = bz / b; o[0] = cx + dx * r; o[1] = cz + dz * r } else { o[0] = cx + dx / d * r; o[1] = cz + dz / d * r } moved = true
      }
      if (!moved) break
    }
    const M = W.movers, d = M.d; for (let i = 0, k = 0; i < M.n; i++, k += M.stride) {
      const x = o[0] - d[k], z = o[1] - d[k + 2], L = d[k + 4], w = d[k + 5]; if (d[k + 9] === 0 && d[k + 11] === this.skip || x * x + z * z > (L + w + 1) ** 2 || d[k + 1] > hi || d[k + 1] + d[k + 6] < lo) continue
      if (d[k + 9] === 1) { const r = R + .16, e = Math.hypot(x, z); if (e < r && e > 1e-4) { const q = (r - e) * .5; o[0] += x / e * q; o[1] += z / e * q } continue }
      const s = Math.sin(d[k + 3]), c = Math.cos(d[k + 3]), al = x * s - z * c, la = x * c + z * s, ca = clamp(al, -L, L), cl = clamp(la, -w, w); let ea = al - ca, el = la - cl, e = Math.hypot(ea, el), out: number
      if (e >= R) continue; if (e < 1e-4) { const pa = L - Math.abs(al), pl = w - Math.abs(la); if (pa < pl) { ea = Math.sign(al) || 1; el = 0; out = pa + R } else { ea = 0; el = Math.sign(la) || 1; out = pl + R } e = 1 } else { ea /= e; el /= e; out = R - e }
      const ux = ea * s + el * c, uz = -ea * c + el * s, into = d[k + 7] * ux + d[k + 8] * uz - (this.vx * ux + this.vz * uz); if (Math.hypot(d[k + 7], d[k + 8]) > 1 && into > this.shove) { this.shove = into; this.sx = d[k + 7]; this.sz = d[k + 8] } o[0] += ux * out; o[1] += uz * out
    }
  }
  /** Once a frame: how the legs go, from the way the body really went. */
  walk(dt: number, W: FootWorld) {
    if (dt <= 0) return; const mx = this.x - this.lx, mz = this.z - this.lz, m = Math.hypot(mx, mz), v = m / dt, s = Math.sin(this.yaw), c = Math.cos(this.yaw); this.lx = this.x; this.lz = this.z; this.breath += dt; if (m > 2) return
    this.amp += (Math.min(1, v / .9) - this.amp) * (1 - Math.exp(-dt * 11)); if (m > 1e-5) { const k = 1 - Math.exp(-dt * 13); this.mx += ((mx * c + mz * s) / m - this.mx) * k; this.mz += ((-mx * s + mz * c) / m - this.mz) * k }
    this.pace += (clamp(.30 + .16 * v, .32, 1.02) - this.pace) * (1 - Math.exp(-dt * 10)); this.phase = (this.phase + m / (2 * this.pace)) % 1; this.lean += (clamp(v - 1.5, 0, 4) * .055 - this.lean) * (1 - Math.exp(-dt * 7)); this.left = Math.max(0, this.left - dt / .38)
    for (let q = 0; q < 2; q++) { const k = q ? 1 : -1, h = W.ground.at(this.x + c * .13 * k + s * .13, this.z + s * .13 * k - c * .13, this.y + .3).y - this.y; this.foot[q] += ((Math.abs(h) < .3 ? h : 0) - this.foot[q]) * (1 - Math.exp(-dt * 16)) }
  }
  /** Where hands and bat are now. */
  private hold(): Float64Array {
    const H = this.H, K = this.K, set = (T: Float64Array, h: Hold) => { for (let i = 0; i < 9; i++) T[i] = h[i] }, to = (h: Hold | Float64Array, k: number) => { for (let i = 0; i < 9; i++) H[i] = mix(H[i], h[i], k) }
    set(H, REST); to(RUNS, ease((this.speed - 1.2) / 2) * +(this.swing < 0)); if (this.out < 1) { const u = ease((this.out - .45) / .55); set(K, BACKED); for (let i = 0; i < 9; i++) H[i] = mix(K[i], H[i], u) }
    if (this.swing >= 0 && this.swing < 3) { const S = S3[this.swing]; let i = 1; while (i < S.length - 1 && S[i][0] < this.t) i++; const a = S[i - 1], b = S[i], k = clamp((this.t - a[0]) / (b[0] - a[0]), 0, 1), u = i === 1 || i >= S.length - 2 ? ease(k) : k; for (let j = 0; j < 9; j++) H[j] = mix(a[1][j], b[1][j], u) }
    const l = Math.hypot(H[3], H[4], H[5]) || 1; H[3] /= l; H[4] /= l; H[5] /= l; return H
  }
  /** how far a fist at depth z is on its way out, 0..1 */ private lift(z: number) { return clamp((-z - .35) / .3, 0, 1) }
  /** Where the fists are now. */
  private fists(): Float64Array {
    const G = this.G; for (let i = 0; i < 8; i++) G[i] = GUARD[i]; if (this.swing > 2) { const S = P3[this.swing - 3]; let i = 1; while (i < S.length - 1 && S[i][0] < this.t) i++; const a = S[i - 1], b = S[i], k = clamp((this.t - a[0]) / (b[0] - a[0]), 0, 1), u = i === 2 ? k * k * (2 - k) : ease(k); for (let j = 0; j < 8; j++) G[j] = mix(a[1][j], b[1][j], u) } else { const s = Math.sin(this.breath * 5.2) * .008; G[1] += s; G[4] -= s } return G
  }
  /** The body in its own frame: it stands at (x, y, z), turned by yaw, forward is -z. `look`: pitch of the head. */
  pose(g: Rig, look = 0, eyes = false) {
    const w = this.amp * +!this.air, S = this.pace, run = clamp((this.speed - 2.6) / 2, 0, 1), H = this.hold(), reach = this.out > 0 || this.want ? 1 : 0, up = ease(this.guard) * (1 - reach), F = this.fists(), sw = this.swing >= 0 && this.swing < 3 ? 1 : up, bob = Math.cos(this.phase * 4 * Math.PI), idle = Math.sin(this.breath * 1.6) * .004 * (1 - w)
    // through his own eyes the hands come up into the picture and the barrel points ahead
    if (eyes && reach) { const k = this.swing < 0 ? 1 : clamp(Math.max(1 - this.t / .1, (this.t - SWING + .12) / .12), 0, 1); H[0] += .10 * k; H[1] += mix(.24, .13, k); H[2] -= mix(.17, .27, k); H[3] = mix(H[3], -.10, k); H[4] = mix(H[4], .60, k); H[5] = mix(H[5], -.79, k) }
    // the hips sink with the length of the stride: the leg behind has to reach the road
    const hy = .915 - w * (.045 + .03 * run) - w * bob * mix(.012, .03, run) - sw * .05 + idle, roll = w * .03 * Math.sin(this.phase * 2 * Math.PI), tw = H[6] * reach + F[6] * up, bend = H[7] * reach + F[7] * up
    g.trunk(w * .015 * Math.sin(this.phase * 2 * Math.PI), hy, .01, -.02 - w * .03 - this.lean * .6, tw * .3 + w * .10 * Math.cos(this.phase * 2 * Math.PI), roll, -.04 - this.lean + bend, tw - w * .13 * Math.cos(this.phase * 2 * Math.PI) * (1 - sw), -roll); g.head(-.03 - this.lean * .3 + look, 0, 0)
    for (let q = 0; q < 2; q++) {
      const k = q ? 1 : -1, stay = mix(.6, .42, run), f = (this.phase + q * .5) % 1, down = f < stay, r = down ? mix(-stay, stay, f / stay) : mix(stay, -stay, ease((f - stay) / (1 - stay))), lift = down ? 0 : Math.sin((f - stay) / (1 - stay) * Math.PI), wide = .115 + sw * .07, fwd = sw * (this.swing === 2 || up > 0 ? k : -k) * .16
      let bx = mix(k * (wide + .015), k * wide - this.mx * r * S, w), by = .004 + this.foot[q] + w * lift * mix(.10, .26, run), bz = mix(-.135 + fwd, -.135 - this.mz * r * S, w), tilt = mix(0, down ? Math.min(0, .1 - r) * 1.1 : mix(-.6, .05, ease((f - stay) / .3)) - .15 * lift * run, w); if (this.air) { by = .10; tilt = -.4; bz = -.1 + k * .08; bx = k * .13 }
      g.leg(q, bx, by, bz, tilt, .10, .12)
    }
    // arms against the legs; elbows bend when he runs
    const swing = (k: number) => { const s = Math.cos(this.phase * 2 * Math.PI) * k * w, e = mix(0, 1, run); return [k * mix(.24, .23, e), mix(.90, 1.10, e) + Math.abs(s) * mix(.02, .10, e), -.05 - s * mix(.20, .26, e) - e * .16] as const }
    const L = swing(-1), Q = swing(1), two = reach ? ease(H[8] * 1.6) : 0, b = this.bat
    if (reach) { const u = this.want || this.out > .45 ? 1 : ease(this.out / .45), near = this.out < .45 ? ease(this.out / .45) : 1, gx = mix(Q[0], H[0], near * u), gy = mix(Q[1], H[1], near * u), gz = mix(Q[2], H[2], near * u); if (near > .35) g.arm(1, gx, gy, gz, -H[3], -H[4], -H[5], 0); else hand(g, 1, gx, gy, gz); b.x = gx; b.y = gy; b.z = gz; b.dx = H[3]; b.dy = H[4]; b.dz = H[5]; b.held = this.out >= .45 ? 1 : 0 } else { const o = this.lift(F[5]), e = eyes ? 1 - o : 0; hand(g, 1, mix(Q[0], F[3] + e * .09, up), mix(Q[1], F[4] - e * .10 + o * this.aimY, up), mix(Q[2], F[5] - e * .17, up), .35, mix(-.4, -1, up), mix(.85, .25, up), up); b.held = 0 }
    if (two > .5) g.arm(0, H[0] - H[3] * .105, H[1] - H[4] * .105, H[2] - H[5] * .105, -H[3], -H[4], -H[5], 0); else if (up > 0) { const o = this.lift(F[2]), e = eyes ? 1 - o : 0, k = this.swing === 5 ? up : 0; hand(g, 0, mix(L[0], F[0] - e * .09, up), mix(L[1], F[1] - e * .10 + o * this.aimY, up), mix(L[2], F[2] - e * .12, up), mix(.35, 1, k), mix(-.4, mix(-1, -.1, k), up), mix(.85, .25, up), up) } else hand(g, 0, mix(L[0], H[0] - .06, two), mix(L[1], H[1], two), mix(L[2], H[2], two))
    if (this.left > 0) g.blend(this.from, ease(this.left)); void B
  }
}
