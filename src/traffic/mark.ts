// Puts places on the links: bus stops, speed breakers, stretches under a flyover, campuses, the cable bridge. Pure.
import { MIYAPUR } from '../districts/active.ts'
import type { RoadEdge, RoadGraph } from '../core/roads.ts'
import { BUS_STOPS } from './places.ts'
import type { TrafficSim } from './sim.ts'
import { AREA } from './types.ts'

interface DeckLike { kind: string; pts: readonly (readonly number[])[]; w: number; edge?: number; edges?: number[] }
const add = (m: Map<number, number[]>, k: number, v: number) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]) }
/** guess: rings round the centres of the IT parks (places.md); roads inside them carry the campus mix. */
const CAMPUS: readonly [number, number, number][] = MIYAPUR ? [] : [[-78, -245, 420], [-179, 713, 230], [-200, -1560, 160]]
/** `places`: bus stops as the street furniture has them (world/scatter/props_places.json); without them the table in places.ts. */
export interface StopPlace { x: number; z: number; h: number; y?: number; edge: number; s: number; dir: number }
/** A boom at an office gate; `both`: one arm across the whole lane. */
export interface GatePlace extends StopPlace { id: string; both: boolean; x: number; z: number }
const spot = { x: 0, y: 0, z: 0, tx: 0, tz: 0, lo: 0, hi: 0, slope: 0 }
/** Where along a link the post at x, z stands: the arm lies across the road there. `s` of the gates is up to 5 m before it. */
function beside(net: TrafficSim['net'], link: number, s: number, x: number, z: number) { let best = 1e9, at = s; for (let u = Math.max(0, s - 12); u <= Math.min(net.len[link], s + 12); u += 0.25) { net.at(link, u, 0, spot); const d = Math.hypot(spot.x - x, spot.z - z); if (d < best) { best = d; at = u } } return at }
/** Where a gate or stop lies on the roads there are now. Its file names an edge by number, and numbers shift whenever the roads are baked anew: if that edge does not pass the place, take the road of the same direction nearest to it. */
export function home(g: RoadGraph, q: { x: number; z: number; y?: number; h: number; edge: number; s: number; dir: number; /** an arm across the whole lane: the direction does not matter */ both?: boolean }): { edge: number; s: number; dir: number } | null {
  if (q.edge >= 0 && q.edge < g.edges.length) { const p = g.point(q.edge, q.s, 0, { edge: 0, s: 0, side: 0, dist: 0, x: 0, y: 0, z: 0, heading: 0 }); if (Math.hypot(p.x - q.x, p.z - q.z) < 9 && along(p.heading, q) > 0.9) return q }
  let best: { edge: number; s: number; dir: number } | null = null, D = 9
  const r = g.nearest(q.x, q.z, 9, q.y, e => { if (e.cls === 'foot' || e.tunnel) return false; let c = 0; for (let i = 0; i + 1 < e.pts.length; i++) { const a = e.pts[i], b = e.pts[i + 1], t = Math.atan2(b[0] - a[0], -(b[2] - a[2])), dx = (a[0] + b[0]) / 2 - q.x, dz = (a[2] + b[2]) / 2 - q.z; if (Math.hypot(dx, dz) < 9 + Math.hypot(b[0] - a[0], b[2] - a[2]) / 2) c = Math.max(c, e.oneway && !q.both ? Math.cos(t - q.h * Math.PI / 180) : Math.abs(Math.cos(t - q.h * Math.PI / 180))) } return c > 0.8 })
  if (r && r.dist < D) { D = r.dist; best = { edge: r.edge, s: r.s, dir: g.edges[r.edge].oneway && !q.both || Math.cos(r.heading - q.h * Math.PI / 180) > 0 ? 1 : -1 } } return best
}
const along = (heading: number, q: { h: number; dir: number }) => Math.cos(heading + (q.dir > 0 ? 0 : Math.PI) - q.h * Math.PI / 180)
export function mark(s: TrafficSim, bumps: readonly number[][], decks: readonly DeckLike[], places: readonly StopPlace[] | null = null, gates: readonly GatePlace[] = []) {
  const { net } = s, g = net.g, all = [0, 1]; s.stops.clear(); s.bumps.clear(); s.shelter.clear(); let nStops = 0, nBumps = 0
  const drive = (e: RoadEdge) => e.cls !== 'foot' && !e.tunnel
  const stop = (l: { link: number; s: number } | null) => { if (!l || net.con[l.link] || net.len[l.link] < 34) return; add(s.stops, l.link, Math.max(16, Math.min(net.len[l.link] - 14, l.s))); nStops++ }
  if (places) for (const o of places) { const q = home(g, o); if (q) stop(net.onLink(q.edge, q.dir > 0 ? 0 : 1, q.s)) }
  else for (const [x, z] of BUS_STOPS) { // buses stop on their left: take the direction that has the stop on that side
    const q = g.nearest(x, z, 28, undefined, e => drive(e) && !e.bridge && /primary|secondary|tertiary|trunk/.test(e.cls)); if (!q) continue; const e = g.edges[q.edge]
    for (const d of all) { if (e.oneway ? d === 1 : (d === 0) !== q.side < 0) continue; stop(net.onLink(q.edge, d, q.s)) }
  }
  for (const [x, z] of bumps) { const q = g.nearest(x, z, 6, undefined, drive); if (!q) continue; for (const d of all) { const l = net.onLink(q.edge, d, q.s); if (l && l.s > 0 && l.s < net.len[l.link]) { add(s.bumps, l.link, l.s); nBumps++ } } }
  for (const l of s.stops.values()) l.sort((a, b) => a - b); for (const l of s.bumps.values()) l.sort((a, b) => a - b)
  // Under a deck: points every few metres, joined to stretches.
  const under = new Map<number, number[]>()
  for (const d of decks) if (d.kind === 'flyover' || d.kind === 'metro') d.pts.forEach(p => { for (const off of [-0.5, 0.5]) { const q = g.nearest(p[0], p[2], d.w / 2 + 1, undefined, e => drive(e) && !e.bridge); void off; if (!q || p[1] - q.y < 4.5 || p[1] - q.y > 14) continue; for (const k of all) { const l = net.onLink(q.edge, k, q.s); if (l) add(under, l.link, l.s) } } })
  under.forEach((v, l) => { v.sort((a, b) => a - b); let a = v[0], b = a; const out: number[] = []; for (const q of [...v.slice(1), 1e9]) { if (q - b > 14) { if (b - a > 8) out.push(a, b); a = q } b = q } if (out.length) s.shelter.set(l, out) })
  const bridge = new Set(decks.filter(d => d.kind === 'cable').flatMap(d => d.edges ?? (d.edge !== undefined ? [d.edge] : [])))
  for (let l = 0; l < net.nLinks; l++) { if (net.con[l]) continue; const p = net.at(l, net.len[l] / 2, 0, { x: 0, y: 0, z: 0, tx: 0, tz: 0, lo: 0, hi: 0, slope: 0 }); if (net.chainInfo(l).halves.some(h => bridge.has(h >> 1))) s.area[l] = AREA.BRIDGE; else if (net.rank[l] <= 3 && CAMPUS.some(c => Math.hypot(c[0] - p.x, c[1] - p.z) < c[2])) s.area[l] = AREA.CAMPUS }
  s.booms.clear(); s.boomId.length = 0; for (const o of gates) { const q = home(g, o); if (!q) continue; const k = s.boomId.length; s.boomId.push(o.id); for (const d of o.both ? all : [q.dir > 0 ? 0 : 1]) { const l = net.onLink(q.edge, d, q.s); if (l && !net.con[l.link]) { const b = s.booms.get(l.link), at = beside(net, l.link, l.s, o.x, o.z); if (b) b.push(at, k); else s.booms.set(l.link, [at, k]) } } }
  s.gateRoads(); s.busRoads(); return { gates: s.boomId.length, stops: nStops, bumps: nBumps, shelters: s.shelter.size }
}
