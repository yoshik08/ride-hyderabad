// The names on the map, in the place line and in the list one can start from: our own table (public/assets/ui/map.json) and what the landmark folders bring themselves.
// A new folder in src/landmarks needs nothing here. Its model already has `id`, `name`, `at` and `r`, and that is enough to be found. If one name is not enough (three buildings in one folder,
// a Telugu name, a kind), the folder may hold a `places.ts`: plain data, no imports but this type, found by itself.
//   import type { FolderPlace } from '../../ui/places'
//   export const PLACES: FolderPlace[] = [{ name: 'Sanali Spazio', x: 480, z: 560, r: 45, kind: 'office' }]
import type { Place } from './map/painter'

export interface FolderPlace { name: string; /** middle, world metres */ x: number; z: number; /** how close counts as there, metres */ r?: number; /** only a name that is written down somewhere: OSM, Wikidata, a sign on a photo */ te?: string; /** one of KIND in fullmap.ts */ kind?: string; /** the id of our table, to correct an entry whose name differs */ id?: string; /** shown on the map only from closer up */ minor?: boolean }
export interface Folder { /** name of the folder */ id: string; places?: FolderPlace[]; model?: { name: string; at: [number, number]; r: number } }

const plain = (s: string) => s.toLowerCase().replace(/^the /, '').replace(/[^a-z0-9\u0c00-\u0c7f]/g, '')
/** "Sattva Knowledge City, rear blocks" is a part of something: the name of the whole stands before the comma. */
const whole = (s: string) => s.split(/[,:]/)[0].trim()
/** Trials, and strips of road and roadside: they have no name anybody would look for. */
const nameless = (id: string) => /^(zz-|corridor-)/.test(id)
/** Folders that build a stretch of street or a group of small things: a working title, not a place anybody would look for. */
const HELPER = new Set(['inorbit-east', 'pit-site', 'petrol-stations', 'tech-park-dc', 'kc-around', 'shilpa-around', 'sarath-north', 'sarath-east', 'sarath-south', 'sarath-west', 'cr-rao', 'dallas-cut', 'flyover-offices', 'raidurg-north', 'bhooja-west', 'tube-bridge', 'metro-stations'])
/** What the sign at the gate says, where our table has a longer or an older name. */
const SIGN: Record<string, string> = { deloitte: 'Meenakshi Tech Park', 'sarat-city': 'Sarath City Capital Mall' }
/** What everybody in the city knows, best known first; then what people of the area know. */
const KNOWN = ['mdav', 'miyapur-metro', 'miyapur-x', 'miyapur-cheruvu', 'cable-bridge', 'inorbit', 'ikea', 'knowledge-city', 't-hub', 'bhuja', 'cyber-towers', 'shilpakala-vedika', 'sarat-city', 'mindspace', 'durgam-cheruvu'], LOCAL = ['itc-kohenur', 'shilparamam', 'westin', 'trident', 't-works', 'biodiversity-park', 'cyber-gateway', 'deccan-park', 'tech-park', 'skyview', 'art-gallery', 'commissionerate', 'lemon-tree', 'timmidkunta']
/** 1 known to everybody (and metro stations), 2 known in the area, 3 the rest, 4 only from close up. */
export const tier = (p: Place) => KNOWN.includes(p.id) || p.kind === 'metro' ? 1 : LOCAL.includes(p.id) ? 2 : p.minor ? 4 : 3
/** the order in which places win the room for their name */
export const weight = (p: Place) => tier(p) * 100 + (KNOWN.includes(p.id) ? KNOWN.indexOf(p.id) : 50)

/** Our own places first, then the folders'. What a folder writes in its places.ts corrects ours (same id or same name); its model's name counts only while nothing stands for that folder. */
export function join(own: readonly Place[], folders: readonly Folder[]): Place[] {
  const out = own.map(p => ({ ...p, name: SIGN[p.id] ?? p.name })), find = (id: string | undefined, name: string) => out.find(p => p.id === id) ?? out.find(p => plain(p.name) === plain(name))
  for (const f of folders) {
    if (nameless(f.id)) continue
    for (const q of f.places ?? []) {
      if (!q.name || !Number.isFinite(q.x) || !Number.isFinite(q.z)) { console.warn(`[places] ${f.id}: an entry without a name or a position is left out`); continue }
      const p = find(q.id, q.name), id = p?.id ?? q.id ?? `${f.id}-${plain(q.name)}`, now: Place = { ...p, id, name: q.name, x: q.x, z: q.z, r: q.r ?? p?.r ?? 60, kind: q.kind ?? p?.kind ?? 'seen' }; const te = q.te ?? p?.te; if (te) now.te = te; if (q.minor !== undefined) now.minor = q.minor ? 1 : 0
      if (p) out[out.indexOf(p)] = now; else out.push(now)
    }
    const m = f.model; if (!m || HELPER.has(f.id) || f.places?.length || out.some(p => p.id === f.id || p.lm?.includes(f.id)) || find(undefined, whole(m.name))) continue
    out.push({ id: f.id, name: whole(m.name), x: Math.round(m.at[0]), z: Math.round(m.at[1]), r: Math.min(150, Math.round(m.r * .7)), kind: 'seen' })
  }
  return out
}
