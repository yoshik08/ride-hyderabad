export interface RoadEdge { a: number; b: number; pts: [number, number, number][]; w: number; lanes: number; oneway: boolean; cls: string; name: string; layer: number; bridge: boolean; tunnel: boolean; kmh: number; surf: number; /** added on load */ len: number; cum: Float32Array; id: number }
export const NODE = { SIGNAL: 1, ROUNDABOUT: 2, DEAD_END: 4, WORLD_EDGE: 8 } as const
export interface OnRoad { edge: number; s: number; side: number; dist: number; x: number; y: number; z: number; heading: number }
const CELL = 32
/** The road graph with distance along each edge and a nearest-road lookup. */
export class RoadGraph {
  nodes: [number, number, number, number][] = []; edges: RoadEdge[] = []; out: number[][] = []; in: number[][] = []
  private grid = new Map<number, number[]>(); /** for every area of the page: where its numbers begin among [nodes, edges]; null without its roads (core/land.ts) */ from: ([number, number] | null)[] = [[0, 0]]
  load(j: { nodes: any[]; edges: any[] }) {
    this.nodes = j.nodes; this.edges = j.edges; this.out = j.nodes.map(() => []); this.in = j.nodes.map(() => [])
    j.edges.forEach((e: RoadEdge, id: number) => {
      e.id = id; const p = e.pts, c = e.cum = new Float32Array(p.length); for (let i = 1; i < p.length; i++) c[i] = c[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]); e.len = c[p.length - 1]
      this.out[e.a].push(id); this.in[e.b].push(id); if (!e.oneway) { this.out[e.b].push(id); this.in[e.a].push(id) }
      for (let i = 0; i + 1 < p.length; i++) { const x0 = Math.floor(Math.min(p[i][0], p[i + 1][0]) / CELL), x1 = Math.floor(Math.max(p[i][0], p[i + 1][0]) / CELL), z0 = Math.floor(Math.min(p[i][2], p[i + 1][2]) / CELL), z1 = Math.floor(Math.max(p[i][2], p[i + 1][2]) / CELL); for (let a = x0; a <= x1; a++) for (let b = z0; b <= z1; b++) { const k = (a + 2048) * 4096 + b + 2048; const l = this.grid.get(k); if (l) l.push(id, i); else this.grid.set(k, [id, i]) } }
    })
  }
  /** Point at distance s along an edge, moved `side` metres to the right of a -> b. */
  point(edge: number, s: number, side: number, out: OnRoad) {
    const e = this.edges[edge], c = e.cum, p = e.pts; let lo = 0, hi = c.length - 1; s = s < 0 ? 0 : s > e.len ? e.len : s
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= s) lo = m; else hi = m }
    const a = p[lo], b = p[hi], L = c[hi] - c[lo] || 1e-6, t = (s - c[lo]) / L, dx = (b[0] - a[0]) / L, dz = (b[2] - a[2]) / L
    out.edge = edge; out.s = s; out.side = side; out.x = a[0] + (b[0] - a[0]) * t - dz * side; out.z = a[2] + (b[2] - a[2]) * t + dx * side; out.y = a[1] + (b[1] - a[1]) * t; out.heading = Math.atan2(dx, -dz); return out
  }
  /** Nearest road to a point. yHint tells a flyover from the road below it. Returns null if none within r. */
  nearest(x: number, z: number, r = 60, yHint?: number, ok?: (e: RoadEdge) => boolean): OnRoad | null {
    let best = r, res: OnRoad | null = null; const R = Math.ceil(r / CELL), gx = Math.floor(x / CELL), gz = Math.floor(z / CELL)
    for (let a = gx - R; a <= gx + R; a++) for (let b = gz - R; b <= gz + R; b++) {
      const l = this.grid.get((a + 2048) * 4096 + b + 2048); if (!l) continue
      for (let k = 0; k < l.length; k += 2) {
        const e = this.edges[l[k]], i = l[k + 1], p = e.pts[i], q = e.pts[i + 1], dx = q[0] - p[0], dz = q[2] - p[2], L2 = dx * dx + dz * dz || 1e-9; let t = ((x - p[0]) * dx + (z - p[2]) * dz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t
        const cx = p[0] + dx * t, cz = p[2] + dz * t, y = p[1] + (q[1] - p[1]) * t; let d = Math.hypot(x - cx, z - cz); if (yHint !== undefined) d += Math.abs(y - yHint) * 2; if (d >= best || (ok && !ok(e))) continue
        const L = Math.sqrt(L2); best = d; res = { edge: l[k], s: e.cum[i] + L * t, side: ((x - cx) * -dz + (z - cz) * dx) / L, dist: Math.hypot(x - cx, z - cz), x: cx, y, z: cz, heading: Math.atan2(dx, -dz) }
      }
    }
    return res
  }
}
