// What the crowd takes from its neighbours: stalls, gates, benches and bus shelters from the street furniture, lights and trains from the traffic,
// waiting places from the landmarks. All of it is optional: whatever is missing or broken is simply left out.
import type { Ctx } from '../core/types'
import { ACT, ANCHOR, SAY, SELLS, type Anchor, type Crowd } from './sim.ts'
import { PLACE, ROLE } from './day.ts'
import { walkable } from './net.ts'
import { kerbPlaces } from '../core/spots.ts'
import { PEOPLE_KINDS, loadMarks, open, places, type Found, type Mark } from './marks.ts'
import type { Shelter, Spots } from './spots.ts'
type PropsApi = typeof import('../props/api'); type Stall = import('../props/api').Stall; type TrafficApi = typeof import('../traffic/api')
const RAD = Math.PI / 180, TAU = Math.PI * 2
/** Up to nine places to wait at a bus shelter that looks to h: under its roof first, then to its left and right, always where one can stand; x, z, facing, act each. */
export function waitAt(x: number, z: number, h: number, free: (x: number, z: number) => boolean, rnd: () => number): number[] {
  const S: number[] = [], fx = Math.sin(h), fz = -Math.cos(h)
  for (let k = 0; k < 17 && S.length < 36; k++) { const si = (k & 1 ? -1 : 1) * ((k + 1) >> 1) * 0.74 + rnd() * 0.25, near = 0.35 + ((k >> 1) % 2) * 0.55 + rnd() * 0.2; for (const al of [near, near + 0.6]) { const px = x + fx * al - fz * si, pz = z + fz * al + fx * si; if (!free(px, pz)) continue; S.push(px, pz, h + (rnd() - 0.5) * 0.7, ACT.BUS); break } }
  return S
}
export class Links {
  props: PropsApi | null = null; traffic: TrafficApi | null = null; private seen = -1; private have = new Set<string>(); /** every bus shelter of the area, whether its tile is loaded or not */ private shelters: Shelter[] = []; private floor = (_x: number, _z: number) => 0; private up = new Map<string, number>(); private atDoor = new Set<number>(); private cabs: ReturnType<TrafficApi['cabsAt']> = []; /** cabs that have their passenger, or that waited in vain: until when they are left alone */ private hailed = new Map<number, number>(); /** on their way into a cab: person, serial, cab, how many, where the cab stands */ private on: [number, number, number, number, number, number][] = []; private still: ReturnType<TrafficApi['cabsAt']> = []; marks: (Found & { on: boolean; tries: number })[] = []; private told = false
  async find(ctx: Ctx, c: Crowd) {
    this.floor = (x, z) => ctx.ground.base(x, z); this.shelters = await kerbPlaces(ctx.assets, ctx.roads).then(j => j.stops.map(b => ({ x: b.x, z: b.z, h: (b.h + 180) * RAD, long: b.kind === 'bus_shelter_long', on: false, bare: false, tries: 0 })), () => [])
    this.props = await import('../props/api').catch(() => null); this.traffic = await import('../traffic/api').catch(() => null); void ctx
    this.props?.onHit((s, v) => { c.upset(s.x, s.z, 9, SAY.STALL); if (v > 3) for (let i = 0; i < c.max; i++) if (c.st[i] && c.pd[i] < 18) c.look(i, s.x, s.z, 4, 0) })
    this.marks = (await loadMarks('PEOPLE', PEOPLE_KINDS, 'people')).map(f => ({ ...f, on: false, tries: 0 }))
  }
  private at: ReturnType<TrafficApi['busesAt']> = []
  private leaves = (x: number, z: number) => { for (const b of this.traffic!.busesAt(x, z, 14, this.at)) if (Math.hypot(b.x - x, b.z - z) < 1.5) return b.left; return 0 }
  /** Lights for people who cross: 1 walk, 2 traffic runs, 0 none. */
  signal = (node: number, edge: number) => this.traffic ? this.traffic.walkState(node, edge) : 0
  private slots(A: Omit<Anchor, 'slot' | 'who' | 'cap' | 'on' | 'full' | 'busAt'>, S: number[], door: [number, number] = [A.x, A.z]): Anchor { const cap = S.length / 4; S.push(door[0], door[1], 0, 0); return { ...A, cap, slot: new Float32Array(S), who: new Int16Array(cap).fill(-1), on: false, full: 0.7, busAt: 0 } }
  /** Brings the crowd's anchors in line with what stands in the loaded tiles. Call about once a second. */
  private close(c: Crowd, b: Shelter, k: number) { c.removeOwner('t' + k); const l = c.w.pads; if (l) for (let i = l.length - 1; i >= 0; i--) if (l[i].x === b.x && l[i].z === b.z) l.splice(i, 1) }
  private shelter(c: Crowd, b: Shelter, k: number) {
    const w = c.w, y = w.height(b.x, b.z, this.floor(b.x, b.z)), out = new Float32Array(2), S = waitAt(b.x, b.z, b.h, (x, z) => walkable(w.surf(x, z)) && !w.soft?.(x, z) && !w.push(x, y, z, 0.22, out), () => c.rnd()); if (S.length < 8) { b.bare = ++b.tries >= 4; return }
    // its slab, and some places on the bench: 6.4 m long and 0.43 m behind the middle, in the small one three seats 0.33 m behind it (src/props/kinds)
    w.pads?.push({ x: b.x, z: b.z, h: b.h, w: b.long ? 4.65 : 2.7, d: b.long ? 1.15 : 1, up: b.long ? 0.05 : 0.1 }); const seats = b.long ? [-3.2, -2.5, -1.8, -1.1, -0.4, 0.3, 1, 1.7, 2.4] : [-1.85, -0.9, 0.05], back = b.long ? -0.43 : -0.33, fx = Math.sin(b.h), fz = -Math.cos(b.h)
    for (const q of seats) if (c.rnd() < (b.long ? 0.4 : 0.6)) S.unshift(b.x + fx * back + fz * q, b.z + fz * back - fx * q, b.h + (c.rnd() - 0.5) * 0.2, ACT.SIT)
    c.anchors.push(this.slots({ kind: ANCHOR.BUS, x: b.x, y, z: b.z, h: b.h, place: PLACE.BUS, owner: 't' + k }, S)); b.on = true
  }
  /** One broken place costs itself and a line in the log, not the crowd. */
  private leave(what: string, e: unknown) { console.warn(`[people] ${what} left out: ${(e as Error).message}`) }
  update(c: Crowd, spots: Spots, r: { x: number; z: number }) {
    const p = this.props; if (p && p.version() !== this.seen) {
      this.seen = p.version(); const now = new Set<string>(), fresh = (id: string) => { now.add(id); return !this.have.has(id) }, w = c.w, out = new Float32Array(2), free = (x: number, y: number, z: number) => { const s = w.surf(x, z); return walkable(s) && !w.soft?.(x, z) && !w.push(x, y, z, 0.22, out) }
      for (const s of p.stalls()) if (s.open) try { const id = 's' + s.id; if (!fresh(id)) continue; const tea = /tea|pan_shop|juice/.test(s.kind), S = [s.vendor.x, s.vendor.z, s.vendor.heading * RAD, ACT.VENDOR], h = s.heading * RAD, fx = Math.sin(h), fz = -Math.cos(h), eat = /tiffin|chaat|mirchi/.test(s.kind)
        for (const q of s.customers) if (free(q.x, q.y, q.z)) S.push(q.x, q.z, q.heading * RAD, ACT.CUSTOMER); for (const q of s.stools) S.push(q.x, q.z, q.heading * RAD, ACT.SIT)
        // knots of people with their glass or plate stand beside the stall, not in the road
        if (tea || eat) for (const side of [-1, 1]) { const m = 2 + Math.floor(c.rnd() * 3), al = -(0.5 + c.rnd()), si = side * (2.3 + c.rnd() * 0.8), R = 0.32 + m * 0.09, a0 = c.rnd() * TAU, x0 = s.x + fx * al - fz * si, z0 = s.z + fz * al + fx * si; if (!free(x0, s.y, z0)) continue; for (let k = 0; k < m; k++) { const a = a0 + TAU * k / m, x = x0 + Math.sin(a) * R, z = z0 - Math.cos(a) * R; if (free(x, s.y, z)) S.push(x, z, a + Math.PI, eat ? ACT.EAT : ACT.CHAI) } }
        c.anchors.push(this.slots({ kind: tea ? ANCHOR.TEA : ANCHOR.CART, x: s.x, y: s.y, z: s.z, h, place: PLACE.FOOD, sells: /tea/.test(s.kind) ? SELLS.TEA : eat ? SELLS.FOOD : SELLS.GOODS, manned: true, out: this.wayOut(s, (x, z) => free(x, s.y, z)), owner: id }, S)) } catch (e) { this.leave('stall ' + s.id, e) }
      for (const g of p.gates()) try { const id = 'g' + g.id; if (fresh(id)) c.anchors.push(this.slots({ kind: ANCHOR.GATE, x: g.guard.x, y: g.guard.y, z: g.guard.z, h: g.guard.heading * RAD, place: PLACE.OFFICE, owner: id }, [g.guard.x, g.guard.z, g.guard.heading * RAD, ACT.GUARD])) } catch (e) { this.leave('gate ' + g.id, e) }
      for (const b of p.seats()) try { const id = `b${b.x.toFixed(1)}_${b.z.toFixed(1)}`; if (!fresh(id)) continue; const h = b.heading * RAD, S: number[] = []; for (const o of [-0.32, 0.32]) S.push(b.x + Math.cos(h) * o, b.z + Math.sin(h) * o, h, ACT.SIT); c.anchors.push(this.slots({ kind: ANCHOR.SEAT, x: b.x, y: b.y, z: b.z, h, place: PLACE.LAKE, owner: id }, S)) } catch (e) { this.leave(`bench at ${b.x.toFixed(0)}, ${b.z.toFixed(0)}`, e) }
      const shut = new Set(p.stalls().filter(s => !s.open).map(s => 's' + s.id)); for (const id of this.have) if (!now.has(id)) { if (shut.has(id)) c.close(id); else c.removeOwner(id) } this.have = now; spots.real = p.stalls().map(s => [s.x, s.z] as [number, number]); spots.gated = p.gates().map(g => [g.x, g.z] as [number, number])
    }
    // people wait at every bus shelter; where nobody can stand in front or beside it, spots.ts looks for a place by the kerb
    spots.shelters = this.shelters; for (let k = 0; k < this.shelters.length; k++) { const b = this.shelters[k], d = Math.hypot(b.x - r.x, b.z - r.z); if (!b.on && !b.bare && d < c.R + 25) this.shelter(c, b, k); else if (d > c.R + 90 && (b.on || b.bare)) { if (b.on) this.close(c, b, k); b.on = b.bare = false; b.tries = 0 } }
    if (!this.told && this.marks.length) { this.told = true; c.settled = Math.max(c.settled, c.time + 4); spots.exits = this.marks.filter(q => q.kind === 'exit').map(q => [q.m.x, q.m.z]); spots.marked(c, this.marks.filter(q => q.kind === 'view').map(q => [q.m.x, q.m.z])) }
    // a landmark's walls and benches may come later than its marks: twelve tries, one a second
    for (const q of this.marks) { const d = Math.hypot(q.m.x - r.x, q.m.z - r.z); const now = open(q.m, c.hour); if (!q.on && now && d < c.R + 25) { const last = ++q.tries >= 12; q.on = this.mark(c, q.kind, q.m, q.key, last) || last } else if (q.on && (!now || d > c.R + 90)) { q.on = false; q.tries = 0; c.removeOwner(q.key) } }
    // a guard who lifts the boom waves the car through
    if (p) for (const g of p.gates()) { const a = this.up.get(g.id) ?? 0; if (g.up > 0.05 && a <= 0.05) for (const A of c.anchors) if (A.owner === 'g' + g.id && A.who[0] >= 0) c.gesture(A.who[0], 2.5, g.x, g.z); this.up.set(g.id, g.up) }
    if (this.traffic?.busesAt) c.busLeft = this.leaves
    // whoever wants a cab gets into the first of those that wait; one party each. guess: a third of a minute until somebody comes
    if (this.traffic?.cabsAt) for (const q of this.traffic.cabsAt(r.x, r.z, 70, this.cabs)) { if (!q.front || q.left < 3 || (this.hailed.get(q.id) ?? 0) > c.time || c.rnd() > 0.05 * (c.hour > 1 && c.hour < 5 ? 0.3 : 1)) continue; const i = c.board(q.x, q.z, q.left); this.hailed.set(q.id, c.time + (i >= 0 ? 90 : 4)); if (i >= 0) this.on.push([i, c.serial[i], q.id, c.size[i], q.x, q.z]) }
    for (let k = this.on.length - 1; k >= 0; k--) { const [i, n, id, size, x, z] = this.on[k], e = c.entered(i, n); if (!e) continue; this.on.splice(k, 1); if (e < 0) { this.hailed.delete(id); continue } /* they turned back or are gone: somebody else may have the cab */ if (this.traffic?.cabsAt(x, z, 4, this.still).some(q => q.id === id)) this.traffic.boarded?.(id, size) } // only if this very cab still stands there; the traffic shows them inside and drives off
    // people come down the stairs when a train has opened its doors
    const T = this.traffic; if (T) for (let k = 0; k < T.trains.length; k++) { const t = T.trains[k]; if (!t.doors) { this.atDoor.delete(t.id); continue } if (this.atDoor.has(t.id)) continue; this.atDoor.add(t.id); /* by its number: its place in the list changes when another train sets out */ const s = T.METRO[t.station]; if (s) c.trainload(s.x, s.z) }
  }
  /** How the seller leaves the counter: by the side door of a stall with walls, else round the free end of the cart. */
  private wayOut(s: Stall, free: (x: number, z: number) => boolean): number[] { if (s.door) return [s.door[0].x, s.door[0].z, 2, s.door[1].x, s.door[1].z, 2]; const h = s.vendor.heading * RAD, at = (k: number) => [s.vendor.x + Math.cos(h) * k, s.vendor.z + Math.sin(h) * k] as const; for (const k of [1.55, -1.55, 1.9, -1.9]) { const [x, z] = at(k); if (free(x, z)) return [x, z, 0] } const [x, z] = at(1.55); return [x, z, 0] }
  /** Places everything anew, now that more is known about the ground. */
  again(c: Crowd) { for (const id of this.have) c.removeOwner(id); this.have = new Set(); this.seen = -1; this.shelters.forEach((b, k) => { if (b.on) this.close(c, b, k); b.on = b.bare = false; b.tries = 0 }); for (const q of this.marks) if (q.on) { q.on = false; q.tries = 0; c.removeOwner(q.key) } }
  private felt = new Float32Array(10)
  /** Whose daily rhythm a mark follows: the strongest kind of place where it stands. */
  private kindOf(w: Crowd['w'], m: Mark, kind: string): number { if (kind === 'view') return m.y !== undefined ? PLACE.BRIDGE : PLACE.LAKE; const o = this.felt; w.feel(m.x, m.z, 'service', false, o); if (o[PLACE.MALL] > 0.5) return PLACE.MALL; let best: number = PLACE.OFFICE; for (const p of [PLACE.METRO, PLACE.LAKE]) if (o[p] > o[best]) best = p; return best }
  private none(owner: string, m: Mark) { console.warn(`[people] marks: ${owner} at ${m.x.toFixed(1)}, ${m.z.toFixed(1)} has no free place`); return false }
  /** A kerb where staff gather and cross together, and the same on the other side for the way back. */
  private cross(c: Crowd, m: Mark, owner: string, last: boolean, base: { y: number; h: number; place: number; owner: string; raised: boolean }, free: (x: number, z: number) => boolean): boolean {
    const way = new Float32Array(18), n = c.net.cross(m.x, m.z, base.y, Math.sin(base.h), -Math.cos(base.h), way, 0), a = c.stripAt(m.x, m.z, 9), sa = c.foundAt
    const X = way[Math.max(0, n - 1) * 3], Z = way[Math.max(0, n - 1) * 3 + 1], b = n < 2 ? -1 : c.stripAt(X, Z, 9, a), sb = c.foundAt; if (a < 0 || b < 0) return last ? this.none(owner, m) : false
    const side = (w: Float32Array, n: number, h: number, from: number, to: number, s: number) => {
      const S: number[] = [], cx = Math.cos(h), sx = Math.sin(h), front = Math.ceil(m.n * 0.6), e = c.w.edges[from >> 1]
      for (let k = 0; k < m.n; k++) { const row = k < front ? 0 : 1, l = row ? m.n - front : front, i = row ? k - front : k, si = (i - (l - 1) / 2) * 0.78 + (c.rnd() - 0.5) * 0.2, al = -0.2 - row * 0.85 - c.rnd() * 0.15, x = w[0] + sx * al + cx * si, z = w[1] - cx * al + sx * si; if (free(x, z)) S.push(x, z, h + (c.rnd() - 0.5) * 0.4, ACT.KERB) }
      if (S.length < 12) return false; const node = Math.hypot(w[0] - e.pts[0][0], w[1] - e.pts[0][2]) < e.len / 2 ? e.a : e.b, N = c.w.nodes[node]
      c.anchors.push({ ...this.slots({ kind: ANCHOR.CROSS, x: w[0], z: w[1], ...base, h }, S), over: { way: w, n, to, s, /* the light counts only right at its junction */ node: Math.hypot(N[0] - w[0], N[2] - w[1]) < 24 ? node : -1, edge: from >> 1 } }); return true
    }
    if (!side(way, n, base.h, a, b, sb)) return last ? this.none(owner, m) : false
    const back = new Float32Array(18), h2 = base.h + Math.PI, k = c.net.cross(X, Z, c.w.height(X, Z, base.y), Math.sin(h2), -Math.cos(h2), back, 0); if (k > 1) side(back, k, h2, b, a, sa); return true
  }
  /** One mark becomes one anchor (a queue one per lane). Places inside a wall or on the carriageway are left out, except staff, who stand on islands and in booths. */
  mark(c: Crowd, kind: string, m: Mark, owner: string, last = true): boolean {
    const h = m.h * RAD, w = c.w, low = w.height(m.x, m.z, m.y ?? -1e6), raised = m.y !== undefined && Math.abs(m.y - low) > 0.12, y = raised ? m.y! : low, place = this.kindOf(w, m, kind), S: number[] = [], sx = Math.cos(h), sz = Math.sin(h), fx = Math.sin(h), fz = -Math.cos(h), out = new Float32Array(2), base = { y, h, place, owner, raised }
    const free = (x: number, z: number) => { if (kind === 'work') return true; const s = w.surf(x, z); return (m.y !== undefined || s < 0 || walkable(s) && !w.soft?.(x, z)) && !w.push(x, y, z, 0.2, out) }
    if (kind === 'exit' || kind === 'way') { c.doors.push({ x: m.x, y, z: m.z, place, w: Math.min(1, m.n / 10), queue: 0, next: 0, owner, real: kind === 'exit' }); return true } // through an open gate people come only while nobody looks at it
    if (kind === 'dogs') { c.kennels.push({ x: m.x, y, z: m.z, n: m.n, owner }); return true }
    if (kind === 'cross') return this.cross(c, m, owner, last, base, free)
    if (kind === 'sweep') { if (!free(m.x, m.z)) return last ? this.none(owner, m) : false; c.anchors.push(this.slots({ kind: ANCHOR.SWEEP, x: m.x, z: m.z, ...base, place: PLACE.ROAD }, [m.x, m.z, h, ACT.SWEEP])); return true }
    if (kind === 'bus') { const T = waitAt(m.x, m.z, h, free, () => c.rnd()).slice(0, m.n * 4); if (!T.length) return last ? this.none(owner, m) : false; c.anchors.push(this.slots({ kind: ANCHOR.BUS, x: m.x, z: m.z, ...base, place: PLACE.BUS }, T)); return true }
    if (kind === 'queue') { // the mark is the head; the others stand behind it, more than 8 in three lanes
      const lanes = m.n > 8 ? 3 : 1, per = Math.ceil(m.n / lanes), g = m.gap ?? 0.72, a = (m.row ?? m.h + 180) * RAD, bx = Math.sin(a) * g, bz = -Math.cos(a) * g
      for (let l = 0; l < lanes; l++) { const T: number[] = [], q = (l - (lanes - 1) / 2) * 1.5, x = m.x + sx * q, z = m.z + sz * q; for (let k = 0; k < per; k++) { const px = x + bx * k + sx * (c.rnd() - 0.5) * 0.15, pz = z + bz * k + sz * (c.rnd() - 0.5) * 0.15; if (free(px, pz)) T.push(px, pz, h, ACT.QUEUE) } if (T.length) c.anchors.push(this.slots({ kind: ANCHOR.QUEUE, x, z, ...base }, T, [x + fx * 3, z + fz * 3])) } return true
    }
    if (kind === 'view') { // at a rail: most look out, some photograph the water, some themselves in front of it
      const P = places(m, 0.85); for (let k = 0; k < P.length; k += 2) { if (!free(P[k], P[k + 1])) continue; const q = c.rnd(); S.push(P[k], P[k + 1], (q > 0.85 ? h + Math.PI : h) + (c.rnd() - 0.5) * 0.3, q < 0.55 ? ACT.LEAN : ACT.SELFIE) }
      if (S.length) c.anchors.push(this.slots({ kind: ANCHOR.VIEW, x: m.x, z: m.z, ...base }, S)); return true
    }
    const sit = kind === 'sit', work = kind === 'work', riders = kind === 'riders', tea = kind === 'tea', ride = /cab|auto|exit|drop|pick/i.test(m.note ?? '')
    if (sit || work || riders || ride && !tea) { const P = places(m, sit ? 0.6 : work ? 1.2 : 0.95)
      for (let k = 0; k < P.length; k += 2) { const q = sit || work ? 0 : (c.rnd() - 0.5) * 1.6, e = sit || work ? 0 : (c.rnd() - 0.5) * 0.5, x = P[k] + fx * q + sx * e, z = P[k + 1] + fz * q + sz * e
        // nobody sits in the air: there must be something solid within a hand of the place
        if (sit ? !w.push(x, y, z, 0.3, out) : !free(x, z)) continue; S.push(x, z, h + (work ? 0 : (c.rnd() - 0.5) * (sit ? 0.3 : 1.1)), sit ? ACT.SIT : work ? (m.n > 1 ? ACT.CIRCLE : ACT.GUARD) : riders ? (k % 3 === 1 ? ACT.CALL : ACT.PHONE) : ACT.CAB) }
    } else { // friends: rings of two to four along the row, now and then one alone with the phone
      const a = (m.row ?? m.h + 90) * RAD, rings: number[] = []; for (let n = m.n; n > 0;) { const g = tea ? (n < 6 ? n : 3 + Math.floor(c.rnd() * 3)) : n === 5 ? 3 : c.rnd() < 0.2 ? 1 : Math.min(n, 2 + Math.floor(c.rnd() * 3)); rings.push(g); n -= g }
      const D = m.gap ?? 1.9; rings.forEach((g, i) => { const q = (i - (rings.length - 1) / 2) * D, o = (c.rnd() - 0.5) * 1.2, x0 = m.x + Math.sin(a) * q + fx * o, z0 = m.z - Math.cos(a) * q + fz * o, R = g > 1 ? 0.3 + g * 0.09 : 0, b0 = c.rnd() * TAU
        for (let k = 0; k < g; k++) { const b = b0 + TAU * k / g, x = x0 + Math.sin(b) * R, z = z0 - Math.cos(b) * R; if (free(x, z)) S.push(x, z, g > 1 ? b + Math.PI : h + (c.rnd() - 0.5), tea ? ACT.CHAI : g > 1 ? ACT.CIRCLE : ACT.PHONE) } })
    }
    if (S.length) c.anchors.push(this.slots({ kind: sit || tea ? ANCHOR.SEAT : work ? ANCHOR.GATE : ANCHOR.CAB, x: m.x, z: m.z, ...base, ...(tea ? { place: PLACE.FOOD } : riders ? { place: PLACE.FOOD, ro: ROLE.RIDER } : {}) }, S)); else if (last) console.warn(`[people] marks: ${owner} at ${m.x}, ${m.z} ${sit ? 'has nothing solid to sit on' : 'has no free place'}`)
    return S.length > 0
  }
}
