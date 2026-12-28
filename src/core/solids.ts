const CELL = 8
const KEY = (gx: number, gz: number) => (gx + 8192) * 16384 + gz + 8192
export interface Near { n: number; idx: Int32Array }
/** Static collision: upright wall segments and circles with a height range, in a hash grid. Add per tile, remove by owner. */
export class Solids {
  // per item: type(0 wall,1 circle) ax az bx bz r yLo yHi kind owner
  private d = new Float32Array(10 * 4096); private n = 0; private free: number[] = []
  private grid = new Map<number, number[]>(); private owners = new Map<string, number[]>(); private stamp = new Int32Array(4096); private tick = 0
  readonly near: Near = { n: 0, idx: new Int32Array(512) }
  private cur: number[] | null = null; /** owners whose list is still open while another one's is filled */ private outer: (number[] | null)[] = []
  /** Everything added until end() belongs to `owner` and goes away with remove(owner). May be nested: until 28 December 2026 the end of an inner list closed the outer one too, and what came after it (all street furniture behind the first gate of a tile) belonged to nobody and stayed for ever. */
  begin(owner: string) { this.outer.push(this.cur); this.cur = this.owners.get(owner) ?? []; this.owners.set(owner, this.cur) }
  end() { this.cur = this.outer.pop() ?? null }
  /** Rises with every solid that comes or goes (`count` stays equal when as many come as go). Compare it to know whether anything changed. */
  version = 0
  private put(t: number, ax: number, az: number, bx: number, bz: number, r: number, lo: number, hi: number, kind: number) {
    this.version++; let i = this.free.pop() ?? this.n++
    if ((i + 1) * 10 > this.d.length) { const a = new Float32Array(this.d.length * 2); a.set(this.d); this.d = a; const s = new Int32Array(this.stamp.length * 2); s.set(this.stamp); this.stamp = s }
    this.d.set([t, ax, az, bx, bz, r, lo, hi, kind, 0], i * 10); this.cur?.push(i); this.cells(i, true); return i
  }
  private cells(i: number, on: boolean) {
    const o = i * 10, d = this.d, r = d[o + 5]
    const x0 = Math.floor((Math.min(d[o + 1], d[o + 3]) - r) / CELL), x1 = Math.floor((Math.max(d[o + 1], d[o + 3]) + r) / CELL), z0 = Math.floor((Math.min(d[o + 2], d[o + 4]) - r) / CELL), z1 = Math.floor((Math.max(d[o + 2], d[o + 4]) + r) / CELL)
    for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) {
      const k = KEY(gx, gz); let l = this.grid.get(k)
      if (on) { if (l) l.push(i); else this.grid.set(k, [i]) } else if (l) { const p = l.indexOf(i); if (p >= 0) { l[p] = l[l.length - 1]; l.pop() } if (!l.length) this.grid.delete(k) }
    }
  }
  /** A solid wall. Long walls are cut so that no cell list grows long. */
  addWall(x0: number, z0: number, x1: number, z1: number, yLo: number, yHi: number, kind = 0) {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(L / 24))
    for (let i = 0; i < n; i++) this.put(0, x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n, x0 + (x1 - x0) * (i + 1) / n, z0 + (z1 - z0) * (i + 1) / n, 0, yLo, yHi, kind)
  }
  addCircle(x: number, z: number, r: number, yLo: number, yHi: number, kind = 1) { this.put(1, x, z, x, z, r, yLo, yHi, kind) }
  remove(owner: string) { const l = this.owners.get(owner); if (!l) return; if (l.length) this.version++; for (const i of l) { this.cells(i, false); this.free.push(i) } this.owners.delete(owner) }
  /** Item numbers whose cells touch the circle; read them with get(). Reuses one buffer. */
  query(x: number, z: number, r: number): Near {
    const o = this.near; o.n = 0; const t = ++this.tick, x0 = Math.floor((x - r) / CELL), x1 = Math.floor((x + r) / CELL), z0 = Math.floor((z - r) / CELL), z1 = Math.floor((z + r) / CELL)
    for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) { const l = this.grid.get(KEY(gx, gz)); if (l) for (let k = 0; k < l.length; k++) { const i = l[k]; if (this.stamp[i] !== t && o.n < 512) { this.stamp[i] = t; o.idx[o.n++] = i } } }
    return o
  }
  /** Raw record: [type, ax, az, bx, bz, r, yLo, yHi, kind] at data[i*10...]. */
  get data() { return this.d }
  /** Distance to the first solid along a level ray, or `max`. */
  ray(x: number, y: number, z: number, dx: number, dz: number, max: number) {
    let best = max; const d = this.d, t = ++this.tick; const steps = Math.ceil(max / (CELL * 0.5)); let pk = -1
    for (let s = 0; s <= steps; s++) {
      const q = Math.min(max, s * CELL * 0.5); if (q > best + CELL) break
      const k = KEY(Math.floor((x + dx * q) / CELL), Math.floor((z + dz * q) / CELL)); if (k === pk) continue; pk = k
      const l = this.grid.get(k); if (!l) continue
      for (let m = 0; m < l.length; m++) {
        const i = l[m]; if (this.stamp[i] === t) continue; this.stamp[i] = t; const o = i * 10; if (y < d[o + 6] || y > d[o + 7]) continue
        if (d[o] === 0) { const ex = d[o + 3] - d[o + 1], ez = d[o + 4] - d[o + 2], den = dx * ez - dz * ex; if (Math.abs(den) < 1e-9) continue; const wx = d[o + 1] - x, wz = d[o + 2] - z, a = (wx * ez - wz * ex) / den, b = (wx * dz - wz * dx) / den; if (a >= 0 && b >= 0 && b <= 1 && a < best) best = a }
        else { const wx = d[o + 1] - x, wz = d[o + 2] - z, p = wx * dx + wz * dz, c = wx * wx + wz * wz - p * p, r = d[o + 5]; if (c < r * r) { const a = p - Math.sqrt(r * r - c); if (a >= 0 && a < best) best = a } }
      }
    }
    return best
  }
  get count() { return this.n - this.free.length }
}
