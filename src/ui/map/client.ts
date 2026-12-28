import type { RoadGraph } from '../../core/roads'
import type { MapFile, MapPin, Prints, PackedRoads, ToMap } from './painter'
const RANK: Record<string, number> = { foot: 0, service: 1, residential: 2, link: 3, tertiary: 3, secondary: 4, primary: 5, trunk: 5 }
/** "kavuri hills road" -> "Kavuri Hills Road"; names with their own capitals stay as they are. */
export const pretty = (n: string) => n.replace(/\b[a-z][a-z']*/g, (w, i: number) => i && /^(and|of|the|to)$/.test(w) ? w : w[0].toUpperCase() + w.slice(1))
/** The road graph as flat arrays that can be handed to the worker without a copy. */
export function pack(g: RoadGraph): PackedRoads {
  let n = 0; for (const e of g.edges) n += e.pts.length
  const E = g.edges.length, xy = new Float32Array(n * 2), off = new Uint32Array(E + 1), rank = new Uint8Array(E), up = new Uint8Array(E), name = new Uint16Array(E), names = [''], at = new Map<string, number>([['', 0]]); let o = 0
  g.edges.forEach((e, i) => { off[i] = o; for (const p of e.pts) { xy[o * 2] = p[0]; xy[o * 2 + 1] = p[2]; o++ } rank[i] = RANK[e.cls] ?? 2; up[i] = e.bridge || e.layer > 0 ? 1 : 0; const t = pretty(e.name ?? ''); let k = at.get(t); if (k === undefined) { k = names.length; names.push(t); at.set(t, k) } name[i] = k }); off[E] = o
  return { xy, off, rank, up, name, names }
}
/** Talks to the painter: in a worker when canvases can be handed over, otherwise here. */
export class MapClient {
  private post: (m: any, move?: Transferable[]) => void = () => {}; worker = false; private give: (c: HTMLCanvasElement) => OffscreenCanvas | HTMLCanvasElement = c => c
  sent = 0
  async start(base: string) {
    const abs = (p: string) => new URL(base + p, location.href).href
    try {
      if (!('transferControlToOffscreen' in HTMLCanvasElement.prototype)) throw 0
      const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }); w.onerror = e => console.warn('[ui map]', e.message); this.post = (m, move) => { this.sent++; w.postMessage(m, move ?? []) }; this.give = c => c.transferControlToOffscreen(); this.worker = true; this.post({ t: 'fonts', latin: abs('assets/ui/anek-latin.woff2'), telugu: abs('assets/ui/anek-telugu.woff2') })
    } catch { const { mapServer } = await import('./painter'), run = mapServer(); this.post = m => { this.sent++; run(m) } }
  }
  data(roads: PackedRoads, file: MapFile, prints: Prints) { this.send({ t: 'data', roads, file, prints: prints.map(q => ({ ...q, url: new URL(q.url, location.href).href })) }, [roads.xy.buffer, roads.off.buffer, roads.rank.buffer, roads.up.buffer, roads.name.buffer] as Transferable[]) }
  send(m: ToMap, move?: Transferable[]) { this.post(m, move) }
  mini(c: HTMLCanvasElement, size: number, dpr: number) { const canvas = this.give(c); this.post({ t: 'mini', canvas, size, dpr }, this.worker ? [canvas as OffscreenCanvas] : undefined); this.wake(c) }
  full(c: HTMLCanvasElement) { const canvas = this.give(c); this.post({ t: 'full', canvas }, this.worker ? [canvas as OffscreenCanvas] : undefined); this.wake(c) }
  /** Safari's engine keeps what a helper draws to itself until the page has read from that canvas once; both maps stayed empty there (seen 26 December in Playwright's WebKit). So it is read, one pixel, a few times until the first drawing is surely there. */
  private wake(c: HTMLCanvasElement) { if (!this.worker || !/^Apple/.test(navigator.vendor)) return; const s = document.createElement('canvas'); s.width = s.height = 1; const g = s.getContext('2d'); for (const ms of [150, 600, 2000, 6000]) setTimeout(() => { try { g?.drawImage(c, 0, 0, 1, 1) } catch { /* nothing drawn yet */ } }, ms) }
  pins(p: MapPin[]) { this.send({ t: 'pins', pins: p }) }
}
