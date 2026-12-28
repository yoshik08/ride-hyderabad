// Keys: which action sits on which key, rebinding, and who hears a key press. The core reads fixed key codes (src/core/input.ts), so a
// rebound key is turned into the code the game expects before anything else sees it.
import { prefs, setPref } from './prefs'
export interface Action { id: string; label: string; /** what the game listens to */ codes: string[]; pad: string; group: 'Ride' | 'On foot' | 'Look and talk' | 'Screens' }
export const ACTIONS: Action[] = [
  { id: 'go', label: 'Ride, throttle', codes: ['KeyW', 'ArrowUp'], pad: 'RT', group: 'Ride' }, { id: 'brake', label: 'Brake, reverse', codes: ['KeyS', 'ArrowDown'], pad: 'LT', group: 'Ride' },
  { id: 'left', label: 'Steer left', codes: ['KeyA', 'ArrowLeft'], pad: 'Left stick', group: 'Ride' }, { id: 'right', label: 'Steer right', codes: ['KeyD', 'ArrowRight'], pad: 'Left stick', group: 'Ride' },
  { id: 'sprint', label: 'Pedal harder, run', codes: ['ShiftLeft', 'ShiftRight'], pad: 'Left stick press', group: 'Ride' }, { id: 'up', label: 'Back on the bike, back to the road', codes: ['KeyR'], pad: 'D-pad left', group: 'Ride' },
  { id: 'hop', label: 'Handbrake; the cycle hops; on foot: jump', codes: ['Space'], pad: 'A', group: 'Ride' }, { id: 'horn', label: 'Bell or horn', codes: ['KeyH'], pad: 'X', group: 'Ride' }, { id: 'vehicle', label: 'Cycle, scooter or motorbike', codes: ['KeyB'], pad: 'RB', group: 'Ride' },
  { id: 'foot', label: 'Get off, get on', codes: ['KeyF'], pad: 'Right stick press', group: 'On foot' }, { id: 'swing', label: 'Punch, or swing the bat (also the left mouse button)', codes: ['KeyG'], pad: 'X', group: 'On foot' }, { id: 'bat', label: 'Take the bat out, put it away', codes: ['KeyQ'], pad: 'B', group: 'On foot' },
  { id: 'camera', label: 'First or third person', codes: ['KeyV'], pad: 'Y', group: 'Look and talk' }, { id: 'back', label: 'Look back', codes: ['KeyC'], pad: 'LB', group: 'Look and talk' }, { id: 'time', label: 'Next time of day', codes: ['KeyT'], pad: 'D-pad right', group: 'Look and talk' },
  { id: 'yes', label: 'Say yes, take a job', codes: ['KeyE'], pad: 'B', group: 'Look and talk' }, { id: 'stop', label: 'Give up a job, stop the directions', codes: ['KeyX'], pad: 'D-pad down', group: 'Look and talk' },
  { id: 'map', label: 'Map', codes: ['KeyM'], pad: 'Back', group: 'Screens' }, { id: 'pause', label: 'Pause', codes: ['Escape', 'KeyP'], pad: 'Start', group: 'Screens' }, { id: 'photo', label: 'Photo mode', codes: ['KeyO'], pad: 'D-pad up', group: 'Screens' },
]
const byId = new Map(ACTIONS.map(a => [a.id, a]))
const SHORT: Record<string, string> = { Escape: 'Esc', Space: 'Space', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', ShiftLeft: 'Shift', ShiftRight: 'Right Shift', ControlLeft: 'Ctrl', Enter: 'Enter', Tab: 'Tab', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\' }
export const keyName = (c: string) => SHORT[c] ?? c.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ')
export const keyOf = (id: string) => prefs.keys[id] ?? byId.get(id)!.codes[0]
/** The code an action has inside the game, whatever key the rider put it on: what `listen` hands over while riding. */
export const codeOf = (id: string) => byId.get(id)!.codes[0]
/** pressed key -> code the game expects, '' = this key means nothing now */
let remap = new Map<string, string>()
const build = () => { remap = new Map(); for (const a of ACTIONS) { const k = prefs.keys[a.id]; if (k && k !== a.codes[0]) { if (!remap.has(a.codes[0])) remap.set(a.codes[0], ''); remap.set(k, a.codes[0]) } } }
build()
/** Puts an action on a key. If another action had it, the two swap. */
export function bind(id: string, code: string) {
  const keys = { ...prefs.keys }, old = keyOf(id); for (const a of ACTIONS) if (a.id !== id && (keys[a.id] ?? a.codes[0]) === code) { if (old === a.codes[0]) delete keys[a.id]; else keys[a.id] = old }
  if (code === byId.get(id)!.codes[0]) delete keys[id]; else keys[id] = code; setPref('keys', keys); build()
}
export const unbind = () => { setPref('keys', {}); build() }
/** The screen on top gets the keys: return true when the key was used. */
export interface Layer { key?(code: string, e: KeyboardEvent): boolean | void; up?(code: string): void }
let top: Layer | null = null
export const setLayer = (l: Layer | null) => { top = l }
export const layer = () => top
/** `play` hears keys while riding; true keeps the key from the game. */
export function listen(play: (code: string, e: KeyboardEvent) => boolean | void) {
  const fake = (e: KeyboardEvent, code: string) => { const s = new KeyboardEvent(e.type, { code, key: e.key, bubbles: true, cancelable: true, repeat: e.repeat }); (e.target ?? window).dispatchEvent(s) }
  window.addEventListener('keydown', (e: KeyboardEvent) => {
    if (top) { if (top.key?.(e.code, e)) e.preventDefault(); e.stopImmediatePropagation(); return }
    if ((e.target as HTMLElement)?.tagName === 'INPUT' || e.metaKey || e.ctrlKey || e.altKey) return
    if (e.isTrusted) { const m = remap.get(e.code); if (m !== undefined) { e.preventDefault(); e.stopImmediatePropagation(); if (m) fake(e, m); return } }
    if (!e.repeat && play(e.code, e)) { e.preventDefault(); e.stopImmediatePropagation() }
  }, true)
  window.addEventListener('keyup', (e: KeyboardEvent) => { if (top) top.up?.(e.code); const m = e.isTrusted ? remap.get(e.code) : undefined; if (m) fake(e, m) }, true)
}
/** Presses a game key from a touch button or a gamepad. */
export const press = (code: string, down = true) => { dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true, cancelable: true })) }
