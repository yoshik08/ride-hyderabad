// What is remembered between visits: on this computer only, never sent anywhere. Reading never fails: bad data gives defaults, field by field.
import { BOUNDS } from '../core/geo.ts'
import type { Vehicle } from './route.ts'
import { MIYAPUR } from '../districts/active.ts'
export const KEY = MIYAPUR ? 'hyd3d.ride.miyapur' : 'hyd3d.ride'
export interface Best { t: number; splits: number[]; ghost: string }
export interface Save {
  v: 1; vehicle: Vehicle; at: { x: number; y: number; z: number; heading: number } | null; hour: number
  rupees: number; streak: number; bestStreak: number; jobs: Record<string, { n: number; best: number }>
  places: string[]; secrets: string[]; awards: string[]; /** "trial/vehicle" */ trials: Record<string, Best>
  metres: number; top: number; near: number; falls: number; /** first ride seen or skipped */ taught: boolean
}
export const fresh = (): Save => ({ v: 1, vehicle: 'bullet', at: null, hour: 16.4, rupees: 0, streak: 0, bestStreak: 0, jobs: {}, places: [], secrets: [], awards: [], trials: {}, metres: 0, top: 0, near: 0, falls: 0, taught: false })
const num = (v: unknown, lo: number, hi: number, d: number) => typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d
const obj = (v: unknown): Record<string, unknown> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {}
const list = (v: unknown) => Array.isArray(v) ? [...new Set(v.filter((s): s is string => typeof s === 'string' && s.length > 0 && s.length < 40))].slice(0, 300) : []
const keys = (o: Record<string, unknown>) => Object.keys(o).filter(k => k.length < 48 && k !== '__proto__').slice(0, 200)
/** Makes a sound save out of anything at all. */
export function repair(raw: unknown): Save {
  const o = obj(raw), s = fresh(), at = obj(o.at)
  if (o.vehicle === 'cycle' || o.vehicle === 'scooter' || o.vehicle === 'bullet') s.vehicle = o.vehicle
  if (['x', 'y', 'z', 'heading'].every(k => typeof at[k] === 'number' && Number.isFinite(at[k]))) { const x = at.x as number, z = at.z as number; if (x > BOUNDS.x0 && x < BOUNDS.x1 && z > BOUNDS.z0 && z < BOUNDS.z1) s.at = { x, y: num(at.y, -80, 200, 0), z, heading: (((at.heading as number) % 360) + 360) % 360 } }
  s.hour = num(o.hour, 0, 24, s.hour) % 24; s.rupees = Math.round(num(o.rupees, 0, 1e9, 0)); s.streak = Math.round(num(o.streak, 0, 1e5, 0)); s.bestStreak = Math.max(s.streak, Math.round(num(o.bestStreak, 0, 1e5, 0)))
  const j = obj(o.jobs); for (const k of keys(j)) { const e = obj(j[k]), n = Math.round(num(e.n, 0, 1e6, 0)); if (n) s.jobs[k] = { n, best: num(e.best, 0, 1e6, 0) } }
  s.places = list(o.places); s.secrets = list(o.secrets); s.awards = list(o.awards)
  const t = obj(o.trials); for (const k of keys(t)) { const e = obj(t[k]), time = num(e.t, 0, 3600, 0); if (time > 3) s.trials[k] = { t: time, splits: Array.isArray(e.splits) ? e.splits.slice(0, 80).map(v => num(v, 0, 3600, 0)) : [], ghost: typeof e.ghost === 'string' && e.ghost.length < 40000 && /^[A-Za-z0-9+/=]*$/.test(e.ghost) ? e.ghost : '' } }
  s.metres = num(o.metres, 0, 1e9, 0); s.top = num(o.top, 0, 80, 0); s.near = Math.round(num(o.near, 0, 1e7, 0)); s.falls = Math.round(num(o.falls, 0, 1e7, 0)); s.taught = o.taught === true
  return s
}
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
export function read(store: Store | null): Save { try { const t = store?.getItem(KEY); return t ? repair(JSON.parse(t)) : fresh() } catch { return fresh() } }
/** False when the browser would not keep it (private window, full disk). Drops the ghosts before giving up. */
export function write(store: Store | null, s: Save): boolean {
  if (!store) return false
  try { store.setItem(KEY, JSON.stringify(s)); return true } catch { try { const lean: Save = { ...s, trials: Object.fromEntries(Object.entries(s.trials).map(([k, b]) => [k, { ...b, ghost: '' }])) }; store.setItem(KEY, JSON.stringify(lean)); return true } catch { return false } }
}
