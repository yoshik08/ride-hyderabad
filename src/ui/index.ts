// The interface as a System: HUD, map, menu, photo mode, touch and gamepad. Plain DOM; the maps are painted in a worker.
import './style.css'
import './shortcuts.css'
import './phone.css'
import type { Ctx, System } from '../core/types'
import { act, game } from '../game/store'
import { audio } from '../audio/api'
import { foot } from '../bike/api'
import { Day } from './day'
import { areaPath, LAND, MIYAPUR, SECTION, STARTS } from '../districts/active.ts'
import { FullMap } from './fullmap'
import { dropPoint } from './map/arrival'
import { Hud, Touch, type Engine } from './hud'
import { h, stat } from './dom'
import { codeOf, layer, listen, press, setLayer, type Layer } from './keys'
import { MapClient, pack } from './map/client'
import { toX, toZ } from '../core/geo'
import { mergeMaps, type MapFile } from './map/painter'
import { Menu } from './menu'
import { Nav, type Dest } from './nav'
import { Photo } from './photo'
import { join, type Folder, type FolderPlace } from './places'
import { prefs, onPrefs } from './prefs'
import { TopBar } from './topbar'
import local from './local.json' with { type: 'json' }

let day: Day, hud: Hud, menu: Menu, full: FullMap, photo: Photo, nav: Nav, map: MapClient, touch: Touch | null = null, off = false, began = false, told = false, last = 0, tick5 = 0, goalV = -1, pinsV = -1, veil: HTMLElement
let bar: TopBar
let postcards: import('../districts/miyapur/postcards.ts').Postcards | undefined
let cricket: import('../districts/miyapur/cricket/play.ts').Cricket | undefined
const api = () => (window as any).__hyd
/** Landmark folders name themselves (places.ts here says how): plain lists at once, the models' own names once the ride runs, when their modules have long been loaded by src/landmarks. */
const LISTS = import.meta.glob<{ PLACES?: FolderPlace[] }>('../landmarks/*/places.ts', { eager: true }), MODELS = import.meta.glob<{ default?: { name: string; at: [number, number]; r: number } }>('../landmarks/*/index.ts'), folder = (p: string) => p.split('/')[2]
const lists = (): Folder[] => Object.entries(LISTS).map(([p, m]) => ({ id: folder(p), places: m.PLACES }))
let later: (() => Promise<void>) | null = null
async function names(ctx: Ctx, file: MapFile, own: MapFile['places']) {
  if (!api().systems?.some((s: System) => s.name === 'landmarks')) return; const only = (ctx.params.get('lm') ?? '').split(',').filter(Boolean), all = lists()
  for (const p of Object.keys(MODELS)) { const id = folder(p); if (only.length && !only.includes(id)) continue; try { const model = (await MODELS[p]()).default; if (!model) continue; const f = all.find(q => q.id === id); if (f) f.model = model; else all.push({ id, model }) } catch { /* src/landmarks has said so already */ } }
  const next = join(own, all); if (next.length === file.places.length && next.every((p, i) => p.id === file.places[i].id)) return; file.places = next; full.setFile(file); map.send({ t: 'places', places: next })
}

/** Full screen, and sideways where the browser lets a page ask for that (Android). An iPhone has neither for web pages, so there the button is missing; from the home screen the game has no bars. */
const canFill = () => { const d = document as any; return !!(d.fullscreenEnabled || d.webkitFullscreenEnabled) && !matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches }
async function fill() {
  const d = document as any, e = d.documentElement; if (d.fullscreenElement || d.webkitFullscreenElement) { try { await (d.exitFullscreen ?? d.webkitExitFullscreen).call(d) } catch { /* it is out already */ } return }
  try { await (e.requestFullscreen ? e.requestFullscreen({ navigationUI: 'hide' }) : e.webkitRequestFullscreen()) } catch { return } try { await (screen.orientation as any).lock('landscape') } catch { /* tablets and iPads stay as they are held */ }
}

/** Stops the world while a screen is open. */
const hold = (ctx: Ctx, on: boolean, l: Layer | null) => { ctx.rest = !on || l === photo ? undefined : l === menu || l === bar.page ? { every: 1500, till: performance.now() + 260 } : l === full ? { every: Infinity, till: 0 } : undefined; setLayer(l); bar.at(l); ctx.input.enabled = !on; if (on) ctx.input.unlock(); else ctx.input.lock(); touch?.release(); api()?.freeze(on || ctx.params.get('freeze') === '1'); hud.root.classList.toggle('away', on); touch?.root.classList.toggle('away', on); if (!on) { hud.wake(); (document.getElementById('view') as HTMLElement).focus({ preventScroll: true }) } }
const openMap = (ctx: Ctx, place?: string) => { if (layer()) return; hud.learn('map'); hold(ctx, true, full); full.show(place) }
const openMenu = (ctx: Ctx) => { if (layer()) return; hold(ctx, true, menu); menu.start() }
const openPhoto = (ctx: Ctx) => { if (layer()) return; hold(ctx, true, photo); ctx.input.enabled = true; photo.start() }

/** T, the D-pad or the sun button: the clock runs on to the next moment of the day. */
const nextTime = () => { if (layer()) return; const m = day.next(); if (m) { hud.moment(m); hud.learn('time') } else if (day.held) hud.toast('This job keeps its own time', 'The clock is yours again when it is done') }

function go(ctx: Ctx, d: Dest | null) { const p = ctx.player; nav.go(d, p, p.vehicle); map.send({ t: 'dest', x: d?.x ?? 0, z: d?.z ?? 0, on: !!d }) }
async function travel(ctx: Ctx, p: { x: number; z: number; name: string; r: number }) {
  const at = dropPoint(ctx, p); veil.classList.add('on'); await new Promise(r => setTimeout(r, 180)); try { await Promise.race([api().teleport(at), new Promise(r => setTimeout(r, 6000))]) } finally { setTimeout(() => veil.classList.remove('on'), 120) } if (nav.dest) go(ctx, nav.dest)
}

// ---- gamepad: only asked for once one is there
let pads = false; const was: boolean[] = [], KEY: Record<number, string> = { 0: 'Space', 1: 'KeyE', 2: 'KeyH', 3: 'KeyV', 4: 'KeyC', 5: 'KeyB', 10: 'ShiftLeft', 11: 'KeyF', 13: 'KeyX', 14: 'KeyR' }; let moved = 0
function pad(ctx: Ctx, dt: number) {
  const g = navigator.getGamepads().find(p => p?.connected); if (!g) return; const top = layer(), ax = g.axes[0] ?? 0, ay = g.axes[1] ?? 0
  if (Math.abs(ax) > .3 || g.buttons.some(b => b.pressed)) { hud.setDevice('pad'); hud.wake() }
  for (let i = 0; i < g.buttons.length; i++) {
    const d = g.buttons[i].pressed; if (d === !!was[i]) continue; was[i] = d
    if (!top) { if (KEY[i]) press(foot.on && i === 1 && !game.prompt ? 'KeyQ' : foot.on && i === 2 ? 'KeyG' : KEY[i], d); if (d && i === 8) openMap(ctx); if (d && i === 9) openMenu(ctx); if (d && i === 12) openPhoto(ctx); if (d && i === 15) nextTime(); continue } if (!d) continue
    if (top === bar.page && (i === 1 || i === 8 || i === 9)) { bar.page.close(); continue }
    if (top === postcards) { postcards.pad(i); continue }
    if (top === cricket) { cricket.pad(i); continue }
    if (i === 1 || i === 9 || (i === 8 && top === full)) { top === menu ? menu.close() : top === full ? full.close() : photo.stop() } else if (i === 0) { if (top === photo) photo.save(); else (document.activeElement as HTMLElement)?.click() } else if (top !== photo && i >= 12 && i <= 15) focus(i === 12 || i === 14 ? -1 : 1, i > 13); else if (top === menu && (i === 4 || i === 5)) { const t = document.querySelector('[role=tab][aria-selected=true]') as HTMLElement; ((i === 4 ? t.previousElementSibling : t.nextElementSibling) as HTMLElement | null)?.click() }
  }
  if (top === photo) { photo.stick(Math.abs(ax) > .15 ? ax : 0, Math.abs(ay) > .15 ? ay : 0); const zoom = (g.buttons[7]?.value ?? 0) - (g.buttons[6]?.value ?? 0); if (Math.abs(zoom) > .1) photo.zoomBy(1 + zoom * dt) } else if (top === full && Math.hypot(ax, ay) > .25) full.nudge(ax * dt * 700, ay * dt * 700); else if (top === menu && Math.abs(ay) > .6) { if ((moved -= dt) <= 0) { moved = .22; focus(Math.sign(ay), false) } } else moved = 0
}
function focus(by: number, side: boolean) {
  const at = document.activeElement as HTMLInputElement; if (side && at?.type === 'range') { at.value = String(+at.value + by * +(at.step || 1) * 4); at.dispatchEvent(new Event('input')); return }
  const all = [...document.querySelectorAll<HTMLElement>('dialog[open] button, dialog[open] input, dialog[open] a')].filter(e => e.offsetParent && e.tabIndex >= 0), n = all[(all.indexOf(at) + by + all.length) % all.length]; n?.focus(); n?.scrollIntoView({ block: 'nearest' })
}

const engine = { gear: 0, rpm: 0, max: 5500 }
/** Gear and engine speed from ctx.player when the bike writes them there, else from the bike's own numbers. */
function engineOf(ctx: Ctx): Engine | null { const p = ctx.player as any, s = p.rpm !== undefined ? p : api()?.systems?.find((l: any) => l.name === 'bike')?.sys?.stats?.(); if (!s || s.rpm === undefined) return null; engine.gear = s.gear ?? 0; engine.rpm = s.rpm; engine.max = s.rpmMax ?? 5500; return engine }

const sys: System = {
  name: 'ui', after: ['game', 'bike', 'audio'],
  async init(ctx) {
    const root = document.getElementById('ui')!; if (ctx.params.get('ui') === '0') { off = true; return }
    map = new MapClient(); nav = new Nav(ctx.roads, () => { const l = nav.line(); map.send({ t: 'route', id: 1, pts: l, at: 0 }, l ? [l.buffer] : undefined); full.routed() })
    hud = new Hud(nav, map, () => openMap(ctx)); hud.engineOf = () => engineOf(ctx); hud.drop = () => { if (game.goal) act.stop(); else if (nav.dest) { go(ctx, null); hud.toast('Directions stopped') } }; hud.day = day = new Day(ctx); menu = new Menu(ctx, () => hold(ctx, false, null)); menu.travel = d => { const s = STARTS[d]; void travel(ctx, { x: toX(s.lon), z: toZ(s.lat), name: '', r: 14 }) }; full = new FullMap(ctx, map, nav, () => hold(ctx, false, null)); photo = new Photo(ctx, () => hold(ctx, false, null)); veil = h('div.veil')
    menu.street = () => hud.street; menu.day = day; menu.map = () => openMap(ctx); menu.photo = () => openPhoto(ctx); full.go = d => go(ctx, d); full.travel = p => travel(ctx, p)
    root.append(hud.root, photo.root, menu.root, full.root, veil)
    // The picture beside the menu is drawn when something in the menu may have changed it, and otherwise hardly ever.
    for (const what of ['input', 'click', 'keyup'] as const) menu.root.addEventListener(what, () => { if (ctx.rest) ctx.rest.till = performance.now() + (what === 'input' ? 250 : 900) })
    bar = new TopBar(() => layer() === menu ? menu.close() : openMenu(ctx), menu, (on, l) => hold(ctx, on, l)); root.append(bar.root, bar.page.root)
    if (MIYAPUR) {
      const [{Postcards}, {Cricket}] = await Promise.all([
        import('../districts/miyapur/postcards.ts'), import('../districts/miyapur/cricket/play.ts'),
      ])
      const pause = (on:boolean,l:Layer|null) => hold(ctx,on,l)
      postcards = new Postcards(ctx,bar.root,pause)
      cricket = new Cricket(ctx,bar.root,pause)
      postcards.play = () => cricket?.open()
      menu.stamps = () => postcards!.page(id => {
        menu.close()
        openMap(ctx,id)
      })
    }
    const phone = matchMedia('(pointer: coarse)').matches, dpr = () => Math.min(devicePixelRatio || 1, 2), asTouch = () => { if (touch) return; touch = new Touch(ctx, { map: () => openMap(ctx), pause: () => openMenu(ctx), time: nextTime, wake: () => bar.nudge(), learn: id => hud.learn(id), kind: one => hud.thumb(one), full: canFill() ? fill : undefined }, () => { hud.setDevice('touch'); hud.wake() }); hud.arcs.push(touch.arc); root.prepend(touch.root); root.classList.add('thumbs'); document.addEventListener('gesturestart', e => e.preventDefault()) /* Safari zooms the page whatever the viewport tag says */; menu.touch = true; hud.setDevice('touch'); hud.resize(true); map.send({ t: 'miniSize', size: hud.size, dpr: dpr() }) }
    await map.start(import.meta.env.BASE_URL); hud.resize(phone); map.mini(hud.canvas, hud.size, dpr()); if (phone) asTouch(); else addEventListener('touchstart', asTouch, { once: true, passive: true })
    addEventListener('resize', () => { hud.resize(!!touch); map.send({ t: 'miniSize', size: hud.size, dpr: dpr() }) }); addEventListener('gamepadconnected', () => { pads = true })
    const mouse = () => { ctx.input.sense = prefs.mouseSense; ctx.input.flipY = prefs.mouseFlip }; mouse(); onPrefs((_, what) => { if (what === 'mouseSense' || what === 'mouseFlip') mouse() }); ctx.input.freed = () => { if (!layer() && began) openMenu(ctx) } // Esc gives the cursor back and pauses, as everywhere
    listen((code, e) => { hud.setDevice('keys'); hud.wake(); if (bar.key(code, e)) return true; if (code === codeOf('map')) { openMap(ctx); return true } if (code === codeOf('time')) { nextTime(); return true } if (code === codeOf('pause') || (code === 'KeyP' && !prefs.keys.pause)) { openMenu(ctx); return true } if (code === codeOf('photo')) { openPhoto(ctx); return true } return false }); addEventListener('pointermove', () => hud.wake(), { passive: true })
    ctx.bus.on('chat', e => hud.chat(e, ctx)); ctx.bus.on('toast', e => hud.toast(e.text, e.sub)); ctx.bus.on('place', e => { if (!game.ready) { const p = file?.places.find(q => q.id === e.id || q.name === e.name); hud.arrive(p?.name ?? e.name, p?.te ?? '') } })
    for (const [b, v] of Object.entries(prefs.vol)) audio.volume(b as any, v)
    if (!ctx.params.has('q')) ctx.quality.auto = prefs.adapt
    const file = mergeMaps((await ctx.assets.each<MapFile>('assets/ui/map.json')).filter(f => f !== null))
    // Names as people use them (tools/areas/names.mjs): quarters, junctions, second names of roads. Miyapur has its own metres and its own names.
    if (!SECTION) { file.areas.push(...local.quarters.map(q => ({ ...q, from: .42 }))); file.places.push(...local.junctions.map(q => ({ ...q, id: 'x-' + q.name.toLowerCase().replace(/\W+/g, '-'), r: 45, kind: 'junction', minor: 1 }))); Object.assign(file.streets, { ...local.streets, ...file.streets }); file.also = local.also }
    const own = file.places; if (!SECTION) file.places = join(own, lists()); hud.places(file); full.setFile(file); if (!SECTION) later = () => names(ctx, file, own)
    map.data(pack(ctx.roads), file, LAND.map(a => ({ url: ctx.assets.url(areaPath(a, 'assets/ui/footprints.bin')), x: a.shift[0], z: a.shift[1] })))
  },
  update(_dt, ctx) {
    if (off) return; const now = performance.now() / 1000, dt = Math.min(.1, now - last); last = now
    if (!began && api()) { began = true; api().ui = { goTo: (id: string) => { const p = (full as any).all().find((q: any) => q.id === id); if (p) go(ctx, { x: p.x, z: p.z, name: p.name, id: p.id, r: p.r || 14 }) }, prefs, menu, full, photo, day, card: (c: any) => hud.card(c) }; if (prefs.quality >= 0 && !ctx.quality.lean && !ctx.params.has('q') && prefs.quality !== ctx.quality.level) api().set({ quality: prefs.quality }); if (prefs.vehicle && prefs.vehicle !== ctx.player.vehicle) ctx.bus.emit('vehicle', { id: prefs.vehicle }); if (ctx.params.get('ui') !== '0') document.title = SECTION ? 'Ride Hyderabad · ' + LAND[0].name : 'Ride Hyderabad' }
    if (began) bar.update(now, ctx.player)
    if (!MIYAPUR && began && !told && ctx.quality.device && document.getElementById('ui')!.style.opacity !== '0') { told = true; hud.larger() }
    if (pads) pad(ctx, dt)
    if (postcards?.update() || cricket?.update()) return
    if (photo.on) { photo.update(dt); return } if (layer()) { if (nav.busy) nav.update(dt, ctx.player, ctx.player.vehicle, false); return }
    day.update(_dt); hud.update(dt, ctx, now); touch?.foot(foot.on, foot.can, foot.bat, Math.abs(ctx.player.speed) < .6); tick5 += dt; const slow = tick5 > .2; if (slow) tick5 = 0
    if (nav.dest && !game.goal && ctx.input.pressed('KeyX')) hud.drop()
    if (nav.dest && nav.update(dt, ctx.player, ctx.player.vehicle, slow)) { const n = nav.dest.name; go(ctx, null); if (!game.ready) hud.arrive(n); else hud.toast(`You have reached ${n}`) }
    if (later && began) { const f = later; later = null; setTimeout(() => void f().catch(e => console.warn('[ui] names', e)), 3000) }
    if (!slow) return; const g = game.goal
    postcards?.locate()
    cricket?.locate()
    if ((g ? g.routeV * 2 + 1 : 0) !== goalV) { goalV = g ? g.routeV * 2 + 1 : 0; const l = g && g.routeN ? g.route.slice(0, g.routeN * 2) : null; map.send({ t: 'route', id: 0, pts: l, at: 0 }, l ? [l.buffer] : undefined); if (g || !nav.dest) map.send({ t: 'dest', x: g?.x ?? 0, z: g?.z ?? 0, on: !!g }) }
    if (game.v !== pinsV) { pinsV = game.v; map.pins(game.pins.map(p => ({ kind: p.kind, id: p.id, name: p.name, x: p.x, z: p.z, done: p.done }))) }
  },
  stats: (): Record<string, number> => off || !map ? {} : { writes: stat.writes, posts: map.sent, worker: map.worker ? 1 : 0 },
}
export default sys
