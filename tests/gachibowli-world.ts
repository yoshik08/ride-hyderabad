// The third district, chosen before any module with coordinates is loaded (as miyapur-world.ts).
Object.defineProperty(globalThis, 'self', { value: { name: 'hyd:gachibowli' }, configurable: true })
export const { loadWorld, tags, file, where } = await import('./ride-world.ts')
export const { BOUNDS, toLat, toLon, toX, toZ } = await import('../src/core/geo.ts')
if (!(await import('../src/districts/active.ts')).GACHIBOWLI) throw Error('Load gachibowli-world before any module that asks for the district')
