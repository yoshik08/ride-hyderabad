// The heavy start-up work: shapes, surface patterns and the picture atlas. Runs in a worker, or on the page where workers cannot draw.
import { districtPath } from '../districts/active.ts'
import { drawAtlas, drawNames, loadFonts } from './art'
import { ATLAS } from './atlas-layout'
import { makeGrain } from './grain'
import { buildLibrary, type LibOut } from './kit'
import { SHAPES } from './kinds'
export interface Made { lib: LibOut; grain: ReturnType<typeof makeGrain>; atlas: ImageBitmap | HTMLCanvasElement; ms: Record<string, number> }
export async function makeEverything(base: string, half: boolean): Promise<Made> {
  const ms: Record<string, number> = {}; let t = performance.now(); const lap = (k: string) => { const n = performance.now(); ms[k] = Math.round(n - t); t = n }
  const names = fetch(base + districtPath('world/scatter/props_names.json')).then(r => r.ok && !(r.headers.get('content-type') ?? '').startsWith('text/html') ? r.json() : null).catch(() => null), fonts = loadFonts(p => base + p)
  const lib = buildLibrary(SHAPES); lap('shapes'); const grain = makeGrain(); lap('grain')
  const page = typeof document !== 'undefined', k = half ? 0.5 : 1, cv: any = page ? document.createElement('canvas') : new OffscreenCanvas(ATLAS.w * k, ATLAS.h * k); if (page) { cv.width = ATLAS.w * k; cv.height = ATLAS.h * k }
  const n = await names; await fonts; lap('wait'); if (half) cv.getContext('2d', { alpha: true }).scale(0.5, 0.5)
  const g = await drawAtlas(cv, page ? () => new Promise(f => setTimeout(f, 0)) : undefined, half); if (n) drawNames(g, n.names); const atlas = page ? cv : cv.transferToImageBitmap(); lap('atlas')
  return { lib, grain, atlas, ms }
}
