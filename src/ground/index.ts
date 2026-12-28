import { letGo } from '../core/upload'
import { Box2, BufferAttribute, BufferGeometry, DataTexture, LinearFilter, Mesh, NoColorSpace, RGBAFormat, Sphere, UnsignedByteType, Vector2, Vector3 } from 'three/webgpu'
import { LAYER, type Ctx, type System } from '../core/types'
import { groundMaterials, type GroundMats } from './material'
import { FarGround } from './far'
import { workerName } from '../districts/active.ts'
import type { Packed } from './worker'
import { TEX_SETS, TexArrays } from '../core/texindex'
import { Spray } from './spray'
import { withRoads } from './deck'
import { toneOf } from './tones'
interface Slot { i: number; j: number; key: string; want: number; have: number; mesh: Mesh | null; tris: number; done: (() => void)[] }
const slots = new Map<string, Slot>(), queue: any[] = []
let mats: GroundMats, worker: Worker, far: FarGround, synth = false, lastUpdate = -1e9, src: DataTexture | null = null, loadMs = 0, buildMs = 0, built = 0, applyMs = 0, applyMax = 0, missing = 0, tex: TexArrays | null = null, full = false, sorted = false, spray: Spray | null = null, noise: Uint8Array | null = null
const chunks: { mesh: Mesh; fine: boolean; x: number; z: number; r: number }[] = [], waiting: ((v: void) => void)[] = []
const dst = new Vector2(), region = new Box2(new Vector2(0, 0), new Vector2(512, 512))
export function geometry(p: Packed) {
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(p.pos, 3)); g.setAttribute('normal', new BufferAttribute(p.nrm, 4, true)); g.setAttribute('ga', new BufferAttribute(p.a, 4, true)); g.setAttribute('gb', new BufferAttribute(p.b, 4, true)); g.setAttribute('gc', new BufferAttribute(p.c, 4, true)); g.setIndex(new BufferAttribute(p.index, 1))
  g.boundingSphere = new Sphere(new Vector3(p.sphere[0], p.sphere[1], p.sphere[2]), p.sphere[3]); return g
}
// For measuring: ?ground=2 draws with material2.ts, a trial version, when there is one in the folder. ?ground=both lets several versions take turns in one page (window.__ground).
let level = -1, alt: GroundMats | null = null; const nearOf = () => (alt ?? mats).ground, midOf = () => (alt ?? mats).mid, deckOf = () => (alt ?? mats).deck ?? nearOf()
const make = (p: Packed, name: string, near = true, deck = false) => { const m = new Mesh(geometry(p), deck ? deckOf() : near ? nearOf() : midOf()); m.name = name; m.matrixAutoUpdate = false; (m as any).static = true; m.receiveShadow = true; m.renderOrder = 400; return m }
const slot = (i: number, j: number, key: string) => { let s = slots.get(key); if (!s) slots.set(key, s = { i, j, key, want: -1, have: -1, mesh: null, tris: 0, done: [] }); return s }
const settle = (s: Slot) => { const d = s.done; s.done = []; for (const f of d) f() }
function drop(s: Slot, ctx: Ctx) { if (s.mesh) { ctx.scene.remove(s.mesh); letGo(s.mesh); s.mesh = null; s.tris = 0 } s.have = -1; far.cover(s.i, s.j, false) }
/** Puts one finished tile in place. Main thread cost: a few uploads, no loops. */
function apply(m: any, ctx: Ctx) {
  const s = slots.get(m.key); if (!s) return; if (s.want !== m.lod) { settle(s); return } // changed its mind while loading
  if (m.mesh) { const n = make(m.mesh, 'ground ' + s.key, m.lod === 0); ctx.scene.add(n); if (s.mesh) { ctx.scene.remove(s.mesh); letGo(s.mesh) } s.mesh = n; s.tris = m.mesh.ni / 3; far.cover(s.i, s.j, true) } else { missing++; if (s.mesh) drop(s, ctx) }
  s.have = m.lod; if (m.surf) ctx.ground.surf.set(s.key, m.surf)
  if (m.info) { // into the wrapped raster round the rider
    if (src) { (src.image as any).data = m.info; src.needsUpdate = true } else { src = new DataTexture(m.info, 512, 512, RGBAFormat, UnsignedByteType); src.magFilter = src.minFilter = LinearFilter; src.generateMipmaps = false; src.colorSpace = NoColorSpace; src.needsUpdate = true }
    dst.set((((s.i % 4) + 4) % 4) * 512, (((s.j % 4) + 4) % 4) * 512); ctx.renderer.copyTextureToTexture(src, mats.info as any, region, dst)
  }
  settle(s)
}
const sys: System = {
  name: 'ground', first: true,
  async init(ctx) {
    synth = ctx.params.has('synth'); sorted = ctx.params.has('gsort'); { const g = ctx.params.get('ground'), trial = (import.meta.glob<typeof import('./material')>('./material2.ts') as Record<string, (() => Promise<typeof import('./material')>) | undefined>)['./material2.ts'], make2 = trial && g ? (await trial()).groundMaterials : groundMaterials; mats = g === '2' ? make2(ctx) : groundMaterials(ctx)
      if (g === 'both') (window as any).__ground = { mats, add: (gx: string, shipped = false) => { ctx.params.set('gx', gx); const m = (shipped ? groundMaterials : make2)(ctx); ctx.params.delete('gx'); if (noise) m.setNoise(noise); ctx.renderer.copyTextureToTexture(mats.info as any, m.info as any); m.u.info.value = mats.u.info.value; m.full(true); return m }, use: (m: GroundMats | null) => { alt = m; for (const s of slots.values()) if (s.mesh) s.mesh.material = s.have === 0 ? nearOf() : midOf(); for (const c of chunks) c.mesh.material = c.fine || Math.hypot(c.x - ctx.player.x, c.z - ctx.player.z) - c.r < 180 ? deckOf() : midOf() } } }
    far = new FarGround(ctx, mats); worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: workerName('ground') })
    const g = ctx.ground, base = ctx.assets.worldBase(), edges = ctx.roads.edges
    worker.onmessage = ev => {
      const m = ev.data
      if (m.t === 'noise') { noise = m.data; mats.setNoise(m.data) } else if (m.t === 'decks') {
        for (const c of m.chunks) { const k = make(c.mesh, c.cable ? 'deck detail' : 'deck', true, true); if (!c.cable) { k.castShadow = true; k.layers.enable(LAYER.SHADOW_NEAR); k.layers.enable(LAYER.SHADOW_FAR) } k.visible = !c.cable; ctx.scene.add(k); const q = c.mesh.sphere; chunks.push({ mesh: k, fine: c.cable, x: q[0], z: q[2], r: q[3] }) }
        ctx.solids.begin('ground:decks'); const w = m.walls; for (let k = 0; k < w.length; k += 6) ctx.solids.addWall(w[k], w[k + 1], w[k + 2], w[k + 3], w[k + 4], w[k + 5]); const p = m.posts; for (let k = 0; k < p.length; k += 5) ctx.solids.addCircle(p[k], p[k + 1], p[k + 2], p[k + 3], p[k + 4]); ctx.solids.end()
        for (const f of waiting) f(); waiting.length = 0
      } else if (m.t === 'tile') { m.key = `${m.i}_${m.j}`; ctx.assets.bytes += m.bytes; loadMs += m.load; buildMs += m.build; built++; if (performance.now() - lastUpdate > 80) apply(m, ctx); else queue.push(m) }
      else if (m.t === 'error') { console.error('[ground worker]', m.of, m.i, m.j, m.text); const s = slots.get(`${m.i}_${m.j}`); if (s) settle(s); if (m.of === 'init') { for (const f of waiting) f(); waiting.length = 0 } }
    }
    worker.onerror = e => { console.error('[ground worker]', e.message); for (const f of waiting) f(); waiting.length = 0; for (const s of slots.values()) settle(s) }
    ctx.assets.json('world/water.json').then((b: { y: number; rings: [number, number][][] }[]) => { const a = b[0]?.rings[0]; if (!a) return; const x = a.map(p => p[0]), z = a.map(p => p[1]); mats.u.lake.value.set(Math.min(...x) - 15, Math.min(...z) - 15, Math.max(...x) + 15, Math.max(...z) + 15); mats.u.lakeY.value = b[0].y }).catch(() => {}) // the lake is the first body; without the file its shore is dry ground
    const flatEdges = edges.map(e => ({ pts: e.pts, w: e.w, cls: e.cls, surf: e.surf ?? 1, oneway: e.oneway, flat: !e.bridge && !e.tunnel && !(e.layer > 0), a: e.a, b: e.b, tone: toneOf(e) })), h = g.h.slice()
    const ready = new Promise<void>(r => waiting.push(r))
    worker.postMessage({ t: 'init', base, synth, fit: ctx.params.has('fit') /* near ground follows the grid that feet stand on: a trial until it was seen and timed */, light: (ctx.params.get('gx') ?? '').split('-').includes('aerial'), H: { x0: g.x0, z0: g.z0, nx: g.nx, nz: g.nz, step: g.step }, h, edges: flatEdges, decks: synth ? [] : withRoads(g.decks, edges), under: flatEdges.filter(e => e.flat && e.cls !== 'foot') }, [h.buffer])
    // Texture arrays: core/mats.ts loads them. The road wants its first part (asphalt, pavers, kerbs) in the first picture; the rest may come later (standin.ts).
    const M = ctx.mats as any; mats.full(false)
    if (M.ready && typeof M.attach === 'function') { const t0 = performance.now(); while (!M.ready.value && ctx.assets.pending > 0 && performance.now() - t0 < 20000) await new Promise(r => setTimeout(r, 25)) }
    else { const t = await TexArrays.open(ctx.renderer, TEX_SETS.solid, p => ctx.assets.url(p), ctx.quality.level === 0).catch(e => { console.error('[ground] textures', e); return null }), r = ctx.renderer as any; if (t) { /* all of it goes up before pump() marks single layers */ r.initTexture(t.a); r.initTexture(t.b); M.colorTex.value = t.a; M.normalTex.value = t.b; tex = t } }
    await Promise.all([ready, far.init()]); if (ctx.quality.level > 0 && ctx.movers) spray = new Spray(ctx, noise!)
  },
  tile(t, on, ctx) {
    const s = slot(t.i, t.j, t.key), lod = on ? t.lod : -1; s.want = lod
    if (lod !== 0) ctx.ground.surf.delete(t.key)
    if (lod < 0 || lod === 2) { if (s.mesh || s.have !== lod) drop(s, ctx); s.have = lod; settle(s); return }
    if (s.have === lod) return
    worker.postMessage({ t: 'tile', i: t.i, j: t.j, lod }); return new Promise<void>(r => s.done.push(r))
  },
  update(dt, ctx) {
    lastUpdate = performance.now(); const p = ctx.player
    if (queue.length) { apply(queue.shift(), ctx); applyMs = performance.now() - lastUpdate; if (applyMs > applyMax) applyMax = applyMs }
    if (sorted && (ctx.frame & 7) === 0) { const near = (m: Mesh) => { const q = m.geometry.boundingSphere!; m.renderOrder = 400 + Math.min(9, Math.max(0, Math.hypot(q.center.x - p.x, q.center.z - p.z) - q.radius) / 400) }; for (const s of slots.values()) if (s.mesh) near(s.mesh); for (const c of chunks) near(c.mesh) } // ?gsort=1, for measuring
    if ((ctx.frame & 7) === 0) for (const c of chunks) { const d = Math.hypot(c.x - p.x, c.z - p.z) - c.r; if (c.fine) c.mesh.visible = d < 150; else { const m = d < 180 ? deckOf() : midOf(); if (c.mesh.material !== m) c.mesh.material = m } }
    // The rider's own lamp, for the glass beads in the paint.
    if (level !== ctx.quality.level) { level = ctx.quality.level; mats.u.detail.value = [0.02, 0.3, 1, 1][level] }
    const a = p.heading * Math.PI / 180, u = mats.u; u.head.value = p.mode === 'ride' ? Math.max(0, ctx.env.night - 0.2) * 1.25 : 0; u.headPos.value.set(p.x, p.y + 0.95, p.z); u.headDir.value.set(Math.sin(a) * 0.998, -0.06, -Math.cos(a) * 0.998)
    spray?.update(dt, ctx); mats.shade?.update(dt, ctx); far.update(ctx); if (tex && tex.pump()) tex = null; if (!full && !tex) { const M = ctx.mats as any; if (!M.ready || M.ready.value && !M.tex) { full = true; mats.full(true) } }
  },
  stats: () => { let t0 = 0, t1 = 0; for (const s of slots.values()) { if (s.have === 0) t0 += s.tris; else if (s.have === 1) t1 += s.tris } return { trisNear: t0, trisMid: t1, deckTris: chunks.reduce((n, c) => n + (c.mesh.geometry.index!.count / 3), 0), loadMs: Math.round(loadMs / Math.max(1, built)), buildMs: Math.round(buildMs / Math.max(1, built)), applyMax: +applyMax.toFixed(2), sprayBorn: spray?.born ?? 0, splashes: spray?.splashes ?? 0, queued: queue.length, missing } },
}
export default sys
