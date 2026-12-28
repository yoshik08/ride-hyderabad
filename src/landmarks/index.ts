import { Group, type Mesh } from 'three/webgpu'
import { Mesher } from '../core/mesh'
import { running } from '../core/engine'
import { LAYER, type Ctx, type System } from '../core/types'
import type { Solids } from '../core/solids'
import { HAND, trim } from './hand'
import { LIMIT, covers, next, owed as owes, plan, spot, type Eye, type Spot } from './plan'
import { Massings } from './massing'
/**
 * A hand-modelled place. Lives in src/landmarks/<id>/index.ts as the default export and is picked up by itself.
 * Model in local metres round `at` (x east, y up from the ground height at `at`, z south).
 */
export interface Landmark {
  id: string; name: string; /** centre in world metres */ at: [number, number]; /** radius that holds all of it */ r: number
  /** the massing, always loaded: at most 3,000 triangles, right silhouette and colours */ far(m: Mesher, ctx: Ctx, y: number): void
  /** everything, built when the rider is within `reach` (default 450 m); replaces far() */ near(m: Mesher, ctx: Ctx, y: number): void
  /**
   * More of near() and of close(), in pieces of the same form, all into the same Mesher: near() runs first, then these in order. During the ride they are
   * spread over frames, about 2 ms each frame, and a piece is never cut, so make one piece per building or per floor band, best under 2 ms.
   */
  parts?: Part[]; closeParts?: Part[]
  /** a small amount of extra detail within `closeReach` (default 120 m), added on top of near() */ close?(m: Mesher, ctx: Ctx, y: number): void
  reach?: number; closeReach?: number
  /** walls and posts, in world metres */ solids?(s: Solids, ctx: Ctx, y: number): void
  /** movement, only called while near */ update?(dt: number, ctx: Ctx): void
  /** anything Mesher cannot do (own meshes); returned group is shown while near */ extra?(ctx: Ctx, y: number): Promise<Group> | Group
}
export type Part = (m: Mesher, ctx: Ctx, y: number) => void
import { GACHIBOWLI, MIYAPUR } from '../districts/active.ts'
const found = GACHIBOWLI ? import.meta.glob<{ default: Landmark; each?: Landmark[] }>('../districts/gachibowli/landmarks/*/index.ts') : MIYAPUR ? import.meta.glob<{ default: Landmark; each?: Landmark[] }>('../districts/miyapur/landmarks/*/index.ts') : import.meta.glob<{ default: Landmark; /** several places from one folder, each loaded for itself, instead of the default */ each?: Landmark[] }>('./*/index.ts')
interface Live { l: Landmark; /** near(), then its parts; the same for close */ pieces: Part[]; more: Part[]; y: number; far: Group; near: Group | null; close: Group | null; level: number; busy: boolean; ms: number; tris: [number, number, number]; /** plan.ts */ cells: number[] }
const all: Live[] = []
const group = (ctx: Ctx, l: Landmark, y: number, f: (m: Mesher) => void, name: string, shadow: number) => { const m = new Mesher(); f(m); return grouped(ctx, l, y, m, name, shadow) }
const grouped = (ctx: Ctx, l: Landmark, y: number, m: Mesher, name: string, shadow: number) => {
  const g = new Group(); g.name = name; g.position.set(l.at[0], y, l.at[1]); g.updateMatrixWorld(true); g.matrixAutoUpdate = false
  for (const k of ctx.mats.meshes(m.out(), name)) { k.layers.enable(shadow); if (shadow === LAYER.SHADOW_NEAR) k.layers.enable(LAYER.SHADOW_FAR); g.add(k); k.updateMatrixWorld(true) } return { g, tris: m.tris }
}
const SLICE = 2, frame = () => new Promise<void>(f => requestAnimationFrame(() => f()))
/** During the ride: the geometry a slice a frame, then the materials beside the ride. What it replaces stays until this is done. */
const slowly = async (ctx: Ctx, v: Live, pieces: Part[], name: string, ready = async (g: Group) => { await running.engine?.prepare(g) }) => {
  const m = new Mesher(); let end = performance.now() + SLICE, ms = 0
  for (const f of pieces) { if (performance.now() > end) { await frame(); end = performance.now() + SLICE } const t = performance.now(); f(m, ctx, v.y); ms += performance.now() - t }
  await frame(); const t = performance.now(), r = grouped(ctx, v.l, v.y, m, name, LAYER.SHADOW_NEAR); v.ms = ms + performance.now() - t; await ready(r.g); return r
}
/**
 * One place at a time, the best to see first, and a limit on the triangles of all places together, 400,000 at quality 2 (plan.ts); the massings of all places are drawn together (massing.ts). ?lmplan=470 sets
 * another limit, in thousands; ?lmplan=0 is the way back: everything within its reach stands, each place for itself.
 */
const spots: Spot[] = [], live = new Map<Spot, Live>(), eye: Eye = { x: 0, z: 0, dx: 0, dz: -1, half: 0.9, vx: 0, vz: 0 }; let building = false, sum = 0, most = 0, massings: Massings | null = null
/** What was built goes to the GPU mesh by mesh, a frame for each: one place is up to 4 MB, the most for one mesh. */
const upload = async (g: Group) => { for (const k of g.children) { await running.engine?.prepare(k); await frame() } }
const steer = (dt: number, ctx: Ctx) => {
  const p = ctx.player, C = ctx.camera, ride = riding(), E = running.engine, show = (v: Live, on: boolean) => { massings!.show(v.far, on) }; if (!spots.length) for (const v of all) { const s = spot(v.l.id, v.l.at[0], v.l.at[1], v.l.r, v.l.reach, v.l.closeReach, v.more.length > 0, v.tris[0], v.cells); spots.push(s); live.set(s, v) }
  if (!ride || ctx.frame % 8 === 0) {
    for (const s of spots) { const v = live.get(s)!; s.level = v.close ? 2 : v.near ? 1 : 0 }
    const M = C.matrixWorld.elements, l = Math.hypot(M[8], M[10]) || 1, q = ctx.quality.level; eye.x = p.x; eye.z = p.z; eye.dx = -M[8] / l; eye.dz = -M[10] / l; eye.half = Math.atan(Math.tan(C.fov * Math.PI / 360) * C.aspect); eye.vx = p.vx; eye.vz = p.vz
    sum = plan(spots, eye, most * LIMIT[q] / LIMIT[2], ctx.time)
    const hand = ctx.quality.device ?? (ctx.quality.lean ? 'tablet' : null); if (hand && !q) { sum = trim(spots, sum, HAND[hand].limit, HAND[hand].calm)
      // The one shadow map reaches 44 m from the rider: houses farther off cast nothing into it that he would see.
      for (const s of spots) { const v = live.get(s)!; for (const g of [v.near, v.close]) if (g) for (const k of g.children) if (s.gap < 45) k.layers.enable(LAYER.SHADOW_NEAR); else k.layers.disable(LAYER.SHADOW_NEAR) } }
    for (const s of spots) { const v = live.get(s)!; if (s.want >= s.level || v.busy) continue
      drop(ctx, v.close); v.close = null; if (!s.want) { drop(ctx, v.near); v.near = null; show(v, true) } s.level = s.want }
  }
  // Behind the loading screen what must not appear before the rider's eyes comes first, and the screen waits for it.
  const lacks = !ride && spots.some(s => owes(s) || live.get(s)!.busy); if (E && lacks !== owed) { owed = lacks; E.pending += lacks ? 1 : -1 }
  for (const s of spots) s.busy = live.get(s)!.busy
  const s = building ? null : next(spots, lacks), v = s && live.get(s)!
  if (s && v) {
    const near = !v.near, pieces = near ? v.pieces : v.more, name = v.l.id + (near ? '' : ':close'), stand = (n: { g: Group; tris: number }) => { v.tris[near ? 1 : 2] = n.tris; ctx.scene.add(n.g); if (near) { v.near = n.g; show(v, false); s.near = n.tris } else { v.close = n.g; s.close = n.tris } s.level = near ? 1 : 2 }
    const failed = () => { if (near) v.near ??= new Group(); else v.close ??= new Group(); s.level = near ? 1 : 2 } // not tried again; its massing stays
    if (ride) { building = true; job(v, near ? 'near' : 'close', async () => { try { stand(await slowly(ctx, v, pieces, name, upload)) } catch (e) { failed(); throw e } finally { building = false } if (near) await extra(ctx, v) }) }
    else { const t = performance.now(); try { stand(group(ctx, v.l, v.y, m => { for (const f of pieces) f(m, ctx, v.y) }, name, LAYER.SHADOW_NEAR)) } catch (e) { console.error(`[landmark ${v.l.id}] ${near ? 'near' : 'close'}`, e); failed() }
      v.ms = performance.now() - t; if (near && v.l.extra) { if (E) job(v, 'extra', () => extra(ctx, v)); else { v.busy = true; extra(ctx, v).catch(e => console.error(`[landmark ${v.l.id}] extra`, e)).finally(() => { v.busy = false }) } } }
  }
  for (const v of all) if (v.near && v.l.update) try { v.l.update(dt, ctx) } catch (e) { if (ctx.frame % 600 === 0) console.error(`[landmark ${v.l.id}] update`, e) }
}
const riding = () => document.documentElement.dataset.ready === '1' && running.engine !== null
/** Runs one job for a landmark at a time and lets pictures wait for it. */
const job = (v: Live, what: string, f: () => Promise<void>) => { const E = running.engine!; v.busy = true; E.pending++; f().catch(e => console.error(`[landmark ${v.l.id}] ${what}`, e)).finally(() => { v.busy = false; E.pending-- }) }
const extra = async (ctx: Ctx, v: Live) => { if (!v.l.extra) return; const g = await v.l.extra(ctx, v.y); await running.engine?.prepare(g); if (v.near) { v.near.add(g); g.updateMatrixWorld(true) } }
/** Before the ride begins, what stands within this many metres of the rider is built first, near and close parts, and the loading screen waits for it: a sign beside the road must not pop up. */
const FIRST = 60; let owed = false
/** Those whose `extra` paints a sheet of pictures. */
const BOARDS = new Set(['inorbit', 'sarath-city', 'tube-bridge'])
const drop = (ctx: Ctx, g: Group | null) => { if (!g) return; ctx.scene.remove(g); g.traverse(o => (o as Mesh).geometry?.dispose()) }
const sys: System = {
  name: 'landmarks', first: true,
  async init(ctx) {
    const flag = ctx.params.get('lmplan') ?? '400', far: Group[] = []; most = 1e3 * (+flag === 1 ? 400 : +flag || 0)
    const want = (ctx.params.get('lm') ?? '').split(',').filter(Boolean)
    for (const p of Object.keys(found)) {
      const id = p.split('/').at(-2)!; if (want.length && !want.includes(id)) continue
      let mod; try { mod = await found[p]() } catch (e) { console.error(`[landmark ${id}]`, e); continue }
      for (const l of mod.each ?? [mod.default]) try { const y = ctx.ground.base(l.at[0], l.at[1]), f = group(ctx, l, y, m => l.far(m, ctx, y), l.id + ':far', LAYER.SHADOW_FAR); ctx.scene.add(f.g); if (most) { f.g.visible = false; far.push(f.g) } ctx.solids.begin('lm:' + l.id); l.solids?.(ctx.solids, ctx, y); ctx.solids.end(); all.push({ l, pieces: [l.near.bind(l), ...l.parts ?? []], more: [...l.close ? [l.close.bind(l)] : [], ...l.closeParts ?? []], y, far: f.g, near: null, close: null, level: 0, busy: false, ms: 0, tris: [f.tris, 0, 0], cells: most ? covers((f.g.children as Mesh[]).map(k => ({ pos: k.geometry.attributes.position.array, index: k.geometry.index!.array })), l.at[0], l.at[1]) : [] }) } catch (e) { ctx.solids.end(); console.error(`[landmark ${l?.id ?? id}]`, e) }
    }
    // Pictures and shader of their own: made when the rider came near, they stopped the ride for 40 and then 75 ms, always at the same place. On a computer the first set is made here and stays hidden in the scene, so
    // that everything is on the graphics chip before the ride (core/warm.ts draws one of every kind) and stays there.
    if (!ctx.quality.device && ctx.params.get('boards') !== '0') { const keep = new Group(); keep.name = 'landmark boards'; keep.visible = false; for (const v of all) if (BOARDS.has(v.l.id) && v.l.extra) try { keep.add(await v.l.extra(ctx, v.y)) } catch (e) { console.warn(`[landmark ${v.l.id}] boards are made later`, e) } ctx.scene.add(keep) }
    if (most) { await null; massings = new Massings(ctx, far) } // hidden until here, so nothing was sent to the GPU yet; the cable bridge finds its massing in the scene and paints it a moment after it was made
  },
  update(dt, ctx) {
    if (massings) return steer(dt, ctx)
    const p = ctx.player, away = (v: Live) => Math.hypot(p.x - v.l.at[0], p.z - v.l.at[1]) - v.l.r; let work = false
    const lacks = !riding() && all.some(v => away(v) < Math.min(FIRST, v.l.closeReach ?? 120) && (!v.near || v.busy || v.more.length > 0 && !v.close)); if (running.engine && lacks !== owed) { owed = lacks; running.engine.pending += lacks ? 1 : -1 }
    for (const v of all) {
      const d = away(v); if (lacks && d >= FIRST) continue; const reach = v.l.reach ?? 450, close = v.l.closeReach ?? 120
      if (!v.near && d < reach && !v.busy && !work) {
        work = true
        if (riding()) job(v, 'near', async () => { try { const n = await slowly(ctx, v, v.pieces, v.l.id); v.near = n.g; v.tris[1] = n.tris; ctx.scene.add(n.g); v.far.visible = false } catch (e) { v.near = new Group(); throw e } await extra(ctx, v) })
        else {
          const t = performance.now(); try { const n = group(ctx, v.l, v.y, m => { for (const f of v.pieces) f(m, ctx, v.y) }, v.l.id, LAYER.SHADOW_NEAR); v.near = n.g; v.tris[1] = n.tris; ctx.scene.add(n.g); v.far.visible = false } catch (e) { console.error(`[landmark ${v.l.id}] near`, e); v.near = new Group() }
          v.ms = performance.now() - t; if (v.l.extra) { if (running.engine) job(v, 'extra', () => extra(ctx, v)); else { v.busy = true; extra(ctx, v).catch(e => console.error(`[landmark ${v.l.id}] extra`, e)).finally(() => { v.busy = false }) } } // the loading screen waits for it
        }
      } else if (v.near && d > reach + 80 && !v.busy) { drop(ctx, v.near); v.near = null; v.far.visible = true; drop(ctx, v.close); v.close = null }
      if (v.near && v.more.length && !v.close && d < close && !work && !v.busy) {
        work = true
        if (riding()) job(v, 'close', async () => { try { const c = await slowly(ctx, v, v.more, v.l.id + ':close'); v.close = c.g; v.tris[2] = c.tris; ctx.scene.add(c.g) } catch (e) { v.close = new Group(); throw e } })
        else try { const c = group(ctx, v.l, v.y, m => { for (const f of v.more) f(m, ctx, v.y) }, v.l.id + ':close', LAYER.SHADOW_NEAR); v.close = c.g; v.tris[2] = c.tris; ctx.scene.add(c.g) } catch (e) { console.error(`[landmark ${v.l.id}] close`, e); v.close = new Group() }
      } else if (v.close && d > close + 40) { drop(ctx, v.close); v.close = null }
      if (v.near && v.l.update) try { v.l.update(dt, ctx) } catch (e) { if (ctx.frame % 600 === 0) console.error(`[landmark ${v.l.id}] update`, e) }
    }
  },
  stats: () => Object.fromEntries([...spots.length ? [['planned', Math.round(sum)]] : [], ...all.flatMap(v => [[v.l.id + '.tris', v.near ? v.tris[1] + (v.close ? v.tris[2] : 0) : v.tris[0]], [v.l.id + '.buildMs', Math.round(v.ms)]])]),
}
export default sys
