// Builds the map for reflections away from the main thread: see citymap.ts.
import { unpackBin } from './unpack.ts'
import { bake, type Heights, type Model } from './citymap.ts'
const get = async (u: string) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u} ${r.status}`); return r }
onmessage = async (e: MessageEvent<{ base: string; g: Heights; models: Model[]; natural: number[][] }>) => {
  try {
    const { base, g, models, natural } = e.data
    const [houses, towers, veg] = await Promise.all([
      get(base + 'buildings/all.json').then(r => r.json()),
      get(base + 'towers.json').then(r => r.json()).then(t => t.towers, () => []),
      get(base + 'scatter/plants_all.bin').then(r => r.arrayBuffer()).then(unpackBin).catch(() => null),
    ])
    const m = bake(houses, towers, veg, g, models, natural); (postMessage as any)(m, [m.map.buffer, m.looks.buffer, m.roofs.buffer, m.stack.buffer])
  } catch (x) { postMessage({ error: String((x as Error)?.stack ?? x) }) }
}
