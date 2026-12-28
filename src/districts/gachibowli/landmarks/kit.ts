// Small kit for the landmarks of Gachibowli: walls with windows that have depth, roofs with a parapet, solids round a plan. All in world metres (x east, z south).
import type { Look, Mesher } from '../../../core/mesh'
import type { Solids } from '../../../core/solids'
import type { Ctx } from '../../../core/types'
import type { Landmark, Part } from '../../../landmarks'
export type P = readonly [number, number]
export type Draw = (m: Mesher, ctx: Ctx, near: boolean) => void
/** Turns a plan so that the outside lies to the right of the way round, as Mesher.wall wants it. */
export const plan = (p: readonly P[]): readonly P[] => { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return a < 0 ? p : [...p].reverse() }
export const rect = (x0: number, z0: number, x1: number, z1: number): P[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]
export const ring = (x: number, z: number, r: number, n = 24, rz = r): P[] => Array.from({ length: n }, (_, i) => [x + Math.cos(i / n * 2 * Math.PI) * r, z + Math.sin(i / n * 2 * Math.PI) * rz] as P)
/** Frame on a wall from a to b: x along it, y up, z outwards. */
export const along = (m: Mesher, a: P, b: P, f: (len: number) => void) => { const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz); if (L < 0.05) return; m.push().move(a[0], 0, a[1]).turn(Math.atan2(dz, dx) * 180 / Math.PI); f(L); m.pop() }
export interface Skin { /** storey height, metres */ fh: number; /** width of one bay */ bay: number; /** width of the wall between two windows; 0 = none */ pier: number; /** height of the closed band per storey */ band: number; /** how deep the glass lies */ deep: number; wall: Look; glass: readonly [number, number]; lit?: number; seed?: number }
/** One wall: a pane of glass behind a lattice of bands and piers. */
export function face(m: Mesher, a: P, b: P, y0: number, y1: number, s: Skin, near: boolean) {
  along(m, a, b, L => {
    const n = Math.max(1, Math.round(L / s.bay)), k = Math.max(1, Math.round((y1 - y0) / s.fh)), fh = (y1 - y0) / k, w = L / n, d = -s.deep, t = 0.05
    m.glass(s.glass[0], s.glass[1], s.lit ?? 0.5, s.seed ?? 7, { spandrel: 0.1 }).quad([0, y0, d], [L, y0, d], [L, y1, d], [0, y1, d], 0, 0, n, k); m.look(s.wall)
    for (let i = 0; i <= k; i++) { const lo = i ? y0 + i * fh - s.band * 0.55 : y0, hi = i < k ? y0 + i * fh + s.band * 0.45 : y1; m.quad([0, lo, 0], [L, lo, 0], [L, hi, 0], [0, hi, 0]); if (near && s.deep > 0.1) { if (i < k) m.quad([0, hi, 0], [L, hi, 0], [L, hi, d], [0, hi, d]); if (i) m.quad([0, lo, d], [L, lo, d], [L, lo, 0], [0, lo, 0]) } }
    if (s.pier > 0) for (let i = 0; i <= n; i++) { const x0 = Math.max(0, i * w - s.pier / 2), x1 = Math.min(L, i * w + s.pier / 2); m.quad([x0, y0, t], [x1, y0, t], [x1, y1, t], [x0, y1, t]); if (near) { if (x0 > 0) m.quad([x0, y0, d], [x0, y0, t], [x0, y1, t], [x0, y1, d]); if (x1 < L) m.quad([x1, y0, t], [x1, y0, d], [x1, y1, d], [x1, y1, t]) } }
  })
}
/** A body: feet below ground, walls with a skin (one for all, or by side), roof with a parapet. */
export function body(m: Mesher, p0: readonly P[], y0: number, y1: number, skin: Skin | ((a: P, b: P) => Skin | null), near: boolean, o: { roof?: number; parapet?: number; foot?: number } = {}) {
  const p = plan(p0), par = o.parapet ?? 1.1; let last: Skin | null = null
  p.forEach((a, i) => { const b = p[(i + 1) % p.length], s = typeof skin === 'function' ? skin(a, b) : skin; if (!s) return; last = s; face(m, a, b, y0, y1, s, near) })
  if (!last) return
  m.look((last as Skin).wall); if (o.foot) m.wall(p, y0 - o.foot, y0, true); m.wall(p, y1, y1 + par, true); if (near) m.wall([...p].reverse(), y1, y1 + par, true)
  m.look({ col: o.roof ?? 0xc9c4b8, rough: 0.95, age: 0.6 }).cap(p, y1 + 0.03)
}
/** Rows of tilted solar panels between two corners. */
export function solar(m: Mesher, x0: number, z0: number, x1: number, z1: number, y: number) { m.look({ col: 0x1c2a3e, rough: 0.25, metal: 0.3 }); for (let z = z0 + 1; z < z1 - 1; z += 3.2) m.quad([x0, y + 0.4, z + 1], [x1, y + 0.4, z + 1], [x1, y + 1.1, z - 0.8], [x0, y + 1.1, z - 0.8]) }
export function walls(s: Solids, p: readonly P[], y0: number, y1: number, closed = true) { for (let i = 0; i < p.length - (closed ? 0 : 1); i++) { const a = p[i], b = p[(i + 1) % p.length]; s.addWall(a[0], a[1], b[0], b[1], y0, y1) } }
/** A landmark drawn in world metres: the pieces with their small parts near by, without them from afar. */
export function landmark(id: string, name: string, at: [number, number], r: number, reach: number, pieces: readonly Draw[], solids: (s: Solids, ctx: Ctx, y: number) => void): Landmark {
  const part = (f: Draw, near: boolean): Part => (m, ctx, y) => { m.push().move(-at[0], -y, -at[1]); f(m, ctx, near); m.pop() }, near = pieces.map(f => part(f, true)), far = pieces.map(f => part(f, false))
  return { id, name, at, r, reach, far: (m, ctx, y) => { for (const f of far) f(m, ctx, y) }, near: near[0], parts: near.slice(1), solids }
}
