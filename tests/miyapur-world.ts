// Use the district's worker projection before any geographic module loads.
// Node isolates each test file. Other test files keep their original world.
Object.defineProperty(globalThis, 'self', {value:{name:'hyd:miyapur'}, configurable:true})
export const {loadWorld, tags, file, where} = await import('./ride-world.ts')
export const {BOUNDS, toLat, toLon, toX, toZ} = await import('../src/core/geo.ts')
export const {MIYAPUR} = await import('../src/districts/active.ts')
if (!MIYAPUR) throw Error('Load miyapur-world before importing any modules which select the district')
