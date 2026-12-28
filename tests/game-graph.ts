// The road graph for game tests: public/world/roads.json when it has been baked, else a plain one made from the raw OSM ways.
import { cityRoads } from './land.ts'
import { existsSync, readFileSync } from 'node:fs'
import { RoadGraph } from '../src/core/roads.ts'
import { toX, toZ, BOUNDS } from '../src/core/geo.ts'
const root = new URL('../', import.meta.url), at = (p: string) => new URL(p, root)
export const raw = (k: string): any[] => JSON.parse(readFileSync(at(`data/raw/osm_${k}.json`), 'utf8')).elements
export const hasRaw = existsSync(at('data/raw/osm_roads.json'))
export let source = 'none'
const CLS: Record<string, string> = { motorway: 'trunk', trunk: 'trunk', primary: 'primary', secondary: 'secondary', tertiary: 'tertiary', unclassified: 'residential', residential: 'residential', living_street: 'residential', service: 'service', motorway_link: 'link', primary_link: 'link', secondary_link: 'link', tertiary_link: 'link' }
const KMH: Record<string, number> = { trunk: 80, primary: 60, secondary: 50, tertiary: 40, link: 40, residential: 30, service: 20 }
function fromOsm() {
  const ways = raw('roads').filter(e => CLS[e.tags?.highway] && e.geometry?.length > 1), use = new Map<number, number>(), sig = new Set(raw('nodes').filter(n => n.tags?.highway === 'traffic_signals').map(n => n.id))
  for (const w of ways) { for (const n of new Set<number>(w.nodes)) use.set(n, (use.get(n) ?? 0) + 1); for (const n of [w.nodes[0], w.nodes.at(-1)]) use.set(n, (use.get(n) ?? 0) + 1) }
  const nodes: number[][] = [], idx = new Map<number, number>(), edges: any[] = []
  const node = (id: number, p: number[]) => { let i = idx.get(id); if (i === undefined) { i = nodes.length; idx.set(id, i); nodes.push([p[0], 0, p[1], sig.has(id) ? 1 : 0]) } return i }
  const inside = (p: number[]) => p[0] > BOUNDS.x0 && p[0] < BOUNDS.x1 && p[1] > BOUNDS.z0 && p[1] < BOUNDS.z1
  for (const w of ways) {
    const t = w.tags, cls = CLS[t.highway], one = t.oneway === 'yes' || t.oneway === '-1' || t.junction === 'roundabout' || (t.highway === 'motorway' && t.oneway !== 'no' && t.name !== 'PJR Flyover')
    let nd: number[] = w.nodes, g = w.geometry.map((p: any) => [toX(p.lon), toZ(p.lat)]); if (nd.length !== g.length) continue; if (t.oneway === '-1') { nd = nd.slice().reverse(); g = g.slice().reverse() }
    let s = 0; for (let i = 1; i < nd.length; i++) if (i === nd.length - 1 || (use.get(nd[i]) ?? 0) > 1) { const q = g.slice(s, i + 1); if (q.every(inside)) edges.push({ a: node(nd[s], g[s]), b: node(nd[i], g[i]), pts: q.map((p: number[]) => [p[0], 0, p[1]]), w: 7, lanes: 2, oneway: one, cls, name: t.name ?? '', layer: +(t.layer ?? 0), bridge: t.bridge === 'yes', tunnel: t.tunnel === 'yes', kmh: parseFloat(t.maxspeed) || KMH[cls], surf: 1 }); s = i }
  }
  return { nodes, edges }
}
let g: RoadGraph | null = null
export function graph(): RoadGraph | null {
  if (g) return g; const f = at('public/world/roads.json')
  if (existsSync(f)) { source = 'roads.json'; g = new RoadGraph(); g.load(cityRoads()) } else if (hasRaw) { source = 'osm'; g = new RoadGraph(); g.load(fromOsm() as any) }
  return g
}
