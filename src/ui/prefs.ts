// What the player chose, kept in this browser. Other systems may read it: import { prefs, onPrefs } from '../ui/prefs'.
import type { BusName } from '../audio/api'
export type VolumeBus = BusName | 'master'
export interface Prefs {
  /** 0..3, or -1 to let the game decide */ quality: number; /** drop resolution when frames run long */ adapt: boolean; /** more pixels than the screen has */ extra: boolean; /** pictures a second: 0 what suits the screen, 60, or 999 for as many as it can */ frames: number
  units: 'km' | 'mi'; camera: 'chase' | 'ride' | 'close' | 'cine'; northUp: boolean; clock24: boolean; subtitles: boolean
  vehicle: '' | 'cycle' | 'scooter' | 'bullet'
  /** game hours that pass in a second: 1/60 is an hour a minute, 0 stands still */ timeFlow: number
  /** how quickly the bars and how hard the brakes answer, 0.5 to 2 */ steerSense: number; brakeSense: number; /** the mouse: 1 is 0.126 degrees a count; up and down swapped */ mouseSense: number; mouseFlip: boolean
  /** 0..1, only where changed */ vol: Partial<Record<VolumeBus, number>>
  /** action id -> key code, only where changed */ keys: Record<string, string>
  /** on glass: one thumb anywhere, or steering and pedals; '' takes the first on a phone and the second on a tablet */ thumbs: '' | 'one' | 'pedals'
  /** hints already used once */ known: Record<string, 1>
}
const KEY = 'hyd.ui.1'
const start = (): Prefs => ({ quality: -1, adapt: true, extra: false, frames: 0, units: 'km', camera: 'chase', northUp: false, clock24: false, subtitles: true, vehicle: '', timeFlow: 1 / 60, steerSense: 1, brakeSense: 1, mouseSense: 1, mouseFlip: false, vol: {}, keys: {}, thumbs: '', known: {} })
const read = (): Prefs => { const d = start(); try { const s = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return { ...d, ...s, vol: { ...s.vol }, keys: { ...s.keys }, known: { ...s.known } } } catch { return d } }
export const prefs: Prefs = read()
const subs: ((p: Prefs, what: string) => void)[] = []
/** Called after every change with the name of what changed. */
export const onPrefs = (f: (p: Prefs, what: string) => void) => { subs.push(f); return () => { const i = subs.indexOf(f); if (i >= 0) subs.splice(i, 1) } }
/** Is it the one thumb that rides? */
export const oneThumb = () => prefs.thumbs ? prefs.thumbs === 'one' : Math.min(innerWidth, innerHeight) < 600
let timer = 0
export const setPref = <K extends keyof Prefs>(k: K, v: Prefs[K]) => { prefs[k] = v; clearTimeout(timer); timer = window.setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(prefs)) } catch { /* private window */ } }, 250); for (const f of subs) try { f(prefs, k) } catch (e) { console.error('[prefs]', e) } }
export const setVolume = (b: VolumeBus, v: number) => { prefs.vol[b] = v; setPref('vol', prefs.vol) }
