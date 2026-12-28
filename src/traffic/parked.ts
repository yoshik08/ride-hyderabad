// Rows of parked two-wheelers, cars and autos beside the road: on the soil shoulder, on the footpath's edge, in front of campuses and shops.
// Nothing stands on the driven part, so the simulation does not have to know; only some at landmarks do (`blocks`, stands.ts). Worked out piece by piece
// as the player comes near.
import type { Ctx } from '../core/types'
import { MIYAPUR } from '../districts/active.ts'
import { reserveCurbs } from '../districts/miyapur/curbs.ts'
import { Atlas } from '../game/atlas'
import { hash2 } from '../core/rng'
import { SURF } from '../core/surfaces'
import { open } from '../people/marks'
import type { TrafficSim } from './sim'
import type { Row } from './stands'
import type { State } from './blows'
import { AREA, K, TYPES } from './types'

export interface Slot { x: number; y: number; z: number; h: number; type: number; seed: number; grade: number; lean: number; road?: boolean; /** with a delivery box */ box?: boolean; /** packets it was drawn with last (thin.ts) */ bits?: number; /** row in the damage table (harm.ts); its alarm sounds until then */ hurt?: number; alarm?: number; /** its number for others, and what has happened to it (blows.ts) */ ref?: number; state?: State; /** lies on its side: its wall is low */ low?: boolean }
interface Piece { x: number; z: number; slots: Slot[]; key: string }
const STEP = 26, REACH = 150
export class Parked {
  private s: TrafficSim; private ctx: Ctx; private made = new Map<number, Piece>(); private stamp: Int32Array; private tick = 0; private near: number[] = []; private at = { x: 1e9, z: 1e9 }; private todo: { l: number; k: number; d: number }[] = []; /** nearest first */ list: Slot[] = []; version = 0; max: number
  private reserved?: (x:number,z:number)=>boolean
  private okay = new Set<number>(); /** rows the landmarks ask for */ rows: Row[] = []; /** those of the list that stand on the driven part */ blocks: Slot[] = []
  constructor(ctx: Ctx, s: TrafficSim, max: number) { this.ctx = ctx; this.s = s; this.max = max; this.stamp = new Int32Array(s.net.nLinks); for (const k of ['dirt', 'shoulder', 'footpath', 'path', 'plaza', 'plot', 'soil']) this.okay.add(SURF[k])
    if (MIYAPUR) this.reserved=reserveCurbs(Atlas.of(ctx.roads).halts.values())
  }
  update(x: number, z: number) {
    const { net } = this.s; let news = false
    if (Math.hypot(x - this.at.x, z - this.at.z) > 22) {
      this.at = { x, z }; news = true; this.todo.length = 0; net.linksNear(x, z, REACH, this.near, this.stamp, ++this.tick); const p = { x: 0, y: 0, z: 0, tx: 0, tz: 0, lo: 0, hi: 0, slope: 0 }
      for (const l of this.near) { if (net.con[l] || net.flag[l] & (1 | 8) || net.rank[l] > 4 || net.len[l] < 34 || this.s.area[l] === AREA.BRIDGE) continue; const n = Math.floor((net.len[l] - 16) / STEP); for (let k = 0; k < n; k++) { const key = l * 256 + k; if (this.made.has(key)) continue; net.at(l, 8 + k * STEP + STEP / 2, 0, p); const d = Math.hypot(p.x - x, p.z - z); if (d < REACH) this.todo.push({ l, k, d }) } }
      this.rows.forEach((q, k) => { const d = Math.hypot(q.x - x, q.z - z); if (d < REACH && !this.made.has(-1 - k) && open(q.m, this.s.world.hour)) this.todo.push({ l: -1, k, d }) })
      this.todo.sort((a, b) => b.d - a.d)
      for (const [k, q] of this.made) if (Math.hypot(q.x - x, q.z - z) > REACH + 60) { if (q.key) this.ctx.solids.remove(q.key); this.made.delete(k) }
    }
    // Two pieces a frame at most: each asks the ground and the walls a few times.
    for (let n = 0; n < 2 && this.todo.length; n++) { const q = this.todo.pop()!; if (q.l < 0 ? this.row(q.k) : this.make(q.l, q.k)) news = true }
    if (news) { const all: Slot[] = []; for (const q of this.made.values()) for (const s of q.slots) all.push(s); all.sort((a, b) => (a.x - x) ** 2 + (a.z - z) ** 2 - (b.x - x) ** 2 - (b.z - z) ** 2); if (all.length > this.max) all.length = this.max; this.list = all; this.blocks = all.filter(q => q.road); this.version++ }
  }
  /** A row at a landmark: its places are given, only the height and the walls are asked. */
  private row(k: number) {
    const q = this.rows[k], G = this.ctx.ground, piece: Piece = { x: q.x, z: q.z, slots: [], key: '' }; this.made.set(-1 - k, piece)
    for (const s of q.list) { const t = TYPES[s.type], g = G.at(s.x, s.z, s.y ?? -1e3), hx = Math.sin(s.h), hz = -Math.cos(s.h); if (this.blocked(s.x, s.z, g.y, t.two ? 0.45 : t.W / 2)) continue; piece.slots.push({ x: s.x, y: g.y, z: s.z, h: s.h, type: s.type, seed: s.seed, grade: Math.atan2(g.nx * -hx + g.nz * -hz, g.ny), lean: t.two ? -0.13 : 0, road: s.road, box: s.box }) }
    return this.walls(piece, 'mark' + k)
  }
  /** Is there a wall within r metres? */
  private blocked(x: number, z: number, y: number, r: number) {
    const S = this.ctx.solids, D = S.data, q = S.query(x, z, r + 0.3); for (let m = 0; m < q.n; m++) { const o = q.idx[m] * 10; if (D[o + 6] > y + 1.4 || D[o + 7] < y + 0.2) continue; const ex = D[o + 3] - D[o + 1], ez = D[o + 4] - D[o + 2], w = Math.max(0, Math.min(1, ((x - D[o + 1]) * ex + (z - D[o + 2]) * ez) / (ex * ex + ez * ez || 1))); if (Math.hypot(D[o + 1] + ex * w - x, D[o + 2] + ez * w - z) < D[o + 5] + r) return true } return false
  }
  private make(l: number, k: number) {
    const { net, area } = this.s, G = this.ctx.ground, key = l * 256 + k, u = (n: number) => hash2(key, n) / 4294967296, p = { x: 0, y: 0, z: 0, tx: 0, tz: 0, lo: 0, hi: 0, slope: 0 }, piece: Piece = { x: 0, z: 0, slots: [], key: '' }
    net.at(l, 8 + k * STEP + STEP / 2, 0, p); piece.x = p.x; piece.z = p.z; this.made.set(key, piece)
    // guess: how much of the roadside is taken, by kind of road; no counts were found.
    const campus = area[l] === AREA.CAMPUS, want = campus ? 0.62 : net.rank[l] === 2 ? 0.5 : net.rank[l] === 3 ? 0.4 : net.rank[l] === 4 ? 0.2 : 0.25; if (u(1) > want) return false
    const what = u(2), row = what < 0.62 ? 0 : what < 0.88 ? 1 : 2, gap = row === 0 ? 0.78 : row === 1 ? 5.3 : 3.3, deep = row === 0 ? 1.7 : row === 1 ? 1.95 : 1.5, n = Math.floor((STEP - 3) / gap * (0.4 + 0.6 * u(3))), from = 8 + k * STEP + 1.5 + u(4) * (STEP - 3 - n * gap), turned = row === 0 ? 1.05 + 0.5 * u(5) : 0
    for (let i = 0; i < n; i++) {
      if (u(20 + i) < 0.14) continue; const s = from + (i + 0.5) * gap; if (s > net.len[l] - 8) break; net.at(l, s, 0, p); const d = p.lo - 0.35 - deep / 2 - u(50 + i) * 0.15, x = p.x - p.tz * d, z = p.z + p.tx * d
      if (this.reserved?.(x,z)) continue
      if (!this.okay.has(G.surfaceAt(x, z)) || !this.okay.has(G.surfaceAt(x - p.tz * -deep / 2, z + p.tx * -deep / 2))) continue; const g = G.at(x, z, p.y + 0.6), y = g.y; if (g.deck >= 0 || Math.abs(y - p.y) > 0.9) continue
      if (this.blocked(x, z, y, row === 1 ? 2.1 : 0.85) || this.rows.some(q => Math.hypot(q.x - x, q.z - z) < 40 && q.list.some(o => Math.hypot(o.x - x, o.z - z) < 3.5))) continue
      const v = u(80 + i), type = row === 0 ? (v < 0.5 ? K.SCOOTER : v < 0.93 ? K.BIKE : K.BIKE + 1) : row === 1 ? (v < 0.4 ? K.HATCH : v < 0.62 ? K.SEDAN : v < 0.72 ? K.SEDAN + 1 : v < 0.86 ? K.SUV : K.SUV + 1) : K.AUTO
      const h = Math.atan2(p.tx, -p.tz) + (row === 0 ? turned + (u(110 + i) - 0.5) * 0.22 : (u(110 + i) - 0.5) * 0.06), hx = Math.sin(h), hz = -Math.cos(h); piece.slots.push({ x, y, z, h, type, seed: u(140 + i), grade: Math.atan2(g.nx * -hx + g.nz * -hz, g.ny), lean: TYPES[type].two ? -0.13 : 0 }) // on the side stand
    }
    return this.walls(piece, key)
  }
  private piece(s: Slot) { for (const q of this.made.values()) if (q.slots.includes(s)) return q; return null }
  /** The slot with this number. */ find(ref: number) { for (const q of this.made.values()) for (const s of q.slots) if (s.ref === ref) return s; return null }
  /** One of them has fallen over, or stands again: the walls of its row are put up anew. */ rewall(s: Slot) { const q = this.piece(s); if (!q?.key) return; const key = q.key.slice(7); this.ctx.solids.remove(q.key); this.walls(q, key) }
  /** So that nobody rides through them. */
  private walls(piece: Piece, key: number | string) {
    if (!piece.slots.length) return false; const S = this.ctx.solids; piece.key = 'parked:' + key; S.begin(piece.key)
    for (const q of piece.slots) { const t = TYPES[q.type], hx = Math.sin(q.h), hz = -Math.cos(q.h), a = t.L / 2 - 0.1, b = t.two ? 0 : t.W / 2, P = (f: number, r: number): [number, number] => [q.x + hx * f - hz * r, q.z + hz * f + hx * r], lo = q.y - 0.2, hi = q.y + t.H * 0.8; if (t.two) { const m = q.low ? (q.state?.fall?.side ?? 0) * 0.4 : 0; S.addWall(...P(a, m), ...P(-a, m), lo, q.y + (q.low ? 0.5 : 1)) } else { S.addWall(...P(a, b), ...P(a, -b), lo, hi); S.addWall(...P(-a, b), ...P(-a, -b), lo, hi); S.addWall(...P(a, b), ...P(-a, b), lo, hi); S.addWall(...P(a, -b), ...P(-a, -b), lo, hi) } }
    S.end(); return true
  }
}
