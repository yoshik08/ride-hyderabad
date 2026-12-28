import type { Ctx } from '../../core/types.ts'
import { clamp, toLat, toLon } from '../../core/geo.ts'
import { MIYAPUR, start } from '../../districts/active.ts'

/** Place the rider in the left lane approaching the stop. Both the
 * stamp book and map search go through this route. */
export function dropPoint(ctx: Pick<Ctx,'roads'>, p: { x: number; z: number; id?: string }) {
  // A perpendicular approach frames the school gate.
  if (MIYAPUR && p.id === 'mdav') return { ...start, y: undefined }
  const R = ctx.roads
  const r = R.nearest(p.x, p.z, 260, undefined, e => !/foot|service/.test(e.cls) && !e.tunnel && e.len > 12)
    ?? R.nearest(p.x, p.z, 600, undefined, e => e.cls !== 'foot')
  if (!r) return { lat: toLat(p.z), lon: toLon(p.x), heading: 0, y: undefined }
  const e = R.edges[r.edge]
  const back = Math.min(45, e.len / 2)
  const fwd = e.oneway || r.s > e.len / 2
  const s = clamp(fwd ? r.s - back : r.s + back, 2, e.len - 2)
  const lane = e.oneway ? -e.w * .22 : (fwd ? -1 : 1) * e.w * .25
  const o = { edge: 0, s: 0, side: 0, dist: 0, x: 0, y: 0, z: 0, heading: 0 }
  R.point(r.edge, s, lane, o)
  return { lat: toLat(o.z), lon: toLon(o.x), heading: (o.heading * 180 / Math.PI + (fwd ? 0 : 180) + 360) % 360, y: o.y + 1 }
}
