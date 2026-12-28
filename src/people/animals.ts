// Street dogs, a cow or two, and birds. Pure data like sim.ts: animals.ts decides, index.ts draws.
import { PLACE } from './day.ts'
import { beyond, isRoad, walkable, type Pt, type Strip } from './net.ts'
import type { Crowd, Rider } from './sim.ts'
import { hypot2 } from '../core/hypot.ts'
export const MAXA = 96
export const BEAST = { NONE: 0, DOG: 1, COW: 2, PIGEON: 3, CROW: 4, MYNA: 5, KITE: 6, EGRET: 7 } as const
export const BEASTS = 8
export const AC = { STAND: 0, WALK: 1, RUN: 2, SLEEP: 3, SIT: 4, BARK: 5, FEED: 6, FLY: 7, GLIDE: 8, LOOK: 9, /** lying, head up */ WAKE: 10 } as const
export const ACS = 11
export const DO = { STAND: 0, WALK: 1, CHASE: 2, SLEEP: 3, SIT: 4, FEED: 5, FLY: 6, CIRCLE: 7, LAND: 8, BARK: 9 } as const
/** body: half length, half width, height, mass, walk m/s, run m/s */
export const BODY = [[0, 0, 0, 0, 0, 0], [0.42, 0.13, 0.62, 17, 1.0, 4.6], [1.05, 0.32, 1.45, 330, 0.75, 1.6], [0.14, 0.06, 0.2, 0.3, 0.32, 9], [0.2, 0.07, 0.28, 0.5, 0.4, 9], [0.11, 0.05, 0.17, 0.12, 0.45, 9.5], [0.28, 0.5, 0.3, 0.8, 0, 9], [0.25, 0.1, 0.62, 0.45, 0.35, 8]]
const TAU = Math.PI * 2, wrap = (a: number) => a - TAU * Math.round(a / TAU)
export class Animals {
  kind = new Uint8Array(MAXA); x = new Float32Array(MAXA); y = new Float32Array(MAXA); z = new Float32Array(MAXA); h = new Float32Array(MAXA); v = new Float32Array(MAXA); vy = new Float32Array(MAXA); tx = new Float32Array(MAXA); ty = new Float32Array(MAXA); tz = new Float32Array(MAXA)
  todo = new Uint8Array(MAXA); t = new Float32Array(MAXA); flock = new Int16Array(MAXA); nerve = new Float32Array(MAXA); calm = new Float32Array(MAXA); seed = new Uint32Array(MAXA); serial = new Uint32Array(MAXA); fade = new Float32Array(MAXA); fadeTo = new Uint8Array(MAXA); pitch = new Float32Array(MAXA); roll = new Float32Array(MAXA); size = new Float32Array(MAXA); yaw = new Float32Array(MAXA); lookFor = new Float32Array(MAXA); delay = new Float32Array(MAXA)
  ca = new Uint8Array(MAXA); cb = new Uint8Array(MAXA); pa = new Float32Array(MAXA); pb = new Float32Array(MAXA); mix = new Float32Array(MAXA).fill(1)
  /** seconds and ground speed at size 1, per beast and clip */ dur = new Float32Array(BEASTS * ACS).fill(1); pace = new Float32Array(BEASTS * ACS)
  /** barks and wing bursts since the last frame: kind, x, y, z */ noise = new Float32Array(32); nNoise = 0; n = 0; private c: Crowd; private time = 0; private p: Pt = { x: 0, z: 0, tx: 0, tz: 0, y: 0, kind: 0, half: 0 }; private flocks = 0; private next = 0; shore: readonly (readonly [number, number])[] = []; private lx = 1e9; private lz = 0; private push = new Float32Array(2); quota: number
  constructor(c: Crowd, quota = 1) { this.c = c; this.quota = quota; for (let b = 1; b < BEASTS; b++) { const o = b * ACS; this.pace[o + AC.WALK] = BODY[b][4] || 0.5; this.pace[o + AC.RUN] = BODY[b][5]; this.dur[o + AC.WALK] = b === 2 ? 1.5 : b === 1 ? 0.75 : 0.4; this.dur[o + AC.RUN] = 0.42; this.dur[o + AC.FLY] = b === 7 ? 0.42 : b === 6 ? 0.5 : 0.16; this.dur[o + AC.GLIDE] = 2; this.dur[o + AC.STAND] = this.dur[o + AC.SLEEP] = this.dur[o + AC.WAKE] = this.dur[o + AC.SIT] = 3; this.dur[o + AC.FEED] = 1.6 } }
  private r() { return this.c.rnd() } private be(a: number, b: number) { return a + (b - a) * this.r() }
  private cry(kind: number, i: number) { if (this.nNoise < 8) { const o = this.nNoise++ * 4; this.noise[o] = kind; this.noise[o + 1] = this.x[i]; this.noise[o + 2] = this.y[i]; this.noise[o + 3] = this.z[i] } }
  private ground(x: number, z: number, y: number) { return this.c.w.height(x, z, y) }
  clear() { this.kind.fill(0); this.n = 0 }
  update(dt: number, R: Rider, hour: number, rain: number) {
    this.time += dt; if (hypot2(R.x - this.lx, R.z - this.lz) > 60) { this.clear(); this.next = 0; for (let k = 0; k < 160; k++) this.stock(R, hour, rain, true) } this.lx = R.x; this.lz = R.z; if (dt <= 0) return
    if (this.time > this.next) { this.next = this.time + 0.25; this.stock(R, hour, rain, false) }
    const day = hour > 6 && hour < 18.6; this.n = 0
    for (let i = 0; i < MAXA; i++) {
      const b = this.kind[i]; if (!b) continue; this.n++; const dx = this.x[i] - R.x, dz = this.z[i] - R.z, d = hypot2(dx, dz); this.t[i] -= dt; this.calm[i] -= dt
      if (b <= BEAST.COW) { const out = beyond(this.x[i], this.z[i]); if (out > 0) { if (this.todo[i] !== DO.CHASE) { if (this.todo[i] !== DO.WALK || beyond(this.tx[i], this.tz[i]) < out + 2) this.outside(i); this.t[i] = 9 } if (out > 60 || d > 88 || d > 22 && dx * R.fx + dz * R.fz < -d * 0.2) this.fadeTo[i] = 0 } }
      if (b === BEAST.DOG) this.dog(i, dt, d, dx, dz, R, day, hour); else if (b === BEAST.COW) this.cow(i, dt, d); else this.bird(i, b, dt, d, R)
      if (this.lookFor[i] > 0) { this.lookFor[i] -= dt; const lying = b === BEAST.DOG && this.todo[i] === DO.SLEEP, m = lying ? (this.ca[i] === AC.WAKE && this.mix[i] > 0.9 ? 0.7 : 0) : 1.1, a = Math.max(-m, Math.min(m, wrap(Math.atan2(-dx, dz) - this.h[i]))); this.yaw[i] += (a - this.yaw[i]) * Math.min(1, dt * 5) } else this.yaw[i] *= Math.exp(-dt * 3)
      if (this.fade[i] !== this.fadeTo[i]) this.fade[i] = this.fadeTo[i] ? Math.min(1, this.fade[i] + dt * 1.5) : Math.max(0, this.fade[i] - dt * 2); if (!this.fadeTo[i] && !this.fade[i]) { this.kind[i] = 0; continue }
      const high = b === BEAST.KITE ? 330 : this.c.R + 30; if (d > high) { this.kind[i] = 0; continue }
      const o = b * ACS, a = this.ca[i], e = this.cb[i]; this.pa[i] = this.step(this.pa[i], o + a, this.v[i], this.size[i], dt); if (this.mix[i] < 1) { this.pb[i] = this.step(this.pb[i], o + e, this.v[i], this.size[i], dt); this.mix[i] = Math.min(1, this.mix[i] + dt / 0.22) }
    }
  }
  private step(p: number, k: number, v: number, s: number, dt: number) { const gait = k % ACS === AC.WALK || k % ACS === AC.RUN; p += dt / this.dur[k] * (gait ? v / (this.pace[k] * s) : 1); return p - Math.floor(p) }
  private play(i: number, c: number) { if (this.ca[i] === c || this.mix[i] < 1) return; this.cb[i] = this.ca[i]; this.pb[i] = this.pa[i]; this.ca[i] = c; this.pa[i] = (this.seed[i] % 89) / 89; this.mix[i] = 0 }
  /** Straight out over the nearest border, on and on: only the rider is held back there. */
  private outside(i: number) { const x = this.x[i], z = this.z[i], o = beyond(x, z) + 1e-3; this.todo[i] = DO.WALK; this.tx[i] = x; this.tz[i] = z; if (beyond(x + 1, z) > o) this.tx[i] = x + 90; else if (beyond(x - 1, z) > o) this.tx[i] = x - 90; else this.tz[i] = z + (beyond(x, z + 1) > o ? 90 : -90) }
  private walkTo(i: number, dt: number, want: number, turn: number) { // towards tx, tz; returns distance left
    const dx = this.tx[i] - this.x[i], dz = this.tz[i] - this.z[i], L = hypot2(dx, dz), a = wrap(Math.atan2(dx, -dz) - this.h[i]); this.h[i] = wrap(this.h[i] + Math.max(-turn * dt, Math.min(turn * dt, a))); const v = L < 0.3 ? 0 : want * (Math.abs(a) > 1.2 ? 0.35 : 1); this.v[i] += (v - this.v[i]) * Math.min(1, dt * 4); this.x[i] += Math.sin(this.h[i]) * this.v[i] * dt; this.z[i] -= Math.cos(this.h[i]) * this.v[i] * dt
    if ((this.c.frame + i) % 3 === 0 && beyond(this.x[i], this.z[i]) < -1 && this.c.w.push(this.x[i], this.y[i], this.z[i], BODY[this.kind[i]][1] + 0.12, this.push)) { this.x[i] += this.push[0]; this.z[i] += this.push[1]; if (this.r() < 0.05) this.t[i] = 0 } return L
  }
  private stand(i: number, dt: number) { if (beyond(this.x[i], this.z[i]) > 0) { this.pitch[i] *= Math.exp(-dt * 4); return } const g = this.ground(this.x[i], this.z[i], this.y[i]); this.y[i] += (g - this.y[i]) * Math.min(1, dt * 12); if ((this.c.frame + i) % 6 === 0) { const l = BODY[this.kind[i]][0], sx = Math.sin(this.h[i]) * l, sz = -Math.cos(this.h[i]) * l, a = this.ground(this.x[i] + sx, this.z[i] + sz, this.y[i]), b = this.ground(this.x[i] - sx, this.z[i] - sz, this.y[i]); this.pitch[i] += (Math.max(-0.35, Math.min(0.35, Math.atan2(a - b, 2 * l))) - this.pitch[i]) * 0.3 } }
  /** A spot to walk to near by that is not in the traffic. */
  private wander(i: number, r: number) { if (r > 10 && beyond(this.x[i], this.z[i]) > -r && this.r() < 0.4) { this.outside(i); return true } for (let k = 0; k < 6; k++) { const a = this.r() * TAU, q = r * (0.4 + 0.6 * this.r()), x = this.x[i] + Math.sin(a) * q, z = this.z[i] - Math.cos(a) * q; if (walkable(this.c.w.surf(x, z)) && walkable(this.c.w.surf((x + this.x[i]) / 2, (z + this.z[i]) / 2))) { this.tx[i] = x; this.tz[i] = z; return true } } return false }

  private dog(i: number, dt: number, d: number, dx: number, dz: number, R: Rider, day: boolean, hour: number) {
    const s = this.todo[i], sp = R.speed, hot = hour > 10 && hour < 17
    if (!R.free && d < 11 && sp > 2.6 && sp < 14 && this.calm[i] <= 0 && s !== DO.CHASE && (s !== DO.SLEEP || !day) && this.nerve[i] > (day ? 0.62 : 0.3)) { this.todo[i] = DO.CHASE; this.t[i] = this.be(2.2, 4.8); this.calm[i] = 30; this.cry(1, i) }
    else if (!R.free && d < 2.2 && sp > 1 && s !== DO.CHASE && this.calm[i] < 24) { this.todo[i] = DO.WALK; const L = d || 1; this.tx[i] = this.x[i] + dx / L * 4; this.tz[i] = this.z[i] + dz / L * 4; this.t[i] = 1.6; this.calm[i] = Math.max(this.calm[i], 3); this.nerve[i] = Math.min(this.nerve[i], 0.9) }
    if (s === DO.CHASE) { // runs beside the back wheel, barking, and gives up after a few metres
      const v = hypot2(R.vx, R.vz) || 1, side = Math.sign(dx * -R.vz + dz * R.vx) || 1; this.tx[i] = R.x - R.vx / v * 1.2 + -R.vz / v * side * 1.5; this.tz[i] = R.z - R.vz / v * 1.2 + R.vx / v * side * 1.5; this.walkTo(i, dt, Math.min(BODY[1][5] * 1.05, sp + 1.5), 6); if (this.r() < dt * 1.9) this.cry(1, i)
      if (this.t[i] <= 0 || d > 16 || sp < 0.6) { this.todo[i] = DO.BARK; this.t[i] = this.be(1.2, 3) } this.lookFor[i] = 0.4
    } else if (s === DO.WALK) { const L = this.walkTo(i, dt, this.calm[i] > 1 && this.nerve[i] < 0.9 && d < 4 ? 2.6 : BODY[1][4] * (0.8 + 0.5 * this.nerve[i]), 3); if (L < 0.4 || this.t[i] <= 0) { this.todo[i] = DO.STAND; this.t[i] = this.be(1, 6) } }
    else { this.v[i] *= Math.exp(-dt * 7); if (s === DO.BARK) { this.lookFor[i] = 0.3; if (this.r() < dt * 1.4) this.cry(1, i); const a = wrap(Math.atan2(-dx, dz) - this.h[i]); if (Math.abs(a) > 0.5) this.h[i] = wrap(this.h[i] + Math.sign(a) * dt * 2.4) }
      if (this.t[i] <= 0) { const r = this.r(), lazy = hot ? 0.72 : day ? 0.45 : hour < 5 ? 0.35 : 0.25; if (s === DO.SLEEP && r < 0.7) this.t[i] = this.be(20, 80); else if (r < lazy && s !== DO.WALK) { this.todo[i] = s === DO.SIT ? DO.SLEEP : DO.SIT; this.t[i] = this.be(12, 70) } else if (this.wander(i, 14)) { this.todo[i] = DO.WALK; this.t[i] = 18 } else { this.todo[i] = DO.STAND; this.t[i] = this.be(2, 6) } } }
    this.stand(i, dt); const q = this.todo[i]; this.play(i, this.v[i] > 1.9 ? AC.RUN : this.v[i] > 0.12 ? AC.WALK : q === DO.SLEEP ? (this.lookFor[i] > 0 || Math.abs(this.yaw[i]) > 0.06 ? AC.WAKE : AC.SLEEP) : q === DO.SIT ? AC.SIT : q === DO.BARK ? AC.BARK : AC.STAND)
  }
  private cow(i: number, dt: number, d: number) {
    if (this.todo[i] === DO.WALK) { if (this.walkTo(i, dt, BODY[2][4], 0.7) < 0.6 || this.t[i] <= 0) { this.todo[i] = DO.STAND; this.t[i] = this.be(8, 40) } } else { this.v[i] *= Math.exp(-dt * 4); if (this.t[i] <= 0) { const r = this.r(); if (r < 0.4 && this.wander(i, 12)) { this.todo[i] = DO.WALK; this.t[i] = 30 } else { this.todo[i] = r < 0.75 ? DO.FEED : DO.STAND; this.t[i] = this.be(10, 45) } } }
    if (d < 7 && this.r() < dt * 0.3) this.lookFor[i] = 3; this.stand(i, dt); this.play(i, this.v[i] > 0.1 ? AC.WALK : this.todo[i] === DO.FEED ? AC.FEED : this.todo[i] === DO.SLEEP ? AC.SLEEP : AC.STAND)
  }
  private bird(i: number, b: number, dt: number, d: number, R: Rider) {
    const s = this.todo[i]
    if (s === DO.CIRCLE) { // kites ride the warm air in wide, slow circles
      const w = 0.14 + 0.08 * this.nerve[i]; this.t[i] = 1; this.pa[i] += 0; const r = 22 + 30 * this.nerve[i], a = this.time * w * (this.seed[i] & 1 ? 1 : -1) + this.seed[i] % 7, dir = this.seed[i] & 1 ? 1 : -1; this.tx[i] += 1.2 * dt; this.x[i] = this.tx[i] + Math.cos(a) * r; this.z[i] = this.tz[i] + Math.sin(a) * r; this.y[i] = this.ty[i] + 5 * Math.sin(this.time * 0.09 + this.seed[i] % 5); this.h[i] = Math.atan2(-Math.sin(a) * dir, -Math.cos(a) * dir); this.v[i] = r * w; this.roll[i] = 0.42 * dir; this.play(i, (this.time * 0.12 + this.nerve[i] * 5) % 1 < 0.13 ? AC.FLY : AC.GLIDE); return
    }
    if (s === DO.FLY || s === DO.LAND) {
      if (this.delay[i] > 0) { this.delay[i] -= dt; return } const dx = this.tx[i] - this.x[i], dz = this.tz[i] - this.z[i], L = hypot2(dx, dz), top = BODY[b][5], a = wrap(Math.atan2(dx, -dz) - this.h[i]), turn = 2.4 * dt; this.h[i] = wrap(this.h[i] + Math.max(-turn, Math.min(turn, a))); this.roll[i] += (Math.max(-0.9, Math.min(0.9, a * 0.9)) - this.roll[i]) * Math.min(1, dt * 5)
      const near = L < 9 && s === DO.LAND, want = near ? Math.max(1.5, L * 0.9) : top; this.v[i] += (want - this.v[i]) * Math.min(1, dt * 2.6); this.x[i] += Math.sin(this.h[i]) * this.v[i] * dt; this.z[i] -= Math.cos(this.h[i]) * this.v[i] * dt
      const g = this.ground(this.x[i], this.z[i], this.y[i] + 2), cruise = s === DO.LAND ? g + Math.min(this.ty[i], L * 0.4) : g + this.ty[i], vy = Math.max(-3.2, Math.min(4.2, (cruise - this.y[i]) * 1.6)); this.vy[i] += (vy - this.vy[i]) * Math.min(1, dt * 4); this.y[i] = Math.max(g, this.y[i] + this.vy[i] * dt); this.pitch[i] = Math.max(-0.5, Math.min(0.7, this.vy[i] * 0.14 + (near ? 0.35 : 0)))
      this.play(i, this.vy[i] < -0.9 && !near || this.vy[i] < 0.4 && (this.time * 1.3 + this.nerve[i] * 9) % 1 < 0.3 && L > 12 ? AC.GLIDE : AC.FLY)
      if (s === DO.FLY && this.t[i] <= 0) { if (this.r() < 0.55 && this.spot(i, 40)) this.todo[i] = DO.LAND; else { const q = this.r() * TAU; this.tx[i] = this.x[i] + Math.sin(q) * 60; this.tz[i] = this.z[i] - Math.cos(q) * 60; this.t[i] = this.be(3, 7); if (d > 80) this.fadeTo[i] = 0 } }
      if (s === DO.LAND && L < 0.7 && this.y[i] - g < 0.25) { this.todo[i] = DO.STAND; this.t[i] = this.be(0.5, 2); this.v[i] = 0; this.y[i] = g; this.pitch[i] = this.roll[i] = 0 } return
    }
    // on the ground: peck, hop, look; up and away when something comes
    const quick = R.speed > 1.2 || R.free, reach = b === BEAST.EGRET ? 13 : 3.4 + R.speed * 0.55 + this.nerve[i] * 1.5
    if (d < reach && quick) { this.burst(i, R); return }
    if (this.t[i] <= 0) { const r = this.r(); if (r < 0.55) { this.todo[i] = DO.FEED; this.t[i] = this.be(1, 4) } else if (r < 0.85 && this.wander(i, b === BEAST.EGRET ? 3 : 2)) { this.todo[i] = DO.WALK; this.t[i] = this.be(0.6, 2.5) } else { this.todo[i] = DO.STAND; this.t[i] = this.be(0.5, 3) } }
    if (this.todo[i] === DO.WALK) { if (this.walkTo(i, dt, BODY[b][4], 6) < 0.3) this.t[i] = 0 } else this.v[i] = 0; if (d < 60) { const g = this.ground(this.x[i], this.z[i], this.y[i]); this.y[i] += (g - this.y[i]) * Math.min(1, dt * 14) } this.play(i, this.todo[i] === DO.WALK ? AC.WALK : this.todo[i] === DO.FEED ? AC.FEED : AC.STAND)
  }
  private spot(i: number, r: number) { const x = this.x[i], z = this.z[i]; for (let k = 0; k < 8; k++) { const a = this.r() * TAU, q = r * (0.5 + this.r()), px = x + Math.sin(a) * q, pz = z - Math.cos(a) * q; if (walkable(this.c.w.surf(px, pz)) && !this.c.w.push(px, this.y[i], pz, 0.4, this.push)) { this.tx[i] = px; this.tz[i] = pz; return true } } return false }
  /** The whole flock goes up, one after another within a third of a second, away from the rider. */
  burst(i: number, R: Rider) {
    const f = this.flock[i], a0 = Math.atan2(this.x[i] - R.x, -(this.z[i] - R.z)) + this.be(-0.7, 0.7), far = this.be(26, 60), up = this.be(7, 15); this.cry(2, i)
    for (let j = 0; j < MAXA; j++) { if (!this.kind[j] || j !== i && this.flock[j] !== f || this.todo[j] === DO.FLY || this.todo[j] === DO.LAND || this.todo[j] === DO.CIRCLE) continue; const a = a0 + this.be(-0.35, 0.35); this.todo[j] = DO.FLY; this.delay[j] = this.r() * 0.32; this.t[j] = this.be(4, 8); this.tx[j] = this.x[j] + Math.sin(a) * far; this.tz[j] = this.z[j] - Math.cos(a) * far; this.ty[j] = up + this.be(-2, 2); this.h[j] = a + this.be(-0.5, 0.5); this.v[j] = 2.5; this.vy[j] = 2.8; this.mix[j] = 1; this.play(j, AC.FLY) }
  }
  /** Horn or bell: dogs look up, birds go. */
  startle(x: number, z: number, reach: number, R: Rider) { for (let i = 0; i < MAXA; i++) { const b = this.kind[i]; if (!b || b === BEAST.KITE || hypot2(this.x[i] - x, this.z[i] - z) > reach) continue; if (b === BEAST.DOG || b === BEAST.COW) { this.lookFor[i] = this.be(1.5, 4); if (this.todo[i] === DO.SLEEP && b === BEAST.DOG && this.r() < 0.35) { this.todo[i] = DO.SIT; this.t[i] = 10 } } else if (this.todo[i] !== DO.FLY && this.r() < 0.6) this.burst(i, R) } }
  // ------------------------------------------------------------------ keeping the numbers up
  private make(kind: number, x: number, y: number, z: number, flock: number, seen: boolean) {
    let i = -1; for (let k = 0; k < MAXA; k++) if (!this.kind[k]) { i = k; break } if (i < 0) return -1
    this.kind[i] = kind; this.x[i] = x; this.z[i] = z; this.y[i] = y; this.h[i] = this.be(-3, 3); this.v[i] = this.vy[i] = 0; this.todo[i] = DO.STAND; this.t[i] = this.be(0.2, 5); this.flock[i] = flock; this.nerve[i] = this.r(); this.calm[i] = 0; this.seed[i] = (this.r() * 4294967296) >>> 0; this.serial[i]++; this.fade[i] = seen ? 0 : 1; this.fadeTo[i] = 1; this.pitch[i] = this.roll[i] = this.yaw[i] = this.lookFor[i] = this.delay[i] = 0; this.size[i] = this.be(0.9, 1.08); this.ca[i] = AC.STAND; this.mix[i] = 1; this.pa[i] = this.r(); return i
  }
  private den = 0
  /** Dogs that belong to a place (beside the night guard, at the tea stall) are there first, the strays of the pavement come after. */
  private house(R: Rider, hour: number, fill: boolean) {
    const c = this.c, K = c.kennels, q = this.quota; if (!K.length || q <= 0 || this.count(BEAST.DOG) >= 9 * q) return
    const h = K[this.den++ % K.length], D = hypot2(h.x - R.x, h.z - R.z), front = (h.x - R.cx) * R.fx + (h.z - R.cz) * R.fz > 0; if (D > c.R || D < 7 || !fill && front && D < 85) return
    let n = 0; for (let k = 0; k < MAXA; k++) if (this.kind[k] === BEAST.DOG && hypot2(this.x[k] - h.x, this.z[k] - h.z) < 16) n++; if (n >= h.n) return
    for (let t = 0; t < 6; t++) { const x = h.x + this.be(-1.3, 1.3), z = h.z + this.be(-1.3, 1.3), y = this.ground(x, z, h.y); if (!walkable(c.w.surf(x, z)) || c.w.push(x, y, z, 0.35, this.push)) continue
      const i = this.make(BEAST.DOG, x, y, z, 0, !fill); if (i >= 0 && (hour > 10 && hour < 17 || hour > 21 || hour < 6) && this.r() < 0.75) { this.todo[i] = DO.SLEEP; this.ca[i] = AC.SLEEP; this.t[i] = this.be(40, 160) } return }
  }
  private count(kind: number) { let n = 0; for (let i = 0; i < MAXA; i++) if (this.kind[i] === kind) n++; return n }
  private stock(R: Rider, hour: number, rain: number, fill: boolean) {
    const c = this.c, day = hour > 5.8 && hour < 18.6, q = this.quota, S = c.strips; if (!S.length) return
    this.house(R, hour, fill)
    const s: Strip = S[Math.floor(this.r() * S.length)], p = c.net.point(s, s.s0 + (s.s1 - s.s0) * this.r(), 0, this.p); if (!p.kind || !s.inf || s.elevated) return
    const x = p.x + this.be(-1, 1), z = p.z + this.be(-1, 1), d = hypot2(x - R.x, z - R.z), dx = x - R.cx, dz = z - R.cz, ahead = dx * R.fx + dz * R.fz > 0; if (d > c.R || d < 7 || !fill && ahead && d < 85) return; const y = this.ground(x, z, p.y), wild = Math.max(s.inf[PLACE.FOOD], s.inf[PLACE.HOME] * 0.9, 0.15), ok = walkable(c.w.surf(x, z)), roll = this.r()
    if (roll < 0.3) { if (ok && this.count(BEAST.DOG) < 7 * q && this.r() < wild) { const n = this.r() < 0.6 ? 1 : 2 + (this.r() < 0.4 ? 1 : 0); for (let k = 0; k < n; k++) { const i = this.make(BEAST.DOG, x + k * this.be(0.8, 1.6), y, z + this.be(-1.2, 1.2) * k, 0, !fill); if (i >= 0 && hour > 10 && hour < 17 && this.r() < 0.7) { this.todo[i] = DO.SLEEP; this.ca[i] = AC.SLEEP; this.t[i] = this.be(20, 90) } } } }
    else if (roll < 0.36) { const e = c.w.edges[s.edge]; if (ok && this.count(BEAST.COW) < 1 + (this.seed[0] & 1) && (e.cls === 'residential' || e.cls === 'tertiary') && s.inf[PLACE.HOME] > 0.3 && this.r() < 0.12) this.make(BEAST.COW, x, y, z, 0, !fill) }
    else if (roll < 0.7) { if (!day || rain > 0.3 || !ok) return; const r = this.r(), kind = r < 0.4 ? BEAST.PIGEON : r < 0.7 ? BEAST.CROW : BEAST.MYNA, cap = (kind === BEAST.PIGEON ? 30 : kind === BEAST.CROW ? 8 : 8) * q; if (this.count(kind) >= cap) return; const n = kind === BEAST.PIGEON ? 6 + Math.floor(this.r() * 11) : kind === BEAST.CROW ? 1 + Math.floor(this.r() * 3) : 2, f = ++this.flocks & 0x3fff; for (let k = 0; k < n; k++) { const a = this.r() * TAU, w = Math.sqrt(this.r()) * (kind === BEAST.PIGEON ? 2.6 : 1.4), bx = x + Math.sin(a) * w, bz = z + Math.cos(a) * w; if (!isRoad(c.w.surf(bx, bz))) this.make(kind, bx, y, bz, f, !fill) } }
    else if (roll < 0.8) { if (hour < 8 || hour > 17.8 || rain > 0.1 || this.count(BEAST.KITE) >= 3) return; const i = this.make(BEAST.KITE, 0, 0, 0, 0, true); if (i >= 0) { const a = this.r() * TAU, w = this.be(60, 190); this.tx[i] = R.x + Math.sin(a) * w; this.tz[i] = R.z + Math.cos(a) * w; this.ty[i] = y + this.be(45, 95); this.x[i] = this.tx[i]; this.z[i] = this.tz[i]; this.y[i] = this.ty[i]; this.todo[i] = DO.CIRCLE; this.ca[i] = AC.GLIDE } }
    else if (day && this.shore.length && this.count(BEAST.EGRET) < 6) { const q0 = this.shore[Math.floor(this.r() * this.shore.length)], D = hypot2(q0[0] - R.x, q0[1] - R.z); if (D < c.R && D > 25 && (fill || D > 70)) this.make(BEAST.EGRET, q0[0] + this.be(-2, 2), this.ground(q0[0], q0[1], 1e9), q0[1] + this.be(-2, 2), 0x4000 + i0++, true) }
  }
}
let i0 = 0
