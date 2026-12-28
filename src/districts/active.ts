// Which part of Hyderabad this page holds. The city is a list of areas that lie side by side in one coordinate system (that of HITEC City) and on one grid of tiles; each has its files in a folder of its
// own (docs/ONE-CITY.md). Named workers see the same areas as the page, even though their module URL has a different query string.
import erragadda from './erragadda.json' with { type: 'json' }
import gachibowli from './gachibowli.json' with { type: 'json' }
import hafeezpet from './hafeezpet.json' with { type: 'json' }
import kondapur from './kondapur.json' with { type: 'json' }
import miyapur from './miyapur.json' with { type: 'json' }
/** Where a ride begins. '' is HITEC City. */
export type District = '' | 'miyapur' | 'gachibowli' | 'kondapur' | 'hafeezpet' | 'erragadda'
export interface Box { x0: number; x1: number; z0: number; z1: number }
export interface Area {
  id: 'hitec' | 'gachibowli' | 'kondapur' | 'hafeezpet' | 'erragadda' | 'miyapur'; district: District; name: string; te: string
  /** folder under public/, '' for HITEC City with its files in world/ and assets/ */ root: string
  /** where one can ride, world metres */ bounds: Box
  /** first and last tile it brings, both ways: i0, i1, j0, j1. Where two areas name the same tile, it is the earlier one's */ tiles: readonly [number, number, number, number]
  /** Things made by hand for this area (landmarks, places, jobs) are written in metres round its own middle, which lies here. */ shift: readonly [number, number]
}
const HITEC: Area = { id: 'hitec', district: '', name: 'HITEC City', te: 'హైటెక్ సిటీ', root: '', bounds: { x0: -2230, x1: 2230, z0: -2435, z1: 2435 }, tiles: [-9, 8, -10, 9], shift: [0, 0] }
const [GX, GZ] = gachibowli.shift, seam = gachibowli.seam.x
// From the seam westwards; the seam itself is no border: tools/areas/join.mjs drew the strip up to it.
const WEST: Area = { id: 'gachibowli', district: 'gachibowli', name: 'Gachibowli', te: 'గచ్చిబౌలి', root: 'gachibowli/', bounds: { x0: GX + gachibowli.bounds.x0, x1: seam, z0: GZ + gachibowli.bounds.z0, z1: GZ + gachibowli.bounds.z1 }, tiles: [-19, -10, -7, 3], shift: [GX, GZ] }
// From HITEC City's northern edge on, as wide as HITEC City; tools/areas/join-north.mjs.
const [KX, KZ] = kondapur.shift, KOND: Area = { id: 'kondapur', district: 'kondapur', name: 'Kondapur', te: 'కొండాపూర్', root: 'kondapur/', bounds: { x0: KX + kondapur.bounds.x0, x1: KX + kondapur.bounds.x1, z0: KZ + kondapur.bounds.z0, z1: kondapur.seam.z }, tiles: [-9, 8, -17, -11], shift: [KX, KZ] }
// North of Kondapur, but further west, because the road to Miyapur bends that way. The row of tiles through which the seam runs is Kondapur's as far as Kondapur reaches.
const [FX, FZ] = hafeezpet.shift, HAFEEZ: Area = { id: 'hafeezpet', district: 'hafeezpet', name: 'Hafeezpet', te: 'హఫీజ్‌పేట్', root: 'hafeezpet/', bounds: { x0: FX + hafeezpet.bounds.x0, x1: FX + hafeezpet.bounds.x1, z0: FZ + hafeezpet.bounds.z0, z1: hafeezpet.seam.z }, tiles: [-12, 5, -21, -17], shift: [FX, FZ] }
// East of HITEC City and of Kondapur's south-eastern corner; tools/areas/join-east.mjs. The column of tiles through which the seam runs stays theirs.
const [EX, EZ] = erragadda.shift, EAST: Area = { id: 'erragadda', district: 'erragadda', name: 'Erragadda', te: 'ఎర్రగడ్డ', root: 'erragadda/', bounds: { x0: erragadda.seam.x, x1: EX + erragadda.bounds.x1, z0: EZ + erragadda.bounds.z0, z1: EZ + erragadda.bounds.z1 }, tiles: [9, 22, -11, 1], shift: [EX, EZ] }
// Not joined yet. It is still a world of its own, round its own middle.
const NORTH: Area = { id: 'miyapur', district: 'miyapur', name: 'Miyapur', te: 'మియాపూర్', root: 'miyapur/', bounds: miyapur.bounds, tiles: [-7, 6, -4, 3], shift: [0, 0] }
export const AREAS: readonly Area[] = [HITEC, WEST, KOND, HAFEEZ, EAST, NORTH]
export const DISTRICTS: readonly { id: District; name: string; te: string }[] = AREAS.map(a => ({ id: a.district, name: a.name, te: a.te }))
export function districtOf(search: string): District { const d = new URLSearchParams(search).get('district'); return DISTRICTS.find(q => q.id === d)?.id ?? '' }
/** The areas a page holds: what lies together with its start. `only`: HITEC City alone, for measuring what its neighbours cost (?areas=hitec). */
export const together = (d: District, only = false): readonly Area[] => d === 'miyapur' ? [NORTH] : only ? [HITEC] : [HITEC, WEST, KOND, HAFEEZ, EAST]
/** Keep deliberate rendering choices and temporary saves when changing
 * maps. A location, camera pose or job belongs to the old map. */
export function linkTo(id: District, search: string) {
  const from = new URLSearchParams(search), to = new URLSearchParams()
  if (id) to.set('district', id)
  for (const flag of ['nosave', 'gl', 'lean', 'q', 'auto', 'cap', 'cars']) {
    const value = from.get(flag)
    if (value !== null) to.set(flag, value)
  }
  return to.size ? './?' + to : './'
}
const page = typeof document !== 'undefined', worker = page || typeof self === 'undefined' ? '' : self.name ?? ''
export const DISTRICT: District = page ? districtOf(location.search) : worker.startsWith('hyd:miyapur') ? 'miyapur' : worker.startsWith('hyd:gachibowli') ? 'gachibowli' /* tests */ : worker.startsWith('hyd:kondapur') ? 'kondapur' : worker.startsWith('hyd:hafeezpet') ? 'hafeezpet' : worker.startsWith('hyd:erragadda') ? 'erragadda' : ''
/** The areas this page (or worker) holds; the first one is the one whose ways of loading the others follow. */
export const LAND: readonly Area[] = together(DISTRICT, page ? new URLSearchParams(location.search).get('areas') === 'hitec' : worker.startsWith('hyd:hitec'))
export const here = (id: Area['id']) => LAND.some(a => a.id === id)
export const MIYAPUR = here('miyapur'), GACHIBOWLI = here('gachibowli'), KONDAPUR = here('kondapur'), HAFEEZPET = here('hafeezpet'), ERRAGADDA = here('erragadda'), HITEC_CITY = here('hitec')
/** A page without HITEC City: what is known only about that area is left out. */
export const SECTION = !HITEC_CITY
/** Middle of an area: add it to the metres in which its handmade things are written. */
export const shiftOf = (id: Area['id']) => AREAS.find(a => a.id === id)!.shift
export const workerName = (name: string) => MIYAPUR ? 'hyd:miyapur' : LAND.length === 1 ? 'hyd:hitec' : name

/** Address under public/ of a file of the world as one area has it. Models, fonts and sounds are shared; only what depends on the place is not. */
export function areaPath(a: Area, p: string) {
  if (!a.root) return p
  if (p === 'assets/audio/places.json' || p === 'assets/audio/places.bin.gz') return a.root + p.slice(7)
  if (p.startsWith('world/') || p === 'crowd.json') return a.root + p
  if (p === 'assets/ui/map.json' || p === 'assets/ui/footprints.bin') return a.root + p.slice(10)
  return p
}
/** Where a file lies if only one of the areas has it: a tile of the grid with the area that brings this tile, everything else with the first. */
export function districtPath(p: string) {
  const t = /^world\/(?:ground|paint|surf)\/t_(-?\d+)_(-?\d+)\./.exec(p); return areaPath((t && owner(+t[1], +t[2])) || LAND[0], p)
}
export const owner = (i: number, j: number): Area | undefined => LAND.find(({ tiles: t }) => i >= t[0] && i <= t[1] && j >= t[2] && j <= t[3])

/** Where one arrives in each area. */
export const STARTS: Record<District, { lat: number; lon: number; heading: number }> = {
  '': { lat: 17.4357, lon: 78.382439, heading: 126 },
  miyapur: { lat: 17.493718, lon: 78.367953, heading: 265 },
  // Old Bombay Road by the stadium, riding south-east into Gachibowli
  gachibowli: { lat: 17.450407, lon: 78.347192, heading: 130 },
  // The road to Miyapur at Kothaguda, riding north through Kondapur
  kondapur: { lat: 17.462424, lon: 78.366985, heading: 3 },
  // The link road from HITEC City, riding west to Hafeezpet
  hafeezpet: { lat: 17.482301, lon: 78.369227, heading: 276 },
  // The highway to Mumbai under the Red Line, riding north past the farmers' market
  erragadda: { lat: 17.454769, lon: 78.434437, heading: 336 },
}
export const start = STARTS[DISTRICT]
