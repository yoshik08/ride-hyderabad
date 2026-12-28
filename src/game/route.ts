// Finding the way along roads.json. Pure: no three.js, no DOM. The search runs in slices, so a new route never costs a frame.
import { MIYAPUR } from '../districts/active.ts'
import type { OnRoad, RoadEdge, RoadGraph } from '../core/roads.ts'

export type Vehicle = 'cycle' | 'scooter' | 'bullet'
/** What an unhurried rider in this traffic manages, m/s: cruising speed, seconds lost at a signal on average, and per corner. */
export const PACE: Record<Vehicle, { v: number; signal: number; corner: number; climb: number }> = {
  cycle: { v: 4.7, signal: 9, corner: 1.5, climb: 0.55 },      // 17 km/h
  scooter: { v: 9.7, signal: 12, corner: 3, climb: 0.95 },     // 35 km/h
  bullet: { v: 10.6, signal: 12, corner: 3.2, climb: 1 },      // 38 km/h
}
/** Share of the posted speed one really rides at, by road class. */
const REAL: Record<string, number> = { trunk: 0.8, primary: 0.75, secondary: 0.75, tertiary: 0.75, link: 0.7, residential: 0.65, service: 0.6 }
const VEHS: Vehicle[] = ['cycle', 'scooter', 'bullet']
export const rideable = (e: RoadEdge) => e.cls !== 'foot'
export const edgeSpeed = (e: RoadEdge, veh: Vehicle) => Math.max(2.2, Math.min(PACE[veh].v, (e.kmh || 30) / 3.6 * (REAL[e.cls] ?? 0.65)))
const grade = (e: RoadEdge, rev: boolean) => { const a = e.pts[0], b = e.pts[e.pts.length - 1]; return (b[1] - a[1]) / Math.max(e.len, 8) * (rev ? -1 : 1) }
/** Seconds to ride an edge; climbs slow a bicycle, hardly a motor. */
export const edgeTime = (e: RoadEdge, veh: Vehicle, rev = false) => { const g = grade(e, rev), v = edgeSpeed(e, veh); return e.len / (g > 0.015 ? v * Math.max(PACE[veh].climb, 1 - (g - 0.015) * (veh === 'cycle' ? 12 : 1.5)) : v) }

/** A way to ride: points every few metres with the distance from the start. `sig` and `turns` count signals and corners. */
export interface Route { x: Float32Array; y: Float32Array; z: Float32Array; cum: Float32Array; n: number; len: number; sig: number; turns: number; /** seconds of riding without stops, for each vehicle */ ride: Record<Vehicle, number>; edges: number[]; /** distance along the last edge */ endS: number }
export interface Spot { x: number; z: number; /** height, to tell a flyover from the road below */ y?: number; /** only roads with this name */ road?: string; /** only decks */ deck?: boolean; /** exactly here: an edge and the distance along it, as given by `tip` */ edge?: number; s?: number }
/** The end of a route as the start of the next one, on the same side of the same road. */
export const tip = (r: Route): Spot => ({ x: r.x[r.n - 1], y: r.y[r.n - 1], z: r.z[r.n - 1], edge: r.edges[r.edges.length - 1], s: r.endS })

/** Expected seconds for a whole route, stops included. */
export const rideTime = (r: Route, veh: Vehicle) => r.ride[veh] + r.sig * PACE[veh].signal + r.turns * PACE[veh].corner
/** A fair limit: expected time plus a third, plus time to set off, rounded up to five seconds. */
export const fairLimit = (r: Route, veh: Vehicle, slack = 1.35, extra = 20) => Math.ceil((rideTime(r, veh) * slack + extra) / 5) * 5

interface End { edge: number; s: number }
const DEG = 180 / Math.PI

export class Router {
  readonly g: RoadGraph
  /** nodes from which every other one can be reached and left again (one-way streets respected) */ main: Uint8Array = new Uint8Array(0)
  private cost = new Float32Array(0); private from = new Int32Array(0); private stamp = new Int32Array(0); private shut = new Int32Array(0); private tick = 0
  private heap: number[] = []; private key: number[] = []; private goals: End[] = []; private tail: { edge: number; s: number; c: number; rev: boolean } | null = null
  private veh: Vehicle = 'scooter'; private a: End = { edge: 0, s: 0 }; private gx = 0; private gz = 0; private direct: End | null = null; private headRev = false; private last = 0
  busy = false
  constructor(g: RoadGraph) { this.g = g; this.mainland() }
  get ready() { return this.main.length > 0 }

  /** Largest set of nodes connected both ways, found from the best of a few starting points. */
  private mainland() {
    const g = this.g, N = g.nodes.length; if (!N) return
    const sweep = (from: number, fwd: boolean) => {
      const seen = new Uint8Array(N), q = [from]; seen[from] = 1
      while (q.length) { const n = q.pop()!; for (const id of (fwd ? g.out : g.in)[n]) { const e = g.edges[id]; if (!rideable(e)) continue; const m = e.a === n ? e.b : e.a; if (!seen[m]) { seen[m] = 1; q.push(m) } } }
      return seen
    }
    let best = 0; const big = g.edges.filter(e => e.cls === 'primary' || e.cls === 'secondary'), pick = big.length ? big : g.edges
    for (let k = 0; k < 5; k++) { const e = pick[Math.floor((k + 0.5) / 5 * pick.length)]; if (!e) continue; const f = sweep(e.a, true), b = sweep(e.a, false); let n = 0; for (let i = 0; i < N; i++) { f[i] &= b[i]; n += f[i] } if (n > best) { best = n; this.main = f } if (n > N * 0.5) break }
    this.cost = new Float32Array(N); this.from = new Int32Array(N); this.stamp = new Int32Array(N); this.shut = new Int32Array(N)
  }
  /** Can one ride there and back again? */
  open(e: RoadEdge) { return rideable(e) && this.main[e.a] === 1 && this.main[e.b] === 1 }
  private fits(e: RoadEdge, p: Spot) { return this.open(e) && (!p.road || e.name === p.road) && (!p.deck || e.bridge) }
  /** Nearest road point one can ride to. */
  snap(p: Spot, r = 60) { return this.g.nearest(p.x, p.z, r, p.y, e => this.fits(e, p)) }
  /** Ways to end at a spot: the nearest road and what else passes close by, such as the other carriageway. */
  private ends(p: Spot, r: number, more: number): End[] {
    const out: End[] = [], taken = new Set<number>(); let near = 0
    for (let k = 0; k < 4; k++) { const h = this.g.nearest(p.x, p.z, r, p.y, e => !taken.has(e.id) && this.fits(e, p)); if (!h) break; if (!k) near = h.dist; else if (h.dist > near + more) break; taken.add(h.edge); out.push({ edge: h.edge, s: h.s }) }
    return out
  }
  private rel(n: number, c: number, from: number) {
    if (this.stamp[n] === this.tick && c >= this.cost[n]) return
    this.stamp[n] = this.tick; this.cost[n] = c; this.from[n] = from
    const nd = this.g.nodes[n], f = c + Math.hypot(nd[0] - this.gx, nd[2] - this.gz) / PACE[this.veh].v * 0.9, H = this.heap, K = this.key; let i = H.length; H.push(n); K.push(f)
    while (i > 0) { const p = (i - 1) >> 1; if (K[p] <= f) break; H[i] = H[p]; K[i] = K[p]; i = p } H[i] = n; K[i] = f
  }
  private pop() {
    const H = this.heap, K = this.key, n = H[0], x = H.pop()!, k = K.pop()!, L = H.length
    if (L) { let i = 0; while (true) { let c = i * 2 + 1; if (c >= L) break; if (c + 1 < L && K[c + 1] < K[c]) c++; if (K[c] >= k) break; H[i] = H[c]; K[i] = K[c]; i = c } H[i] = x; K[i] = k }
    return n
  }
  /** Begin a search. `heading` in degrees picks the carriageway one is on and avoids a turn on the spot when that is no great detour. */
  begin(a: Spot, b: Spot, veh: Vehicle, heading = NaN, reach = 6): boolean {
    this.busy = false; if (!this.ready) return false
    const h = Number.isNaN(heading) ? null : heading / DEG, g = this.g
    let s = null as { edge: number; s: number; heading: number } | null
    if (a.edge !== undefined && a.s !== undefined) s = g.point(a.edge, a.s, 0, {} as OnRoad)
    else if (h !== null) s = g.nearest(a.x, a.z, 14, a.y, e => this.fits(e, a) && this.runs(e, a.x, a.z, h))
    s = s ?? this.snap(a, 160); if (!s) return false
    this.goals = this.ends(b, 160, reach); if (!this.goals.length) return false
    this.veh = veh; this.tick++; this.heap.length = this.key.length = 0; this.tail = null; this.direct = null
    this.gx = b.x; this.gz = b.z; this.a = { edge: s.edge, s: s.s }; const e = g.edges[s.edge], L = e.len || 1
    for (const q of this.goals) if (q.edge === s.edge && (q.s >= s.s - 1 || !e.oneway)) this.direct = q
    if (!this.direct) {
      const along = h === null ? 0 : Math.cos(h - s.heading)
      // On a narrow colony lane a U-turn may take several tries on a
      // phone. Prefer continuing around the block if it adds under 100 m.
      const back=MIYAPUR && e.w<=6.6 && Math.abs(along)>.75 ? 100/edgeSpeed(e,veh)+2*PACE[veh].corner : 6
      this.rel(e.b,edgeTime(e,veh)*(1-s.s/L)+(along<0 && !e.oneway ? back : 0),-1)
      if (!e.oneway) this.rel(e.a,edgeTime(e,veh,true)*s.s/L+(along>0 ? back : 0),-2)
    }
    this.busy = true; return true
  }
  /** Does this road run the way one faces? */
  private runs(e: RoadEdge, x: number, z: number, h: number) {
    if (!e.oneway) return true
    let bd = 1e9, hd = 0; for (let i = 0; i + 1 < e.pts.length; i++) { const p = e.pts[i], q = e.pts[i + 1], d = Math.hypot((p[0] + q[0]) / 2 - x, (p[2] + q[2]) / 2 - z); if (d < bd) { bd = d; hd = Math.atan2(q[0] - p[0], -(q[2] - p[2])) } }
    return Math.cos(hd - h) > -0.2
  }
  /** Work on the search: at most `n` nodes. Returns the route when it is there. `busy` false and null means there is none. */
  step(n = 60): Route | null {
    if (!this.busy) return null
    if (this.direct) { this.busy = false; const d = this.direct; return this.build([], this.a.edge, this.a.s, d.edge, d.s, false) }
    const g = this.g, v = this.veh
    while (n-- > 0) {
      if (!this.heap.length || (this.tail && this.key[0] >= this.tail.c)) { this.busy = false; return this.tail ? this.finish() : null }
      const u = this.pop(); if (this.shut[u] === this.tick) continue; this.shut[u] = this.tick
      const c = this.cost[u], wait = g.nodes[u][3] & 1 ? PACE[v].signal : 0, inH = this.arrive(u, this.from[u])
      for (const id of g.out[u]) {
        const e = g.edges[id]; if (!this.open(e)) continue
        const rev = e.a !== u, turn = 1 - Math.cos(this.leave(e, rev) - inH), base = c + wait + (turn > 1.7 ? 12 : turn > 0.36 ? PACE[v].corner : 0), t = edgeTime(e, v, rev)
        for (const q of this.goals) if (q.edge === id) { const k = base + t * (rev ? 1 - q.s / (e.len || 1) : q.s / (e.len || 1)); if (!this.tail || k < this.tail.c) { this.tail = { edge: id, s: q.s, c: k, rev }; this.last = u } }
        this.rel(rev ? e.a : e.b, base + t * (e.cls === 'service' ? 1.6 : 1), id)
      }
    }
    return null
  }
  /** Direction of setting off along an edge, and of coming in to a node. */
  private leave(e: RoadEdge, rev: boolean) { const p = e.pts, n = p.length, a = rev ? p[n - 1] : p[0], b = rev ? p[Math.max(0, n - 3)] : p[Math.min(n - 1, 2)]; return Math.atan2(b[0] - a[0], -(b[2] - a[2])) }
  private arrive(u: number, back: number) { const e = this.g.edges[back < 0 ? this.a.edge : back]; return this.leave(e, back === -1 || (back >= 0 && e.b === u)) + Math.PI }
  private finish(): Route {
    const g = this.g, list: { id: number; rev: boolean }[] = []; let u = this.last, k = this.from[u]
    while (k >= 0) { const e = g.edges[k], rev = e.b !== u; list.push({ id: k, rev }); u = rev ? e.b : e.a; k = this.from[u] }
    list.reverse(); this.headRev = k === -2; const t = this.tail!; return this.build(list, this.a.edge, this.a.s, t.edge, t.s, t.rev)
  }
  private build(mid: { id: number; rev: boolean }[], e0: number, s0: number, e1: number, s1: number, rev1: boolean): Route {
    const g = this.g, P: number[][] = [], ride: Record<Vehicle, number> = { cycle: 0, scooter: 0, bullet: 0 }, ids: number[] = [], tmp: any = {}; let sig = 0, turns = 0
    const part = (id: number, from: number, to: number) => {
      const e = g.edges[id], rev = to < from, lo = Math.min(from, to), hi = Math.max(from, to), pts: number[][] = []; ids.push(id)
      g.point(id, lo, 0, tmp); pts.push([tmp.x, tmp.y, tmp.z]); for (let i = 0; i < e.pts.length; i++) if (e.cum[i] > lo + 0.5 && e.cum[i] < hi - 0.5) pts.push(e.pts[i]); g.point(id, hi, 0, tmp); pts.push([tmp.x, tmp.y, tmp.z]); if (rev) pts.reverse()
      for (const v of VEHS) ride[v] += edgeTime(e, v, rev) * (hi - lo) / (e.len || 1)
      for (const p of pts) { const l = P[P.length - 1]; if (!l || Math.hypot(p[0] - l[0], p[2] - l[2]) > 0.3) P.push(p) }
    }
    const node = (n: number) => { if (g.nodes[n][3] & 1) sig++ }
    if (this.direct) part(e0, s0, s1)
    else {
      const A = g.edges[e0]; let u = this.headRev ? A.a : A.b; part(e0, s0, this.headRev ? 0 : A.len)
      for (const m of mid) { node(u); const e = g.edges[m.id]; part(m.id, m.rev ? e.len : 0, m.rev ? 0 : e.len); u = m.rev ? e.a : e.b }
      node(u); part(e1, rev1 ? g.edges[e1].len : 0, s1)
    }
    const n = P.length, r: Route = { x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), cum: new Float32Array(n), n, len: 0, sig, turns: 0, ride, edges: ids, endS: s1 }
    for (let i = 0; i < n; i++) { r.x[i] = P[i][0]; r.y[i] = P[i][1]; r.z[i] = P[i][2]; if (i) r.cum[i] = r.cum[i - 1] + Math.hypot(r.x[i] - r.x[i - 1], r.z[i] - r.z[i - 1]) }
    r.len = n ? r.cum[n - 1] : 0
    // Corners: heading change of more than 50 degrees within 24 m.
    let was = -99; for (let i = 1; i + 1 < n; i++) { let a = i, b = i; while (a > 0 && r.cum[i] - r.cum[a] < 12) a--; while (b < n - 1 && r.cum[b] - r.cum[i] < 12) b++; const h0 = Math.atan2(r.x[i] - r.x[a], -(r.z[i] - r.z[a])), h1 = Math.atan2(r.x[b] - r.x[i], -(r.z[b] - r.z[i])); if (1 - Math.cos(h1 - h0) > 0.36 && r.cum[i] - was > 24) { turns++; was = r.cum[i] } }
    r.turns = turns; return r
  }
  /** The whole search at once, for tests and tools. */
  find(a: Spot, b: Spot, veh: Vehicle = 'scooter', heading = NaN, reach = 6): Route | null { if (!this.begin(a, b, veh, heading, reach)) return null; let r: Route | null = null; while (this.busy && !(r = this.step(4000)));  return r }
  /** Routes from spot to spot, each beginning where the last one ended. Null when one is missing. */
  chain(spots: Spot[], veh: Vehicle = 'scooter', reach = 6): Route[] | null { const parts: Route[] = []; let a = spots[0]; for (let i = 1; i < spots.length; i++) { const r = this.find(a, spots[i], veh, NaN, reach); if (!r) return null; parts.push(r); a = tip(r) } return parts }
}
/** Joins routes end to end. */
export function join(parts: Route[]): Route {
  const n = parts.reduce((s, r) => s + r.n, 0), o: Route = { x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), cum: new Float32Array(n), n: 0, len: 0, sig: 0, turns: 0, ride: { cycle: 0, scooter: 0, bullet: 0 }, edges: [], endS: parts.length ? parts[parts.length - 1].endS : 0 }
  for (const r of parts) {
    for (let i = 0; i < r.n; i++) { const k = o.n, d = k ? Math.hypot(r.x[i] - o.x[k - 1], r.z[i] - o.z[k - 1]) : 0; if (k && d < 0.3) continue; o.x[k] = r.x[i]; o.y[k] = r.y[i]; o.z[k] = r.z[i]; o.cum[k] = k ? o.cum[k - 1] + d : 0; o.n++ }
    o.sig += r.sig; o.turns += r.turns; for (const v of VEHS) o.ride[v] += r.ride[v]; o.edges.push(...r.edges)
  }
  o.len = o.n ? o.cum[o.n - 1] : 0; return o
}
/** Where along a route one is. Looks near the last answer only, so it costs next to nothing. */
export class Follow {
  route: Route | null = null; i = 0; /** metres still to ride */ left = 0; /** metres off the line */ off = 0
  set(r: Route | null) { this.route = r; this.i = 0; this.left = r ? r.len : 0; this.off = 0 }
  update(x: number, y: number, z: number) {
    const r = this.route; if (!r || r.n < 2) return
    let best = 1e9, bi = this.i, bt = 0; const lo = Math.max(0, this.i - 4), hi = Math.min(r.n - 1, this.i + 24)
    for (let i = lo; i < hi; i++) {
      const dx = r.x[i + 1] - r.x[i], dz = r.z[i + 1] - r.z[i], L2 = dx * dx + dz * dz || 1e-6; let t = ((x - r.x[i]) * dx + (z - r.z[i]) * dz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t
      const d = Math.hypot(x - r.x[i] - dx * t, z - r.z[i] - dz * t) + Math.max(0, Math.abs(r.y[i] + (r.y[i + 1] - r.y[i]) * t - y) - 3) * 2; if (d < best) { best = d; bi = i; bt = t }
    }
    this.i = bi; this.off = best; this.left = r.len - (r.cum[bi] + (r.cum[bi + 1] - r.cum[bi]) * bt)
  }
}
