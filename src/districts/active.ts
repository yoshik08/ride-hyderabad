// A fresh page owns exactly one world. Named workers see the same projection
// as the page even though their module URL has a different query string.
/** '' is HITEC City, the first and largest world, in public/world. The others are smaller sections with folders of their own under public/. */
export type District = '' | 'miyapur' | 'gachibowli'
export const DISTRICTS: readonly { id: District; name: string; te: string }[] = [
  { id: '', name: 'HITEC City', te: 'హైటెక్ సిటీ' },
  { id: 'gachibowli', name: 'Gachibowli', te: 'గచ్చిబౌలి' },
  { id: 'miyapur', name: 'Miyapur', te: 'మియాపూర్' },
]
export function districtOf(search: string): District { const d = new URLSearchParams(search).get('district'); return DISTRICTS.find(q => q.id === d)?.id ?? '' }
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
const named = (name: string): District => name.startsWith('hyd:') ? DISTRICTS.find(q => q.id === name.slice(4))?.id ?? '' : ''
export const DISTRICT: District = typeof document !== 'undefined' ? districtOf(location.search) : typeof self !== 'undefined' ? named(self.name ?? '') : ''
export const MIYAPUR = DISTRICT === 'miyapur', GACHIBOWLI = DISTRICT === 'gachibowli'
/** One of the small sections: its data lie under its own folder. */
export const SECTION = DISTRICT !== ''
export const worldRoot = SECTION ? DISTRICT + '/' : ''
export const workerName = (name: string) => SECTION ? 'hyd:' + DISTRICT : name
/** Ending for keys in the browser's storage, so that no district opens another's save. */
export const keyEnd = SECTION ? '.' + DISTRICT : ''

// All districts share models, fonts and sounds. Only geographic data
// changes, including the local grid that positions the ambient sounds.
export function districtPath(p: string) {
  if (!SECTION) return p
  if (p === 'assets/audio/places.json' || p === 'assets/audio/places.bin.gz') return worldRoot + p.slice(7)
  if (p.startsWith('world/')) return worldRoot + p
  if (p === 'assets/ui/map.json' || p === 'assets/ui/footprints.bin') return worldRoot + p.slice(10)
  return p
}

const STARTS: Record<District, { lat: number; lon: number; heading: number }> = {
  '': { lat: 17.4357, lon: 78.382439, heading: 126 },
  miyapur: { lat: 17.493718, lon: 78.367953, heading: 265 },
  // Old Bombay Road by the stadium, riding south-east into Gachibowli
  gachibowli: { lat: 17.450407, lon: 78.347192, heading: 130 },
}
export const start = STARTS[DISTRICT]
