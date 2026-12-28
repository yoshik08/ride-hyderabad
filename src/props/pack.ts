// All scattered things in one file, `world/scatter/props.bin` (written by pack() in pipeline/scatter_props.py, unpacked here and in tests).
// 'PRP1', number of things, number of tiles; per tile i, j (int16) and count (uint32); then one column after another: extra (float32),
// kind, x, z (1/65535 of a 256 m tile), y (int16, cm), heading (1/65536 turn), scale (1/1000; for cables the length, 1/100 m), seed, second extra (int16, -32768 = none).
import { PROP0, PROPS } from '../core/kinds.ts'
export type Row = number[]
const TILE = 256, BOARD = PROP0 + (PROPS as readonly string[]).indexOf('name_board'), /** its two extras are numbers of a node and of a road */ SIGNAL = PROPS.map((n, k) => (n as string).startsWith('signal') ? PROP0 + k : -1)
/** The street names of all areas, each once, and for every area the numbers its boards have in that list. */
export function boardNames(lists: ([string, string, string?][] | null | undefined)[]) {
  const names: [string, string, string?][] = [], at = new Map<string, number>(), number = lists.map((l, k) => (l ?? []).map(n => { const id = n[1] + '|' + (n[2] ?? ''); let i = k ? at.get(id) : undefined; if (i === undefined) { i = names.length; names.push(n); if (!at.has(id)) at.set(id, i) } return i })); return { names, number }
}
export class Packed {
  readonly n: number; readonly tiles = new Map<string, [number, number, number, number]>(); private a: Float32Array; private u: Uint16Array[]; private y: Int16Array; private b: Int16Array
  private from: readonly [number, number]; private boards: readonly number[] | null
  /** `from`: where the numbers of this area begin in the joined road network; `boards`: for each of its street names the number in the list of all */
  constructor(buf: ArrayBuffer, from: readonly [number, number] = [0, 0], boards: readonly number[] | null = null) {
    this.from = from; this.boards = boards
    const d = new DataView(buf); if (d.getUint32(0, true) !== 0x31505250) throw new Error('props.bin: not a PRP1 file'); const n = this.n = d.getUint32(4, true), nt = d.getUint32(8, true); let o = 12, at = 0
    for (let t = 0; t < nt; t++, o += 8) { const i = d.getInt16(o, true), j = d.getInt16(o + 2, true), c = d.getUint32(o + 4, true); this.tiles.set(i + '_' + j, [i, j, at, c]); at += c }
    this.a = new Float32Array(buf, o, n); o += n * 4; const col = () => { const c = new Uint16Array(buf, o, n); o += n * 2; return c }; const kind = col(), x = col(), z = col(); this.y = new Int16Array(buf, o, n); o += n * 2; this.u = [kind, x, z, col(), col(), col()]; this.b = new Int16Array(buf, o, n)
  }
  /** Lines of a tile as [kind, x, y, z, heading, scale or length, seed, extra, second extra]. */
  rows(key: string): Row[] {
    const t = this.tiles.get(key), out: Row[] = []; if (!t) return out; const [i, j, s, c] = t, [k, x, z, h, sc, sd] = this.u
    for (let q = s; q < s + c; q++) { const r = [k[q], (i + x[q] / 65535) * TILE, this.y[q] / 100, (j + z[q] / 65535) * TILE, h[q] * 360 / 65536, sc[q] / (k[q] === PROP0 ? 100 : 1000), sd[q], this.a[q]]; if (this.b[q] !== -32768) r.push(this.b[q]); if (this.boards && r[0] === BOARD && r.length > 8) r[8] = this.boards[r[8]] ?? 0; if (this.from[0] && SIGNAL.includes(r[0])) { if (r[7]) r[7] += this.from[0]; if (r.length > 8 && r[8] >= 0) r[8] += this.from[1] } out.push(r) }
    return out
  }
}
