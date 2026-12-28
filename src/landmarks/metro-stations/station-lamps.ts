import type { Ground } from '../../core/ground'
import type { Ctx } from '../../core/types'
import type { Lamp } from '../../props/lightgrid'
import { run, type Flight } from './access'
import type { Station } from './station'
import { specOf } from './station'
import { pierAt } from './under'
/** Lamps of the stations for the shared lamp map (src/props/lightgrid.ts): the flat fittings under the box light the road, the ceilings of the entrances the footpath. Each stands where the model draws a lamp.
 *  guess: how bright; no night photo from the street was found. */
export function stationLamps(g: Ground, stations: readonly Station[]): Lamp[] {
  const ctx = { ground: g, params: new URLSearchParams(typeof location === 'undefined' ? '' : location.search) } as unknown as Pick<Ctx, 'ground' | 'params'>, W = [1, 0.93, 0.8] as const, o: Lamp[] = []
  for (const T of stations) { const S = specOf(T, ctx), f = S.f, along = f.h * Math.PI / 180, P = pierAt(S), at = (s: number, v: number, h: number, p: number, long = 1) => { const [x, z] = f.at(s, v), y = f.y(s, h); o.push({ x, z, y, h: Math.max(2, y - f.ground0(s, v)), p, rgb: W, along, long }) }
    for (let i = 0; i + 1 < P.length; i++) for (const k of [1, -1]) at((P[i] + P[i + 1]) / 2, k * 6.8, -7.8, 0.42, 1.5)
    for (const F of T.ways ?? [] as Flight[]) { const q = run(S, F), e = q[q.length - 1], n = q[Math.floor(q.length / 2)], v = F.k * (F.v0 + F.v1) / 2; at(e[0], v, e[1] + 2.6, 0.6); at(n[0], v, n[1] + 2.6, 0.3) } }
  return o
}
