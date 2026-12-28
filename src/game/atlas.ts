// Where one really stops for a place: the nearest road one can ride to, and a spot at its left edge for the person or the marker. Pure.
import { MIYAPUR, SECTION } from '../districts/active.ts'
import { pickups } from '../districts/miyapur/curbs.ts'
import type { OnRoad, RoadGraph } from '../core/roads.ts'
import { toX, toZ } from '../core/geo.ts'
import { PLACES, type Place } from './places.ts'
import { Router, type Spot } from './route.ts'
export interface Halt extends Spot { id: string; /** road centre */ x: number; y: number; z: number; /** marker, at the left edge of the road */ mx: number; mz: number; /** direction of the road there, degrees */ heading: number; /** half the road's width */ hw: number; /** metres from the mapped place to the road */ off: number; deck?: boolean }
const PUBLIC = /^(trunk|primary|secondary|tertiary|residential|link)$/
/** `beside`: metres from the edge of the road to the marker, negative = on the road. Prefers a public road over a private drive, unless the drive is much nearer. */
export function halt(r: Router, id: string, x: number, z: number, deck = false, beside = deck ? -0.7 : 0.9): Halt {
  const g = r.g; let h: OnRoad | null = null
  if (r.ready) {
    if (deck) h = g.nearest(x, z, 60, undefined, e => r.open(e) && e.bridge)
    else { const a = g.nearest(x, z, 110, undefined, e => r.open(e) && !e.bridge && !e.tunnel && PUBLIC.test(e.cls)), b = g.nearest(x, z, 170, undefined, e => r.open(e) && !e.bridge && !e.tunnel); h = a && (!b || a.dist < b.dist + 40) ? a : b }
  }
  if (!h) return { id, x, y: 0, z, mx: x, mz: z, heading: 0, hw: 4, off: 0, deck }
  const e = g.edges[h.edge], hw = (e.w || 7) / 2
  // Left of the direction of travel on a one-way road. On a two-way road, the side the place lies on.
  const side = e.oneway ? -1 : h.side > 0 ? 1 : -1, out = hw + beside, s = Math.sin(h.heading), c = Math.cos(h.heading)
  return { id, x: h.x, y: h.y, z: h.z, mx: h.x + c * side * out, mz: h.z + s * side * out, heading: h.heading * 180 / Math.PI, hw, off: h.dist, deck }
}
/** Spots where people wait that are not sights of their own. The lake gate is on the carriageway that runs from Inorbit straight on to the bridge (OSM way 852638378, node 7953746170). */
export const SPOTS: Record<string, { lat: number; lon: number }> = SECTION ? {} : { 'lake-gate': { lat: 17.4325859, lon: 78.386343 } }
export class Atlas {
  readonly halts = new Map<string, Halt>()
  constructor(r: Router, places: readonly Place[] = PLACES) {
    for (const p of places) {
      const curb = MIYAPUR ? pickups[p.id] : undefined
      this.halts.set(p.id, curb ? halt(r,p.id,curb[0],curb[1],false,curb[2]) : halt(r,p.id,p.x,p.z,p.deck))
    }
    for (const k in SPOTS) this.halts.set(k, halt(r,k,toX(SPOTS[k].lon),toZ(SPOTS[k].lat)))
  }
  /** Parking and the game share one immutable set of destinations. */
  private static cache = new WeakMap<RoadGraph,Atlas>()
  static of(g:RoadGraph, r?:Router) {
    let atlas=Atlas.cache.get(g)
    if (!atlas) {
      atlas=new Atlas(r ?? new Router(g))
      if (g.edges.length) Atlas.cache.set(g,atlas)
    }
    return atlas
  }
  get(id: string) { const h = this.halts.get(id); if (!h) throw new Error('no halt ' + id); return h }
}
