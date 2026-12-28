// Pause and settings (Esc or P): black, with the sections as large words at the left. The picture stays visible beside it, so light and weather can be judged while choosing.
import { audio } from '../audio/api'
import { AREAS, LAND, linkTo, MIYAPUR, SECTION, STARTS, type District } from '../districts/active.ts'
import { toX, toZ } from '../core/geo'
import type { Ctx } from '../core/types'
import { act, game } from '../game/store'
import { Arc, type Day } from './day'
import { keyboard } from './keyboard'
import { tipFor } from './tips'
import { clock, dist, h, mmss, svg } from './dom'
import { ACTIONS, bind, keyName, keyOf, unbind, type Layer } from './keys'
import { MOMENTS } from './moments'
import { oneThumb, prefs, setPref, setVolume, type VolumeBus } from './prefs'
import { forget } from '../core/rescue'

type Tab = 'ride' | 'travel' | 'stamps' | 'day' | 'picture' | 'sound' | 'controls' | 'screen' | 'journal' | 'credits'
const TABS: [Tab, string][] = [['ride', 'Ride'], ['travel', 'Travel'], ['day', 'Day and weather'], ['picture', 'Picture'], ['sound', 'Sound'], ['controls', 'Controls'], ['screen', 'On screen'], ['journal', 'Journal'], ['credits', 'Credits']]
if (MIYAPUR) TABS.splice(1, 0, ['stamps', 'Stamps'])
const wheel = (x: number, y: number, r: number, spokes = 0) => `<circle cx="${x}" cy="${y}" r="${r}"/>${spokes ? Array.from({ length: spokes }, (_, i) => { const a = i * Math.PI / spokes + .2; return `<path class="thin" d="M${(x - Math.cos(a) * r).toFixed(1)} ${(y - Math.sin(a) * r).toFixed(1)}L${(x + Math.cos(a) * r).toFixed(1)} ${(y + Math.sin(a) * r).toFixed(1)}"/>` }).join('') : `<circle class="thin" cx="${x}" cy="${y}" r="${r * .5}"/>`}<circle class="solid" cx="${x}" cy="${y}" r="2"/>`
// Line drawings, side view, facing right. Once the rider's models exist: put public/assets/ui/vehicle-<id>.webp (224 x 142, clear background) there and its id in PICTURES.
const PICTURES: string[] = []
const VEHICLES: [string, string, string, string][] = [
  ['cycle', 'Cycle', 'Quiet, goes anywhere, up to 50 km/h', `<svg viewBox="0 0 120 76">${wheel(27, 52, 18, 7)}${wheel(93, 52, 18, 7)}<path d="M27 52h29L46 26h37L56 52M46 26 27 52M80 17l3 9 10 26M80 17h9q4 0 3 5M43 20l3 6"/><path class="fat" d="M35 19h16"/><circle cx="56" cy="52" r="5"/><path class="thin" d="M56 52l4 9h5"/></svg>`],
  ['scooter', 'Scooter', 'Easy in traffic, up to 85 km/h', `<svg viewBox="0 0 120 76">${wheel(28, 59, 11)}${wheel(96, 59, 11)}<path class="fill" d="M14 48q0-16 16-18l26-1 5 24h20l7-34 5 2 6 30q-10-3-16 11H42q-3-15-17-12-7 2-11-2Z"/><path class="fat" d="M22 27h34"/><path d="M88 19l-2-8h-9M88 19l5-4M93 21l3 38"/><circle class="solid" cx="95" cy="26" r="3"/></svg>`],
  ['bullet', 'Motorbike', 'Gears and noise, up to 115 km/h', `<svg viewBox="0 0 120 76">${wheel(26, 55, 16, 6)}${wheel(97, 55, 16, 6)}<path class="fill" d="M52 27q14-9 28-3l3 9q-14 7-29 4Z"/><path class="fat" d="M22 31q14 5 32 3"/><path d="M26 55 45 36M84 22l13 33M84 22l-3-8h-9M82 34 70 58H50l-6-20"/><path class="fill" d="M52 41h18v15H52Z"/><path class="thin" d="M52 45h18M52 49h18M52 53h18"/><path class="fat" d="M66 60H22"/><circle class="solid" cx="90" cy="25" r="4.5"/><path class="thin" d="M12 40q12-8 28 1M82 42q14-9 30 4"/></svg>`],
]
const VOL: [VolumeBus, string][] = [['master', 'Everything'], ['vehicle', 'Your ride'], ['world', 'Traffic, horns and voices'], ['ambience', 'Birds, wind and rain'], ['ui', 'Clicks and chimes']]
const SKY: [string, string, { cloud: number; rain: number; mist: number }][] = [['clear', 'Clear', { cloud: .12, rain: 0, mist: .08 }], ['haze', 'Hazy', { cloud: .36, rain: 0, mist: .4 }], ['cloud', 'Cloudy', { cloud: .85, rain: 0, mist: .2 }], ['rain', 'Rain', { cloud: .94, rain: .8, mist: .45 }]]
/** Where the code of this very version lies. The AGPL wants every player to find it: whoever publishes a changed copy puts their own address here. */
const SOURCE = 'https://github.com/Saimanish123/ride-hyderabad'
interface Credit { title: string; author: string; source: string; licence: string; licenceUrl: string; changes: string }
const api = () => (window as any).__hyd

const FLOW: [number, string][] = [[0, 'Not at all'], [1 / 3600, 'As in life'], [1 / 60, 'An hour a minute']]
/** Pictures a second: a quiet pace, what suits the screen, or everything the machine has. */
const PACE: [number, string][] = [[60, 'Calm, 60'], [0, 'Suits the screen'], [999, 'No limit']]
export class Menu implements Layer {
  root: HTMLDialogElement; open = false; private body = h('div.body', { 'data-scroll': true }); private tabs: HTMLElement; private tab: Tab = 'ride'; private ctx: Ctx; private done: () => void; private waiting: { id: string } | null = null; private fps: HTMLElement | null = null; private timer = 0; private spot = h('p.spot'); private sun: Arc | null = null; private sunTime: HTMLElement | null = null
  /** set by index.ts: the street one is on */ street: () => string = () => ''
  /** set by index.ts */ photo: () => void = () => {}; map: () => void = () => {}; travel: (to: District) => void = () => {}; day!: Day; touch = false
  stamps: () => HTMLElement[] = () => []
  constructor(ctx: Ctx, done: () => void) {
    this.ctx = ctx; this.done = done; this.tabs = h('div.tabs', { role: 'tablist', 'aria-label': 'Settings', 'aria-orientation': 'vertical' }, ...TABS.map(([id, name]) => h('button', { type: 'button', role: 'tab', id: 'tab-' + id, 'data-tab': id, 'aria-controls': 'tab-body', onclick: () => this.show(id) }, name)))
    this.body.id = 'tab-body'; this.body.setAttribute('role', 'tabpanel')
    this.root = h<HTMLDialogElement>('dialog.menu', { 'aria-label': 'Paused' }, h('nav.rail', h('header', h('h1', 'Paused'), this.spot), this.tabs, h('button.main', { type: 'button', autofocus: true, onclick: () => this.close() }, 'Keep riding', h('kbd', 'Esc'))), this.body)
    this.root.addEventListener('cancel', e => { e.preventDefault(); this.close() }); this.root.addEventListener('click', e => { if (e.target === this.root && e.clientX > this.root.getBoundingClientRect().right) this.close() })
  }
  toggle() { this.open ? this.close() : this.start() }
  start() { if (this.open) return; this.open = true; this.spot.textContent = [this.street(), clock(this.ctx.env.hour, prefs.clock24)].filter(Boolean).join(', '); this.root.showModal(); this.show(this.tab); this.timer = window.setInterval(() => this.tick(), 250) }
  close() { if (!this.open) return; this.open = false; clearInterval(this.timer); this.waiting = null; this.root.close(); this.done() }
  key(code: string) {
    const w = this.waiting; if (w) { this.waiting = null; if (code !== 'Escape') bind(w.id, code); this.show('controls'); (this.body.querySelector(`[data-key="${w.id}"]`) as HTMLElement | null)?.focus(); return true }
    if (code === 'Escape' || code === keyOf('pause') || (code === 'KeyP' && !prefs.keys.pause)) { this.close(); return true }
    const at = document.activeElement as HTMLElement; if (at?.getAttribute('role') === 'tab' && /^Arrow/.test(code)) { const i = TABS.findIndex(t => t[0] === this.tab), n = TABS[(i + (/Right|Down/.test(code) ? 1 : TABS.length - 1)) % TABS.length][0]; this.show(n); (this.tabs.querySelector(`[data-tab="${n}"]`) as HTMLElement).focus(); return true }
    return false
  }
  private tick() { if (this.sun) { this.sun.set(this.ctx.env.hour, 200); this.sunTime!.textContent = clock(this.ctx.env.hour, prefs.clock24) } if (this.fps) { const s = api()?.stats?.(); if (s) this.fps.textContent = `${Math.round(s.fps)} frames a second, ${s.ms.toFixed(1)} ms each${s.scale < 1 ? `, drawn at ${Math.round(s.scale * 100)}% size` : ''}` } }
  private show(t: Tab) {
    if (t !== 'controls') this.waiting = null; this.tab = t; this.fps = null; this.sun = null; this.root.dataset.tab = t; for (const b of this.tabs.children) { const on = (b as HTMLElement).dataset.tab === t; b.setAttribute('aria-selected', String(on)); (b as HTMLElement).tabIndex = on ? 0 : -1; if (on) (b as HTMLElement).scrollIntoView({ block: 'nearest', inline: 'nearest' }) }
    this.body.setAttribute('aria-labelledby', 'tab-' + t); this.body.replaceChildren(h('h2.title', TABS.find(q => q[0] === t)![1]), ...(t === 'travel' ? this.travel_() : t === 'day' ? this.day_() : this[t]())); this.body.scrollTop = 0; this.tick()
  }

  // ---- pieces
  private pick<T extends string | number>(label: string, list: [T, string][], now: T | null, set: (v: T) => void) { const box = h('div.pick', { role: 'radiogroup', 'aria-label': label }); const draw = (v: T | null) => { for (const b of box.children) b.setAttribute('aria-checked', String((b as HTMLElement).dataset.v === String(v))) }; for (const [v, name] of list) box.append(h('button', { type: 'button', role: 'radio', 'data-v': String(v), onclick: () => { set(v); draw(v) } }, name)); draw(now); return h('div.set', h('p', label), box) }
  private slide(label: string, min: number, max: number, step: number, now: number, text: (v: number) => string, set: (v: number) => void) { const out = h('output', text(now)), id = 's-' + label.replace(/\W/g, ''), i = h<HTMLInputElement>('input', { type: 'range', id, min, max, step, value: String(now), oninput: () => { const v = +i.value; set(v); out.textContent = text(v); i.style.setProperty('--at', (v - min) / (max - min) * 100 + '%') } }); i.style.setProperty('--at', (now - min) / (max - min) * 100 + '%'); return h('div.set', h('label', { htmlFor: id }, h('span', label), out), i) }
  private tick_(label: string, now: boolean, set: (v: boolean) => void) { const i = h<HTMLInputElement>('input', { type: 'checkbox', checked: now, onchange: () => set(i.checked) }); return h('label.check', h('span', label), i) }

  private ride() {
    const cur = this.ctx.player.vehicle, box = h('div.vehicles', { role: 'radiogroup', 'aria-label': 'What you ride' })
    for (const [id, name, say, art] of VEHICLES) { const pic = h('span.art', PICTURES.includes(id) ? h('img', { src: `${import.meta.env.BASE_URL}assets/ui/vehicle-${id}.webp`, alt: '', width: 112, height: 71 }) : svg(art)), b = h('button', { type: 'button', role: 'radio', 'aria-checked': String(id === cur), 'data-v': id, onclick: () => { setPref('vehicle', id as any); this.ctx.bus.emit('vehicle', { id }); for (const c of box.children) c.setAttribute('aria-checked', String(c === b)) } }, pic, h('span', h('b', name), h('small', say))); box.append(b) }
    const run = (name: string, id: string, f: () => void) => h('button.big', { type: 'button', 'data-do': id, onclick: () => { this.close(); f() } }, name, h('kbd', keyName(keyOf(id)))), tip = tipFor()
    return [...(game.goal || game.first || game.canResume ? [h('div.now', h('p', game.first ? 'You are learning to ride.' : game.goal ? game.goal.task || game.goal.title : 'You left off in the middle of something.'), ...(game.canResume ? [h('button', { type: 'button', onclick: () => { act.resume(); this.close() } }, 'Go back to where I stopped')] : []), ...(game.goal || game.first ? [h('button', { type: 'button', onclick: () => { act.stop(); this.close() } }, game.first ? 'Skip the lesson' : 'Give up this job')] : []))] : []),
      box, this.pick('How you see it', [['chase', 'Third person'], ['ride', 'First person'], ['close', 'Close behind'], ['cine', 'Like a film']], prefs.camera, v => setPref('camera', v as any)),
      h('div.quick', run('Map', 'map', () => this.map()), run('Photo mode', 'photo', () => this.photo())), h('p.tip', ...tip)]
  }
  /** The areas as a row of kilometre stones, with the real distance as the crow flies. */
  private travel_() {
    const p = this.ctx.player, mi = prefs.units === 'mi', all = AREAS.filter(a => !(SECTION && LAND.includes(a))).map(a => { const s = STARTS[a.district], own = LAND.includes(a), b = a.bounds, here = own && p.x >= b.x0 && p.x < b.x1 && p.z >= b.z0 && p.z < b.z1; return { a, own, here, far: own ? Math.hypot(toX(s.lon) - p.x, toZ(s.lat) - p.z) : 1e9 } }).sort((a, b) => a.far - b.far)
    return [h('div.stones', ...all.map(({ a, own, here, far }) => h('button.stone' + (here ? '.now-here' : '') + (own ? '' : '.away'), { type: 'button', 'data-do': 'district', 'data-id': a.district, 'aria-label': 'Travel to ' + a.name, onclick: () => { if (own) { this.close(); this.travel(a.district) } else location.assign(linkTo(a.district, location.search)) } }, h('span.cap'), h('span.face', h('span.te', { lang: 'te' }, a.te), h('b', a.name), h('span.far', here ? 'Here' : own ? dist(far, mi) : 'Loads anew'))))),
      h('p.note', 'You are there at once. All areas but Miyapur are one city, so you can also ride: the map shows every road.'), h('button.big', { type: 'button', onclick: () => { this.close(); this.map() } }, 'Choose a place on the map', h('kbd', keyName(keyOf('map'))))]
  }
  /** The time of day: the sun over its horizon, a slider, and the moments one can go to. */
  private hour() {
    const e = this.ctx.env; if (this.day.held) return [h('p.note', `This job keeps its own time: ${clock(e.hour, prefs.clock24)}. The clock is yours again when it is done.`)]
    this.sun = new Arc(); this.sunTime = h('b.at')
    return [h('div.sky', this.sun.el, this.sunTime), this.slide('Time of day', 0, 24, .25, Math.round(e.hour * 4) / 4, v => clock(v, prefs.clock24), v => this.day.jump(v)),
      h('div.moments', ...MOMENTS.map(m => h('button', { type: 'button', 'data-hour': m.hour, onclick: () => { const at = this.body.scrollTop; this.day.jump(m.hour); this.show(this.tab); this.body.scrollTop = at; (this.body.querySelector(`[data-hour="${m.hour}"]`) as HTMLElement | null)?.focus() } }, h('span', m.name), h('small', clock(m.hour, prefs.clock24)))))]
  }
  private day_() {
    const e = this.ctx.env, sky = SKY.reduce((a, b) => Math.abs(b[2].cloud - e.cloud) + Math.abs(b[2].rain - e.rain) < Math.abs(a[2].cloud - e.cloud) + Math.abs(a[2].rain - e.rain) ? b : a)[0]
    return [...this.hour(), this.pick('Weather', SKY.map(s => [s[0], s[1]] as [string, string]), sky, v => { const w = SKY.find(s => s[0] === v)![2]; e.set({ ...w, wet: w.rain ? 1 : 0 }); this.ctx.bus.emit('weather', { wet: w.rain ? 1 : 0 }) }),
      this.pick('Time passes', FLOW, FLOW.reduce((a, b) => Math.abs(b[0] - this.day.pace) < Math.abs(a[0] - this.day.pace) ? b : a)[0], v => { this.day.pace = v })]
  }
  private picture() {
    const q = this.ctx.quality; this.fps = h('p.fps', { role: 'status' }, ' '); const size = () => api()?.set({ quality: q.level })
    return [this.fps, this.pick('Quality', [...(q.device ? [[-1, 'Auto']] as [number, string][] : []), [0, 'Low'], [1, 'Medium'], [2, 'High'], [3, 'Very high']], q.device && prefs.quality < 0 ? -1 : q.level, v => { setPref('quality', v); if (q.lean && v > 0) { forget(); q.on(q.device, 0) } else q.choose(v); api()?.set({ quality: Math.max(0, v) }) }),
      ...(q.device ? [] : [this.pick('Pictures a second', PACE, prefs.frames, v => setPref('frames', v)), h('p.note', 'Fewer pictures keep the computer cool and quiet. “Suits the screen” is as smooth as your screen can show evenly.')]),
      h('div.checks', ...(q.device ? [] : [this.tick_('Draw more pixels than the screen has', q.extra, v => { setPref('extra', v); q.extra = v; size() })]), this.tick_('Draw fewer pixels when it gets heavy', q.auto, v => { setPref('adapt', v); q.auto = v; if (!v) { q.scale = 1; size() } }))]
  }
  private screen() {
    return [this.pick('Speed and distance in', [['km', 'Kilometres'], ['mi', 'Miles']], prefs.units, v => setPref('units', v as any)),
      h('div.checks', this.tick_('North always up on the small map', prefs.northUp, v => setPref('northUp', v)), this.tick_('Subtitles for what people say', prefs.subtitles, v => setPref('subtitles', v)), this.tick_('24-hour clock', prefs.clock24, v => setPref('clock24', v))),
      h('button', { type: 'button', onclick: (e: Event) => { setPref('known', {}); (e.currentTarget as HTMLElement).textContent = 'The tips come again while you ride' } }, 'Show the riding tips again')]
  }
  private sound() { return VOL.map(([b, name]) => this.slide(name, 0, 100, 1, Math.round((prefs.vol[b] ?? audio.volume(b)) * 100), v => v ? v + '%' : 'Off', v => { setVolume(b, v / 100); audio.volume(b, v / 100) })) }
  private controls() {
    const pct = (v: number) => v + '%', sense = (label: string, k: 'steerSense' | 'brakeSense') => this.slide(label, 50, 200, 5, Math.round(prefs[k] * 100), pct, v => setPref(k, v / 100))
    const glass = matchMedia('(pointer: coarse)').matches, out: Node[] = [...(this.touch ? [this.pick('On the glass', [['one', 'One thumb, anywhere'], ['pedals', 'Steering and pedals']], oneThumb() ? 'one' : 'pedals', v => setPref('thumbs', v as 'one'))] : []), h('h2', 'How quickly things answer', h('small', '100% is normal')), h('div.three', ...(glass ? [] : [this.slide('Mouse', 10, 400, 5, Math.round(prefs.mouseSense * 100), pct, v => setPref('mouseSense', v / 100))]), sense('Steering', 'steerSense'), sense('Brakes', 'brakeSense')), ...(glass ? [] : [this.tick_('Mouse up looks down', prefs.mouseFlip, v => setPref('mouseFlip', v))])]; if (this.touch && glass) { out.push(h('p.note', 'One thumb: hold it anywhere to ride, slide to steer, push up for more, pull down to brake. A quick tap honks, or hits when you are on foot. A second finger looks round.'), h('p.note', 'Steering and pedals: the left thumb steers from wherever it lands, the two pads on the right ride and brake.')); return out } const wait = (id: string) => { this.waiting = { id }; this.show('controls'); (this.body.querySelector('.wait') as HTMLElement | null)?.focus() }, asked = this.waiting && ACTIONS.find(a => a.id === this.waiting!.id)
    out.unshift(h('p.ask', { role: 'status' }, asked ? `Press the new key for “${asked.label}”. Esc leaves it as it is.` : 'Click a key, then press the one you want instead.'), keyboard(wait, this.waiting?.id))
    out.push(h('div.lists', ...(['Ride', 'On foot', 'Look and talk', 'Screens'] as const).map(g => h('section', h('h2', g), h('div.keys', ...ACTIONS.filter(a => a.group === g).map(a => h('div', h('span', a.label), h('button' + (asked === a ? '.wait' : ''), { type: 'button', 'data-key': a.id, 'aria-label': `${a.label}: ${keyName(keyOf(a.id))}. Change`, onclick: () => wait(a.id) }, ...(asked === a ? ['Press a key'] : [keyOf(a.id), ...a.codes.slice(1)].map((c, i) => h(i ? 'kbd.also' : 'kbd', keyName(c))))), h('em', a.pad))))))))
    out.push(h('button', { type: 'button', onclick: () => { unbind(); this.show('controls') } }, 'Put all keys back')); return out
  }
  private journal() {
    if (!game.ready) return [h('p.note', 'The journal opens once the ride has started.')]; const s = game.skill, mi = prefs.units === 'mi', sp = (v: number) => `${Math.round(v * (mi ? 2.23694 : 3.6))} ${mi ? 'mph' : 'km/h'}`, list = <T>(title: string, all: T[], got: (t: T) => boolean, row: (t: T) => Node) => all.length ? [h('h2', title, h('small', `${all.filter(got).length} of ${all.length}`)), h('ul.seen', ...all.map(row))] : []
    return [h('dl.sums', ...([['Ridden', dist(s.allMetres, mi)], ['Fastest', sp(s.allTop)], ['Earned', `₹${game.rupees}`], ['Jobs done', String(game.jobsDone)]] as const).map(([a, b]) => h('div', h('dt', a), h('dd', b)))),
      ...list('Places', game.places, p => p.seen, p => h(p.seen ? 'li' : 'li.not', h('b', p.name), p.seen && p.te ? h('small', { lang: 'te' }, p.te) : '', p.seen ? h('p', p.fact) : '')), ...list('Time trials', game.trials, t => !!t.medal, t => h(t.medal ? 'li' : 'li.not', h('b', t.name), h('p', `${dist(t.metres, mi)}. ${t.best ? `Best ${mmss(t.best)}${t.medal ? ', ' + t.medal : ''}` : `Gold in ${mmss(t.gold)}`}`))),
      ...list('Awards', game.awards, a => a.got, a => h(a.got ? 'li' : 'li.not', h('b', a.name), h('p', a.text))), ...list('Hidden things', game.secrets, x => x.found, x => h(x.found ? 'li' : 'li.not', h('b', x.found ? x.name : 'Not found yet'), h('p', x.hint))), h('button', { type: 'button', onclick: () => { act.teach(); this.close() } }, 'Show me how to ride again')]
  }
  private credits() {
    const own = SOURCE ? [h('p.note', 'This game is free software under the GNU AGPL. ', h('a', { href: SOURCE, target: '_blank', rel: 'noopener' }, SECTION ? 'Upstream game source' : 'Source code'))] : [], box = h('div.credits', h('p.note', 'Reading the list')); credits().then(all => { box.replaceChildren(...all.map(([topic, list]) => h('section', h('h2', topic), h('ul', ...list.map(c => h('li', h('b', c.title), c.author ? h('span', `by ${c.author}`) : '', h('p', c.source ? h('a', { href: c.source, target: '_blank', rel: 'noopener' }, 'Source') : '', c.licenceUrl ? h('a', { href: c.licenceUrl, target: '_blank', rel: 'license noopener' }, c.licence || 'Licence') : h('span', c.licence)), c.changes ? h('small', c.changes) : ''))))) , h('p.note', 'Small shops, brands and people in this ride are invented. Places are real; any mistake in them is ours.'), h('p.note', 'This site counts its visits: how long a ride lasts, how smoothly it runs, on a phone or a computer, and which places are reached. It keeps no names, addresses or cookies, and nobody is recognised when they come back.')) }, () => box.replaceChildren(h('p.note', 'The list could not be read.'))); return [...own, box]
  }
}
const files = import.meta.glob('../../credits/*.json')
const TOPIC: Record<string, string> = { miyapur: 'Miyapur', ui: 'Maps, names and lettering', audio: 'Sound', people: 'People', vehicles: 'Vehicles', props: 'Street furniture', tex: 'Surfaces', textures: 'Surfaces', sky: 'Sky', veg: 'Trees and plants', data: 'City data', world: 'City data', materials: 'Surfaces' }
const FIRST = ['data', 'world', 'ui', 'landmarks', 'audio', 'people', 'vehicles', 'veg', 'props', 'sky']
/** Every file in credits/, whatever small differences its author made in the field names. */
async function credits(): Promise<[string, Credit[]][]> {
  const web = (s: unknown) => typeof s === 'string' && /^https?:\/\//.test(s) ? s : '', out: [string, Credit[]][] = []
  const id_ = (p: string) => p.split('/').pop()!.replace('.json', ''), rank = (p: string) => { const i = FIRST.indexOf(id_(p)); return i < 0 ? 50 : i }
  for (const p of Object.keys(files).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))) try {
    const j = (await files[p]() as { default: any }).default, list: any[] = Array.isArray(j) ? j : j.items ?? j.entries ?? j.credits ?? j.assets ?? Object.values(j).flat(), id = id_(p)
    const c = list.filter(x => x && typeof x === 'object').map(x => ({ title: String(x.title ?? x.name ?? x.id ?? 'Untitled'), author: String(x.author ?? x.creator ?? x.by ?? ''), source: web(x.source ?? x.sourceUrl ?? x.source_url ?? x.url), licence: String(x.licence ?? x.license ?? ''), licenceUrl: web(x.licenceUrl ?? x.licence_url ?? x.licenseUrl ?? x.license_url), changes: String(x.changes ?? '') })); if (c.length) out.push([TOPIC[id] ?? id[0].toUpperCase() + id.slice(1).replace(/[-_]/g, ' '), c])
  } catch (e) { console.warn('[ui credits]', p, e) } return out
}
