// Light from street lamps, stall bulbs and signs as one small map of the ground round the rider. Any material may sample it:
//   import { lampLight } from '../props/lightgrid';  emissive = emissive + albedo * lampLight(positionWorld, normalWorld, env.u.night)
// One texture read, no lights, no draws. props fills it; until then it is black and costs one read of a 1x1 map.
import { start } from '../districts/active.ts'
import { toX, toZ } from '../core/geo.ts'
import { DataTexture, LinearFilter, RGBAFormat, UnsignedByteType, NoColorSpace, Vector4 } from 'three/webgpu'
import { Fn, max, smoothstep, texture, uniform, vec2 } from 'three/tsl'
export const GRID = { n: 256, /** metres a cell */ step: 2 }
const px = new Uint8Array(GRID.n * GRID.n * 4), tex = new DataTexture(px, GRID.n, GRID.n, RGBAFormat, UnsignedByteType); tex.minFilter = tex.magFilter = LinearFilter; tex.colorSpace = NoColorSpace; tex.name = 'lamp light'; tex.needsUpdate = true
/** x, z of the map's corner, 1 / its size, strength */
const box = uniform(new Vector4(0, 0, 1 / (GRID.n * GRID.step), 0)), node = texture(tex)
/** 0 by day, 1 at night; climbs within about a minute at dusk. A thing at (x, z) is lit once this has passed its moment, so lamps come on one after the other. */
export const dusk = uniform(0)
/** When in that minute the thing at (x, z) comes on, 0..1. The shader has the same sum (see material.ts): whole metres, so both agree. */
export const moment = (x: number, z: number) => { const v = Math.floor(x) * 0.7548777 + Math.floor(z) * 0.5698403; return v - Math.floor(v) }
/**
 * Street lamps that stay dark: about one in four, a whole circuit at a time, so 3 to 8 poles in a row (docs/research/street/light-weather.md: 20 to 30 %, an estimate there).
 * guess: which ones. All lamps of a 110 m square share a circuit; none is dark within 150 m of the start, and the crossed-arm lamps of Knowledge City Road all burn, as in the photos.
 */
export const darkRun = (kind: string, x: number, z: number) => {
  if ((kind !== 'lamp_twin' && kind !== 'lamp_single' && kind !== 'lamp_lane') || (x - toX(start.lon)) ** 2 + (z - toZ(start.lat)) ** 2 < 22500) return false
  const v = Math.sin(Math.floor(x / 110) * 127.1 + Math.floor(z / 110) * 311.7) * 43758.5453; return v - Math.floor(v) < 0.25
}
/** What was painted last, for tests: lamps in the map, how often it was painted, its bytes and its place and strength. */
export const lampMap = { lamps: 0, paints: 0, px, box }
/** Light arriving from lamps, to be multiplied by the surface colour. rgb = colour, a = lamp height / 16 m above the lit ground is not stored: lamps are about 9 m up. */
export const lampLight = Fn(([p, n, night]: any) => {
  const uv: any = p.xz.sub((box as any).xy).mul((box as any).z), d = max(uv.sub(0.5).abs().x, uv.sub(0.5).abs().y), t: any = (node as any).sample(uv).level(0)
  // Faces that look up get all of it, walls a good part, undersides almost none.
  const f = n.y.mul(0.55).add(0.45).max(0.06); return t.rgb.mul(t.rgb).mul(f).mul(smoothstep(0.5, 0.44, d)).mul(night).mul((box as any).w)
}) as (p: any, n: any, night: any) => any
export interface Lamp { x: number; z: number; y: number; /** height above the ground, which also sets its reach */ h: number; /** light right under it, 0..1 */ p: number; /** moment it comes on, 0..1 */ at?: number; rgb: readonly [number, number, number]; /** stretch along this heading (radians), 1 = round */ along?: number; long?: number }
const acc = new Float32Array(GRID.n * GRID.n * 3)
/**
 * Light on the ground d metres from the foot of a lamp h metres up, as a share of what lies right under it: (1 + d2/h2)^-2.1, faded out at 3 h. By square of distance.
 * A bare bulb falls with -1.5 (cosine law); the exponent is raised because the housing cuts off the flat rays. guess: 2.1 is set so that the lane half way between two lamps 28 m apart
 * gets about a quarter of the light under one, which gives the pools with darker gaps of docs/research/street/light-weather.md.
 */
const REACH = 3, FALL = Float32Array.from({ length: 512 }, (_, i) => { const q = (i + 0.5) / 512; return (1 + REACH * REACH * q) ** -2.1 * (1 - q) * (1 - q) })
/** The map holds up to this much light a cell (1 = right under a street lamp), so that pools which overlap do not run together into one flat sheet. */
export const TOP = 2.5
/** A pole with two heads against one with one: they hang 3.6 to 4.4 m apart, so little of their light falls on the same spot. */
export const TWIN = 1.2
/** Draws the lamps into the map, centred near (cx, cz). About 0.5 ms for 200 lamps; done only when the rider has gone 60 m or the lamps change. */
export function paintLamps(lamps: readonly Lamp[], cx: number, cz: number, strength = 1.6) {
  const N = GRID.n, S = GRID.step, x0 = Math.round(cx / S) * S - N * S / 2, z0 = Math.round(cz / S) * S - N * S / 2; acc.fill(0); lampMap.lamps = 0; lampMap.paints++
  for (const l of lamps) {
    const D = l.h * REACH, lo = l.long ?? 1, gx = (l.x - x0) / S, gz = (l.z - z0) / S, R = D * Math.max(1, lo) / S, a = l.along ?? 0, ca = Math.sin(a) / (D * lo), sa = -Math.cos(a) / (D * lo), cb = Math.cos(a) / D, sb = Math.sin(a) / D; if (gx < -R || gz < -R || gx > N + R || gz > N + R) continue; lampMap.lamps++
    const i0 = Math.max(0, Math.floor(gx - R)), i1 = Math.min(N - 1, gx + R), r0 = l.p * l.rgb[0], r1 = l.p * l.rgb[1], r2 = l.p * l.rgb[2]
    for (let j = Math.max(0, Math.floor(gz - R)); j <= Math.min(N - 1, gz + R); j++) { const dz = (j + 0.5 - gz) * S; for (let i = i0; i <= i1; i++) {
      const dx = (i + 0.5 - gx) * S, u = dx * ca + dz * sa, v = dx * cb + dz * sb, q = u * u + v * v; if (q >= 1) continue
      const w = FALL[(q * 512) | 0], o = (j * N + i) * 3; acc[o] += w * r0; acc[o + 1] += w * r1; acc[o + 2] += w * r2
    } }
  }
  for (let i = 0, o = 0; i < N * N; i++, o += 3) { px[i * 4] = Math.min(255, Math.sqrt(acc[o] / TOP) * 255); px[i * 4 + 1] = Math.min(255, Math.sqrt(acc[o + 1] / TOP) * 255); px[i * 4 + 2] = Math.min(255, Math.sqrt(acc[o + 2] / TOP) * 255); px[i * 4 + 3] = 255 }
  ;(box.value as Vector4).set(x0, z0, 1 / (N * S), strength * TOP); tex.needsUpdate = true
}
void vec2
