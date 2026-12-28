// A fresh page owns exactly one world. Named workers see the same projection
// as the page even though their module URL has a different query string.
export function isMiyapur(search: string) { return new URLSearchParams(search).get('district') === 'miyapur' }
/** Keep deliberate rendering choices and temporary saves when changing
 * maps. A location, camera pose or job belongs to the old map. */
export function otherDistrict(search: string) {
  const from = new URLSearchParams(search), to = new URLSearchParams()
  if (!isMiyapur(search)) to.set('district', 'miyapur')
  for (const flag of ['nosave', 'gl', 'lean', 'q', 'auto', 'cap', 'cars']) {
    const value = from.get(flag)
    if (value !== null) to.set(flag, value)
  }
  return to.size ? './?' + to : './'
}
export const MIYAPUR = typeof document !== 'undefined'
  ? isMiyapur(location.search)
  : typeof self !== 'undefined' && self.name === 'hyd:miyapur'
export const worldRoot = MIYAPUR ? 'miyapur/' : ''
export const workerName = (name: string) => MIYAPUR ? 'hyd:miyapur' : name

// Both districts share models, fonts and sounds. Only geographic data
// changes, including the local grid that positions the ambient sounds.
export function districtPath(p: string) {
  if (!MIYAPUR) return p
  if (p === 'assets/audio/places.json' || p === 'assets/audio/places.bin.gz') return worldRoot + p.slice(7)
  if (p.startsWith('world/')) return worldRoot + p
  if (p === 'assets/ui/map.json' || p === 'assets/ui/footprints.bin') return worldRoot + p.slice(10)
  return p
}

export const start = MIYAPUR
  ? { lat: 17.493718, lon: 78.367953, heading: 265 }
  : { lat: 17.4357, lon: 78.382439, heading: 126 }
