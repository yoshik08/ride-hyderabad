// Shared by the soak tests: runs the traffic for a while at one place and measures everything that could look broken.
import { cityDecks, cityRoads, everyJson, jsonOf, LAND } from './land.ts'
import { existsSync, readFileSync } from 'node:fs'
import { RoadGraph } from '../src/core/roads.ts'
import { Net } from '../src/traffic/net.ts'
import { mark } from '../src/traffic/mark.ts'
import { LIGHT, Signals } from '../src/traffic/signals.ts'
import { SIGNALS } from '../src/traffic/places.ts'
import { MODE, TrafficSim, WHY } from '../src/traffic/sim.ts'

const WORLD = new URL('../public/world/roads.json', import.meta.url)
export const worldFile = process.env.HYD_ROADS ?? (existsSync(WORLD) ? WORLD : null)
export function loadGraph(file: string | URL) { const g = new RoadGraph(); g.load(file === WORLD ? cityRoads() : JSON.parse(readFileSync(file, 'utf8'))); return g }
/** Two dual carriageways crossing at a signal, side streets, a roundabout and a flyover above: enough to develop against. */
export function synthetic() {
  const nodes: number[][] = [], edges: any[] = []; const N = (x: number, z: number, f = 0, y = 0) => nodes.push([x, y, z, f]) - 1
  const E = (a: number, b: number, w: number, oneway: boolean, cls: string, layer = 0) => { const p = nodes[a], q = nodes[b], L = Math.hypot(q[0] - p[0], q[2] - p[2]), n = Math.max(1, Math.round(L / 8)), pts: number[][] = []; for (let k = 0; k <= n; k++) { const t = k / n; pts.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]) } edges.push({ a, b, pts, w, lanes: Math.round(w / 3.3), oneway, cls, name: cls, layer, bridge: layer > 0, tunnel: false, kmh: { primary: 50, secondary: 45, residential: 25, link: 35 }[cls] ?? 40, surf: 1 }) }
  const R = 420, h = 7.5, c = [N(-h, -h, 1), N(h, -h, 1), N(h, h, 1), N(-h, h, 1)]
  E(c[0], c[3], 9.9, true, 'primary'); E(c[2], c[1], 9.9, true, 'primary'); E(c[1], c[0], 9.9, true, 'primary'); E(c[3], c[2], 9.9, true, 'primary')
  const s1 = N(-h, -160), s2 = N(h, 170), s3 = N(180, h), e = 8
  E(N(-h, -R, e), s1, 9.9, true, 'primary'); E(s1, c[0], 9.9, true, 'primary'); E(c[3], N(-h, R, e), 9.9, true, 'primary'); E(N(h, R, e), s2, 9.9, true, 'primary'); E(s2, c[2], 9.9, true, 'primary'); E(c[1], N(h, -R, e), 9.9, true, 'primary')
  E(N(R, -h, e), c[1], 9.9, true, 'primary'); E(c[0], N(-R, -h, e), 9.9, true, 'primary'); E(N(-R, h, e), c[3], 9.9, true, 'primary'); E(c[2], s3, 9.9, true, 'primary'); E(s3, N(R, h, e), 9.9, true, 'primary')
  E(s1, N(-R, -170, e), 7, false, 'residential'); E(s2, N(R, 190, e), 7, false, 'residential'); const rb: number[] = []; for (let k = 0; k < 6; k++) { const a = k / 6 * 6.2832; rb.push(N(180 + Math.cos(a) * 18, 100 + Math.sin(a) * 18, 2)) }
  for (let k = 0; k < 6; k++) { E(rb[k], rb[(k + 1) % 6], 7, true, 'secondary'); edges[edges.length - 1].pts = Array.from({ length: 7 }, (_, q) => { const a = (k + q / 6) / 6 * 6.2832; return [180 + Math.cos(a) * 18, 0, 100 + Math.sin(a) * 18] }) } E(s3, rb[4], 8, false, 'secondary'); E(rb[0], N(R, 100, e), 8, false, 'secondary'); E(rb[2], N(-20, 330, 4), 8, false, 'secondary')
  E(N(-R, -40, e, 7), N(R, -40, e, 7), 9.9, true, 'primary', 1); const g = new RoadGraph(); g.load({ nodes, edges }); return g
}
/** How deep two boxes overlap on the ground plan, 0 if they do not. */
export function overlap(s: TrafficSim, a: number, b: number) {
  const dx = s.x[b] - s.x[a], dz = s.z[b] - s.z[a], r = s.hl[a] + s.hl[b] + 1; if (dx * dx + dz * dz > r * r || Math.abs(s.y[a] - s.y[b]) > 2) return 0; let best = 1e9
  for (const [i, j] of [[a, b], [b, a]]) for (let k = 0; k < 2; k++) { const ux = k ? -s.hz[i] : s.hx[i], uz = k ? s.hx[i] : s.hz[i], own = k ? s.hw[i] : s.hl[i], c = Math.abs(s.hx[j] * ux + s.hz[j] * uz), q = Math.abs(-s.hz[j] * ux + s.hx[j] * uz), d = own + c * s.hl[j] + q * s.hw[j] - Math.abs(dx * ux + dz * uz); if (d <= 0) return 0; if (d < best) best = d } return best
}
/** Bus stops, breakers, shelters and gates, as in the game. */
export function marks(s: TrafficSim) { const f = (n: string) => { const u = new URL('../public/world/' + n, import.meta.url); return existsSync(u) ? JSON.parse(readFileSync(u, 'utf8')) : [] }; const q = f('scatter/props_places.json'); return process.env.HYD_ROADS ? mark(s, f('bumps.json'), f('decks.json'), q.stops, q.gates) : mark(s, everyJson('world/bumps.json').flat(), cityDecks(), LAND.flatMap((a, i) => { const from = cityRoads().from[i][1]; return jsonOf(a, 'world/scatter/props_places.json').stops.map((o: any) => ({ ...o, edge: o.edge + from })) }), q.gates) }
/** The arms of the gates as src/props moves them: a vehicle within 7 m, 0.7 s of waiting, 1.7 s to rise, 3 s up. Call it every step. */
export function arms(s: TrafficSim) {
  const u = new URL('../public/world/scatter/props_places.json', import.meta.url), at = new Map<string, { x: number; z: number; open: number }>((existsSync(u) ? JSON.parse(readFileSync(u, 'utf8')).gates : []).map((q: any) => [q.id, q])), n = s.boomId.length, wait = new Float32Array(n), hold = new Float32Array(n), o = { x: 0, y: 0, z: 0, tx: 0, tz: 0, lo: 0, hi: 0, slope: 0 }; s.boomUp.fill(0)
  // Like the game: the distance counts from the middle of the arm, which lies from the post across the road.
  const P = s.boomId.map(q => ({ x: at.get(q)!.x, z: at.get(q)!.z })); for (const [l, b] of s.booms) for (let k = 0; k < b.length; k += 2) { const q = at.get(s.boomId[b[k + 1]])!; s.net.at(l, b[k], 0, o); const dx = o.x - q.x, dz = o.z - q.z, L = Math.hypot(dx, dz); if (L > 0.3) P[b[k + 1]] = { x: q.x + dx / L * q.open / 2, z: q.z + dz / L * q.open / 2 } }
  return (dt: number) => { for (let k = 0; k < n; k++) { let by = false; for (let i = 0; i < s.cap && !by; i++) by = !!s.on[i] && Math.hypot(s.x[i] - P[k].x, s.z[i] - P[k].z) < 7; if (by) { wait[k] += dt; if (wait[k] > 0.7) hold[k] = 3 } else { wait[k] = 0; hold[k] -= dt } s.boomUp[k] = Math.max(0, Math.min(1, s.boomUp[k] + (hold[k] > 0 ? dt / 1.7 : -dt / 1.7))) } }
}
export interface Report { place: string; seconds: number; mean: number; msStep: number; msMax: number; kmh: number; kmhMoving: number; served: number; overlaps: number; worstOverlap: number; longestOverlap: number; bad: { t: number; a: string; b: string; depth: number; for: number; x: number; z: number }[]; stuckMax: number; stuck: { t: number; what: string; for: number; x: number; z: number }[]; redMax: number; offMax: number; off: number; pops: number; popMin: number; freed: number; queueMax: number; queueMean: number; twoFront: number; byKind: Record<string, number>; horns: number; flow: number }
export function soak(place: string, g: RoadGraph, x: number, z: number, seconds: number, opt: { hour?: number; rain?: number; seed?: number; cap?: number; each?: (s: TrafficSim, t: number) => void; dt?: number } = {}): Report {
  const net = new Net(g, place === 'synthetic' ? [] : SIGNALS), sig = new Signals(net), s = new TrafficSim(net, sig, opt.cap ?? 150, opt.seed ?? 1); s.me.x = x; s.me.z = z; s.world.hour = opt.hour ?? 18; s.world.rain = s.world.wet = opt.rain ?? 0; if (place !== 'synthetic') marks(s); const arm = arms(s); s.populate(); s.warm(20)
  const dt = opt.dt ?? 1 / 60, steps = Math.round(seconds / dt), chk = Math.max(1, Math.round(0.1 / dt)), pair = new Map<number, number>(), born = new Float32Array(s.cap), idle = new Float32Array(s.cap), r: Report = { place, seconds, mean: 0, msStep: 0, msMax: 0, kmh: 0, kmhMoving: 0, served: 0, overlaps: 0, worstOverlap: 0, longestOverlap: 0, bad: [], stuckMax: 0, stuck: [], redMax: 0, offMax: 0, off: 0, pops: 0, popMin: 1e9, freed: 0, queueMax: 0, queueMean: 0, twoFront: 0, byKind: {}, horns: 0, flow: 0 }
  let n = 0, sum = 0, mv = 0, mn = 0, cnt = 0, qs = 0, qn = 0, tf = 0, tn = 0, ms = 0; const served0 = s.stats.served, freed0 = s.stats.freed, seen = new Set<number>(), stuckSeen = new Set<number>(), name = (i: number) => `${s.types[s.type[i]].key}#${i}[${Object.keys(WHY)[s.why[i]]}]`; for (let i = 0; i < s.cap; i++) born[i] = s.born[i]
  /** Follows who is waiting for whom to the first in the queue; true if a red light holds that one. */
  const red = (i: number) => { for (let k = 0; k < 40 && i >= 0 && i < s.cap; k++) { const l = s.sg[i * 4]; if (s.why[i] === WHY.LINE) return sig.state(l) === LIGHT.RED || sig.state(l) === LIGHT.AMBER || sig.ofLink[l] >= 0; if (s.mode[i] !== MODE.DRIVE) return true; if (s.whoBy[i] < 0) return false; i = s.whoBy[i] } return false }
  for (let k = 0; k < steps; k++) {
    const t0 = performance.now(); if (k % 6 === 0) arm(dt * 6); s.step(dt); const m = performance.now() - t0; ms += m; if (k > 200 && m > r.msMax) r.msMax = m; r.horns += s.nHorn; s.nHorn = 0; opt.each?.(s, k * dt)
    for (let i = 0; i < s.cap; i++) if (s.on[i] && s.born[i] !== born[i]) { born[i] = s.born[i]; const D = Math.hypot(s.x[i] - x, s.z[i] - z); if (D < r.popMin) r.popMin = D; if (D < 110 || s.seen(s.x[i], s.y[i], s.z[i])) r.pops++ }
    if (k % chk) continue; const T = k * dt; let q = 0
    for (let i = 0; i < s.cap; i++) {
      if (!s.on[i]) continue; cnt++; sum += s.v[i]; if (s.v[i] > 0.5) { mv += s.v[i]; mn++ } if (n === 0) r.byKind[s.types[s.type[i]].key] = (r.byKind[s.types[s.type[i]].key] ?? 0) + 1
      const e = s.sg[i * 4]; if (!net.con[e]) { const p = net.at(e, s.s[i], 0, { x: 0, y: 0, z: 0, tx: 0, tz: 0, lo: 0, hi: 0, slope: 0 }), W = s.types[s.type[i]].W / 2, off = Math.max(p.lo - (s.d[i] - W), s.d[i] + W - p.hi, 0); if (off > r.offMax) r.offMax = off; if (off > 0.8) r.off++; if (s.v[i] < 0.3 && sig.ofLink[e] >= 0) q++ }
      if (s.v[i] > 0.5 || s.mode[i] !== MODE.DRIVE || s.age[i] < 1) idle[i] = 0; else if (s.still[i] > 0) { if (red(i)) r.redMax = Math.max(r.redMax, s.still[i]); else { idle[i] += dt * chk; if (idle[i] > r.stuckMax) r.stuckMax = idle[i]; if (idle[i] > 40 && !stuckSeen.has(i * 1e6 + (s.born[i] | 0))) { stuckSeen.add(i * 1e6 + (s.born[i] | 0)); r.stuck.push({ t: +T.toFixed(1), what: name(i) + ' by ' + (s.whoBy[i] >= 0 && s.whoBy[i] < s.cap ? name(s.whoBy[i]) : s.whoBy[i]), for: +idle[i].toFixed(0), x: +s.x[i].toFixed(1), z: +s.z[i].toFixed(1) }) } } }
      for (let j = i + 1; j < s.cap; j++) if (s.on[j]) { const key = i * 1000 + j, D = overlap(s, i, j); if (D > 0.3) { if (!pair.has(key)) pair.set(key, T); const L = T - pair.get(key)!; if (D > r.worstOverlap) r.worstOverlap = D; if (L > r.longestOverlap) r.longestOverlap = L; if (L >= 0.5 && !seen.has(key)) { seen.add(key); r.overlaps++; r.bad.push({ t: +T.toFixed(1), a: name(i), b: name(j), depth: +D.toFixed(2), for: +L.toFixed(1), x: +s.x[i].toFixed(1), z: +s.z[i].toFixed(1) }) } } else if (pair.size && pair.delete(key)) seen.delete(key) }
    }
    if (q > r.queueMax) r.queueMax = q; qs += q; qn++; n++
    // Who stands first at a red light: the share of two-wheelers among those within 5 m of the line.
    if (k % (chk * 10) === 0) for (let i = 0; i < s.cap; i++) if (s.on[i]) { const e = s.sg[i * 4]; if (!net.con[e] && sig.state(e) === LIGHT.RED && s.v[i] < 0.5 && net.len[e] - s.s[i] < 5) { tn++; if (s.types[s.type[i]].two) tf++ } }
  }
  r.mean = cnt / n; r.kmh = sum / cnt * 3.6; r.kmhMoving = mv / Math.max(1, mn) * 3.6; r.msStep = ms / steps; r.served = s.stats.served - served0; r.flow = r.served / seconds * 60; r.freed = s.stats.freed - freed0; r.queueMean = qs / qn; r.twoFront = tn ? tf / tn : 0; return r
}
export const show = (r: Report) => { const f = (v: number) => +v.toFixed(2); console.log(`${r.place}: ${r.seconds}s, ${f(r.mean)} vehicles, ${f(r.msStep)} ms a step (max ${f(r.msMax)}), ${f(r.kmh)} km/h (${f(r.kmhMoving)} moving), ${f(r.flow)} junction passes/min, queue mean ${f(r.queueMean)} max ${r.queueMax}, two-wheelers at the front ${f(r.twoFront * 100)}%, horns/min ${f(r.horns / r.seconds * 60)}`); console.log(`  overlaps>0.3m for 0.5s: ${r.overlaps}, deepest ${f(r.worstOverlap)} m, longest ${f(r.longestOverlap)} s; stuck max ${f(r.stuckMax)} s (behind red ${f(r.redMax)} s), freed ${r.freed}; off road max ${f(r.offMax)} m (${r.off}); pops ${r.pops}, nearest spawn ${f(r.popMin)} m`); for (const b of r.bad.slice(0, 14)) console.log('  overlap', JSON.stringify(b)); for (const b of r.stuck.slice(0, 14)) console.log('  stuck', JSON.stringify(b)); console.log('  ', JSON.stringify(r.byKind)) }
