// Loads the real city into the building planner outside the browser. Shared by the build tests.
import { fileURLToPath } from 'node:url'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { RoadGraph } from '../src/core/roads.ts'
import { City } from '../src/build/plan.ts'
import { lettering } from '../src/build/names.ts'
import type { Env } from '../src/build/detail.ts'
const W = fileURLToPath(new URL('../public/world/', import.meta.url))
export const hasWorld = existsSync(W + 'buildings') && existsSync(W + 'roads.json')
/** Terrain heights as the game reads them. */
function groundFile() { const m = JSON.parse(readFileSync(W + 'height.json', 'utf8')), b = readFileSync(W + (m.file ?? 'height.bin')), h = new Int16Array(b.buffer, b.byteOffset, b.length / 2); return (x: number, z: number) => { const u = Math.min(m.nx - 1.001, Math.max(0, (x - m.x0) / m.step)), v = Math.min(m.nz - 1.001, Math.max(0, (z - m.z0) / m.step)), i = u | 0, j = v | 0, a = u - i, c = v - j, k = j * m.nx + i; return ((h[k] * (1 - a) + h[k + 1] * a) * (1 - c) + (h[k + m.nx] * (1 - a) + h[k + m.nx + 1] * a) * c) * 0.01 } }
export function loadCity() {
  const city = new City(); city.ground = groundFile(); city.roads = new RoadGraph(); city.roads.load(JSON.parse(readFileSync(W + 'roads.json', 'utf8')))
  for (const f of readdirSync(W + 'buildings').sort()) if (/^t_.*\.json$/.test(f)) city.add(JSON.parse(readFileSync(W + 'buildings/' + f, 'utf8')))
  const env: Env = { ground: city.ground!, names: lettering(city.recs) }; return { city, env }
}
