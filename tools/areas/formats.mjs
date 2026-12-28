// Reads and writes the baked files of a world, for the tools that join areas. The formats are in docs/CONTRACTS.md.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import { SURFACES } from '../../src/core/surfaces.ts'
export const TILE = 256
export const read = p => { const b = readFileSync(p); return b[0] === 0x1f && b[1] === 0x8b ? gunzipSync(b) : b }
export const own = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)
export const json = p => JSON.parse(read(p).toString())
export const write = (p, data, gz = false) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, gz ? gzipSync(data, { level: 9 }) : data) }
export const writeJson = (p, v) => write(p, JSON.stringify(v))
/** Heights as the game reads them: bilinear, clamped at the rim. */
export class Grid {
  constructor(m, h) { Object.assign(this, { x0: m.x0, z0: m.z0, nx: m.nx, nz: m.nz, step: m.step, h }) }
  static read(dir) { return new Grid(json(dir + '/height.json'), new Int16Array(own(read(dir + '/height.bin')))) }
  at(x, z) {
    let u = (x - this.x0) / this.step, v = (z - this.z0) / this.step; u = Math.min(this.nx - 1.001, Math.max(0, u)); v = Math.min(this.nz - 1.001, Math.max(0, v))
    const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * this.nx + i, h = this.h; return ((h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + this.nx] * (1 - a) + h[k + this.nx + 1] * a) * b) / 100
  }
}
/** ground/ and paint/ tiles as loose triangles: every corner is [x, y, z, surface, ao, nx, nz, u, wear], world metres. */
export function readMesh(p, i, j) {
  if (!existsSync(p)) return []
  const b = own(read(p)), d = new DataView(b); if (d.getUint32(0, true) !== 0x31524748) throw new Error('not a ground tile: ' + p)
  const nv = d.getUint32(4, true), ni = d.getUint32(8, true), y0 = d.getFloat32(12, true), ys = d.getFloat32(16, true), wide = nv > 65535, V = [], T = []
  for (let v = 0, o = 20; v < nv; v++, o += 12) V.push([i * TILE + d.getUint16(o, true) / 65535 * TILE, y0 + d.getUint16(o + 4, true) * ys, j * TILE + d.getUint16(o + 2, true) / 65535 * TILE, d.getUint8(o + 6), d.getUint8(o + 7), d.getInt8(o + 8), d.getInt8(o + 9), d.getUint8(o + 10), d.getUint8(o + 11)])
  for (let q = 0, o = 20 + nv * 12; q < ni; q += 3) T.push([0, 1, 2].map(k => V[wide ? d.getUint32(o + (q + k) * 4, true) : d.getUint16(o + (q + k) * 2, true)]))
  return T
}
export function meshBytes(tris, i, j) {
  let lo = 1e9, hi = -1e9; for (const t of tris) for (const v of t) { lo = Math.min(lo, v[1]); hi = Math.max(hi, v[1]) } if (!tris.length) lo = hi = 0
  const ys = Math.max((hi - lo) / 65535, 1e-6), ids = new Map(), V = [], I = [], q16 = v => Math.min(65535, Math.max(0, Math.round(v)))
  for (const t of tris) {
    const a = t.map(v => { const c = [q16((v[0] - i * TILE) / TILE * 65535), q16((v[2] - j * TILE) / TILE * 65535), q16((v[1] - lo) / ys), ...v.slice(3).map(Math.round)], k = c.join(); let n = ids.get(k); if (n === undefined) { ids.set(k, n = V.length); V.push(c) } return n })
    if (a[0] !== a[1] && a[1] !== a[2] && a[2] !== a[0]) I.push(...a)
  }
  const wide = V.length > 65535, out = Buffer.alloc(20 + V.length * 12 + I.length * (wide ? 4 : 2)); out.writeUInt32LE(0x31524748, 0); out.writeUInt32LE(V.length, 4); out.writeUInt32LE(I.length, 8); out.writeFloatLE(lo, 12); out.writeFloatLE(ys, 16)
  V.forEach((c, v) => { const o = 20 + v * 12; out.writeUInt16LE(c[0], o); out.writeUInt16LE(c[1], o + 2); out.writeUInt16LE(c[2], o + 4); out.writeUInt8(c[3], o + 6); out.writeUInt8(c[4], o + 7); out.writeInt8(c[5], o + 8); out.writeInt8(c[6], o + 9); out.writeUInt8(c[7], o + 10); out.writeUInt8(c[8], o + 11) })
  I.forEach((n, k) => wide ? out.writeUInt32LE(n, 20 + V.length * 12 + k * 4) : out.writeUInt16LE(n, 20 + V.length * 12 + k * 2)); return out
}
/** Point between two corners; the same from both sides, so that neighbours keep a common edge. The class of a kerb (two low bits of `wear`) is never mixed. */
function between(a, b, axis, at) {
  if (a[0] > b[0] || a[0] === b[0] && a[2] > b[2]) [a, b] = [b, a]
  const t = (at - a[axis]) / (b[axis] - a[axis]), c = a.map((v, k) => k === 3 ? v : v + (b[k] - v) * t); c[axis] = at; c[8] = (a[8] & 3) === (b[8] & 3) ? (Math.round(c[8]) & 252 | a[8] & 3) : a[8]; return c
}
/** The part of a polygon with side * (coordinate - at) >= 0. */
export function half(poly, axis, at, side) {
  const out = []; for (let k = 0; k < poly.length; k++) { const a = poly[k], b = poly[(k + 1) % poly.length], p = side * (a[axis] - at), q = side * (b[axis] - at); if (p >= 0) out.push(a); if (p > 0 && q < 0 || p < 0 && q > 0) out.push(between(a, b, axis, at)) } return out
}
export const fan = poly => { const out = []; for (let k = 1; k + 1 < poly.length; k++) { const t = [poly[0], poly[k], poly[k + 1]], A = [0, 1, 2].map(i => t[1][i] - t[0][i]), B = [0, 1, 2].map(i => t[2][i] - t[0][i]); if (Math.hypot(A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]) > 1e-5) out.push(t) } return out }
/** Cuts triangles into tiles of 256 m. */
export function tiled(tris, into = new Map()) {
  for (const t of tris) {
    const X = t.map(v => v[0]), Z = t.map(v => v[2]), i0 = Math.floor(Math.min(...X) / TILE), i1 = Math.ceil(Math.max(...X) / TILE) - 1, j0 = Math.floor(Math.min(...Z) / TILE), j1 = Math.ceil(Math.max(...Z) / TILE) - 1
    for (let i = i0; i <= Math.max(i0, i1); i++) for (let j = j0; j <= Math.max(j0, j1); j++) { let p = t; if (i1 > i0) p = half(half(p, 0, i * TILE, 1), 0, (i + 1) * TILE, -1); if (j1 > j0) p = half(half(p, 2, j * TILE, 1), 2, (j + 1) * TILE, -1); if (p.length < 3) continue; const k = i + '_' + j, l = into.get(k); if (l) l.push(...fan(p)); else into.set(k, fan(p)) }
  }
  return into
}
/** Street furniture (PRP1): rows [kind, x, y, z, heading 0..65535, scale raw, seed, extra, second extra or -32768], world metres. */
export function readProps(p) {
  const u = own(read(p)), d = new DataView(u), n = d.getUint32(4, true), nt = d.getUint32(8, true), tiles = []; let o = 12; for (let t = 0; t < nt; t++, o += 8) tiles.push([d.getInt16(o, true), d.getInt16(o + 2, true), d.getUint32(o + 4, true)])
  const a = o, c = k => a + n * 4 + n * 2 * k, rows = []; let q = 0; for (const [i, j, m] of tiles) for (const end = q + m; q < end; q++) rows.push([d.getUint16(c(0) + q * 2, true), (i + d.getUint16(c(1) + q * 2, true) / 65535) * TILE, d.getInt16(c(3) + q * 2, true) / 100, (j + d.getUint16(c(2) + q * 2, true) / 65535) * TILE, d.getUint16(c(4) + q * 2, true), d.getUint16(c(5) + q * 2, true), d.getUint16(c(6) + q * 2, true), d.getFloat32(a + q * 4, true), d.getInt16(c(7) + q * 2, true)]); return rows
}
export function propsBytes(rows) {
  const by = new Map(); for (const r of rows) { const i = Math.floor(r[1] / TILE), j = Math.floor(r[3] / TILE), k = i + '_' + j, l = by.get(k); if (l) l[2].push(r); else by.set(k, [i, j, [r]]) }
  const T = [...by.values()], n = rows.length, out = Buffer.alloc(12 + T.length * 8 + n * 20); out.write('PRP1', 0, 'latin1'); out.writeUInt32LE(n, 4); out.writeUInt32LE(T.length, 8); let o = 12; for (const [i, j, l] of T) { out.writeInt16LE(i, o); out.writeInt16LE(j, o + 2); out.writeUInt32LE(l.length, o + 4); o += 8 }
  const c = k => o + n * 4 + n * 2 * k; let q = 0; for (const [i, j, l] of T) for (const r of l) { out.writeFloatLE(r[7], o + q * 4); out.writeUInt16LE(r[0], c(0) + q * 2); out.writeUInt16LE(Math.round((r[1] / TILE - i) * 65535), c(1) + q * 2); out.writeUInt16LE(Math.round((r[3] / TILE - j) * 65535), c(2) + q * 2); out.writeInt16LE(Math.round(r[2] * 100), c(3) + q * 2); [4, 5, 6].forEach(k => out.writeUInt16LE(r[k], c(k) + q * 2)); out.writeInt16LE(r[8], c(7) + q * 2); q++ } return out
}
/** Tools for ground that is cut along a seam: the line where coordinate `axis` (0 x, 2 z) is `at`. `height`: the ground there, which both sides take over. */
export function seamAt(axis, at, height) {
  const o = 2 - axis, on = v => Math.abs(v[axis] - at) < .003, RAISE = new Map(SURFACES.map(s => [s.id, s.raise]))
  /** the steps in which a tile keeps places along the seam: both sides have to round alike. `j`: number of the tile along the seam */ const fine = (z, j) => j * TILE + Math.round((z - j * TILE) / TILE * 65535) / 65535 * TILE
  return {
    snap: (t, j) => t.map(v => { if (!on(v)) return v; const c = v.slice(); c[axis] = at; c[o] = fine(v[o], j); return c }),
    /** Corners along the seam: a metre apart and wherever one of the sides has one. */ marksOf: (sides, j) => [...new Set([...sides.flat().flat().filter(on).map(v => v[o]), ...Array.from({ length: 257 }, (_, k) => fine(j * TILE + k, j))])],
    /** Both sides end on exactly the same line: at the height of the ground there, plus what the surface stands above it, with a corner at every mark. Otherwise a hairline shows. */
    welded: (tris, marks) => tris.flatMap(t => {
      if (t.every(on)) return [] // a sliver of the cut that stands on the line: it has no area
      const k = [0, 1, 2].find(k => on(t[k]) && on(t[(k + 1) % 3]) && Math.abs(t[k][o] - t[(k + 1) % 3][o]) > .01); if (k === undefined) return [t]
      const a = t[k], b = t[(k + 1) % 3], c = t[(k + 2) % 3], lo = Math.min(a[o], b[o]), hi = Math.max(a[o], b[o]), cuts = marks.filter(z => z > lo + 1e-4 && z < hi - 1e-4).map(z => { const f = (z - a[o]) / (b[o] - a[o]), v = a.map((q, i) => i === 3 || i === 8 ? q : q + (b[i] - q) * f); v[axis] = at; v[o] = z; return [f, v] }).sort((p, q) => p[0] - q[0]).map(q => q[1]), line = [a, ...cuts, b]
      return line.slice(1).map((v, i) => [line[i], v, c])
    }).map(t => t.map(v => { if (!on(v)) return v; const y = height(...(axis ? [v[0], at] : [at, v[2]])) + (RAISE.get(v[3]) ?? 0); if (Math.abs(v[1] - y) > .07) return v; const c = v.slice(); c[1] = y; return c })),
    /** A short wall down from every edge that lies on the seam: where a kerb of one side meets the road of the other nobody looks under the ground. */
    lips: tris => tris.flatMap(t => [0, 1, 2].flatMap(k => { const a = t[k], b = t[(k + 1) % 3]; if (!on(a) || !on(b) || Math.abs(a[o] - b[o]) < .01) return []; const side = v => { const c = v.slice(); c[5] = c[6] = 0; c[axis ? 6 : 5] = t[(k + 2) % 3][axis] > at ? -127 : 127; return c }, low = v => { const c = side(v); c[1] -= .45; return c }; return [[side(a), side(b), low(b)], [side(a), low(b), low(a)]] })),
  }
}
