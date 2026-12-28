// When the graphics chip gives up. The city needs about 4 GB in the browser while it starts (measured 25 December at quality 2: page 1.8, graphics 2.5). On a machine with little memory, a virtual
// one above all, the browser's graphics process dies of that; three.js then stops drawing without a word and the ride goes on over an empty screen (seen in a virtual machine with 8 GB).
// So the game begins again by itself, in the same place, with a lighter picture, and remembers that for this machine. After a few tries it says what is wrong instead.
/** how much lighter: 0 not, 1 lowest quality, 2 the shorter reach and single shadow map of a phone as well, and fewer pixels */ export type Lean = 0 | 1 | 2
export interface Note { /** restarts so far */ n: number; lean: Lean; /** when, ms */ at: number; /** where: lat,lon,heading */ ll?: string; y?: number; hour?: number }
export interface Machine { /** GB as the browser tells it, 0 when it does not */ memory: number; /** main version of Chrome or Edge, 0 for others */ chrome: number; /** name of the graphics chip */ chip: string }
/** Chips that a virtual machine makes up, and those that are really the processor. */
export const VIRTUAL = /vmware|svga3d|virtualbox|vbox|parallels|virgl|virtio|venus|qemu|qxl|hyper-v|red ?hat/i, SOFT = /swiftshader|llvmpipe|lavapipe|softpipe|basic render|software/i
/** How light the first try should be. Older versions of Chrome say 8 for everything from 8 up; that 16 comes through was seen in version 161. guess: 150 as the line between them. */
export function first(m: Machine, hand = false): Lean { if (hand) return 0 /* phones and tablets have light settings of their own (HAND in quality.ts) */; const small = m.memory > 0 && (m.memory <= 4 || m.memory <= 8 && m.chrome >= 150); return SOFT.test(m.chip) || m.memory > 0 && m.memory <= 4 || VIRTUAL.test(m.chip) && (small || !m.memory) ? 1 : 0 }
/** What to do after a loss; null: give up and say so. `alive`: seconds of ride before it; `hidden`: the tab was in the background, where phones take the chip away from everybody. */
export function next(was: Note | null, lean: Lean, alive: number, hidden: boolean, now: number): Note | null {
  const n = was && now - was.at < 6e5 ? was.n : 0, same = hidden && alive > 20; if (n >= 3 || n >= 1 && lean === 2 && !same) return null
  return { n: n + 1, lean: same ? lean : Math.min(2, lean + 1) as Lean, at: now }
}
import { MIYAPUR } from '../districts/active.ts'
const NOTE = MIYAPUR ? 'hyd.again.miyapur' : 'hyd.again', LOADING = MIYAPUR ? 'hyd.loading.miyapur' : 'hyd.loading', KEEP = 'hyd.lean', DAYS = 864e5 /* one day: a single hiccup must not leave a good machine with the light picture */
const get = <T>(s: () => Storage, k: string): T | null => { try { return JSON.parse(s().getItem(k) ?? 'null') } catch { return null } }, put = (s: () => Storage, k: string, v: unknown) => { try { v === null ? s().removeItem(k) : s().setItem(k, JSON.stringify(v)) } catch { /* private window */ } }
const loc = () => localStorage
/** Phones: iOS ends a page that takes too much memory without a word and loads it again, sooner or later in the ride as well, and may forget what a tab had stored. So there the notes lie where they outlast
 * the tab, and the mark that a page is alive stays until it is left or put away: only a page that ends while somebody looks at it counts as fallen. */
let hands = false; const ses = () => hands ? localStorage : sessionStorage
/** The chip's name; the small context for it is given back at once. */
export function chip(): string { try { const g = document.createElement('canvas').getContext('webgl2'); if (!g) return ''; const x = g.getExtension('WEBGL_debug_renderer_info'), s = String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER)); g.getExtension('WEBGL_lose_context')?.loseContext(); return s } catch { return '' } }
/** The player chose a quality: from now on that counts, until the chip gives up again. */
export const forget = () => { put(loc, KEEP, null); put(ses, NOTE, null) }
export class Rescue {
  lean: Lean = 0; /** set when this start is one after a loss */ back: Note | null = null; /** it fell too often: do not load again */ stuck = false; readonly machine: Machine; private born = 0; private done = false; private off: boolean
  /** where the player is, for the note */ where: () => Pick<Note, 'll' | 'y' | 'hour'> = () => ({})
  constructor(params: URLSearchParams, memory: number, hand = false) {
    hands = hand; this.off = params.get('rescue') === '0'; const v = (navigator as any).userAgentData?.brands?.find((b: any) => b.brand === 'Chromium')?.version; this.machine = { memory, chrome: +(v ?? 0), chip: chip() }
    let note = get<Note>(ses, NOTE); if (note && Date.now() - note.at > 6e5) note = null
    const kept = get<{ lean: Lean; at: number }>(loc, KEEP), asked = params.get('lean'), fresh = kept && Date.now() - kept.at < (hand ? 7 : 1) * DAYS ? kept.lean : 0
    if (get(ses, LOADING) && !this.off) { // the page itself died while loading: it never said goodbye
      const w = next(note, note?.lean ?? (hand ? fresh : 0), 0, false, Date.now()); if (w) { put(ses, NOTE, note = { ...note, ...w }); this.keep(w.lean) } else if (hand) { this.stuck = true; put(ses, NOTE, null); put(ses, LOADING, null) }
    }
    this.back = note
    this.lean = this.off ? 0 : asked !== null ? Math.max(0, Math.min(2, +asked || 0)) as Lean : note ? note.lean : params.has('q') ? 0 : fresh || first(this.machine, hand)
    if (this.stuck) return; put(ses, LOADING, 1); addEventListener('pagehide', () => put(ses, LOADING, null))
    if (hand) { addEventListener('pageshow', () => { if (!this.done) put(ses, LOADING, 1) }); document.addEventListener('visibilitychange', () => { if (!this.done) put(ses, LOADING, document.hidden ? null : 1) }) }
  }
  private keep(lean: Lean) { if (lean) put(loc, KEEP, { lean, at: Date.now() }) }
  /** The ride has begun. */ began() { this.born = performance.now(); if (!hands) setTimeout(() => put(ses, LOADING, null), 8000) }
  /** Instead of loading for ever. */ halt() { this.done = true; this.tell('The city does not fit into this phone', 'It ran out of memory while loading, also with the lightest picture. Close other tabs and apps, then try again.', 'closed by the system') }
  /** The chip is gone, or there is no room for what the picture needs. */
  lost(why: string) {
    if (this.done || this.off) return; this.done = true; put(ses, LOADING, null); const alive = this.born ? (performance.now() - this.born) / 1000 : 0, note = next(this.back, this.lean, alive, document.hidden, Date.now())
    console.warn('[rescue]', why, '| chip', this.machine.chip, '| memory', this.machine.memory, '| lean', this.lean, note ? '| again' : '| gave up')
    if (!note) { put(ses, NOTE, null); this.tell('The picture will not start', 'This machine does not have enough free memory for the city. Close other tabs and programs, or give a virtual machine more memory, then try again.', why); return }
    put(ses, NOTE, { ...note, ...this.where() }); this.keep(note.lean); this.tell(note.lean > this.lean ? 'Starting again with a lighter picture' : 'Starting again', note.lean > this.lean ? 'This machine ran short of graphics memory.' : 'The browser took the graphics chip away.')
    const go = () => setTimeout(() => location.reload(), 1600); if (document.hidden) document.addEventListener('visibilitychange', go, { once: true }); else go()
  }
  private tell(title: string, text: string, why = '') {
    const make = (tag: string, css: string, t = '') => { const e = document.createElement(tag); e.style.cssText = css; e.textContent = t; return e }
    const box = make('div', 'position:fixed;inset:0;z-index:50;display:grid;place-content:center;justify-items:center;gap:.6rem;padding:24px;text-align:center;background:#1a1d21;color:#f4f5f7;font:500 16px/1.5 Anek,"Anek Te",system-ui,sans-serif'); box.setAttribute('role', 'alert')
    box.append(make('h2', 'margin:0;font-weight:600;font-size:1.5rem;line-height:1.25', title), make('p', 'margin:0;max-width:30rem;color:rgba(244,245,247,.75)', text))
    if (why) { const b = make('button', 'margin-top:1rem;padding:.7rem 1.4rem;border:0;border-radius:12px;background:#f2b84b;color:#1a1d21;font:inherit;font-weight:600;cursor:pointer', 'Try again') as HTMLButtonElement; b.onclick = () => location.reload(); box.append(b, make('p', 'margin:1rem 0 0;max-width:34rem;font-size:.8rem;color:rgba(244,245,247,.5);overflow-wrap:anywhere', `${why.slice(0, 160)} (${this.machine.chip.slice(0, 90) || 'chip unknown'}, ${this.machine.memory || '?'} GB)`)); document.body.append(box); b.focus() } else document.body.append(box)
  }
  /** Looks once whether anything at all was drawn, right after a frame: some chips fail without a word. Cheap: the browser makes the small copy on the chip. */
  async look(canvas: HTMLCanvasElement): Promise<boolean> {
    try { const b = await createImageBitmap(canvas, { resizeWidth: 16, resizeHeight: 9 }), c = document.createElement('canvas'); c.width = 16; c.height = 9; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(b, 0, 0); b.close(); const d = g.getImageData(0, 0, 16, 9).data; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 0) return true; return false } catch { return true }
  }
}
