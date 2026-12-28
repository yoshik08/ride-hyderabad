// Bus stops and gates of all areas, as the street furniture has them (world/scatter/props_places.json). Each names a road by its number; here the numbers become those of the joined network.
import type { Assets } from './assets'
import type { RoadGraph } from './roads'
export interface Spot { id: string; name?: string; kind?: string; x: number; y?: number; z: number; h: number; edge: number; s: number; dir: number; both: boolean }
export async function kerbPlaces(a: Assets, roads: RoadGraph): Promise<{ stops: Spot[]; gates: Spot[] }> {
  const all = await a.each<{ stops: Spot[]; gates: Spot[] }>('world/scatter/props_places.json'), out = { stops: [] as Spot[], gates: [] as Spot[] }
  all.forEach((f, i) => { const n = roads.from[i]?.[1]; if (!f || n === undefined) return; const at = (q: Spot) => n && q.edge >= 0 ? { ...q, edge: q.edge + n } : q; out.stops.push(...(f.stops ?? []).map(at)); out.gates.push(...(f.gates ?? []).map(at)) }); return out
}
