// The files of the city for tests outside the browser: read from public/ for every area, packed or not, and put together as the game does (src/core/land.ts).
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { areaPath, districtPath, LAND, type Area } from '../src/districts/active.ts'
import { mergeDecks, mergeHeights, mergeRoads } from '../src/core/land.ts'
const ROOT = fileURLToPath(new URL('../public/', import.meta.url))
export { LAND }
export const pathOf = (a: Area, f: string) => ROOT + areaPath(a, f)
export const unzip = (b: Buffer): Buffer<ArrayBuffer> => (b[0] === 0x1f && b[1] === 0x8b ? gunzipSync(b) : b) as Buffer<ArrayBuffer>
const own = (u: Buffer) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer
export const binOf = (a: Area, f: string) => own(unzip(readFileSync(pathOf(a, f)))), jsonOf = (a: Area, f: string) => JSON.parse(unzip(readFileSync(pathOf(a, f))).toString())
/** `f` of the area that brings it (tiles), else of the first one. */
export const bin = (f: string) => own(unzip(readFileSync(ROOT + districtPath(f)))), has = (f: string) => existsSync(ROOT + districtPath(f)), json = (f: string) => JSON.parse(unzip(readFileSync(ROOT + districtPath(f))).toString())
/** From every area, in the order of LAND. */
export const everyJson = <T = any>(f: string): T[] => LAND.map(a => jsonOf(a, f)), everyBin = (f: string) => LAND.map(a => binOf(a, f))
export const cityHeights = () => mergeHeights(LAND.map(a => ({ meta: jsonOf(a, 'world/height.json'), h: new Int16Array(binOf(a, 'world/height.bin')) })))
export const cityRoads = () => mergeRoads(everyJson('world/roads.json')), cityDecks = (): any[] => mergeDecks(everyJson('world/decks.json'), cityRoads().from)
/** What stands in for core/assets.ts. */
export const assets = { bin: async (f: string) => bin(f), json: async (f: string) => json(f), each: async (f: string) => everyJson(f), eachBin: async (f: string) => everyBin(f), url: (f: string) => ROOT + districtPath(f), failed: [] as string[], pending: 0, bytes: 0 }
