// The packed list of plants, `world/scatter/plants_all.bin` (written by pack() in pipeline/scatter_plants.py): taken apart, put together again, and the lists of several areas read as one.
// PLT3: counts per 32 m cell, then one plane per byte: x and z inside the cell, height difference to the plant before (2 cm, zigzag, two bytes), kind, turn, scale (128 more: half bare); then how green
// 16 m squares are (288 x 320 from the corner of the list's own area), the rings that landmarks keep clear, LOP1 (trees lopped over a lane) and PAV1 (floors that landmarks lay).
export const CELL = 32, MAGIC = 0x33544c50, GREEN = { nx: 288, nz: 320, step: 16 }
export interface Plants {
  n: number; x0: number; z0: number; /** cells of 32 m */ nx: number; nz: number; many: Uint16Array; px: Uint8Array; pz: Uint8Array; /** height in units of 2 cm */ y: Int32Array; kind: Uint8Array; turn: Uint8Array; scale: Uint8Array
  green: Uint8Array | null; rings: { p: Float32Array; paved: boolean }[]; /** per plant: 0, or how it is lopped */ lop: Uint16Array; /** 8 m blocks: i, j and 32 bytes of 0.5 m cells */ floors: { i: number; j: number; bits: Uint8Array }[]
}
export function unpackPlants(raw: ArrayBuffer): Plants {
  const v = new DataView(raw); if (v.getUint32(0, true) !== MAGIC) throw new Error('plants_all.bin is of another format')
  const n = v.getUint32(4, true), x0 = v.getFloat32(8, true), z0 = v.getFloat32(12, true), nx = Math.round(v.getFloat32(16, true) / CELL), nz = Math.round(v.getFloat32(20, true) / CELL), B = 24 + 2 * nx * nz, P = (k: number) => new Uint8Array(raw, B + k * n, n)
  const lo = P(2), hi = P(3), y = new Int32Array(n); for (let i = 0, q = 0; i < n; i++) { const d = lo[i] | hi[i] << 8; y[i] = q += d & 1 ? -(d + 1 >> 1) : d >> 1 }
  const o: Plants = { n, x0, z0, nx, nz, many: new Uint16Array(raw, 24, nx * nz), px: P(0), pz: P(1), y, kind: P(4), turn: P(5), scale: P(6), green: null, rings: [], lop: new Uint16Array(n), floors: [] }, G = B + 7 * n, R = G + GREEN.nx * GREEN.nz
  if (raw.byteLength >= R) o.green = new Uint8Array(raw, G, GREEN.nx * GREEN.nz)
  if (raw.byteLength > R + 2) {
    let a = R + 2; for (let k = v.getUint16(R, true); k > 0; k--) { const m = v.getUint16(a, true), paved = v.getUint16(a + 2, true) > 0, p = new Float32Array(m * 2); a += 4; for (let i = 0; i < m * 2; i++, a += 4) p[i] = v.getFloat32(a, true); o.rings.push({ p, paved }) }
    if (raw.byteLength >= a + 8 && v.getUint32(a, true) === 0x31504f4c) { const m = v.getUint32(a + 4, true), b = new Uint8Array(raw, a + 8); for (let i = 0, at = 0; i < m; i++) { at += b[i] | b[m + i] << 8; if (at < n) o.lop[at] = 16384 | b[2 * m + i] | b[3 * m + i] << 8 } a += 8 + 4 * m }
    if (raw.byteLength >= a + 8 && v.getUint32(a, true) === 0x31564150) { const m = v.getUint32(a + 4, true); for (let i = 0, q = a + 8; i < m; i++, q += 36) o.floors.push({ i: v.getInt16(q, true), j: v.getInt16(q + 2, true), bits: new Uint8Array(raw, q + 4, 32) }) }
  }
  return o
}
export function packPlants(o: Plants): Uint8Array {
  const lopped: number[] = []; for (let i = 0, at = 0; i < o.n; i++) if (o.lop[i]) { if (i - at > 65535) throw new Error('lopped trees too far apart in the list'); lopped.push(i - at, o.lop[i] & 16383); at = i }
  const m = lopped.length / 2, tail = o.rings.length > 0 || m > 0 || o.floors.length > 0, size = 24 + 2 * o.nx * o.nz + 7 * o.n + (o.green || tail ? GREEN.nx * GREEN.nz : 0) + (tail ? 2 + o.rings.reduce((s, r) => s + 4 + r.p.length * 4, 0) + 8 + 4 * m + (o.floors.length ? 8 + 36 * o.floors.length : 0) : 0)
  const out = new Uint8Array(size), v = new DataView(out.buffer); v.setUint32(0, MAGIC, true); v.setUint32(4, o.n, true); [o.x0, o.z0, o.nx * CELL, o.nz * CELL].forEach((q, i) => v.setFloat32(8 + 4 * i, q, true)); o.many.forEach((c, i) => v.setUint16(24 + 2 * i, c, true))
  const B = 24 + 2 * o.nx * o.nz, n = o.n; out.set(o.px, B); out.set(o.pz, B + n); out.set(o.kind, B + 4 * n); out.set(o.turn, B + 5 * n); out.set(o.scale, B + 6 * n); for (let i = 0, was = 0; i < n; i++) { const d = o.y[i] - was, z = d < 0 ? -2 * d - 1 : 2 * d; if (z > 65535) throw new Error('plants: too great a step in height'); was = o.y[i]; out[B + 2 * n + i] = z & 255; out[B + 3 * n + i] = z >> 8 }
  let a = B + 7 * n; if (o.green) out.set(o.green, a); if (!tail) return out; a += GREEN.nx * GREEN.nz; v.setUint16(a, o.rings.length, true); a += 2
  for (const r of o.rings) { v.setUint16(a, r.p.length / 2, true); v.setUint16(a + 2, r.paved ? 1 : 0, true); a += 4; for (const q of r.p) { v.setFloat32(a, q, true); a += 4 } }
  v.setUint32(a, 0x31504f4c, true); v.setUint32(a + 4, m, true); a += 8; for (let i = 0; i < m; i++) { const d = lopped[2 * i], l = lopped[2 * i + 1]; out[a + i] = d & 255; out[a + m + i] = d >> 8; out[a + 2 * m + i] = l & 255; out[a + 3 * m + i] = l >> 8 } a += 4 * m
  if (o.floors.length) { v.setUint32(a, 0x31564150, true); v.setUint32(a + 4, o.floors.length, true); a += 8; for (const f of o.floors) { v.setInt16(a, f.i, true); v.setInt16(a + 2, f.j, true); out.set(f.bits, a + 4); a += 36 } }
  return out
}
