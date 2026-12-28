// Mapped lanes that nobody can drive: a wall, a closed gate, a post or a house stands on their middle line (tests/ride-solids.ts found them on 25 December).
// The lane stays in the map and under the wheels of the player; vehicles leave it out, so that nothing drives out of a wall.
// Each place is where the thing stands, in world metres (x, z). It shuts the one road that runs through it: at most REACH from its middle line.
import { GACHIBOWLI, SECTION, shiftOf } from '../districts/active.ts'
import type { RoadGraph } from '../core/roads.ts'
const REACH = 1.3
export const SHUT: readonly (readonly [x: number, z: number, why: string])[] = SECTION ? [] : [
  ...(GACHIBOWLI ? [[shiftOf('gachibowli')[0] - 64.4, shiftOf('gachibowli')[1] - 400.1, 'IIIT, Vindhya building over its own lane'] as const] : []),
  [-1109.2, -951.8, 'Avance, west tower'], [-75.7, 231.3, 'Tech Park, gate posts'], [34.9, 317.1, 'Tech Park, gate posts'], [-388.4, -1644.3, 'Shilparamam, wall of the gate'], [-405.6, -1651.9, 'Shilparamam, posts'],
  [-370.1, 535.5, 'Knowledge City west, wall'], [-306, 581.2, 'Knowledge City west, post'], [-1884.7, -2042.3, 'east of Sarath City, building'], [-306.4, 769.5, 'Knowledge Park, wall'], [251.2, 456.2, 'Vega, wall'], [533.6, 200.4, 'Vega, gate posts'],
  [-281.5, 1077, 'Commerzone, post'], [-679.4, -532.7, 'north of Raidurg station, wall'], [-93.6, 655.9, 'Nexity, building'], [-306.3, 346.6, 'T-Hub, building'], [-91.5, 215.7, 'offices at the flyover, wall'], [-54.6, 175.7, 'offices at the flyover, building'],
  [251.9, 92, 'Mindspace south, columns of the porch'], [-230, -620.5, 'Mindspace, wall of the yard'], [-2169.9, 41.5, 'tower w568476325']]
/** Which edges of the graph are shut. A place that fits no road any more (the map was baked anew) shuts nothing. */
export function shutEdges(g: RoadGraph, places = SHUT): Set<number> {
  const out = new Set<number>()
  for (const [x, z] of places) { let best = REACH, id = -1
    for (const e of g.edges) { if (e.cls !== 'service' && e.cls !== 'residential') continue
      for (let k = 1; k < e.pts.length; k++) { const a = e.pts[k - 1], b = e.pts[k], dx = b[0] - a[0], dz = b[2] - a[2], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1))), ex = a[0] + dx * t - x, ez = a[2] + dz * t - z; if (Math.abs(ex) >= best || Math.abs(ez) >= best) continue; const D = Math.hypot(ex, ez); if (D < best) { best = D; id = e.id } } }
    if (id >= 0) out.add(id) }
  return out
}
