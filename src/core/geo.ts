// Conversions between latitude/longitude and the game's local metres. Same constants as pipeline/geo.py.
import { LAND, MIYAPUR, type Box } from '../districts/active.ts'
import miyapur from '../districts/miyapur.json' with { type: 'json' }
const origin = MIYAPUR ? miyapur : { lat: 17.438, lon: 78.383 }
export const LAT0 = origin.lat, LON0 = origin.lon, MX = 106212, MZ = 110668, SEA = 560
export const TILE = 256
/** The rectangle round everything one can ride in. It has empty corners: whether a place lies in the city says `rim`. */
export const BOUNDS: Box = LAND.reduce((b, { bounds: a }) => ({ x0: Math.min(b.x0, a.x0), x1: Math.max(b.x1, a.x1), z0: Math.min(b.z0, a.z0), z1: Math.max(b.z1, a.z1) }), LAND[0].bounds)
/** The areas themselves, and where two of them touch a rectangle over the seam, so that a seam is not a border. */
export const PIECES: readonly Box[] = joined(LAND.flatMap((a, i) => [a.bounds, ...LAND.slice(0, i).flatMap(b => over(a.bounds, b.bounds))]))
/** Where three areas meet, two seams end in one point; the rectangles over them become one, or that point would count as border. */
function joined(l: Box[]): Box[] {
  const more: Box[] = []; l.forEach((a, i) => l.slice(0, i).forEach(b => { if (a.x0 === b.x0 && a.x1 === b.x1 && a.z0 <= b.z1 && b.z0 <= a.z1) more.push({ ...a, z0: Math.min(a.z0, b.z0), z1: Math.max(a.z1, b.z1) }); else if (a.z0 === b.z0 && a.z1 === b.z1 && a.x0 <= b.x1 && b.x0 <= a.x1) more.push({ ...a, x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1) }) })); return [...l, ...more]
}
function over(a: Box, b: Box): Box[] {
  const z0 = Math.max(a.z0, b.z0), z1 = Math.min(a.z1, b.z1), x0 = Math.max(a.x0, b.x0), x1 = Math.min(a.x1, b.x1), D = 400
  if (z1 > z0 && x1 - x0 >= 0 && x1 - x0 < 1) return [{ x0: x0 - D, x1: x1 + D, z0, z1 }]
  if (x1 > x0 && z1 - z0 >= 0 && z1 - z0 < 1) return [{ x0, x1, z0: z0 - D, z1: z1 + D }]; return []
}
/** Metres to the outer border of the city, less than 0 outside. Exact up to 400 m, which is all anybody asks. */
export function rim(x: number, z: number) { let m = -Infinity; for (let i = 0; i < PIECES.length; i++) { const b = PIECES[i], d = Math.min(x - b.x0, b.x1 - x, z - b.z0, b.z1 - z); if (d > m) m = d } return m }
/** Metres from here to the border straight east (dx 1), west (-1), south (dz 1) or north, over seams. */
export function toBorder(x: number, z: number, dx: number, dz: number) {
  let d = 0; for (let n = 0; n <= PIECES.length; n++) { let best = d; const u = x + dx * d, v = z + dz * d; for (const b of PIECES) if (u >= b.x0 - 1e-6 && u <= b.x1 + 1e-6 && v >= b.z0 - 1e-6 && v <= b.z1 + 1e-6) best = Math.max(best, dx > 0 ? b.x1 - x : dx < 0 ? x - b.x0 : dz > 0 ? b.z1 - z : z - b.z0); if (best <= d) break; d = best } return d
}
/** The nearest place at least `m` metres inside the border. */
export function within(x: number, z: number, m = 0): { x: number; z: number } {
  let best = { x, z }, d = Infinity; if (rim(x, z) >= m) return best
  for (const b of PIECES) { const u = clamp(x, b.x0 + m, b.x1 - m), v = clamp(z, b.z0 + m, b.z1 - m), q = (u - x) ** 2 + (v - z) ** 2; if (q < d) { d = q; best = { x: u, z: v } } } return best
}
export const toX = (lon: number) => (lon - LON0) * MX
export const toZ = (lat: number) => -(lat - LAT0) * MZ
export const toLon = (x: number) => LON0 + x / MX
export const toLat = (z: number) => LAT0 - z / MZ
/** Degrees clockwise from north to a unit direction (x east, z south). */
export const headingDir = (deg: number) => { const a = deg * Math.PI / 180; return { x: Math.sin(a), z: -Math.cos(a) } }
export const dirHeading = (x: number, z: number) => (Math.atan2(x, -z) * 180 / Math.PI + 360) % 360
/** three.js yaw (rotation.y) for a model that faces -z, given a compass heading. */
export const headingYaw = (deg: number) => -deg * Math.PI / 180
export const tileOf = (x: number, z: number) => ({ i: Math.floor(x / TILE), j: Math.floor(z / TILE) })
export const tileKey = (i: number, j: number) => `${i}_${j}`
export const clamp = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
/** Frame-rate independent approach: fraction to move towards a target in dt with time constant tau. */
export const ease = (dt: number, tau: number) => 1 - Math.exp(-dt / tau)
