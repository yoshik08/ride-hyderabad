import type { Ctx, System, TileKey } from './types'
import { TILE, tileKey } from './geo'
import { LAND } from '../districts/active.ts'
/** Every tile of the city once, also where the rows of two areas overlap. */
const TILES = [...new Map(LAND.flatMap(({ tiles: [a0, a1, b0, b1] }) => { const l: [string, number, number][] = []; for (let i = a0; i <= a1; i++) for (let j = b0; j <= b1; j++) l.push([tileKey(i, j), i, j]); return l }).map(t => [t[0], t])).values()]
/** Decides which tiles are wanted at which level and tells the systems, a little at a time. */
export class Stream {
  live = new Map<string, TileKey>(); private queue: { t: TileKey; on: boolean; d: number }[] = []; private running = 0; private last = { i: 1e9, j: 1e9 }; busy = 0; systems: System[] = []; errors = 0
  private ctx: Ctx
  constructor(ctx: Ctx) { this.ctx = ctx }
  /** Recomputes the wanted set round the player, looking a little ahead of where they are going. */
  plan(force = false) {
    const { player: p, quality: q } = this.ctx, px = p.x + p.vx * 2.5, pz = p.z + p.vz * 2.5, i0 = Math.floor(px / 64), j0 = Math.floor(pz / 64)
    if (!force && i0 === this.last.i && j0 === this.last.j) return; this.last = { i: i0, j: j0 }
    this.queue.length = 0
    for (const [key, i, j] of TILES) {
      const dx = Math.max(i * TILE - px, 0, px - (i + 1) * TILE), dz = Math.max(j * TILE - pz, 0, pz - (j + 1) * TILE), d = Math.hypot(dx, dz), cur = this.live.get(key), slack = cur ? 48 : 0
      const lod = d < q.p.near + (cur && cur.lod === 0 ? slack : 0) ? 0 : d < q.p.mid + (cur && cur.lod <= 1 ? slack : 0) ? 1 : d < q.p.far + slack ? 2 : -1
      if (lod < 0) { if (cur) this.queue.push({ t: cur, on: false, d: d + 1e4 }) } else if (!cur || cur.lod !== lod) this.queue.push({ t: { i, j, key, lod: lod as 0 | 1 | 2 }, on: true, d })
    }
    this.queue.sort((a, b) => a.d - b.d)
  }
  /** A tile that is new and far away has nothing to fetch or to draw: the systems only take note of it. Those go through many at a time; at the common pace the hundreds of a large city kept the start waiting for seconds. */
  pump(max = 3) {
    for (let quick = 96; this.queue.length;) { const q = this.queue[0]; if (q.on && q.t.lod === 2 && !this.live.has(q.t.key) ? quick-- <= 0 : this.running >= max) break; this.queue.shift(); this.run(q.t, q.on) }
    this.busy = this.running + this.queue.length
  }
  private async run(t: TileKey, on: boolean) {
    this.running++; if (on) this.live.set(t.key, t); else this.live.delete(t.key)
    await Promise.all(this.systems.map(async s => { try { await s.tile!(t, on, this.ctx) } catch (e) { if (this.errors++ < 20) console.error(`[tile ${t.key} ${s.name}]`, e) } }))
    this.running--; this.ctx.bus.emit('tile', { i: t.i, j: t.j, on })
  }
  /** Resolves when every tile within r metres is up. */
  async settled(r = 300) { while (this.running || this.queue.some(q => q.d < r)) { this.pump(6); await new Promise(f => setTimeout(f, 12)) } }
}
