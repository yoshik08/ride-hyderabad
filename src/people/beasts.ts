// Draws the animals that animals.ts moves, with the same renderer as the people.
import type { Ctx } from '../core/types'
import { AC, ACS, Animals, BEAST, BODY, DO, MAXA } from './animals.ts'
import { BEAST_CLIPS, standbeasts } from './standbeasts.ts'
import type { PackData } from './pack.ts'
import { lope, neckAt, wake } from './extra.ts'
import { CrowdDraw } from './render'
import { drawer } from './drawer'
const enc = (v: number) => { v /= 255; return Math.round(Math.sqrt(v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) * 255) }
// zones: 1 coat or body, 2 wing and tail, 3 neck, or a dog's ears, legs and muzzle, 4 head, 5 legs, 6 beak or horn, 7 wing tips
const DOGS = [[0xb98a55, 0xcfa878], [0x9c6a3c, 0xd9c3a0], [0x2b2622, 0x8a5f3a], [0xd8cdb8, 0xe9e2d4], [0x7a5233, 0x3a2a20], [0xc9a57a, 0xf0e8da], [0x3a332d, 0xd8d0c4]], COWS = [[0xd9d3c6, 0xb8afa0], [0x8a5a36, 0x5a3a26], [0xe6e2da, 0x3a322c], [0x2d2826, 0x4a403a], [0xb98a62, 0xe3d8c6]]
function colours(kind: number, seed: number): number[] {
  const r = (n: number) => (seed >>> 5) % n, v = ((seed >>> 11) % 100) / 100
  if (kind === BEAST.DOG) { const d = DOGS[r(DOGS.length)]; return [0, d[0], d[0], d[1], 0x191614, d[1], 0x201c1a, d[0]] }
  if (kind === BEAST.COW) { const d = COWS[r(COWS.length)]; return [0, d[0], d[0], d[1], 0x2a2522, 0x2a2522, 0x57504a, d[0]] }
  if (kind === BEAST.PIGEON) { const g = v < 0.7 ? [0x7f8793, 0x9aa2ad, 0x3f5a55, 0x4c5563] : v < 0.85 ? [0x4d525c, 0x5b616c, 0x33464a, 0x3a404b] : [0xcfcbc4, 0xb9a698, 0x8f7f77, 0xc7c2bb]; return [0, g[0], g[1], g[2], g[3], 0xb0524a, 0x2c2a2a, 0x454b56] }
  if (kind === BEAST.CROW) return [0, 0x2c2c30, 0x121316, 0x77736f, 0x131316, 0x151515, 0x111112, 0x0f1013] // house crow: grey neck
  if (kind === BEAST.MYNA) return [0, 0x6b4630, 0x4a3426, 0x1c1614, 0x14110f, 0xd9a92a, 0xe0b030, 0xe4e0d8]
  if (kind === BEAST.KITE) return [0, 0x5c432f, 0x4b3727, 0x6e5540, 0x725a45, 0xc9a441, 0x2a2624, 0x2f241b]
  return [0, 0xf4f3ee, 0xf4f3ee, 0xf3f1ea, 0xf3f1ea, 0x26241f, 0x2a2823, 0xf4f3ee]
}
/** Glues a second pack to the first (rows, vertices and indices are renumbered). */
export function join(a: PackData, b: PackData): PackData {
  const v = a.verts.length / 6, i = a.index.length, verts = new Uint32Array(a.verts.length + b.verts.length), index = new Uint16Array(i + b.index.length), anim = new Uint16Array(a.anim.length + b.anim.length); verts.set(a.verts); verts.set(b.verts, a.verts.length); index.set(a.index); index.set(b.index, i); anim.set(a.anim.subarray(0, a.rows * 256)); anim.set(b.anim.subarray(0, b.rows * 256), a.rows * 256)
  return { ...a, verts, index, anim, rows: a.rows + b.rows, skels: [...a.skels, ...b.skels.map(s => ({ ...s, row0: s.row0 + a.rows }))], meshes: [...a.meshes, ...b.meshes.map(m => ({ ...m, skel: m.skel + a.skels.length, lods: m.lods.map(l => ({ ...l, v0: l.v0 + v, i0: l.i0 + i })) }))] }
}
const KEY: Record<number, RegExp> = { [BEAST.DOG]: /dog/i, [BEAST.COW]: /cow|bull|cattle/i, [BEAST.PIGEON]: /pigeon|dove/i, [BEAST.CROW]: /crow/i, [BEAST.MYNA]: /myna/i, [BEAST.KITE]: /kite/i, [BEAST.EGRET]: /egret|heron/i }
export class BeastDraw {
  d: CrowdDraw; private a: Animals; private p: PackData; private mesh: number[][] = []; private table: Int16Array[] = []; private neck: Float32Array[] = []; private dressed = new Uint32Array(MAXA); private of = new Int16Array(MAXA); private cast = new Int16Array(MAXA); private blob = new Int16Array(MAXA)
  constructor(ctx: Ctx, a: Animals, real: PackData | null, lamp: any) {
    const has = (k: number) => !!real?.meshes.some(m => KEY[k].test(m.id)), p = this.p = real ? join(wake(lope(real, 'dog', [17, 22, 26, 30]), 'dog'), standbeasts(k => !has(k))) : standbeasts(); this.a = a; this.dressed.fill(0xffffffff)
    for (let k = 1; k < 8; k++) this.mesh[k] = p.meshes.map((m, i) => KEY[k].test(m.id) ? i : -1).filter(i => i >= 0)
    this.table = p.skels.map(s => Int16Array.from({ length: ACS }, (_, c) => { for (const n of BEAST_CLIPS[c]) { const k = s.clips.findIndex(q => q.name === n); if (k >= 0) return k } return 0 }))
    this.neck = p.skels.map((s, k) => Float32Array.from(Array.from(this.table[k]).flatMap(c => neckAt(p, s, s.clips[c]))))
    for (let k = 1; k < 8; k++) { const m = p.meshes[this.mesh[k][0]], s = p.skels[m.skel]; for (let c = 0; c < ACS; c++) { const q = s.clips[this.table[m.skel][c]]; a.dur[k * ACS + c] = q.dur; if (q.speed) a.pace[k * ACS + c] = q.speed } }
    this.d = new (drawer(ctx))(ctx, p, 'animals', { beast: true, tilt: true, lamp }); this.d.start()
  }
  draw(ctx: Ctx) {
    const a = this.a, d = this.d, X = d.data, cam = ctx.camera, e = cam.matrixWorld.elements, th = Math.tan(cam.fov * Math.PI / 360), tw = th * cam.aspect, H = ctx.quality.tall(ctx.renderer.domElement.height) / (2 * th), p = this.p; let nc = 0, nb = 0; d.begin()
    for (let i = 0; i < MAXA; i++) {
      const k = a.kind[i]; if (!k || a.fade[i] <= 0) continue
      if (this.dressed[i] !== a.serial[i]) { this.dressed[i] = a.serial[i]; const l = this.mesh[k]; this.of[i] = l[(a.seed[i] >>> 7) % l.length]; const m = p.meshes[this.of[i]], c = colours(k, a.seed[i]), made = m.palettes.length ? p.palettes[m.palettes[(a.seed[i] >>> 13) % m.palettes.length]] : null, own = made && (a.seed[i] >>> 21) % 100 < 45, j = 1 + (((a.seed[i] >>> 17) % 100) / 100 - 0.5) * 0.16; for (let z = 0; z < 8; z++) for (let s = 0; s < 2; s++) { const o = i * 64 + (z * 2 + s) * 4, q = !made ? c[z] : own && z === 1 ? (k === BEAST.DOG ? DOGS : COWS)[(a.seed[i] >>> 5) % 5][s] : made[z * 2 + s]; d.palette[o] = Math.min(255, enc(q >> 16 & 255) * j); d.palette[o + 1] = Math.min(255, enc(q >> 8 & 255) * j); d.palette[o + 2] = Math.min(255, enc(q & 255) * j); d.palette[o + 3] = 255 } d.palDirty = true; box(X, i, m) }
      const x = a.x[i], y = a.y[i], z = a.z[i], B = BODY[k], dx = x - cam.position.x, dy = y - cam.position.y, dz = z - cam.position.z, depth = -(dx * e[8] + dy * e[9] + dz * e[10]), sx = Math.abs(dx * e[0] + dy * e[1] + dz * e[2]), sy = Math.abs(dx * e[4] + dy * e[5] + dz * e[6]), dist = Math.hypot(dx, dy, dz), seen = depth > -1 && sx < depth * tw + 1.6 && sy < depth * th + 1.8, air = a.todo[i] === DO.FLY || a.todo[i] === DO.LAND || a.todo[i] === DO.CIRCLE, shade = dist < 36 && a.fade[i] > 0.5; if (!seen && !shade) continue
      const m = p.meshes[this.of[i]], s = p.skels[m.skel], T = this.table[m.skel], ca = s.clips[T[a.ca[i]]], cb = s.clips[T[a.cb[i]]], o = i * 32, t = a.mix[i], px = 2 * Math.max(B[0], B[2] * 0.5) * H / Math.max(0.5, dist); if (px < 1.5) continue
      X[o] = x; X[o + 1] = y; X[o + 2] = z; X[o + 3] = a.h[i]; X[o + 4] = s.row0 + ca.row0 + a.pa[i] * ca.n; X[o + 5] = s.row0 + cb.row0 + a.pb[i] * cb.n; X[o + 6] = t * t * (3 - 2 * t); X[o + 7] = a.size[i]; X[o + 8] = a.yaw[i]; X[o + 9] = a.fade[i]; const w = X[o + 6], N = this.neck[m.skel], na = a.ca[i] * 2, nb2 = a.cb[i] * 2; X[o + 10] = N[na] * w + N[nb2] * (1 - w); X[o + 11] = N[na + 1] * w + N[nb2 + 1] * (1 - w)
      X[o + 12] = 0.9; X[o + 13] = B[1] * 2.3 * a.size[i]; X[o + 14] = B[0] / B[1] * 0.6; X[o + 16] = a.pitch[i]; X[o + 17] = a.roll[i]; X[o + 18] = air ? B[2] * 0.6 : 0
      if (seen) { const l = Math.min(px > 210 ? 0 : px > 60 ? 1 : px > 24 ? 2 : 3, m.lods.length - 1); if (px > 60) d.add(d.kind(this.of[i], l), i); else d.packet(m, m.lods.length - 1, i); if (!air && dist < 45) this.blob[nb++] = i } if (shade) this.cast[nc++] = i
    }
    d.endFar(); if (ctx.env.night < 0.97) for (let k = 0; k < nc; k++) { const i = this.cast[k]; d.packet(p.meshes[this.of[i]], 9, i) } d.end(this.blob, nb)
  }
}
/** Where a body's packed positions lie, texels 5 and 6 of its row. */
export function box(X: Float32Array, i: number, m: { bmin: number[]; bsize: number[] }, /** rest pose, for the shoulder: patterns on sleeves run along the arm */ rest?: Float32Array) { for (let k = 0; k < 3; k++) { X[i * 32 + 20 + k] = m.bmin[k]; X[i * 32 + 24 + k] = m.bsize[k] } if (rest) { X[i * 32 + 23] = rest[42]; X[i * 32 + 27] = rest[43] } }
