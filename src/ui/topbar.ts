// Top right: pause and a question mark, there only when the rider is likely to want them. The question mark opens one page with every key,
// gamepad button or touch control, over the stopped ride.
import { h, svg } from './dom'
import { ACTIONS, keyName, keyOf, layer, setLayer, type Action, type Layer } from './keys'
import { oneThumb, prefs } from './prefs'
import { keyboard } from './keyboard'

const SIGN = {
  pause: '<svg viewBox="0 0 24 24"><path d="M9 6v12M15 6v12"/></svg>', play: '<svg viewBox="0 0 24 24"><path class="full" d="M9 6.2v11.6l9-5.8z"/></svg>',
  help: '<svg viewBox="0 0 24 24"><path d="M8.8 9.2a3.3 3.3 0 1 1 5 2.8c-1.1.7-1.8 1.3-1.8 2.6M12 18.2v.1"/></svg>', cross: '<svg viewBox="0 0 24 24"><path d="m7 7 10 10M17 7 7 17"/></svg>',
}
const ARROW: Record<string, string> = { Up: '↑', Down: '↓', Left: '←', Right: '→' }
/** What everybody needs in the first minute, large at the top of the page. */
const FIRST: { name: string; ids: string[] }[] = [{ name: 'Ride', ids: ['go'] }, { name: 'Steer', ids: ['left', 'right'] }, { name: 'Brake, reverse', ids: ['brake'] }, { name: 'Switch the view', ids: ['camera'] }, { name: 'Change machine', ids: ['vehicle'] }, { name: 'Pause', ids: ['pause'] }]
/** Said as something one does; an action without an entry keeps its label from keys.ts. */
const SAY: Record<string, string> = { up: 'Back on the bike, from anywhere', horn: 'Ring or honk', time: 'Move the clock on', yes: 'Say yes, take a job', map: 'Open the map', photo: 'Take a photo' }
export interface Row { ids: string[]; name: string; /** the keys to press */ keys: string[]; /** and the second set */ also: string[]; pad: string }
/** The keys an action answers to now: the rider's own one, and the second one of the list as long as no other action sits on it. */
export function keysOf(a: Action): string[] {
  const own = keyOf(a.id), taken = Object.values(prefs.keys), more = a.id === 'pause' && prefs.keys.pause ? [] : a.codes.slice(1).filter(c => c !== own && !taken.includes(c) && !(c === 'ShiftRight' && own === 'ShiftLeft'))
  return [own, ...more].map(keyName)
}
const row = (name: string, all: Action[]): Row => ({ ids: all.map(a => a.id), name, keys: all.map(a => keysOf(a)[0]), also: all.flatMap(a => keysOf(a).slice(1)), pad: [...new Set(all.map(a => a.pad))].join(', ') })
/** Everything on the page for keyboard and gamepad: the first six, then the rest in the groups of keys.ts. */
export function sheet(): { first: Row[]; groups: { name: string; rows: Row[] }[] } {
  const first = FIRST.map(f => row(f.name, ACTIONS.filter(a => f.ids.includes(a.id)))), groups: { name: string; rows: Row[] }[] = []
  for (const a of ACTIONS) { if (FIRST.some(f => f.ids.includes(a.id))) continue; let g = groups.find(q => q.name === a.group); if (!g) groups.push(g = { name: a.group, rows: [] }); g.rows.push(row(SAY[a.id] ?? a.label, [a])) }
  groups.at(-1)!.rows.push({ ids: ['help'], name: 'Show this page', keys: ['?'], also: ['F1'], pad: '' }); return { first, groups }
}

/** What the two buttons know about the rider; times in seconds on one clock. */
export interface Need { /** paused or a page open */ held: boolean; /** keyboard focus or mouse on a button */ touched: boolean; fallen: boolean; /** the ride began */ began: number; /** standing since, Infinity while moving */ still: number; /** last time there was a reason: mouse, tap, standing, fall, pause */ last: number }
/** A reason to show them that holds at this very moment. */
export const reason = (n: Need, t: number) => n.held || n.touched || n.fallen || t - n.still >= 3
export const visible = (n: Need, t: number) => reason(n, t) || t - n.began < 6 || t - n.last < 2.5
/** Does this mouse move ask for the buttons? Looking around on the ride does not, a move to the top of the picture does. */
export const asks = (m: { moving: boolean; locked: boolean; dragging: boolean; /** 0 at the top edge, 1 at the bottom */ y: number }) => !m.locked && (!m.moving || (!m.dragging && m.y < .25))

export class Shortcuts implements Layer {
  root: HTMLDialogElement; open = false; private body = h('div.sheet'); private foot = h('footer'); private under: Layer | null = null; private hold: (on: boolean, l: Layer | null) => void; private said: () => void
  constructor(hold: (on: boolean, l: Layer | null) => void, said: () => void) {
    this.hold = hold; this.said = said
    this.root = h<HTMLDialogElement>('dialog.shortcuts', { 'aria-label': 'Controls' }, h('header', h('h1', 'Controls'), h('button.shut', { type: 'button', 'aria-label': 'Close', onclick: () => this.close() }, svg(SIGN.cross))), this.body, this.foot)
    this.root.addEventListener('cancel', e => { e.preventDefault(); this.close() })
    this.root.addEventListener('click', e => { if (e.target !== this.root) return; const r = this.root.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) this.close() })
  }
  start() {
    if (this.open) return; this.open = true; const touch = !!document.querySelector('#ui.thumbs'); this.body.replaceChildren(...(touch ? this.fingers() : this.keys())); this.root.classList.toggle('touching', touch)
    this.under = layer(); const then = this.under ? 'go back' : 'ride on'; this.foot.textContent = touch ? `Tap beside this page to ${then}` : `Press Esc or click beside this page to ${then}`
    this.root.showModal(); this.body.tabIndex = -1; this.body.focus(); this.body.scrollTop = 0; if (this.under) setLayer(this); else this.hold(true, this); this.said()
  }
  /** Back to what was there before: the ride goes on, or the pause menu stands as it stood. */
  close() { if (!this.open) return; this.open = false; this.root.close(); if (this.under) setLayer(this.under); else this.hold(false, null); this.under = null; this.said() }
  key(code: string, e: KeyboardEvent) { if (code === 'Escape' || code === keyOf('pause') || code === 'F1' || e.key === '?') { this.close(); return true } }
  private keys() {
    const s = sheet(), cap = (k: string) => h('kbd', { 'aria-label': k }, ARROW[k] ?? k), rows = [{ name: 'Ride', rows: s.first }, ...s.groups]
    return [keyboard(), h('p.mouse', h('span', h('i.look'), 'Move the mouse to look round'), h('span', h('i.hit'), 'Left button hits, on foot'), h('span', h('kbd', 'Esc'), 'gives the cursor back and pauses')),
      h('details.all', h('summary', 'Everything as a list, with the gamepad'), h('div.lists', ...rows.map(g => h('section', h('h2', g.name), h('dl', ...g.rows.map(r => h('div', { 'data-action': r.ids.join(' ') }, h('dt', r.name), h('dd', ...[...r.keys, ...r.also].map(cap)), h('dd.pad', r.pad))))))))]
  }
  /** The buttons are read off the glass itself, so the page cannot name one that is not there. */
  private fingers() {
    const line = (name: string, how: string | Node) => h('div', h('dt', name), h('dd', how)), round = (s: Node) => h('span.dot', s), taps = [...document.querySelectorAll<HTMLElement>('#ui .touch .tap')].filter(b => b.getAttribute('aria-label') !== 'Menu'), early = /person|scooter/
    const tap = (b: HTMLElement) => line(b.getAttribute('aria-label')!, round(b.firstElementChild!.cloneNode(true))), is = (b: HTMLElement) => early.test(b.getAttribute('aria-label')!)
    return [h('section', h('h2', h('span', 'First')), h('dl', ...(oneThumb() ? [line('Ride', 'Hold a thumb anywhere, push up for more'), line('Steer', 'Slide it sideways'), line('Brake, reverse', 'Pull it down'), line('Horn, or hit when on foot', 'A quick tap'), line('Look round', 'Drag a second finger')] : [line('Ride', 'Hold the Ride pedal'), line('Steer', 'Slide the left thumb sideways'), line('Brake, reverse', 'Hold the Brake pedal')]), ...taps.filter(is).map(tap), line('Pause (tap the picture to see it)', round(svg(SIGN.pause))))),
      h('section', h('h2', h('span', 'Also')), h('dl', ...taps.filter(b => !is(b)).map(tap), line('Show this page', round(svg(SIGN.help)))))]
  }
}

export class TopBar {
  root: HTMLElement; page: Shortcuts; private pause: HTMLButtonElement; private help: HTMLButtonElement; private menu: Layer & { root: HTMLElement }; private need: Need = { held: false, touched: false, fallen: false, began: -1, still: Infinity, last: -Infinity }; private over = false; private shown = false
  constructor(toggle: () => void, menu: Layer & { root: HTMLElement }, hold: (on: boolean, l: Layer | null) => void) {
    this.menu = menu; this.page = new Shortcuts(hold, () => this.at(layer()))
    const btn = (cls: string, run: () => void, ...icons: string[]) => { const b = h<HTMLButtonElement>('button.' + cls, { type: 'button' }, ...icons.map(i => svg(i))); b.onclick = e => { e.stopPropagation(); b.blur(); run() }; b.onpointerdown = b.onmousedown = e => { e.preventDefault(); e.stopPropagation() }; return b }
    this.help = btn('ask', () => this.page.open ? this.page.close() : this.page.start(), SIGN.help); this.help.setAttribute('aria-label', 'Controls'); this.help.dataset.tip = 'Controls (?)'
    this.pause = btn('hold', toggle, SIGN.pause, SIGN.play); this.root = h('div.topbar', this.help, this.pause); this.at(null)
    this.root.onpointerover = e => { this.over = e.pointerType === 'mouse' }; this.root.onpointerleave = () => { this.over = false }
    window.addEventListener('pointermove', (e: PointerEvent) => { if (e.pointerType === 'mouse' && asks({ moving: this.need.still === Infinity, locked: !!document.pointerLockElement, dragging: e.buttons > 0, y: e.clientY / innerHeight })) this.nudge() }, { passive: true })
    window.addEventListener('pointerdown', (e: PointerEvent) => { if (e.pointerType === 'touch' && !(e.target as Element).closest?.('.zone, .pedals, button, dialog')) this.nudge() }, { passive: true })
    // An open dialog takes all clicks. One beside the pause menu closes it, which is what the play sign promises; only the question mark has to be looked for.
    menu.root.addEventListener('click', e => { if (e.target === menu.root && this.asked(e)) { e.stopImmediatePropagation(); this.page.start() } }, true)
  }
  /** Shows the two for a while. */ nudge() { this.need.last = performance.now() / 1000 }
  private asked(e: MouseEvent) { const r = this.help.getBoundingClientRect(), m = this.menu.root.getBoundingClientRect(); return e.clientX > m.right && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom }
  private show(on: boolean) { if (on !== this.shown) { this.shown = on; this.root.classList.toggle('on', on) } }
  /** Every frame once the loading screen is gone. */
  update(t: number, p: { speed: number; mode: string }) {
    const n = this.need; if (n.began < 0) n.began = t; n.held = !!layer(); n.fallen = p.mode === 'crash'; n.touched = this.over || this.root.contains(document.activeElement)
    if (Math.abs(p.speed) > .5) n.still = Infinity; else if (n.still === Infinity) n.still = t
    if (reason(n, t)) n.last = t; this.show(visible(n, t))
  }
  /** `l`: the screen on top now. The map and photo mode have the corner for themselves. */
  at(l: Layer | null) {
    const c = this.root.classList; c.toggle('paused', !!l); c.toggle('gone', !!l && l !== this.menu && l !== this.page); if (l) { this.over = false; this.show(true) }
    const name = l ? 'Keep riding' : 'Pause'; this.pause.setAttribute('aria-label', name); this.pause.dataset.tip = `${name} (${keyName(keyOf('pause'))})`
  }
  key(code: string, e: KeyboardEvent) { if (code !== 'F1' && e.key !== '?') return false; this.page.start(); return true }
}
