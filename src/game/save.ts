// What is remembered between visits: on this computer only, never sent anywhere. Reading never fails: bad data gives defaults, field by field.
import { rim } from '../core/geo.ts'
import type { Vehicle } from './route.ts'
import { moveGhost } from './trials.ts'
import { MIYAPUR, shiftOf } from '../districts/active.ts'
/** One save for the whole city. Until 28 December 2026 every area had its own; those stay where they are and are read once, when there is no save of the city yet (`gather`). */
export const KEY = 'hyd3d.city'
export const OLD = { hitec: 'hyd3d.ride', gachibowli: 'hyd3d.ride.gachibowli', miyapur: 'hyd3d.ride.miyapur' } as const
export interface Best { t: number; splits: number[]; ghost: string }
export interface At { x: number; y: number; z: number; heading: number }
export interface Save {
  v: 1; vehicle: Vehicle; at: At | null; /** where the last ride in Miyapur ended, which has metres of its own until it is joined */ north: At | null; hour: number
  rupees: number; streak: number; bestStreak: number; jobs: Record<string, { n: number; best: number }>
  places: string[]; secrets: string[]; awards: string[]; /** "trial/vehicle" */ trials: Record<string, Best>
  metres: number; top: number; near: number; falls: number; /** first ride seen or skipped */ taught: boolean
}
export const fresh = (): Save => ({ v: 1, vehicle: 'bullet', at: null, north: null, hour: 16.4, rupees: 0, streak: 0, bestStreak: 0, jobs: {}, places: [], secrets: [], awards: [], trials: {}, metres: 0, top: 0, near: 0, falls: 0, taught: false })
const num = (v: unknown, lo: number, hi: number, d: number) => typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d
const obj = (v: unknown): Record<string, unknown> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {}
const list = (v: unknown) => Array.isArray(v) ? [...new Set(v.filter((s): s is string => typeof s === 'string' && s.length > 0 && s.length < 40))].slice(0, 300) : []
const keys = (o: Record<string, unknown>) => Object.keys(o).filter(k => k.length < 48 && k !== '__proto__').slice(0, 200)
/** Makes a sound save out of anything at all. */
export function repair(raw: unknown): Save {
  const o = obj(raw), s = fresh()
  if (o.vehicle === 'cycle' || o.vehicle === 'scooter' || o.vehicle === 'bullet') s.vehicle = o.vehicle
  const spot = (v: unknown, own: boolean): At | null => { const at = obj(v); if (!['x', 'y', 'z', 'heading'].every(k => typeof at[k] === 'number' && Number.isFinite(at[k]))) return null; const x = at.x as number, z = at.z as number; return own && !(rim(x, z) > 0) || Math.abs(x) > 1e5 || Math.abs(z) > 1e5 ? null : { x, y: num(at.y, -80, 200, 0), z, heading: (((at.heading as number) % 360) + 360) % 360 } }
  s.at = spot(o.at, !MIYAPUR); s.north = spot(o.north, MIYAPUR)
  s.hour = num(o.hour, 0, 24, s.hour) % 24; s.rupees = Math.round(num(o.rupees, 0, 1e9, 0)); s.streak = Math.round(num(o.streak, 0, 1e5, 0)); s.bestStreak = Math.max(s.streak, Math.round(num(o.bestStreak, 0, 1e5, 0)))
  const j = obj(o.jobs); for (const k of keys(j)) { const e = obj(j[k]), n = Math.round(num(e.n, 0, 1e6, 0)); if (n) s.jobs[k] = { n, best: num(e.best, 0, 1e6, 0) } }
  s.places = list(o.places); s.secrets = list(o.secrets); s.awards = list(o.awards)
  const t = obj(o.trials); for (const k of keys(t)) { const e = obj(t[k]), time = num(e.t, 0, 3600, 0); if (time > 3) s.trials[k] = { t: time, splits: Array.isArray(e.splits) ? e.splits.slice(0, 80).map(v => num(v, 0, 3600, 0)) : [], ghost: typeof e.ghost === 'string' && e.ghost.length < 40000 && /^[A-Za-z0-9+/=]*$/.test(e.ghost) ? e.ghost : '' } }
  s.metres = num(o.metres, 0, 1e9, 0); s.top = num(o.top, 0, 80, 0); s.near = Math.round(num(o.near, 0, 1e7, 0)); s.falls = Math.round(num(o.falls, 0, 1e7, 0)); s.taught = o.taught === true
  return s
}
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
/** Names that two areas used for different things, as they are called now. */
const RENAMED: Record<'gachibowli' | 'miyapur', Record<string, string>> = {
  gachibowli: { police: 'gachibowli-police', 'chai-police': 'chai-gachibowli-police', 'rain-bajji': 'rain-gpra', placesAll: 'g-placesAll', trials: 'g-trials', 'all-jobs': 'g-all-jobs', secretAll: 'g-secretAll' },
  miyapur: { placesAll: 'm-placesAll', 'all-jobs': 'm-all-jobs', sunrise: 'm-sunrise' },
}
/** The saves of the three areas as one: what was earned is added up, what was found is put together, the best time counts. Raw saves in, null where there is none. */
export function gather(hitec: unknown, gachibowli: unknown, miyapur: unknown): Save {
  const s = fresh(), [dx, dz] = shiftOf('gachibowli'), place = (v: unknown): At | null => { const a = obj(obj(v).at); return typeof a.x === 'number' && typeof a.z === 'number' ? a as unknown as At : null }
  const G = place(gachibowli), at = place(hitec) ?? (G ? { ...G, x: G.x + dx, z: G.z + dz } : null)
  for (const [raw, names, mark] of [[hitec, {}, ''], [gachibowli, RENAMED.gachibowli, 'g-'], [miyapur, RENAMED.miyapur, 'm-']] as [unknown, Record<string, string>, string][]) {
    if (!raw) continue; const o = repair({ ...obj(raw), at: null }), is = (id: string) => names[id] ?? id, both = (a: string[], b: string[]) => [...new Set([...a, ...b])]
    if (raw === hitec || !hitec) { s.vehicle = o.vehicle; s.hour = o.hour }
    s.rupees += o.rupees; s.metres += o.metres; s.near += o.near; s.falls += o.falls; s.top = Math.max(s.top, o.top); s.streak = Math.max(s.streak, o.streak); s.bestStreak = Math.max(s.bestStreak, o.bestStreak); s.taught ||= o.taught
    s.places = both(s.places, o.places.map(is)); s.awards = both(s.awards, o.awards.map(is)); s.secrets = both(s.secrets, o.secrets.map(id => mark + id))
    for (const k in o.jobs) { const id = is(k), w = s.jobs[id], j = o.jobs[k]; s.jobs[id] = w ? { n: w.n + j.n, best: Math.max(w.best, j.best) } : j }
    for (const k in o.trials) { const w = s.trials[k]; if (!w || o.trials[k].t < w.t) s.trials[k] = mark === 'g-' ? { ...o.trials[k], ghost: moveGhost(o.trials[k].ghost, dx, dz) } : o.trials[k] }
  }
  return repair({ ...s, at, north: place(miyapur) })
}
const parse = (t: string | null | undefined): unknown => { try { return t ? JSON.parse(t) : null } catch { return null } }
/** The save, with `at` in the metres of this page. */
export function read(store: Store | null): Save {
  let s = fresh(); try { const t = store?.getItem(KEY), old = t ? [] : Object.values(OLD).map(k => parse(store?.getItem(k))); s = t ? repair(parse(t)) : old.some(Boolean) ? gather(old[0], old[1], old[2]) : fresh() } catch { /* fresh */ }
  if (MIYAPUR) { const a = s.at; s.at = s.north; s.north = a } return s
}
/** False when the browser would not keep it (private window, full disk). Drops the ghosts before giving up. */
export function write(store: Store | null, s: Save): boolean {
  if (!store) return false; if (MIYAPUR) s = { ...s, at: s.north, north: s.at }
  try { store.setItem(KEY, JSON.stringify(s)); return true } catch { try { const lean: Save = { ...s, trials: Object.fromEntries(Object.entries(s.trials).map(([k, b]) => [k, { ...b, ghost: '' }])) }; store.setItem(KEY, JSON.stringify(lean)); return true } catch { return false } }
}
