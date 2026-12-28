import { unpackBin } from './unpack.ts'
import type { Ahead, Early } from './ahead'
import { areaPath, districtPath, LAND } from '../districts/active.ts'
const base = import.meta.env.BASE_URL
/** Files by path under public/, each fetched once. */
export class Assets {
  bytes = 0; pending = 0; failed: string[] = []; private c = new Map<string, Promise<any>>()
  /** Phones only: files that are fetched before anybody asks (ahead.ts). */ ahead: Ahead | null = null
  url(p: string) { return base + (LAND.some(a => a.root && p.startsWith(a.root)) ? p : districtPath(p)) }
  /** Addresses of one file of the world in every area of this page, in the order of LAND; for workers that fetch by themselves. */
  everywhere(p: string) { return LAND.map(a => new URL(base + areaPath(a, p), location.href).href) }
  /** The same file from every area. A neighbour whose file does not come leaves a gap in the list (null) and does not end the ride; the first area must have it. */
  each<T = any>(p: string): Promise<(T | null)[]> { return Promise.all(LAND.map((a, i) => this.json<T>(areaPath(a, p)).catch(e => { if (!i) throw e; console.warn('[area]', a.name, p, e); return null }))) }
  eachBin(p: string): Promise<(ArrayBuffer | null)[]> { return Promise.all(LAND.map((a, i) => this.bin(areaPath(a, p)).catch(e => { if (!i) throw e; console.warn('[area]', a.name, p, e); return null }))) }
  /** Root for the ground worker, which appends the address of a tile itself. */
  worldBase() { return new URL(base, location.href).href }
  /** False only once a request for this file has failed for good; it never asks the server. */
  has(p: string) { return !this.failed.includes(p) }
  private async get(p: string, tries = 3): Promise<Response> {
    this.pending++
    try { const e = await this.ahead?.take(p); if (e) return new Response(e.bytes, { headers: { 'content-type': e.type } }); for (let i = 0; ; i++) { try { const r = await fetch(this.url(p)); if (!r.ok || (r.headers.get('content-type') ?? '').startsWith('text/html')) throw new Error(`${p}: ${r.status}`); return r } catch (e) { if (i + 1 >= tries || /: 404|: 200/.test(String(e))) { this.failed.push(p); throw e } await new Promise(r => setTimeout(r, 300 * 2 ** i)) } } } finally { this.pending-- }
  }
  /** One file for `ahead`: a single try, for whoever needs it asks again in the usual way. */
  async early(p: string): Promise<Early> { const r = await fetch(this.url(p)), type = r.headers.get('content-type') ?? ''; if (!r.ok || type.startsWith('text/html')) throw new Error(`${p}: ${r.status}`); return { bytes: await r.arrayBuffer(), type } }
  /** For a worker that fetches by itself: those of these files that came ahead, by name, to be handed over with the message. */
  async handed(list: string[]): Promise<Record<string, ArrayBuffer>> { const out: Record<string, ArrayBuffer> = {}; await Promise.all(list.map(async p => { const e = await this.ahead?.take(p); if (e) out[p] = e.bytes })); return out }
  private once<T>(k: string, f: () => Promise<T>): Promise<T> { let v = this.c.get(k); if (!v) { v = f(); this.c.set(k, v); v.catch(() => this.c.delete(k)) } return v }
  json<T = any>(p: string): Promise<T> { return this.once('j' + p, async () => { const t = await (await this.get(p)).text(); this.bytes += t.length; return JSON.parse(t) }) }
  /** Raw bytes. Files ending in .gz are unpacked here. Not cached: the caller owns the buffer. */
  async bin(p: string): Promise<ArrayBuffer> {
    const bytes = await (await this.get(p)).arrayBuffer()
    this.bytes += bytes.byteLength
    return unpackBin(bytes)
  }
  image(p: string, flipY = false): Promise<ImageBitmap> { return this.once('i' + p, async () => { const b = await (await this.get(p)).blob(); this.bytes += b.size; return createImageBitmap(b, { imageOrientation: flipY ? 'flipY' : 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }) }) }
}
