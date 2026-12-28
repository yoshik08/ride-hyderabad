// Landmarks of a neighbouring area are written in metres round the middle of that area. Here, and only here, they are moved into the metres of the city: they go on seeing their own coordinates
// (ground heights, solids, the player), and everybody else sees them where they stand.
import type { Solids } from '../core/solids'
import type { Ctx } from '../core/types'
import type { Landmark, Part } from './index.ts'
type Way = readonly [number, number]
function solidsOf(s: Solids, [dx, dz]: Way): Solids {
  const v = Object.create(s) as Solids; v.addWall = (x0, z0, x1, z1, lo, hi, k) => s.addWall(x0 + dx, z0 + dz, x1 + dx, z1 + dz, lo, hi, k); v.addCircle = (x, z, r, lo, hi, k) => s.addCircle(x + dx, z + dz, r, lo, hi, k)
  v.begin = o => s.begin(o); v.end = () => s.end(); v.remove = o => s.remove(o); v.query = (x, z, r) => s.query(x + dx, z + dz, r); v.ray = (x, y, z, a, b, m) => s.ray(x + dx, y, z + dz, a, b, m); return v
}
const views = new WeakMap<Ctx, Map<string, Ctx>>()
/** The context as an area sees it whose middle lies at `by`. */
export function seenFrom(ctx: Ctx, by: Way): Ctx {
  let m = views.get(ctx); if (!m) views.set(ctx, m = new Map()); const k = by.join(), have = m.get(k); if (have) return have
  const [dx, dz] = by, v = Object.create(ctx) as Ctx, g = ctx.ground, p = ctx.player
  if (g) { const w = Object.create(g); w.base = (x: number, z: number) => g.base(x + dx, z + dz); w.at = (x: number, z: number, y?: number) => g.at(x + dx, z + dz, y); w.surfaceAt = (x: number, z: number) => g.surfaceAt(x + dx, z + dz); w.waterAt = (x: number, z: number, s?: number) => g.waterAt(x + dx, z + dz, s); Object.defineProperty(v, 'ground', { value: w }) }
  if (p) { const w = Object.create(p); Object.defineProperty(w, 'x', { get: () => p.x - dx }); Object.defineProperty(w, 'z', { get: () => p.z - dz }); Object.defineProperty(v, 'player', { value: w }) }
  if (ctx.solids) Object.defineProperty(v, 'solids', { value: solidsOf(ctx.solids, by) })
  m.set(k, v); return v
}
export function shifted(l: Landmark, by: Way): Landmark {
  if (!by[0] && !by[1]) return l; const c = (ctx: Ctx) => seenFrom(ctx, by), part = (f: Part): Part => (m, ctx, y) => f(m, c(ctx), y)
  return {
    id: l.id, name: l.name, r: l.r, reach: l.reach, closeReach: l.closeReach, at: [l.at[0] + by[0], l.at[1] + by[1]], far: (m, ctx, y) => l.far(m, c(ctx), y), near: (m, ctx, y) => l.near(m, c(ctx), y), parts: l.parts?.map(part), closeParts: l.closeParts?.map(part),
    ...(l.close ? { close: (m, ctx, y) => l.close!(m, c(ctx), y) } : {}), ...(l.solids ? { solids: (s, ctx, y) => l.solids!(solidsOf(s, by), c(ctx), y) } : {}), ...(l.update ? { update: (dt, ctx) => l.update!(dt, c(ctx)) } : {}), ...(l.extra ? { extra: (ctx, y) => l.extra!(c(ctx), y) } : {}),
  } as Landmark
}
type Module = { default?: Landmark; each?: Landmark[] }
/** Loaders of a neighbour's landmark modules that hand them over in their place. */
export const moved = (files: Record<string, () => Promise<Module>>, by: Way): Record<string, () => Promise<Module>> => Object.fromEntries(Object.entries(files).map(([k, f]) => [k, async () => { const m = await f(); return { ...(m.default ? { default: shifted(m.default, by) } : {}), ...(m.each ? { each: m.each.map(l => shifted(l, by)) } : {}) } }]))
