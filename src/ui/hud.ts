// What stays on screen while riding: minimap, street, speed, clock, and the short things that come and go (goal, prompt, lesson,
// subtitles, arrival plate). Text is written only when it changes; slow things are looked up four times a second.
import { MIYAPUR } from '../districts/active.ts'
import { thumbTip } from '../districts/miyapur/lesson.ts'
import { LETGO, REACH, Stick, pedalsOf, steerOf, type Box, type Point } from './thumbs'
import type { Ctx } from '../core/types'
import { drawIcons, iconId } from '../game/icons'
import { act, game, onGame, type Card } from '../game/store'
import { Arc, type Day } from './day'
import { foot } from '../bike/api'
import { OnFootSign, jump } from './foot'
import { clock, dist, facing, Flag, h, langOf, mmss, svg, Txt } from './dom'
import { keyName, keyOf, press } from './keys'
import type { MapClient } from './map/client'
import type { Moment } from './moments'
import { pretty } from './map/client'
import type { Area, MapFile, Place } from './map/painter'
import type { Nav } from './nav'
import { onPrefs, oneThumb, prefs, setPref } from './prefs'

export type Device = 'keys' | 'pad' | 'touch'
const ARROW = { left: '<svg viewBox="0 0 24 24"><path d="M20 20v-6a5 5 0 0 0-5-5H6m5-6L5 9l6 6"/></svg>', right: '<svg viewBox="0 0 24 24"><path d="M4 20v-6a5 5 0 0 1 5-5h9m-5-6 6 6-6 6"/></svg>', back: '<svg viewBox="0 0 24 24"><path d="M18 20V9a5 5 0 0 0-10 0v8m-5-5 5 5 5-5"/></svg>', on: '<svg viewBox="0 0 24 24"><path d="M12 21V4m-6 6 6-6 6 6"/></svg>' }
let sheet: HTMLCanvasElement | null = null
/** One of the game's signs (4 x 4 on a sheet, white) in the colour of the text. */
const sign = (name: string, px: number, color: string) => { sheet ??= drawIcons(256); const c = h<HTMLCanvasElement>('canvas', { width: px * 2, height: px * 2, 'aria-hidden': 'true' }), g = c.getContext('2d')!, i = iconId(name), q = sheet.width / 4; c.style.width = c.style.height = px + 'px'; g.drawImage(sheet, (i % 4) * q, (i >> 2) * q, q, q, 0, 0, px * 2, px * 2); g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, px * 2, px * 2); return c }
/** gear and rpm, when the bike tells them */
export interface Engine { gear: number; rpm: number; max: number }
/** One sign on the plate. `now`: cannot wait. The same id is not shown twice within 25 seconds, 15 if it cannot wait. */
interface Sign { id: string; secs: number; kids: (Node | string)[]; now?: boolean; bad?: boolean; /** what a tap on it does */ tap?: () => void }
/** Answers to what the rider is doing this very second: late, they would be wrong. Sent as `toast` by src/bike and src/game. */
const AT_ONCE = new Set(['The map ends here', 'Stuck?', 'This job keeps its own time'])
interface Say { text: string; roman: string; mean: string; /** who speaks, if it has to be said */ who?: string; till: number; min: number }

export class Hud {
  root: HTMLElement; mini: HTMLButtonElement; canvas = h<HTMLCanvasElement>('canvas'); size = 168; device: Device = 'keys'; place = ''; street = ''
  private street_: Txt; private te: Txt; private area: Txt; private speed: Txt; private unit: Txt; private time: Txt; private gear: Txt; private engine: Flag; private rev: HTMLElement; private revN = -1
  /** gives up the job, the time trial or the way to a place: set by index.ts */ drop: () => void = () => {}; private dropKey: HTMLElement; private dropBtn: HTMLButtonElement; private dropName = ''; private goal: HTMLElement; private goalOn: Flag; private goalIcon: HTMLElement; private goalText: Txt; private goalSub: Txt; private goalBig: Txt; private meters: HTMLElement; private icon = ''
  private say: HTMLElement; private sayOn: Flag; private said: Say | null = null; private prompt: HTMLElement; private hint: HTMLElement; private hintOn: Flag; private hintKey = ''; private plate: HTMLElement; private plateOn: Flag; private plateTill = 0; private plateNext = 0; private sign: Sign | null = null; private queue: Sign[] = []; private shown = new Map<string, number>()
  private idle: Flag; private still = 0; private slow = 0; private quick = 0; private px = 1e9; private pz = 0; private ph = 0; private pv = -1; private settle = 0; private file: MapFile | null = null; private meterEls: { box: HTMLElement; label: Txt; val: Txt; bar: HTMLElement; tone: string; w: number }[] = []; private live: HTMLElement
  private nav: Nav; private map: MapClient; engineOf: () => Engine | null = () => null; day: Day | null = null
  /** every little sun on show: beside the clock, on the touch button */ arcs = [new Arc()]; private big = new Arc(); private clock: HTMLElement; private dir: Txt; private mom: HTMLElement; private momOn: Flag; private momName: Txt; private momTe: Txt; private momTime: Txt; private momTill = 0; private hinted = 0

  private walked = false; private walk = new OnFootSign(() => { const d = this.device; jump(); if (d === 'touch') this.setDevice('touch') /* a pressed key means a keyboard to index.ts */ })

  constructor(nav: Nav, map: MapClient, openMap: () => void) {
    this.nav = nav; this.map = map
    const t = (sel: string, props?: Record<string, any>) => { const e = h(sel, props); return e }
    this.mini = h<HTMLButtonElement>('button.mini', { type: 'button', 'aria-label': 'Open the map', onclick: openMap }, this.canvas)
    const st = t('span'), te = t('span.te', { lang: 'te' }), ar = t('p.area'), gt = t('b.what'), gs = t('span.rest'), gb = t('b.far'); this.goalIcon = t('span.turn'); this.meters = t('div.meters'); this.dropKey = h('kbd'); this.dropBtn = h<HTMLButtonElement>('button.drop', { type: 'button', 'data-do': 'drop', onclick: () => this.drop() }, h('span', 'Give up'), this.dropKey); this.goal = h('div.goal', h('div.stone', this.goalIcon, h('div.face', gb, gt, gs, this.meters)), this.dropBtn); this.goalBig = new Txt(gb); this.goalOn = new Flag(this.goal, 'on'); this.goalText = new Txt(gt); this.goalSub = new Txt(gs)
    const here = h('section.here', { 'aria-label': 'Where you are' }, h('div.where', h('p.street', st, te), ar), h('div.low', this.mini, this.goal)); this.street_ = new Txt(st); this.te = new Txt(te); this.area = new Txt(ar)
    const sp = t('b'), un = t('span'), ge = t('b'), ts = t('span'), td = t('span.dir'), tm = this.clock = h('p.clock', this.arcs[0].el, ts, td); this.rev = t('span.rev', { 'aria-hidden': 'true' }); for (let i = 0; i < 12; i++) this.rev.append(h('i')); const eng = h('div.engine', this.rev, ge)
    const ride = h('section.ride', { 'aria-label': 'Speed' }, eng, h('p.speed', sp, un), tm); this.speed = new Txt(sp); this.unit = new Txt(un); this.gear = new Txt(ge); this.time = new Txt(ts); this.dir = new Txt(td); this.engine = new Flag(eng, 'on')
    this.say = h('div.say', { role: 'log', 'aria-label': 'What people say' }); this.sayOn = new Flag(this.say, 'on'); this.prompt = h('div.prompt'); this.hint = h('div.hint'); this.hintOn = new Flag(this.hint, 'on'); this.plate = h('div.plate'); this.plateOn = new Flag(this.plate, 'on'); const mn = t('h2'), mt = t('p.te', { lang: 'te' }), mh = t('p.hour'); this.mom = h('div.moment', this.big.el, h('div', mt, mn, mh)); this.momOn = new Flag(this.mom, 'on'); this.momName = new Txt(mn); this.momTe = new Txt(mt); this.momTime = new Txt(mh); this.live = h('p.sr', { role: 'status' })
    this.root = h('div.hud', here, ride, h('div.mid', this.walk.root, this.hint, this.prompt, this.say), h('div.top', this.mom, this.plate), this.live); this.idle = new Flag(this.root, 'idle')
    onGame(() => this.layout())
  }
  places(f: MapFile) { this.file = f }
  resize(touch: boolean) { const s = Math.min(innerWidth, innerHeight), n = touch ? innerWidth <= 760 || innerHeight <= 680 ? 80 /* --map in phone.css */ : Math.round(Math.max(92, Math.min(120, s * .27))) : Math.round(Math.max(128, Math.min(184, s * .2))); this.size = n; this.canvas.style.width = this.canvas.style.height = n + 'px'; this.px = 1e9 }
  /** Brings a faded display back. */
  wake() { this.still = 0; this.idle.set(false) }
  setDevice(d: Device) { if (d === 'touch' && !this.low) { this.low = new ResizeObserver(() => { const e = this.street_.el.closest('.where')!; e.closest<HTMLElement>('#ui')?.style.setProperty('--card-low', Math.round(Math.max(e.getBoundingClientRect().bottom, this.goal.getBoundingClientRect().bottom)) + 'px') }); this.low.observe(this.street_.el.closest('.where')!); this.low.observe(this.goal) } if (d === 'touch') { this.plate.after(this.hint); this.street_.el.parentElement!.parentElement!.append(this.clock) } if (d === this.device) return; this.device = d; this.hintKey = '?'; this.layout() }

  // ---- things that come and go
  chat(e: { x: number; y: number; z: number; text: string; roman?: string; mean?: string; who?: string }, ctx: Ctx) {
    const p = ctx.player, d = Math.hypot(e.x - p.x, e.z - p.z); if (!prefs.subtitles || d > 22 || !e.text || (MIYAPUR && game.first)) return
    const now = performance.now() / 1000, s = this.said; if (s && now < s.min) return
    const n = (e.mean ?? e.text).length; this.speak({ text: e.text, roman: e.roman ?? '', mean: e.mean ?? '', who: e.who, till: now + 2.2 + n * .06, min: now + 1.6 })
  }
  /** news hangs below the card, however tall that is */ private low: ResizeObserver | null = null
  /** With one thumb at the bottom of the glass, what people say stands at the top. */ thumb(one: boolean) {
    (one ? this.plate : this.prompt).after(this.say)
    this.hints()
  }
  private speak(s: Say) { this.said = s; const same = s.roman.toLowerCase() === s.text.toLowerCase(); this.say.replaceChildren(...(s.who ? [h('p.who', s.who)] : []), h('p.script', { lang: langOf(s.text) }, h('span', s.text)), ...(s.roman && !same ? [h('p.roman', h('span', s.roman))] : []), ...(s.mean ? [h('p.mean', h('span', s.mean))] : [])); this.sayOn.set(true) }
  /** The plate at the top: arrivals, finished jobs, finds. One at a time, in order; only what cannot wait comes at once and sends the sign it pushed away back to the front of the line. */
  private show(n: Sign) {
    const t = performance.now() / 1000, was = n.id ? this.shown.get(n.id) : undefined; if (was !== undefined && t - was < (n.now ? 15 : 25)) return; if (n.id) this.shown.set(n.id, t)
    if (n.now) { if (this.sign && this.plateTill - t > 1) this.queue.unshift({ ...this.sign, secs: Math.max(2, this.plateTill - t) }); this.put(n, t) } else if (this.sign || this.queue.length || t < this.plateNext) { if (this.queue.length < 3) this.queue.push(n) } else this.put(n, t)
  }
  private put(n: Sign, t: number) { this.sign = n; this.plateTill = t + n.secs; this.plate.replaceChildren(...n.kids); this.plate.classList.toggle('bad', !!n.bad); this.plate.classList.toggle('now', !!n.now); this.plateOn.set(true)
    const label=this.plate.innerText.replace(/\s+/g, ' ')
    // Use the full sign as the hit area. The round .tap icon style would
    // squeeze a recovery prompt into a 48px circle.
    if (n.tap) this.plate.append(h('button.assist',{type:'button','aria-label':label,onclick:n.tap}))
    this.live.textContent = label
  }
  /** every frame: takes the sign down when its time is up, and puts the next one up a moment later */
  private plates(now: number) { if (this.sign) { if (now > this.plateTill) { this.sign = null; this.plateTill = 0; this.plateNext = now + .45; this.plateOn.set(false) } } else if (this.queue.length && now >= this.plateNext) this.put(this.queue.shift()!, now) }
  arrive(name: string, te = '', sub = '') { this.show({ id: 'p:' + name, secs: 5, kids: [h('p.te', { lang: 'te' }, te), h('h2', name), sub ? h('p', sub) : ''] }) }
  /** Phones and tablets, once at the start, for five seconds: there is more to see on a computer. At the bottom, under everything else there; the lesson of how to ride keeps its place at the top. */
  larger() {
    const e = h('p.pill', { role: 'status' }, svg('<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4.5" width="18" height="12" rx="1.8"/><path d="M12 16.5V20M8 20h8"/></svg>'), h('span', h('b', 'Play on desktop'), ' for a better experience'))
    this.prompt.parentElement!.append(e); setTimeout(() => e.classList.add('off'), 5000); setTimeout(() => e.remove(), 5500)
  }
  toast(text: string, sub = '') {
    if (!text) return; const now = AT_ONCE.has(text), up = /\bR\b/.test(sub), thumb = up && this.device === 'touch' // the senders say "R": here it becomes the key it is now, the button of a pad, or a tap on the sign
    if (up) sub = thumb ? (/^R puts you /.test(sub) ? sub.replace(/^R puts you /, 'Tap here to get ') : sub.replace(/press R\b/, 'tap here')) : sub.replace(/\bR\b/, this.device === 'pad' ? 'D-pad left' : keyName(keyOf('up')))
    this.show({ id: now ? 'now:' + text : '', secs: thumb ? 7 : now ? 4 : 3.2, kids: [h('p.line', text), sub ? h('p', sub) : ''], now, tap: thumb ? () => { press('KeyR', true); this.setDevice('touch') /* a pressed key means a keyboard to index.ts */; setTimeout(() => press('KeyR', false), 120); this.plateTill = .001 } : undefined })
  }
  card(c: Card) {
    if (c.line) this.speak({ text: c.line.text, roman: c.line.roman, mean: c.line.mean, till: performance.now() / 1000 + Math.max(4, c.secs), min: performance.now() / 1000 + 2 })
    const bits = [...(c.rupees ? [`₹${c.rupees}`] : []), ...c.bits]; this.show({ id: c.kind + c.id + (c.kind === 'place' ? '' : performance.now()), secs: c.secs || 5, bad: c.kind === 'fail', now: MIYAPUR && (c.kind==='job'||c.kind==='fail'), kids: [h('p.te', { lang: 'te' }, c.te), h('h2', c.title), c.body ? h('p', c.body) : '', bits.length ? h('p.bits', ...bits.map((b, i) => h(c.rupees && !i ? 'b' : 'span', b))) : ''] })
  }
  /** The day runs on to another moment: its name and the running hour, until shortly after it has arrived. */
  moment(m: Moment) { this.momName.set(m.name); this.momTe.set(m.te); this.momTill = 1e9; this.momOn.set(true); this.live.textContent = `${m.name}, ${clock(m.hour, prefs.clock24)}`; this.wake() }
  /** The hour in words. While it runs by itself it moves in steps of five minutes: a clock that changes every second pulls at the eye. */
  private hour(ctx: Ctx, fast: boolean) { const x = fast ? 12 : 60; return clock(fast ? Math.floor(ctx.env.hour * x + 1e-6) / x : ctx.env.hour, prefs.clock24) }
  private lastCard: Card | null = null
  /** The game layer changed something that moves things about. */
  private layout() {
    if (game.card && game.card !== this.lastCard) this.card(game.card); this.lastCard = game.card
    const p = game.prompt; if (p) { const key = keyName(keyOf('yes')); this.prompt.replaceChildren(h<HTMLButtonElement>('button', { type: 'button', onclick: () => act.yes() }, this.device === 'touch' ? '' : h('kbd', this.device === 'pad' ? 'B' : p.key === 'E' ? key : p.key), h('span', h('b', p.title), p.sub ? h('small', p.sub) : ''))) } else if (this.prompt.firstChild) this.prompt.replaceChildren()
    this.hintKey = '?'; this.hints()
  }
  /** One lesson at a time; gone for good once the key was used. */
  private hints() {
    const f = game.first, dev = this.device, K = (id: string) => keyName(keyOf(id)); let key = '', keys: string[] = [], text = '', sub = ''
    const one = dev === 'touch' && oneThumb(), how: Record<string, string> = { go: 'Hold a thumb anywhere on the picture. Push up for more.', steer: 'Slide the thumb sideways.', brake: 'Pull the thumb down.', horn: 'A quick tap. In Hyderabad this is a greeting.' }
    if (f) {
      key = 'f' + f.step + f.teach + dev + one; text = f.text
      sub = one && (MIYAPUR ? thumbTip[f.step-1] : how[f.teach]) || f.sub
      if (MIYAPUR && dev==='touch' && !one && f.step===1) sub='Hold Ride. Steer with your left thumb.'
      keys = dev === 'keys' ? (f.teach === 'go' ? [K('go')] : f.teach === 'steer' ? [K('left'), K('right')] : f.teach === 'brake' ? [K('brake')] : f.teach === 'horn' ? [K('horn')] : []) : dev === 'pad' ? (f.teach === 'go' ? ['RT'] : f.teach === 'steer' ? ['Left stick'] : f.teach === 'brake' ? ['LT'] : f.teach === 'horn' ? ['X'] : []) : []
    }
    else if (MIYAPUR && game.goal?.kind==='job') { /* Keep the delivery instructions clear. */ }
    else if (one) { const k = prefs.known, l = foot.on ? (k.fist ? null : ['fist', 'Tap to hit, hold to walk', 'Push right up to run']) : !k.go ? ['go', 'Hold a thumb anywhere to ride', 'Slide to steer, up is faster, down brakes'] : !k.tap ? ['tap', 'A quick tap honks', 'A second finger looks round'] : !k.more ? ['more', 'The three dots hold the rest', 'Other bikes, view, time of day'] : null; if (l) { key = 'o' + l[0]; text = l[1]; sub = l[2] } }
    else if (dev === 'touch') { if (prefs.known.go && !prefs.known.time) { key = 'time'; text = 'Tap the sun to change the time of day' } }
    else { const k = prefs.known, pad = dev === 'pad'; const list: [string, string[], string][] = [['go', [pad ? 'RT' : K('go')], 'Ride'], ['steer', pad ? ['Left stick'] : [K('left'), K('right')], 'Steer'], ['brake', [pad ? 'LT' : K('brake')], 'Brake'], ['time', [pad ? 'D-pad right' : K('time')], 'Change the time of day'], ['camera', [pad ? 'Y' : K('camera')], 'First or third person'], ['vehicle', [pad ? 'RB' : K('vehicle')], 'Cycle, scooter or motorbike'], ['foot', [pad ? 'Right stick press' : K('foot')], 'Stop and get off'], ['map', [pad ? 'Back' : K('map')], 'Map']]; const n = list.find(l => !k[l[0]]); if (n) { key = n[0] + dev; keys = n[1]; text = n[2] } }
    if (key === this.hintKey) return; this.hintKey = key
    if (key) this.hint.replaceChildren(...keys.map(k => h('kbd', k)), h('span', text, sub ? h('small', sub) : '')); this.hintOn.set(!!key)
  }
  learn(id: string) { if (!prefs.known[id]) { setPref('known', { ...prefs.known, [id]: 1 }); this.hints() } }

  // ---- every frame
  update(dt: number, ctx: Ctx, now: number) {
    const p = ctx.player, i = ctx.input; this.quick += dt; this.slow += dt; if (foot.on !== this.walked) { this.walked = foot.on; this.hintKey = '?'; this.hints() }
    const busy = foot.on || i.throttle > 0 || i.brake > 0 || i.steer !== 0 || Math.abs(p.speed) > .6 || !!game.prompt || !!this.said || this.plateTill > now || this.momTill > now; this.still = busy ? 0 : this.still + dt; this.idle.set(this.still > 14)
    if (i.throttle > 0 && Math.abs(p.speed) > 1) this.learn('go'); if (i.steer !== 0 && prefs.known.go) this.learn('steer'); if (i.brake > 0 && prefs.known.steer) this.learn('brake'); if (i.enabled && i.pressed('KeyV')) this.learn('camera'); if (i.enabled && i.pressed('KeyB')) this.learn('vehicle'); if (foot.on) this.learn('foot')
    if (this.said && now > this.said.till) { this.said = null; this.sayOn.set(false) }
    this.plates(now)
    if (this.quick < .05) return; const step = this.quick; this.quick = 0
    if (this.momTill) { if (this.day?.to) this.momTill = now + 2.2; else if (this.momTill > now + 3) this.momTill = now + 2.2; this.big.set(ctx.env.hour, 200); this.momTime.set(this.hour(ctx, true)); if (now > this.momTill) { this.momTill = 0; this.momOn.set(false) } }
    // The map is redrawn at most 20 times a second, and not at all while nothing moves.
    if (!this.root.classList.contains('idle')) { const dh = Math.abs(((p.heading - this.ph + 540) % 360) - 180), v = Math.abs(p.speed); if (Math.abs(p.x - this.px) + Math.abs(p.z - this.pz) > .25 || dh > .5 || Math.abs(v - this.pv) > .4) { this.px = p.x; this.pz = p.z; this.ph = p.heading; this.pv = v; this.settle = 1.5 } else this.settle -= step; if (this.settle > 0) this.map.send({ t: 'pose', x: p.x, z: p.z, h: p.heading, v: p.speed, up: prefs.northUp }) }
    const mi = prefs.units === 'mi'; this.walk.update(step, this.device, mi); this.speed.set(String(Math.round(Math.abs(p.speed) * (mi ? 2.23694 : 3.6)))); this.unit.set(mi ? 'mph' : 'km/h')
    const e = p.vehicle === 'bullet' && !foot.on ? this.engineOf() : null; this.engine.set(!!e); if (e) { this.gear.set(e.gear ? String(e.gear) : 'N'); const n = Math.round(Math.min(1, e.rpm / e.max) * 12); if (n !== this.revN) { this.revN = n; for (let k = 0; k < 12; k++) this.rev.children[k].className = k < n ? 'on' : '' } }
    if (this.slow < .25) return; this.slow = 0; this.where(ctx); this.goals()
    this.time.set(this.hour(ctx, ctx.env.rate > 1 / 600 || !!this.day?.to)); this.dir.set(facing(p.heading)); for (const a of this.arcs) a.set(ctx.env.hour)
    const said = ['time', 'camera', 'vehicle', 'foot'].find(k => this.hintKey.startsWith(k)); if (said && Math.abs(p.speed) > 1 && (this.hinted += .25) > (said === 'time' ? 16 : 9)) { this.hinted = 0; this.learn(said) } // said once, for some seconds of riding, and never again
  }
  /** The metres to the area name whose pull is strongest. guess: localities here have no official border; this is the nearest known middle. */
  areaAt(x: number, z: number): Area | null { let b: Area | null = null, bd = 320; for (const a of this.file?.areas ?? []) if (a.from) { const d = Math.hypot(a.x - x, a.z - z); if (d < bd) { bd = d; b = a } } if (b) return b; bd = 1e9 /* the quarter if one is near, else the area */; for (const a of this.file?.areas ?? []) { if (a.from) continue; const d = Math.hypot(a.x - x, a.z - z) - a.pull; if (d < bd) { bd = d; b = a } } return b }
  /** The place to name the spot by. A minor one has to be really close to win over one that everybody knows. */
  nearestPlace(x: number, z: number, max: number): Place | null { let b: Place | null = null, bd = max; for (const a of this.file?.places ?? []) { const d = Math.hypot(a.x - x, a.z - z) - a.r * .6 + (a.minor ? 60 : 0); if (d < bd) { bd = d; b = a } } return b }
  private where(ctx: Ctx) {
    const p = ctx.player, on = ctx.roads.edges.length ? ctx.roads.nearest(p.x, p.z, 32, p.y, e => !!e.name) : null, raw = on ? ctx.roads.edges[on.edge].name : ''; const a = this.areaAt(p.x, p.z), pl = this.nearestPlace(p.x, p.z, 190), name = raw ? pretty(raw) : a?.name ?? ''
    this.street = name; if (this.street_.set(name)) { const e = this.street_.el.parentElement!; e.classList.remove('new'); void e.offsetWidth; e.classList.add('new') } this.te.set((raw ? this.file?.streets[raw] : a?.te) ?? '')
    const other = raw && this.file?.also?.[name], parts = other ? [`also ${other}`] : []; if (raw && a && !pl?.name.includes(a.name)) parts.push(a.name); if (pl && pl.name !== a?.name) parts.push(`${pl.kind === 'junction' && Math.hypot(pl.x - p.x, pl.z - p.z) < 60 ? 'at' : 'near'} ${pl.name}`); const t = parts.join(', '); this.area.set(t && t[0].toUpperCase() + t.slice(1))
    if (!game.ready && pl && pl.r && Math.hypot(pl.x - p.x, pl.z - p.z) < pl.r && this.place !== pl.id) { this.place = pl.id; ctx.bus.emit('place', { id: pl.id, name: pl.name }) } else if (!pl) this.place = ''
  }
  private goals() {
    const g = game.goal, mi = prefs.units === 'mi', n = this.nav, t = n.next; this.goalOn.set(!!g || !!n.dest)
    { const name = g?.kind==='first' ? 'Skip' : g ? 'Give up' : 'Clear', key = keyName(keyOf('stop')); if (name + key !== this.dropName) { this.dropName = name + key; this.dropBtn.firstElementChild!.textContent = name; this.dropKey.textContent = key; this.dropBtn.title = this.dropBtn.ariaLabel = g?.kind==='first' ? 'Skip the lesson' : g ? 'Give up this job' : 'Stop showing the way' } }
    let icon: string = 'on'
    if (g) {
      let title=g.task||g.title
      let distance=g.routeN ? '' : 'Finding the way', far=g.routeN ? dist(g.left,mi) : ''
      if(g.icon) icon=g.icon
      // Reuse the map's turn arrows in the goal itself. Restore the
      // delivery instructions for the last few metres and photo stops.
      const turn=g.turns?.find(v=>v.left>10 && g.left>=v.left-3)
      if(turn && !g.offRoute && g.left-turn.left<108 && g.left>18) {
        const near=g.left-turn.left
        icon=turn.dir
        title='Turn '+turn.dir
        distance=dist(g.left,mi)+(g.id==='science-fair' ? ' to MDAV' : ' to go')
        far=near<14?'Now':dist(near,mi)
      }
      this.goalText.set(title); this.goalBig.set(far)
      const bits=[distance,g.time>=0 ? mmss(g.time)+' left' : g.kind==='trial'?mmss(g.clock):'',g.steps>1?'stop '+g.step+' of '+g.steps:'']
      this.goalSub.set(bits.filter(Boolean).join(', '))
      this.goal.classList.toggle('late',g.time>=0 && g.time<20)
    }
    else if (n.dest) {
      if (t && n.toTurn < 260) { icon = t.dir; this.goalBig.set(n.toTurn < 14 ? 'Now' : dist(n.toTurn, mi)); this.goalText.set(`Turn ${t.dir}${t.road ? ' onto ' + t.road : ''}`) } else { this.goalBig.set(n.route ? dist(n.left, mi) : ''); this.goalText.set(n.dest.name) }
      this.goalSub.set(n.lost ? 'No road leads there from here' : !n.route ? 'Finding the way' : icon === 'on' ? '' : `${n.dest.name}, ${dist(n.left, mi)}`); this.goal.classList.remove('late')
    }
    if (icon !== this.icon) { this.icon = icon; this.goalIcon.replaceChildren(icon in ARROW ? svg(ARROW[icon as keyof typeof ARROW]) : sign(icon, 30, '#000')) }
    const m = g?.meters ?? []; while (this.meterEls.length < m.length) { const l = h('span'), v = h('span'), bar = h('i'), box = h('div.meter', h('p', l, v), h('div', bar)); this.meters.append(box); this.meterEls.push({ box, label: new Txt(l), val: new Txt(v), bar, tone: '', w: -1 }) }
    this.meterEls.forEach((e, k) => { const q = m[k]; if (e.box.hidden === !!q) e.box.hidden = !q; if (!q) return; e.label.set(q.label); e.val.set(q.text); const w = Math.round(q.value * 100); if (w !== e.w) { e.w = w; e.bar.style.transform = `scaleX(${w / 100})` } if (q.tone !== e.tone) { e.tone = q.tone; e.bar.className = q.tone } })
  }
}

/** Thumb controls, two kinds (`prefs.thumbs`). One thumb: wherever it lands a thin ring appears under it, lying there rides, up is faster, down brakes, sideways steers; a tap honks or hits, a second
 * finger looks round, and nothing else lies on the glass but three dots. Pedals: the left half of the screen steers from wherever the thumb lands; the right thumb has two pads that take how far it is
 * pushed. What the thumbs mean is in thumbs.ts. */
export class Touch {
  private one = false; private held = false; private walking = false; private shut = 0; private stick = new Stick(); private go!: Element; private stop!: Element; root: HTMLElement; /** the sun on the button for the time of day */ arc = new Arc(); private out = { throttle: 0, brake: 0, steer: 0 }; private knob = h('i'); private drop: () => void; /** keys held down by a button */ private keys = new Set<string>()
  constructor(ctx: Ctx, open: { map(): void; pause(): void; time(): void; /** shows pause and help for a while */ wake(): void; /** `what` was done for the first time */ learn(what: string): void; /** one thumb or two */ kind(one: boolean): void; /** missing where the browser has no full screen */ full?: () => void }, used: () => void) {
    const pad = h('div.steer', { 'aria-hidden': 'true' }, this.knob), zone = h('div.zone', pad), out = this.out, L = new Stick(); let id = -1, x0 = 0, look = -1, lx = 0, ly = 0
    const S = this.stick, now = () => performance.now() / 1000, knob = (a: number, b: number) => { this.knob.style.transform = `translate(calc(var(--throw, 53px) * ${a.toFixed(3)}), calc(var(--throw, 53px) * ${b.toFixed(3)}))` }, tell = () => { if (id === -1 || !this.one) return; if (!S.meant(now())) return; if (this.walking) S.walk(out); else S.ride(out); const p = pad.style; p.left = S.x0 + 'px'; p.top = S.y0 + 'px'; knob(S.kx, S.ky); pad.classList.add('on'); pad.classList.toggle('slows', out.brake > 0 && !this.walking) }
    const straight = () => { id = -1; this.held = false; out.steer = 0; if (this.one) out.throttle = out.brake = 0; pad.classList.remove('slows'); this.knob.style.transform = ''; pad.classList.remove('on'); pad.style.left = pad.style.top = '' }
    zone.onpointerdown = e => {
      if (this.one) { this.open(false); zone.setPointerCapture(e.pointerId); used(); if (id !== -1) { if (look === -1) { look = e.pointerId; L.down(e.clientX, e.clientY, now()); lx = e.clientX; ly = e.clientY } return } id = e.pointerId; this.held = true; out.brake = 0; S.down(e.clientX, e.clientY, now()); ctx.input.touch = out; setTimeout(tell, 125); return }
      if (id !== -1) return; id = e.pointerId; x0 = e.clientX; zone.setPointerCapture(id); pad.style.left = e.clientX + 'px'; pad.style.top = e.clientY + 'px'; pad.classList.add('on'); used(); ctx.input.touch = out }
    zone.onpointermove = e => { if (e.pointerId === look) { L.move(e.clientX, e.clientY); if (ctx.input.enabled) { ctx.input.lookX += (e.clientX - lx) * .006; ctx.input.lookY += (e.clientY - ly) * .0045 } lx = e.clientX; ly = e.clientY; return } if (e.pointerId !== id) return; if (this.one) { S.move(e.clientX, e.clientY); tell(); return } const dx = e.clientX - x0; out.steer = steerOf(dx); knob(Math.max(-1, Math.min(1, dx / REACH)), 0) }
    const hit = () => { const code = this.walking ? 'KeyG' : 'KeyH'; if (!this.keys.has(code)) { this.keys.add(code); press(code); setTimeout(() => { if (this.keys.delete(code)) press(code, false); used() }, this.walking ? 60 : 180) } used(); open.learn(this.walking ? 'fist' : 'tap') }
    zone.onpointerup = e => { if (e.pointerId === look) { look = -1; if (L.tap(now())) hit() } else if (e.pointerId === id) { const t = this.one && S.tap(now()); straight(); if (t) hit() } }
    zone.onpointercancel = zone.onlostpointercapture = e => { if (e.pointerId === look) look = -1; if (e.pointerId === id) straight() }
    const pedal = (cls: string, name: string) => h<HTMLButtonElement>('button.pedal.' + cls, { type: 'button', 'aria-label': name }, h('span', name)), stop = pedal('stop', 'Brake'), go = pedal('go', 'Ride'), pedals = h('div.pedals', stop, go), on = new Map<number, Point>(); let a: Box, b: Box; this.go = go.firstElementChild!; this.stop = stop.firstElementChild!
    const show = (el: HTMLElement, v: number) => { el.classList.toggle('on', v > 0); el.style.setProperty('--v', String(v)) }, feet = () => { const o = on.size ? pedalsOf(on.values(), a, b) : { throttle: 0, brake: 0 }; if (o.throttle !== out.throttle) show(go, o.throttle); if (o.brake !== out.brake) show(stop, o.brake); out.throttle = o.throttle; out.brake = o.brake }
    pedals.onpointerdown = e => { a = stop.getBoundingClientRect(); b = go.getBoundingClientRect(); pedals.setPointerCapture(e.pointerId); on.set(e.pointerId, { x: e.clientX, y: e.clientY }); ctx.input.touch = out; feet(); used() }
    pedals.onpointermove = e => { const p = on.get(e.pointerId); if (!p) return; p.x = e.clientX; p.y = e.clientY; feet() }
    pedals.onpointerup = pedals.onpointercancel = pedals.onlostpointercapture = e => { if (on.delete(e.pointerId)) feet() }
    this.drop = () => { straight(); on.clear(); feet() }
    const btn = (name: string, icon: string | Node, down: () => void, up?: () => void) => { const b = h<HTMLButtonElement>('button.tap', { type: 'button', 'aria-label': name }, typeof icon === 'string' ? svg(icon) : icon); b.onpointerdown = e => { e.preventDefault(); down(); used() }; if (up) b.onpointerup = b.onpointercancel = up; return b }
    const key = (name: string, icon: string, code: string) => btn(name, icon, () => { this.keys.add(code); press(code) }, () => { if (this.keys.delete(code)) press(code, false) })
    const only = (when: string, b: HTMLElement) => { b.classList.add('on-' + when); return b }, more = btn('More', ICON.more, () => { const on = !this.root.classList.contains('open'); this.open(on); if (on) { open.wake(); open.learn('more') } }); more.classList.add('more')
    // A browser goes full screen only for a finished tap, not for a finger that has just landed.
    const full = open.full && h<HTMLButtonElement>('button.tap.fs', { type: 'button', 'aria-label': 'Full screen', onclick: () => { open.full!(); used() } }, svg(ICON.full))
    this.root = h('div.touch', zone, pedals, h('div.taps', more, only('ride', key('Get off', ICON.off, 'KeyF')), only('walk', key('Get on the bike', ICON.bike, 'KeyF')), only('walk', key('Take the bat out, put it away', ICON.bat, 'KeyQ')), only('bat', only('walk', key('Punch, or swing the bat', ICON.swing, 'KeyG'))), only('ride', key('Cycle, scooter or motorbike', ICON.bike, 'KeyB')), key('Bell or horn', ICON.horn, 'KeyH'), key('First or third person', ICON.camera, 'KeyV')), h('div.corner', ...(full ? [full] : []), btn('Next time of day', this.arc.el, open.time), btn('Map', ICON.map, open.map), btn('Menu', ICON.pause, open.pause)))
    for (const b of this.root.querySelectorAll('.tap')) (b as HTMLElement).dataset.name = SHORT[b.getAttribute('aria-label')!] ?? b.getAttribute('aria-label')!
    const kind = () => { const one = oneThumb(); if (one === this.one) return; this.release(); this.one = one; document.getElementById('ui')?.classList.toggle('one', one); open.kind(one) }; kind(); addEventListener('resize', kind); onPrefs((_, what) => { if (what === 'thumbs') kind() })
    // Nobody can lift a thumb from a page that is hidden: the bike must not go on riding by itself.
    this.root.oncontextmenu = e => e.preventDefault(); const gone = () => this.release(); addEventListener('blur', gone); addEventListener('pagehide', gone); document.addEventListener('visibilitychange', () => { if (document.hidden) gone() })
  }
  /** Lets go of everything, whatever fingers are still on the glass. */
  /** On foot the buttons over the pedals are other ones, and the pedals walk. */
  foot(on: boolean, can: boolean, bat: boolean, slow: boolean) { const c = this.root.classList; if (c.contains('slow') !== slow) c.toggle('slow', slow); if (this.one && !this.held) this.out.brake = on ? 0 : LETGO; if (this.walking !== on) { this.walking = on; c.toggle('walking', on); this.go.textContent = on ? 'Walk' : 'Ride'; this.stop.textContent = on ? 'Back' : 'Brake' } if (c.contains('batting') !== bat) c.toggle('batting', bat); if (c.contains('canoff') !== can) c.toggle('canoff', can) }
  /** The buttons behind the three dots, for some seconds. */
  private open(on: boolean) { clearTimeout(this.shut); this.root.classList.toggle('open', on); if (on) this.shut = window.setTimeout(() => this.open(false), 6000) }
  release() { this.drop(); for (const k of this.keys) press(k, false); this.keys.clear() }
}
/** beside the buttons behind the three dots */
const SHORT: Record<string, string> = { 'Cycle, scooter or motorbike': 'Change bike', 'Bell or horn': 'Horn', 'First or third person': 'View', 'Get on the bike': 'Get on', 'Take the bat out, put it away': 'Bat', 'Punch, or swing the bat': 'Hit', 'Next time of day': 'Time of day' }
export const ICON = {
  more: '<svg viewBox="0 0 24 24"><path d="M5 12h.01M12 12h.01M19 12h.01"/></svg>',
  off: '<svg viewBox="0 0 24 24"><circle cx="13" cy="4.6" r="2.1"/><path d="M13 8.5 10.5 14l3.5 2.5V21M10.5 14 8 21M12.6 9.2 8.5 11v3M13 9l2.5 3.2 3 .8"/></svg>',
  bat: '<svg viewBox="0 0 24 24"><path d="M4.5 19.5 9 15M9.6 16 8 14.4 16.2 5a2.7 2.7 0 0 1 3.8 3.8ZM3.6 18.6l1.8 1.8"/></svg>',
  swing: '<svg viewBox="0 0 24 24"><path d="M4 20 13 11M4 9a10 10 0 0 1 11 11M9 4.6A14 14 0 0 1 19.4 15M15 9l3-3"/></svg>',
  bike: '<svg viewBox="0 0 24 24"><circle cx="5" cy="16" r="3.2"/><circle cx="19" cy="16" r="3.2"/><path d="M5 16l3.5-5h6L19 16M8.5 11 12 16l2.5-5L13 7h3M6.5 9.5h4"/></svg>',
  full: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg>',
  horn: '<svg viewBox="0 0 24 24"><path d="M12 4a6 6 0 0 1 6 6v5l2 2H4l2-2v-5a6 6 0 0 1 6-6Zm-2 15a2 2 0 0 0 4 0M12 4V2"/></svg>',
  camera: '<svg viewBox="0 0 24 24"><path d="M3 8h4l2-3h6l2 3h4v11H3Z"/><circle cx="12" cy="13" r="3.4"/></svg>',
  map: '<svg viewBox="0 0 24 24"><path d="m3 6 6-2 6 2 6-2v14l-6 2-6-2-6 2ZM9 4v14m6-12v14"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>', close: '<svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5 5 19"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>', minus: '<svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg>', me: '<svg viewBox="0 0 24 24"><path d="M12 3 19 20l-7-4-7 4Z"/></svg>',
}
