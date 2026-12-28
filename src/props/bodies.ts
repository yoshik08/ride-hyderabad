// Light things that fall over, fly and roll when something runs into them. Real masses and sizes, box / drum / ball contact with the
// ground, friction, bounce. At most 24 move at once; the others wait. SI units, stepped at the game's fixed rate.
import type { Ctx } from '../core/types'
import type { Field } from './field'
import { hypot2, hypot3, hypot4 } from '../core/hypot.ts'
const MAX = 24, G = 9.81
/** what the audio system calls the sound of each material */ const SND: Record<string, string> = { metal: 'hit_metal', bin: 'hit_metal', glass: 'cup', plate: 'cup', thud: 'fall' }
interface Body { i: number; /** half the diagonal */ reach: number; m: number; h: readonly [number, number, number]; round: number; e: number; snd: string; p: Float64Array; q: Float64Array; v: Float64Array; w: Float64Array; ii: [number, number, number]; pts: Float32Array; ball: boolean; home: Float32Array; rest: number; age: number; quiet: number; hot: number; temp: boolean; gy: number }
export class Bodies {
  live: Body[] = []; private by = new Map<number, Body>(); /** lying where they fell */ private fallen = new Map<number, Float32Array>(); private F: Field; private tick = 0
  constructor(F: Field) { this.F = F }
  get n() { return this.live.length }
  has(i: number) { return this.by.has(i) }
  /** Gives thing i a push at once: velocity of its centre and spin. */
  wake(i: number, vx: number, vy: number, vz: number, wx: number, wy: number, wz: number, temp = false) {
    const F = this.F, L = F.meta[F.kind[i]].loose; if (!L) return null; let b = this.by.get(i)
    if (!b) {
      if (this.live.length >= MAX) { const k = this.live.findIndex(x => x.rest > 0.1); if (k < 0) return null; this.sleep(k) }
      const o = i * 12, a = F.a, sc = a[o + 9], h = [L.h[0] * sc, L.h[1] * sc, L.h[2] * sc] as [number, number, number], q = new Float64Array([a[o + 4], a[o + 5], a[o + 6], a[o + 7]]), R = L.round ?? 0, ball = R >= 0.95 && Math.abs(h[1] - h[0]) < h[0] * 0.35, pts: number[] = []
      if (R > 0) { const r = Math.max(h[0], h[2]); for (let k = 0; k < 8; k++) for (const s of [-1, 1]) pts.push(Math.cos(k * Math.PI / 4) * r, s * h[1], Math.sin(k * Math.PI / 4) * r) } else for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) pts.push(x * h[0], y * h[1], z * h[2])
      const I = (u: number, v: number) => 1 / (L.m * (u * u + v * v) / 3), p = new Float64Array([a[o], a[o + 1], a[o + 2]]), up = turn(q, stand(h[1]), 0, D); p[0] += up[0]; p[1] += up[1]; p[2] += up[2]
      b = { i, reach: hypot3(h[0], h[1], h[2]), m: L.m, h, round: R, e: L.bounce ?? 0.25, snd: L.snd, p, q, v: new Float64Array(3), w: new Float64Array(3), ii: [I(h[1], h[2]), I(h[0], h[2]), I(h[0], h[1])], pts: new Float32Array(pts), ball, home: this.fallen.get(i) ?? a.slice(o, o + 12), rest: 0, age: 0, quiet: 0, hot: 0, temp, gy: p[1] - h[1] }
      this.fallen.delete(i); this.by.set(i, b); this.live.push(b)
    }
    if (b.hot > 0) return b; b.hot = 0.25; b.rest = 0; b.v[0] = vx; b.v[1] = Math.max(b.v[1], vy); b.v[2] = vz; b.w[0] = wx; b.w[1] = wy; b.w[2] = wz; return b
  }
  private sleep(k: number) { const b = this.live[k]; this.live.splice(k, 1); this.by.delete(b.i); this.fallen.set(b.i, b.home) }
  /** Forget things that go away with their tile. */
  drop(i: number) { const k = this.live.findIndex(b => b.i === i); if (k >= 0) { this.live.splice(k, 1); this.by.delete(i) } this.fallen.delete(i) }
  /** Somebody stands things up again once the rider is well away. */
  tidy(x: number, z: number, gone: (i: number) => boolean) { const a = this.F.a; for (const [i, h] of this.fallen) if ((h[0] - x) ** 2 + (h[2] - z) ** 2 > 14400) { this.fallen.delete(i); if (!gone(i) && a) this.F.pose(i, h[0], h[1], h[2], h[4], h[5], h[6], h[7]) } }
  fixed(dt: number, ctx: Ctx) {
    this.tick++
    for (let k = this.live.length - 1; k >= 0; k--) {
      const b = this.live[k], { p, q, v, w } = b; b.age += dt; b.hot -= dt; b.quiet -= dt; v[1] -= G * dt; const drag = 1 - Math.min(0.2, dt * 0.6 * 4 * Math.max(b.h[0], b.h[2]) * b.h[1] / b.m * hypot3(v[0], v[1], v[2])); /* air: half density x drag coefficient 1 x frontal area */ v[0] *= drag; v[1] *= drag; v[2] *= drag
      p[0] += v[0] * dt; p[1] += v[1] * dt; p[2] += v[2] * dt; const ww = hypot3(w[0], w[1], w[2]); if (ww > 28) { const s = 28 / ww; w[0] *= s; w[1] *= s; w[2] *= s }
      const qx = q[0], qy = q[1], qz = q[2], qw = q[3]; q[0] += 0.5 * dt * (w[0] * qw + w[1] * qz - w[2] * qy); q[1] += 0.5 * dt * (w[1] * qw + w[2] * qx - w[0] * qz); q[2] += 0.5 * dt * (w[2] * qw + w[0] * qy - w[1] * qx); q[3] -= 0.5 * dt * (w[0] * qx + w[1] * qy + w[2] * qz); const l = 1 / hypot4(q[0], q[1], q[2], q[3]); q[0] *= l; q[1] *= l; q[2] *= l; q[3] *= l
      const g = ctx.ground.at(p[0], p[2], p[1]); b.gy = g.y; const n = N, reach = b.reach; n[0] = g.nx; n[1] = g.ny; n[2] = g.nz; let deep = 0, hitV = 0
      if (p[1] - reach < b.gy + 0.05) {
        const np = b.ball ? 1 : b.pts.length / 3
        for (let c = 0; c < np; c++) {
          const r = R; if (b.ball) { r[0] = -n[0] * b.h[0]; r[1] = -n[1] * b.h[0]; r[2] = -n[2] * b.h[0] } else turn(q, b.pts, c * 3, r); const pen = -(r[0] * n[0] + (p[1] + r[1] - b.gy) * n[1] + r[2] * n[2]); if (pen <= 0) continue; deep = Math.max(deep, pen)
          const cx = v[0] + w[1] * r[2] - w[2] * r[1], cy = v[1] + w[2] * r[0] - w[0] * r[2], cz = v[2] + w[0] * r[1] - w[1] * r[0], vn = cx * n[0] + cy * n[1] + cz * n[2]; if (vn >= 0) continue
          const e = vn < -0.6 ? b.e : 0, j = -(1 + e) * vn / this.k(b, r, n)[0]; J[0] = j; this.push(b, r, n); hitV = Math.max(hitV, -vn)
          const tx = cx - vn * n[0], ty = cy - vn * n[1], tz = cz - vn * n[2], vt = hypot3(tx, ty, tz); if (vt > 1e-4) { const t = T; t[0] = -tx / vt; t[1] = -ty / vt; t[2] = -tz / vt; J[0] = Math.min(0.55 * j, vt / this.k(b, r, t)[0]); this.push(b, r, t) }
        }
        if (deep > 0) { p[1] += Math.min(deep, 0.06) * 0.7; const spin = hypot3(w[0], w[1], w[2]), f = b.ball ? Math.max(0, 1 - 0.035 * G / b.h[0] * dt / (spin || 1)) : 1 - dt * (2.2 + 2 * (1 - b.round)); /* balls: rolling resistance 0.035, fruit on rough asphalt (guess) */ w[0] *= f; w[1] *= f; w[2] *= f }
        if (hitV > 0.9 && b.quiet <= 0) { b.quiet = 0.16; ctx.bus.emit('sound', { id: SND[b.snd] ?? 'bump_soft', x: p[0], y: p[1], z: p[2], gain: Math.min(1, hitV * 0.16 * Math.cbrt(b.m)) }) }
      }
      if ((this.tick + k) % 4 === 0) this.walls(b, ctx)
      if (v[0] * v[0] + v[1] * v[1] + v[2] * v[2] < 0.03 && ww * ww < 0.25 && deep > 0) { if ((b.rest += dt) > 0.45) { this.show(b); this.sleep(k) } } else { b.rest = 0; if (b.age > 25) { this.show(b); this.sleep(k) } }
    }
  }
  private k(b: Body, r: Float64Array, n: Float64Array) { const c = C; c[0] = r[1] * n[2] - r[2] * n[1]; c[1] = r[2] * n[0] - r[0] * n[2]; c[2] = r[0] * n[1] - r[1] * n[0]; back(b.q, c); K[0] = 1 / b.m + c[0] * c[0] * b.ii[0] + c[1] * c[1] * b.ii[1] + c[2] * c[2] * b.ii[2]; return K }
  private push(b: Body, r: Float64Array, n: Float64Array) { const v = b.v, w = b.w, j = J[0]; v[0] += n[0] * j / b.m; v[1] += n[1] * j / b.m; v[2] += n[2] * j / b.m; const c = C; c[0] = (r[1] * n[2] - r[2] * n[1]) * j; c[1] = (r[2] * n[0] - r[0] * n[2]) * j; c[2] = (r[0] * n[1] - r[1] * n[0]) * j; back(b.q, c); c[0] *= b.ii[0]; c[1] *= b.ii[1]; c[2] *= b.ii[2]; const d = turn(b.q, c, 0, D); w[0] += d[0]; w[1] += d[1]; w[2] += d[2] }
  private walls(b: Body, ctx: Ctx) {
    const S = ctx.solids, R = Math.max(b.h[0], b.h[2]), l = S.query(b.p[0], b.p[2], R + 0.1), d = S.data
    for (let c = 0; c < l.n; c++) {
      const o = l.idx[c] * 10; if (b.p[1] > d[o + 7] || b.p[1] < d[o + 6] - 0.2) continue; let x = d[o + 1], z = d[o + 2]; if (d[o] === 0) { const ex = d[o + 3] - x, ez = d[o + 4] - z, t = Math.max(0, Math.min(1, ((b.p[0] - x) * ex + (b.p[2] - z) * ez) / (ex * ex + ez * ez || 1))); x += ex * t; z += ez * t }
      const nx = b.p[0] - x, nz = b.p[2] - z, D = hypot2(nx, nz), lim = R + d[o + 5]; if (D >= lim || D < 1e-5) continue; const ux = nx / D, uz = nz / D, vn = b.v[0] * ux + b.v[2] * uz; b.p[0] += ux * (lim - D); b.p[2] += uz * (lim - D); if (vn < 0) { b.v[0] -= ux * vn * (1 + b.e); b.v[2] -= uz * vn * (1 + b.e) }
    }
  }
  private show(b: Body) { const { p, q, h } = b, u = turn(q, stand(h[1]), 0, D); this.F.pose(b.i, p[0] - u[0], p[1] - u[1], p[2] - u[2], q[0], q[1], q[2], q[3]) }
  /** Writes the moving ones to the picture, once a frame. */
  draw() { for (const b of this.live) this.show(b) }
}
/** Workplaces, so that a step makes no garbage: normal, arm to the corner, slide direction, two for turning, impulse, 1 / mass felt. Numbers go through them too: V8 boxes a fraction handed to a function that it does not inline. */ const N = new Float64Array(3), R = new Float64Array(3), T = new Float64Array(3), C = new Float64Array(3), D = new Float64Array(3), J = new Float64Array(1), K = new Float64Array(1), U = new Float64Array(3)
const stand = (h: number) => { U[1] = h; return U }
/** a[k..k+2] turned by q, into o */ const turn = (q: Float64Array, a: ArrayLike<number>, k: number, o: Float64Array) => { const x = a[k], y = a[k + 1], z = a[k + 2], tx = 2 * (q[1] * z - q[2] * y), ty = 2 * (q[2] * x - q[0] * z), tz = 2 * (q[0] * y - q[1] * x); o[0] = x + q[3] * tx + q[1] * tz - q[2] * ty; o[1] = y + q[3] * ty + q[2] * tx - q[0] * tz; o[2] = z + q[3] * tz + q[0] * ty - q[1] * tx; return o }
/** o turned back by q, in place */ const back = (q: Float64Array, o: Float64Array) => { const x = o[0], y = o[1], z = o[2], tx = 2 * (z * -q[1] + y * q[2]), ty = 2 * (x * -q[2] + z * q[0]), tz = 2 * (y * -q[0] + x * q[1]); o[0] = x + q[3] * tx - q[1] * tz + q[2] * ty; o[1] = y + q[3] * ty - q[2] * tx + q[0] * tz; o[2] = z + q[3] * tz - q[0] * ty + q[1] * tx }
