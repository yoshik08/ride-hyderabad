// The full map (M): pan, zoom, search, choose where to go, go there at once. The picture is painted by map/painter.ts.
import type { Ctx } from '../core/types'
import { BOUNDS, clamp } from '../core/geo'
import { game } from '../game/store'
import { dist, h, svg } from './dom'
import { ICON } from './hud'
import type { Layer } from './keys'
import { keyName, keyOf } from './keys'
import type { MapClient } from './map/client'
import { pretty } from './map/client'
import type { MapFile, Place } from './map/painter'
import type { Dest, Nav } from './nav'
import { tier } from './places'
import { prefs } from './prefs'

const KIND: Record<string, string> = { school: 'School', bus: 'Bus stop', arch: 'Arch', bridge: 'Bridge', lake: 'Lake', mall: 'Mall', office: 'Offices', hotel: 'Hotel', culture: 'Arts', homes: 'Homes', park: 'Park', temple: 'Temple', metro: 'Metro', food: 'Food and coffee', junction: 'Junction', point: 'Point on the map', quarter: 'Quarter', seen: 'Place' }
/** The game's name for a place that is already on our map: its id there, our id here. */
const SAME: Record<string, string> = { sattva: 'knowledge-city', inorbit: 'inorbit', bridge: 'cable-bridge', lake: 'durgam-cheruvu', itc: 'itc-kohenur', thub: 't-hub', tworks: 't-works', raidurg: 'metro-raidurg', ikea: 'ikea', mindspace: 'mindspace', towers: 'cyber-towers', gateway: 'cyber-gateway', 'hitec-metro': 'metro-hitec', shilparamam: 'shilparamam', shilpakala: 'shilpakala-vedika', timmidi: 'timmidkunta', sarath: 'sarat-city', police: 'commissionerate', biopark: 'biodiversity-park', 'dc-metro': 'metro-durgam', 'madhapur-metro': 'metro-madhapur', art: 'art-gallery', qualcomm: 'commerzone', vpark: 'tech-park' }
export class FullMap implements Layer {
  root: HTMLDialogElement; open = false; private canvas = h<HTMLCanvasElement>('canvas'); private given = false; private x = 0; private z = 0; private s = .2; private file: MapFile = { places: [], areas: [], water: [], parks: [], metro: [], streets: {} }
  private list: HTMLElement; private q: HTMLInputElement; private card: HTMLElement; private pick: Place | null = null; private ctx: Ctx; private map: MapClient; private nav: Nav; private done: () => void; private glide = 0; private keys = new Set<string>(); private stage: HTMLElement
  /** set by index.ts */ go: (d: Dest | null) => void = () => {}; travel: (p: Place) => Promise<void> = async () => {}
  constructor(ctx: Ctx, map: MapClient, nav: Nav, done: () => void) {
    this.ctx = ctx; this.map = map; this.nav = nav; this.done = done
    this.q = h<HTMLInputElement>('input', { id: 'map-q', type: 'search', placeholder: 'Find a place', 'aria-label': 'Find a place', autocomplete: 'off', spellcheck: 'false', oninput: () => this.fill() }); this.list = h('ul', { 'aria-label': 'Places' }); this.card = h('div.chosen', { role: 'status' })
    const b = (name: string, icon: string, f: () => void) => h('button.round', { type: 'button', 'aria-label': name, title: name, onclick: f }, svg(icon)); this.stage = h('div.stage', this.canvas)
    this.root = h<HTMLDialogElement>('dialog.fullmap', { 'aria-label': 'Map' }, this.stage, h('div.side', h('div.find', this.q), this.card, h('div.list', { 'data-scroll': true }, this.list)), h('div.tools', b('Close the map', ICON.close, () => this.close()), b('Zoom in', ICON.plus, () => this.zoom(1.5)), b('Zoom out', ICON.minus, () => this.zoom(1 / 1.5)), b('Show where I am', ICON.me, () => this.look(ctx.player.x, ctx.player.z, Math.max(this.s, .3)))))
    this.root.append(h('ul.mapkey', { 'aria-label': 'What the marks mean' }, h('li', h('i'), 'Place'), h('li', h('i.rail'), 'Metro station'), h('li', h('i.todo'), 'Job or time trial')))
    this.root.addEventListener('cancel', e => { e.preventDefault(); this.close() }); this.pointers()
  }
  setFile(f: MapFile) { this.file = f; if (this.open) { this.fill(); this.draw() } }
  /** our places, and the ones the game knows that are not already there */
  private all(): Place[] { const own = this.file.places, more = game.pins.filter(p => p.kind === 'place' && !own.some(o => o.id === (SAME[p.id] ?? p.id))).map(p => ({ id: 'g-' + p.id, name: p.name, te: game.places.find(s => s.id === p.id)?.te, x: p.x, z: p.z, r: 40, kind: 'seen' })); return [...own, ...more] }
  /** the quarters, for somebody who looks for one by name */ private quarters(): Place[] { return this.file.areas.filter(a => !a.hide).map(a => ({ id: 'q-' + a.name + a.x, name: a.name, te: a.te, x: a.x, z: a.z, r: 60, kind: 'quarter' })) }
  show(id?: string) {
    if (this.open) return; this.open = true; const p = this.ctx.player; if (!this.given) { this.given = true; this.map.full(this.canvas) }
    this.root.showModal(); this.s = Math.max(this.fit(), innerWidth > 760 ? .27 : .2); this.x = p.x; this.z = p.z; if (this.nav.dest) this.span(p.x, p.z, this.nav.dest.x, this.nav.dest.z); this.q.value = ''; this.pick = null; this.fill(); this.chosen(); this.draw(); if (matchMedia('(pointer: fine)').matches) this.stage.focus?.()
    ;(document.activeElement as HTMLElement)?.blur?.(); addEventListener('resize', this.draw)
    if (id) {
      const p = this.file.places.find(p=>p.id===id)
      if (p) this.choose(p)
    }
  }
  close() { if (!this.open) return; this.open = false; this.keys.clear(); cancelAnimationFrame(this.glide); removeEventListener('resize', this.draw); this.root.close(); this.map.send({ t: 'view', w: 1, h: 1, dpr: 1, x: 0, z: 0, s: 1, on: false, pick: '', pad: 0 }); this.done() }
  key(code: string, e: KeyboardEvent) {
    const typing = document.activeElement === this.q; if (code === 'Escape') { if (typing && this.q.value) { this.q.value = ''; this.fill() } else this.close(); return true } if (typing) { if (code === 'Enter') { (this.list.querySelector('button') as HTMLButtonElement | null)?.click(); return true } return false }
    if (code === keyOf('map')) { this.close(); return true } if (code === 'Slash') { this.q.focus(); return true } if (code === 'Equal' || code === 'NumpadAdd') { this.zoom(1.4); return true } if (code === 'Minus' || code === 'NumpadSubtract') { this.zoom(1 / 1.4); return true }
    if (/^Arrow|^Key[WASD]$/.test(code) && !(e.target as HTMLElement).closest?.('.list')) { this.keys.add(code); this.run(); return true } return false
  }
  up(code: string) { this.keys.delete(code) }
  /** pan by keys or stick */ nudge(dx: number, dz: number) { this.x += dx / this.s; this.z += dz / this.s; this.draw() }
  private run() { cancelAnimationFrame(this.glide); let last = performance.now(); const f = (t: number) => { const d = Math.min(40, t - last) * .9, k = this.keys; last = t; const x = +(k.has('KeyD') || k.has('ArrowRight')) - +(k.has('KeyA') || k.has('ArrowLeft')), z = +(k.has('KeyS') || k.has('ArrowDown')) - +(k.has('KeyW') || k.has('ArrowUp')); if (!x && !z) return; this.nudge(x * d, z * d); this.glide = requestAnimationFrame(f) }; this.glide = requestAnimationFrame(f) }
  private fit() { return Math.max(innerWidth, innerHeight) / Math.max(5400, BOUNDS.x1 - BOUNDS.x0 + 900, BOUNDS.z1 - BOUNDS.z0 + 900) }
  /** how much of the screen the list covers: at the left, or on a phone held upright, at the bottom */ private get mid() { return innerHeight <= 480 ? 290 : innerWidth > 760 ? 340 : 0 }
  private get low() { return this.mid ? 0 : innerHeight * (this.root.classList.contains('has') ? .5 : .42) }
  private draw = () => { this.s = clamp(this.s, this.fit() * .85, 3.2); this.x = clamp(this.x, BOUNDS.x0, BOUNDS.x1); this.z = clamp(this.z, BOUNDS.z0, BOUNDS.z1); this.map.send({ t: 'view', w: innerWidth, h: innerHeight, dpr: Math.min(devicePixelRatio || 1, 2), x: this.x - this.mid / 2 / this.s, z: this.z + this.low / 2 / this.s, s: this.s, on: true, pick: this.pick?.id ?? '', mark: this.pick, pad: this.mid }) }
  private zoom(k: number, sx = (innerWidth + this.mid) / 2, sy = (innerHeight - this.low) / 2) { const w = this.at(sx, sy); this.s = clamp(this.s * k, this.fit() * .85, 3.2); const v = this.at(sx, sy); this.x += w.x - v.x; this.z += w.z - v.z; this.draw() }
  private at(sx: number, sy: number) { return { x: this.x - this.mid / 2 / this.s + (sx - innerWidth / 2) / this.s, z: this.z + this.low / 2 / this.s + (sy - innerHeight / 2) / this.s } }
  private look(x: number, z: number, s = this.s) { cancelAnimationFrame(this.glide); const x0 = this.x, z0 = this.z, s0 = this.s, t0 = performance.now(), quick = matchMedia('(prefers-reduced-motion: reduce)').matches; const f = (t: number) => { const k = quick ? 1 : Math.min(1, (t - t0) / 420), e = 1 - (1 - k) ** 3; this.x = x0 + (x - x0) * e; this.z = z0 + (z - z0) * e; this.s = s0 * (s / s0) ** e; this.draw(); if (k < 1 && this.open) this.glide = requestAnimationFrame(f) }; this.glide = requestAnimationFrame(f) }
  private span(x0: number, z0: number, x1: number, z1: number) { const w = innerWidth - this.mid - 160, hh = (innerHeight - this.low) * .7; this.look((x0 + x1) / 2, (z0 + z1) / 2, clamp(Math.min(w / (Math.abs(x1 - x0) + 120), hh / (Math.abs(z1 - z0) + 120)), this.fit(), .9)) }

  private pointers() {
    const c = this.stage, on = new Map<number, { x: number; y: number }>(); let moved = 0, gap = 0; c.tabIndex = -1
    c.onpointerdown = e => { c.setPointerCapture(e.pointerId); on.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (on.size === 1) moved = 0; cancelAnimationFrame(this.glide); this.q.blur() }
    c.onpointermove = e => {
      const p = on.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; moved += Math.abs(dx) + Math.abs(dy)
      if (on.size === 2) { const [a, b] = [...on.values()], g = Math.hypot(a.x - b.x, a.y - b.y); if (gap) { this.zoom(g / gap, (a.x + b.x) / 2, (a.y + b.y) / 2) } gap = g; this.x -= dx / 2 / this.s; this.z -= dy / 2 / this.s } else { this.x -= dx / this.s; this.z -= dy / this.s } this.draw()
    }
    c.onpointerup = c.onpointercancel = e => { on.delete(e.pointerId); gap = 0; if (e.type === 'pointerup' && moved < 6 && !on.size) this.tap(e.clientX, e.clientY) }
    c.onwheel = e => { e.preventDefault(); this.zoom(Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0022)), e.clientX, e.clientY) }
  }
  private tap(sx: number, sy: number) {
    const w = this.at(sx, sy); let best: Place | null = null, bd = 20 / this.s; for (const p of this.all()) { const d = Math.hypot(p.x - w.x, p.z - w.z); if (d < bd) { bd = d; best = p } } if (best) return this.choose(best, false)
    const r = this.ctx.roads.edges.length ? this.ctx.roads.nearest(w.x, w.z, 60, undefined, e => e.cls !== 'foot') : null; if (!r) return this.choose(null); const n = this.ctx.roads.edges[r.edge].name; this.choose({ id: 'point', name: n ? pretty(n) : 'This spot', x: r.x, z: r.z, r: 0, kind: 'point' }, false)
  }
  private choose(p: Place | null, move = true) { this.pick = p; this.chosen(); this.fill(); if (p && move) this.look(p.x, p.z, Math.max(this.s, .42)); else this.draw() }
  private chosen() {
    const p = this.pick, d = this.nav.dest; this.root.classList.toggle('has', !!p || !!d); if (!p && !d) return this.card.replaceChildren()
    const t = p ?? { id: d!.id, name: d!.name, x: d!.x, z: d!.z, r: d!.r, kind: this.file.places.find(q => q.id === d!.id)?.kind ?? 'point', te: this.file.places.find(q => q.id === d!.id)?.te }, me = this.ctx.player, way = d?.id === t.id && d.x === t.x, len = way && this.nav.route ? `${dist(this.nav.left, prefs.units === 'mi')} by road` : `${dist(Math.hypot(t.x - me.x, t.z - me.z), prefs.units === 'mi')} away`
    const fact = game.places.find(s => s.id === t.id || (SAME[s.id] ?? 'g-' + s.id) === t.id); this.card.replaceChildren(h('h2', t.name), t.te ? h('p.te', { lang: 'te' }, t.te) : '', h('p', `${KIND[t.kind] ?? 'Place'}, ${way && this.nav.lost ? 'no road leads there from here' : len}`), fact?.seen && fact.fact ? h('p', fact.fact) : '',
      h('div.row', way ? h('button.main', { type: 'button', onclick: () => this.close() }, 'Ride') : h('button.main', { type: 'button', onclick: () => { this.go({ x: t.x, z: t.z, name: t.name, id: t.id, r: t.r || 14 }); this.span(me.x, me.z, t.x, t.z); this.chosen() } }, 'Show me the way'), way ? h('button', { type: 'button', onclick: () => { this.go(null); this.pick = null; this.chosen(); this.fill(); this.draw() } }, 'Clear') : '', h('button', { type: 'button', onclick: async (e: Event) => { const b = e.currentTarget as HTMLButtonElement; b.disabled = true; b.textContent = 'On the way'; await this.travel(t); this.close() } }, 'Go there now')))
  }
  /** Redraws the card once the way is found. */ routed() { if (this.open) this.chosen() }
  private fill() {
    const q = this.q.value.trim().toLowerCase(), me = this.ctx.player, first = (p: Place) => q && p.name.toLowerCase().startsWith(q) ? 0 : 1
    const all = [...this.all(), ...q ? this.quarters() : []].filter(p => !q || p.name.toLowerCase().includes(q) || (p.te ?? '').includes(q) || p.keywords?.includes(q) || (KIND[p.kind] ?? '').toLowerCase().includes(q)).map(p => ({ p, d: Math.hypot(p.x - me.x, p.z - me.z) })).sort((a, b) => first(a.p) - first(b.p) || a.d - b.d)
    const row = ({ p, d }: { p: Place; d: number }) => h('li', h('button', { type: 'button', 'data-place': p.id, 'aria-pressed': String(this.pick?.id === p.id), onclick: () => this.choose(p) }, h('b', p.name), h('em', dist(d, prefs.units === 'mi')))), known = all.filter(a => tier(a.p) === 1), more = all.filter(a => tier(a.p) > 1)
    // Two groups, each from near to far; what somebody looked for comes in one.
    this.list.replaceChildren(...(!all.length ? [h('li.none', `Nothing here is called “${this.q.value.trim()}”. Click any road on the map to go there.`)] : q ? all.map(row) : [h('li.head', 'Well known'), ...known.map(row), h('li.head', 'More places'), ...more.map(row)]))
  }
  get hint() { return `${keyName(keyOf('map'))} closes the map` }
}
