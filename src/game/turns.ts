import type { Route } from './route.ts'

export interface Turn { at: number; dir: 'left' | 'right' | 'back'; road: string }
/** Corners of a route: a heading change of more than 48 degrees within 28 m, with the road that follows. */
export function turnsOf(r: Route, roadAt: (x: number, z: number, y: number) => string): Turn[] {
  const out: Turn[] = []; let was = -99
  for (let i = 1; i + 1 < r.n; i++) {
    if (r.cum[i] - was < 30) continue; let a = i, b = i; while (a > 0 && r.cum[i] - r.cum[a] < 14) a--; while (b < r.n - 1 && r.cum[b] - r.cum[i] < 14) b++
    const h0 = Math.atan2(r.x[i] - r.x[a], -(r.z[i] - r.z[a])), h1 = Math.atan2(r.x[b] - r.x[i], -(r.z[b] - r.z[i])); let d = (h1 - h0) * 180 / Math.PI; d = ((d + 540) % 360) - 180; if (Math.abs(d) < 48) continue
    // take the sharpest point of this bend
    let best = Math.abs(d), at = i; for (let j = i + 1; j + 1 < r.n && r.cum[j] - r.cum[i] < 16; j++) { let p = j, q = j; while (p > 0 && r.cum[j] - r.cum[p] < 14) p--; while (q < r.n - 1 && r.cum[q] - r.cum[j] < 14) q++; let e = (Math.atan2(r.x[q] - r.x[j], -(r.z[q] - r.z[j])) - Math.atan2(r.x[j] - r.x[p], -(r.z[j] - r.z[p]))) * 180 / Math.PI; e = ((e + 540) % 360) - 180; if (Math.abs(e) > best) { best = Math.abs(e); at = j; d = e } }
    let k = at; while (k < r.n - 1 && r.cum[k] - r.cum[at] < 26) k++; out.push({ at: r.cum[at], dir: best > 150 ? 'back' : d > 0 ? 'right' : 'left', road: roadAt(r.x[k], r.z[k], r.y[k]) }); was = r.cum[at]; i = at
  }
  return out
}
