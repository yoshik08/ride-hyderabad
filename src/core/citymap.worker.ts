// Builds the map for reflections away from the main thread: see citymap.ts.
import { unpackBin } from './unpack.ts'
import { bake, type Heights, type Model } from './citymap.ts'
const get = async (u: string) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u} ${r.status}`); return r }
onmessage = async (e: MessageEvent<{ files: { houses: string[]; towers: string[]; plants: string[] }; g: Heights; models: Model[]; natural: number[][] }>) => {
  try {
    const { files, g, models, natural } = e.data, some = async <T>(l: string[], f: (r: Response) => Promise<T>) => (await Promise.all(l.map(u => get(u).then(f).catch(() => null)))).filter(q => q !== null) as T[]
    const [houses, towers, veg] = await Promise.all([some(files.houses, r => r.json()), some(files.towers, r => r.json()), some(files.plants, r => r.arrayBuffer().then(unpackBin))])
    if (!houses.length) throw new Error('no houses')
    const m = bake(houses.flat(), towers.flatMap(t => t.towers ?? []), veg, g, models, natural); (postMessage as any)(m, [m.map.buffer, m.looks.buffer, m.roofs.buffer, m.stack.buffer])
  } catch (x) { postMessage({ error: String((x as Error)?.stack ?? x) }) }
}
