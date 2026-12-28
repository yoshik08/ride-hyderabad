import { Assets } from './assets'
import { samples, shown } from './warm'
import { Bus } from './bus'
import { device, facts, strong } from './device'
import { Engine } from './engine'
import { Env } from './env'
import { clamp, headingDir, toLat, toLon, toX, toZ, within } from './geo'
import { mergeDecks, mergeHeights, mergeRoads, type HeightMeta, type RoadFile } from './land'
import { Ground } from './ground'
import { Input } from './input'
import { Mats } from './mats'
import { Movers } from './movers'
import { Quality } from './quality'
import { Rescue } from './rescue'
import { Ahead } from './ahead'
import { prefs } from '../ui/prefs'
import { live, type Live } from './live'
import { game } from '../game/store'
import { loadSystems, type Loaded } from './registry'
import { RoadGraph } from './roads'
import { Dive } from './intro-dive'
import { Rng } from './rng'
import { Solids } from './solids'
import { Stream } from './stream'
import type { Ctx, System } from './types'

import { LAND, start, MIYAPUR } from '../districts/active.ts'

const home = start
const FIXED = 1 / 120
const params = new URLSearchParams(location.search), num = (k: string, d: number) => { const v = parseFloat(params.get(k) ?? ''); return Number.isFinite(v) ? v : d }
const cover = document.getElementById('cover')!, coverText = document.getElementById('cover-text')!
const say = (t: string) => { coverText.textContent = t }
/** The loading bar reads the number out of this text. The hundred is shared out by time, so that a second of waiting is about the same length everywhere: on a first visit systems take 4.1 s,
 * streets 0.9, the first picture 2.0, one of every material 6.2, the rest of the shaders 0.5, the first pictures 2.6 (24 December, start and bridge). Never backwards. */
let bar = 0; const part = (from: number, to: number, done: number, what: string) => { bar = Math.max(bar, from + (to - from) * Math.min(1, done || 0)); say(`Loading ${Math.floor(bar)}% (${what})`) }
const canvas = document.getElementById('view') as HTMLCanvasElement
const errors: string[] = []; addEventListener('error', e => errors.push(String(e.message))); addEventListener('unhandledrejection', e => errors.push('promise: ' + String(e.reason)))

let counted: Live | null = null // the visit, for the counter at /live
async function boot() {
  const t0 = performance.now(), marks: Record<string, number> = {}, mark = (k: string) => { marks[k] = Math.round(performance.now() - t0) }
  const known = facts(), hand = params.get('device') === 'desk' ? null : device(known) // phone, tablet or null
  const rescue = new Rescue(params, known.memory, !!hand), lean = rescue.lean, back = rescue.back; if (rescue.stuck) { rescue.halt(); return } if (lean) console.warn('[rescue] lighter picture', lean, JSON.stringify(rescue.machine))
  const visit = counted = live(hand ?? 'computer', lean)
  const quiet = !!hand && lean === 2; if (quiet) { params.set('skip', [params.get('skip'), 'traffic,people'].filter(Boolean).join(',')); params.set('gl', '1') } // the last try of a phone: a city without crowds, drawn the older way. Both together need a fifth less (docs/STATUS.md)
  if (!params.has('veg')) params.set('veg', hand || lean ? 'cut,cull' : 'cull,sort') // the shorter reach of plants in src/veg/limits.ts; `cull` and `sort`: the near shadow map is only given the plants it can see, so that its list has room for all of them, and near plants are drawn before those behind them. ?veg=all without
  const quality = new Quality(); quality.strong = params.has('rich') ? params.get('rich') !== '0' : strong(known); quality.extra = params.has('extra') ? params.get('extra') !== '0' : prefs.extra; quality.on(hand, known.memory, lean, quality.strong && prefs.quality < 0); quality.small = params.has('small') ? params.get('small') !== '0' : Quality.small(hand, known.memory, lean, prefs.quality, quality.rich); quality.level = lean ? 0 : clamp(num('q', Quality.guess(!!hand, navigator.hardwareConcurrency || 4)), 0, 3) as 0 | 1 | 2 | 3; quality.auto = params.get('auto') !== '0' && (!!lean || !params.has('q'))
  const engine = new Engine(canvas), env = new Env(), assets = new Assets(), ground = new Ground(), roads = new RoadGraph()
  env.hour = num('hour', back?.hour ?? (MIYAPUR ? 8.25 : 16.4)); engine.chipLost = why => { visit.lost(); rescue.lost(why) }; env.wet = num('wet', 0); env.rain = num('rain', 0); env.cloud = num('cloud', 0.35)
  const ctx = { scene: engine.scene, camera: engine.camera, quality, bus: new Bus(), input: new Input(canvas), assets, env, ground, solids: new Solids(), roads, movers: new Movers(), mats: new Mats(env), rng: (s: number) => new Rng(s), time: 0, frame: 0, alpha: 1, params, player: { x: 0, y: 0, z: 0, heading: 0, speed: 0, lean: 0, vehicle: 'bullet', mode: 'ride', vx: 0, vy: 0, vz: 0 } } as unknown as Ctx & { mats: Mats }
  if (hand && !lean && !params.has('only') && num('ahead', 4) > 0) assets.ahead = new Ahead(quality.small, (params.get('skip') ?? '').split(','), p => assets.early(p), num('ahead', 4)) // four files at once ahead of need; ?ahead=0 without, ?ahead=8 so many at once
  // Map data and graphics start together.
  const soft = async (k: string, f: () => Promise<void>) => { try { await f() } catch (e) { errors.push(`${k}: ${e}`); console.warn(`[data] ${k} missing`, e) } }
  await Promise.all([
    engine.init(ctx),
    soft('height', async () => { const [metas, grids] = await Promise.all([assets.each<HeightMeta>('world/height.json'), assets.eachBin('world/height.bin')]), all = mergeHeights(metas.flatMap((meta, i) => meta && grids[i] ? [{ meta, h: new Int16Array(grids[i]!) }] : [])); ground.setHeights(all.meta, all.h) }),
    // Roads and decks of one area belong together, for decks name roads by number: an area that lacks one of the two stays without both.
    soft('roads', async () => { const [r, d] = await Promise.all([assets.each<RoadFile>('world/roads.json'), assets.each<any[]>('world/decks.json').catch(e => { console.warn('[data] decks missing', e); return [] })]), have = r.map((q, i) => i === 0 || !!q && !!d[i]), all = mergeRoads(r.filter((_, i) => have[i]) as RoadFile[]); roads.from = LAND.map((_, i) => have[i] ? all.from[have.slice(0, i).filter(Boolean).length] : null); roads.load(all); ground.setDecks(mergeDecks(d.filter((_, i) => have[i]).map(q => q ?? []), all.from)) }),
  ])
  ;(ctx as any).renderer = engine.renderer; (ctx as any).mats.attach?.(ctx); mark('data')
  const p = ctx.player, ll = (params.get('ll') ?? back?.ll ?? '').split(',').map(Number); rescue.where = () => Number.isFinite(p.x) && (p.x || p.z) ? { ll: [toLat(p.z).toFixed(6), toLon(p.x).toFixed(6), p.heading.toFixed(0)].join(), y: +p.y.toFixed(1), hour: +env.hour.toFixed(2) } : {}
  const put = (lat: number, lon: number, heading: number, yHint = 1e9) => { const q = within(toX(lon), toZ(lat), 5); p.x = q.x; p.z = q.z; p.heading = heading; p.y = ground.at(p.x, p.z, yHint).y; p.vx = p.vy = p.vz = p.speed = 0; p.mode = view === 'free' ? 'free' : 'ride' }
  let view = params.get('view') ?? 'ride'; if (ll.length >= 2 && ll.every(Number.isFinite)) put(ll[0], ll[1], ll[2] ?? 0, num('y', params.has('ll') ? 1e9 : back?.y ?? 1e9)); else put(home.lat, home.lon, home.heading)
  env.update(0, 0)
  const loaded: Loaded[] = await loadSystems(ctx, (d, n, name) => part(0, 25, d / n, name), () => assets.ahead?.start()); mark('systems'); part(25, 31, 0, 'streets')
  const systems = loaded.filter(l => l.ok && l.sys).map(l => l.sys!) as System[], stream = new Stream(ctx); stream.systems = systems.filter(s => s.tile)
  const fix = systems.filter(s => s.fixed), upd = systems.filter(s => s.update), bad = new Map<string, number>()
  const guard = (s: System, f: () => void) => { try { f() } catch (e) { const n = (bad.get(s.name) ?? 0) + 1; bad.set(s.name, n); if (n < 4) console.error(`[${s.name}]`, e) } }
  stream.plan(true); stream.pump(6); await stream.settled(quality.p.near); mark('tiles')
  if (hand) await new Promise(f => setTimeout(f, 400)) // a breath for Safari to clear away what the start left behind, before the first picture needs room

  // Free camera: for pictures and tests, and the fallback when no bike system is loaded.
  let pitch = num('pitch', -4), alt = num('alt', 1.6), fov = num('fov', 0), frozen = params.get('freeze') === '1', acc = 0, last = performance.now(), smoothMs = 8, stepping = false
  const free = (dt: number) => {
    const i = ctx.input, v = (i.throttle - i.brake) * (i.held('ShiftLeft') ? 60 : 16); p.heading += i.steer * 70 * dt - 0; const d = headingDir(p.heading); const q = within(p.x + d.x * v * dt, p.z + d.z * v * dt); p.x = q.x; p.z = q.z; p.vx = d.x * v; p.vz = d.z * v; p.speed = v
    if (i.held('KeyE')) alt += 12 * dt; if (i.held('KeyQ')) alt -= 12 * dt; p.heading += i.lookX * 57; pitch = clamp(pitch - i.lookY * 57, -89, 89); i.lookX = i.lookY = 0
    p.y = ground.at(p.x, p.z, p.y + 1.2).y; ctx.camera.position.set(p.x, p.y + alt, p.z); const a = pitch * Math.PI / 180; ctx.camera.lookAt(p.x + d.x * Math.cos(a), p.y + alt + Math.sin(a), p.z + d.z * Math.cos(a)); if (fov && ctx.camera.fov !== fov) { ctx.camera.fov = fov; ctx.camera.updateProjectionMatrix() }
  }
  const hasBike = systems.some(s => s.name === 'bike')
  const cost: Record<string, number> = {}; const timed = (k: string, f: () => void) => { const t = performance.now(); f(); cost[k] = (cost[k] ?? 0) * 0.95 + (performance.now() - t) * 0.05 }
  let dive: Dive | null = null; const land = () => { dive?.stop(); dive = null } // from the loading picture down to the rider
  const frame = (dt: number, draw = true) => {
    ctx.input.poll(); const sim = frozen ? 0 : dt; ctx.time += sim; ctx.frame++
    env.update(sim, ctx.time); env.u.eye.value.copy(ctx.camera.position)
    acc = Math.min(acc + sim, 0.1); while (acc >= FIXED) { for (const s of fix) guard(s, () => s.fixed!(FIXED, ctx)); acc -= FIXED } ctx.alpha = acc / FIXED
    if (view === 'free' || !hasBike) free(sim || (view === 'free' ? dt : 0))
    for (const s of upd) timed(s.name, () => guard(s, () => s.update!(sim, ctx)))
    ctx.movers.flip() // what the systems just wrote is what physics and everybody else sees next
    stream.plan(); stream.pump(2); if (draw) { if (dive) { dive.pose(engine.camera, dt); env.u.eye.value.copy(engine.camera.position) } timed('render', () => engine.render(ctx)); if (dive && !dive.back(engine.camera)) dive = null } ctx.input.endFrame()
  }
  const times = new Float32Array(4096); let tn = 0, drawn = 0, away = false; addEventListener('blur', () => { away = params.get('bg') !== '1' }); addEventListener('focus', () => { away = false })
  let cap = +(params.get('cap') ?? 0) // frames a second at most, for pictures, so that they do not burn the machine; at least 60 while the city still loads
  let looks: (() => Promise<void>) | null = null // called right after a picture was drawn: a moment later the canvas is empty for whoever reads it
  const loop = (now: number) => {
    requestAnimationFrame(loop)
    if (stepping) { last = now; return }
    // Nothing is drawn that nobody would see: half the pace behind another window, and next to nothing while a screen of the interface is open. Everything else keeps ticking, so gamepads and searches go on.
    const rest = ctx.rest, limit = ctx.still ? Math.min(cap || 18, 18) : cap || (rest ? now < rest.till ? 60 : 30 : away ? 30 : prefs.frames === 999 ? 0 : prefs.frames || quality.pace)
    if (limit && now - last < 1000 / (stream.busy ? Math.max(limit, 60) : limit) - 0.5) return
    if (rest && now >= rest.till && now - drawn < rest.every) { last = now; frame(0, false); return } drawn = now
    const ms = now - last; last = now
    const c0 = performance.now()
    frame(Math.min(ms, 100) / 1000)
    if (looks) { const f = looks; looks = null; void f() }
    // A deliberately slow still must not lower the ride's adaptive quality.
    if (ctx.still || rest) return
    engine.cpuMs = engine.cpuMs * 0.95 + (performance.now() - c0) * 0.05
    if (ms < 250) { smoothMs = smoothMs * 0.92 + ms * 0.08; quality.see(ms); if ((!away && prefs.frames !== 60 || smoothMs > 18 && !away) && quality.tune(smoothMs)) { engine.resize(quality.p.pixelRatio * quality.scale); if (quality.eased) { quality.eased = false; ctx.bus.emit('quality', { level: quality.level }) } } } times[tn++ & 4095] = ms
  }
  addEventListener('resize', () => { engine.resize(quality.p.pixelRatio * quality.scale); if (ctx.rest) ctx.rest.till = Math.max(ctx.rest.till, performance.now() + 300) })
  // Everything that may come into view later is made now: first side by side for the multisampled target of the scene pass (the plain renderer.compileAsync
  // prepares for the canvas, and all of it was made again at first use), then by one real frame, which also covers shadows. Nobody can ask what is hidden
  // while nothing is drawn (the water does), so the answer is "no" for that moment.
  const r = engine.renderer as any, all = () => engine.cut.includes('warm') ? [] : samples(engine.scene)
  const every = async (kinds: ReturnType<typeof samples>, step?: (done: number) => void) => { const asked = r.isOccluded; try { await shown(kinds, () => engine.spares(async () => { r.isOccluded = () => false; try { if (step) r.compileAsync = (s: any, c: any, t: any) => { delete r.compileAsync; return r.compileAsync(s, c, t, (e: ProgressEvent) => step(e.loaded / e.total)) }; await (engine.scenePass as any).compileAsync(r) } finally { r.isOccluded = asked } engine.render(ctx); for (const q of systems) try { await q.warm?.(ctx) } catch (e) { console.warn(`[${q.name}] warm`, e) } })) } catch (e) { console.warn('[start] materials are made at first use', e) } }
  if (engine.beside) { // the first frame asks for what is in view, `every` for the rest, which is compiled once the loading screen has gone; then we wait for what is in view
    const tell = (done: number, of: number) => part(81, 84, done / of, 'light and materials'), painted = () => new Promise(f => setTimeout(f, 0))
    const began = performance.now(); part(31, 43, 0, 'light and materials'); await painted(); engine.onePass(engine.scene); frame(1 / 60); mark('asked'); part(43, 81, 0, 'light and materials'); await painted(); await every(all(), done => part(43, 81, done, 'light and materials')); mark('all asked'); await engine.compiled(tell); mark('compiled')
    // Riders, far tiles and the picture boards of landmarks come into the picture in the next few frames, and some systems do something once (where people walk: 37 ms). So go on until
    // ten frames in a row need nothing new and none takes long, for 8 s at most: nothing solid is missing at the start, and the first pictures of the ride do not stop.
    // A browser that knew the shaders from an earlier visit has each of them within milliseconds: there one picture does, after 0.4 s of play without
    // drawing, in which the systems do what they do once; and what is only in the lake's mirror is made here as well.
    // A slower processor needs longer than that to ask for them; that the answers came at once tells the same.
    if (performance.now() - began < 2500 || !hand && marks.compiled - marks['all asked'] < 400) { for (let i = 0; i < 8 || engine.jobs && i < 200; i++) { frame(i < 8 ? 1 / 20 : 0, false); if (engine.jobs) await new Promise(f => setTimeout(f, 0)) } engine.open(true); frame(1 / 60); await engine.compiled(tell) }
    else for (let calm = 0, from = performance.now(); calm < 10 && performance.now() < from + 8000;) { const t = performance.now(); part(84, 99, Math.max(calm / 10, (t - from) / 8000), 'first pictures'); frame(1 / 60); if (engine.making) { calm = 0; await engine.compiled(tell) } else { calm = engine.jobs || performance.now() - t > 20 ? 0 : calm + 1; await new Promise(f => setTimeout(f, 4)) } }
  } else { frame(1 / 60); await every(all()) }
  // The outer tiles, the last landmarks and their way to the graphics chip made stops of 60 to 120 ms in the first three seconds of the ride. So on a computer the loading screen stays until the
  // pictures come evenly: a quarter of a second without a long one and nothing left to fetch, 4 s at most. By the browser's own clock, because a wait for the chip shows only there; a tab in the background has none.
  if (!hand && params.get('calm') !== '0') for (let even = 0, from = performance.now(), last = from; even < 250 && performance.now() < from + 4000;) {
    await new Promise<void>(f => { const t = setTimeout(f, 100); requestAnimationFrame(() => { clearTimeout(t); f() }) }); const t = performance.now(), ms = t - last; last = t; part(97, 99, (t - from) / 4000, 'first pictures'); frame(1 / 60)
    even = ms > 20 || stream.busy || engine.jobs || engine.making ? 0 : even + ms
  }
  frame(1 / 60); const visible = !hand && await rescue.look(canvas) /* reading the picture back stops everything for 95 ms, so on a computer it is done here and not a second into the ride */; mark('first')
  const api = {
    ctx, engine, stream, systems: loaded, errors, marks, cost, times: () => { const n = Math.min(tn, 4096); return Array.from({ length: n }, (_, i) => times[(tn - n + i) & 4095]) }, clearTimes: () => { tn = 0 },
    ready: Promise.resolve(true), stats: () => { const i = engine.renderer.info; return { backend: engine.backend, fps: 1000 / smoothMs, ms: smoothMs, cpu: engine.cpuMs, gpu: engine.gpuMs, draws: (i.render as any).drawCalls, tris: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures, scale: quality.scale, level: quality.level, tiles: stream.live.size, busy: stream.busy, solids: ctx.solids.count, mb: +(assets.bytes / 1e6).toFixed(1), heap: Math.round(((performance as any).memory?.usedJSHeapSize ?? 0) / 1e6), lat: toLat(p.z), lon: toLon(p.x), y: p.y, heading: p.heading, speed: p.speed, mode: p.mode, failed: [...bad], parts: Object.fromEntries(systems.flatMap(s => Object.entries(s.stats?.() ?? {}).map(([k, v]) => [`${s.name}.${k}`, v]))) } },
    teleport: async (o: { lat: number; lon: number; heading?: number; y?: number }) => { land(); put(o.lat, o.lon, o.heading ?? 0, o.y); ctx.bus.emit('toast', { text: '' }); stream.plan(true); await stream.settled(quality.p.near) },
    drive: (o: { throttle?: number; brake?: number; steer?: number } | null) => { ctx.input.override = o }, step: (s: number) => { land(); stepping = true; for (let t = 0; t < s; t += 1 / 60) frame(1 / 60, false); frame(1 / 60); stepping = false }, freeze: (b: boolean) => { frozen = b },
    set: (o: { hour?: number; wet?: number; rain?: number; cloud?: number; quality?: number; rate?: number; view?: string; cap?: number; /** free camera, degrees and metres; fov 0 leaves it to the game */ pitch?: number; alt?: number; fov?: number }) => { if (o.pitch !== undefined) pitch = o.pitch; if (o.alt !== undefined) alt = o.alt; if (o.fov !== undefined && o.fov !== fov) { if (!o.fov) { ctx.camera.fov = 68; ctx.camera.updateProjectionMatrix() } fov = o.fov } if (o.hour !== undefined) env.hour = o.hour; if (o.wet !== undefined) env.wet = o.wet; if (o.rain !== undefined) env.rain = o.rain; if (o.cloud !== undefined) env.cloud = o.cloud; if (o.rate !== undefined) env.rate = o.rate; if (o.cap !== undefined) cap = o.cap; if (o.view) { view = o.view; p.mode = view === 'free' ? 'free' : 'ride'; ctx.bus.emit('view', { mode: view }) } if (o.quality !== undefined) { quality.level = o.quality as any; engine.resize(quality.p.pixelRatio * quality.scale); ctx.bus.emit('quality', { level: o.quality }) } },
  }
  ;(window as any).__hyd = api; dive = Dive.start(params); requestAnimationFrame(t => { last = t; loop(t) }); cover.classList.add('gone'); setTimeout(() => cover.remove(), 700); if (params.get('ui') === '0') document.getElementById('ui')!.style.visibility = 'hidden'
  engine.open(); mark('ready'); rescue.began(); const left = assets.ahead?.end(); if (left?.length) console.debug('[ahead] nobody asked for', left.join(' '))
  visit.began(() => ({ frames: ctx.frame, speed: p.speed, walking: p.mode === 'walk', jobs: game.ready ? game.jobsDone : null })); ctx.bus.on('place', e => visit.place(e.id)); ctx.bus.on('blast', () => visit.boom())
  // Something must be in the picture after a second, and if not, after three; a chip that fails without a word is found that way.
  const seen = async (again: boolean) => { if (document.hidden || await rescue.look(canvas)) return; again ? setTimeout(() => { looks = () => seen(false) }, 2000) : (visit.lost(), rescue.lost('nothing was drawn')) }; if (!visible) setTimeout(() => { looks = () => seen(true) }, 1000)
  if (quiet) setTimeout(() => ctx.bus.emit('toast', { text: 'A quiet city today', sub: 'This phone has too little memory for people and traffic.' }), 4000)
  else if (back && lean) setTimeout(() => ctx.bus.emit('toast', { text: 'Lighter picture', sub: 'This machine ran short of memory. The menu has the quality.' }), 4000)
  document.documentElement.dataset.ready = '1'; console.log('[ready]', JSON.stringify(marks), engine.backend)
}
boot().catch(e => { counted?.lost(); errors.push(String(e?.stack ?? e)); console.error(e); say(navigator.userAgent.includes('Headless') ? String(e) : 'Your browser could not start the game. Try the newest Chrome, Edge or Safari.'); document.documentElement.dataset.ready = 'failed' })
