import { DoubleSide, DirectionalLight, GPUTimer, NoToneMapping, PCFShadowMap, PerspectiveCamera, RenderPipeline, Scene, StaticDrawUsage, WebGPURenderer, type PassNode } from 'three/webgpu'
import { pass, uniform, vec4 } from 'three/tsl'
import type { Ctx } from './types'
import { CityShadow, shadowSpec } from './shadows.ts'
import { Ao } from './ao.ts'
import { keepShaders, restStill, sendOnce } from './upload.ts'
import { around } from './around.ts'
import { develop, film } from '../sky/tone.ts'
import { Glow } from '../sky/glow.ts'
/** The buffers behind a geometry, each once. */
const buffers = (g: any): Set<any> => { const s = new Set<any>(); if (g.index) s.add(g.index); for (const k in g.attributes) { const a = g.attributes[k]; s.add(a.isInterleavedBufferAttribute ? a.data : a) } return s }
/** The one that runs, for systems that bring new things during the ride (`prepare`, `pending`). */
export const running: { engine: Engine | null } = { engine: null }
/** Renderer, camera, sun, picture pipeline and timing. */
/** By name what may come in during the first seconds of the ride; the same list is in tools/cold.mjs. Whole names: a pattern with "cable" once let the cable bridge come late. */
const SOFT = new Set(['grass', 'props cables', 'rain', 'rain crowns', 'road spray', 'bike-dust'])
export class Engine {
  /** soft contact shading, by default only at quality 3 (Preset.ao); ?ao=0 without, ?ao=1 full, ?ao=2 the cheaper form (?ao=debug, ?ao=debug2) */ ao: Ao | null = null
  /** told when the chip is gone or has no room left (rescue.ts) */ chipLost: (why: string) => void = () => {}
  renderer!: WebGPURenderer; scene = new Scene(); camera = new PerspectiveCamera(68, 1, 0.1, 7000); sun = new DirectionalLight(0xffffff, 3); shadow!: CityShadow
  pipe!: RenderPipeline; scenePass!: PassNode; bloomAmt = uniform(0); backend = ''; /** median of the newest 31 measurements: loading spikes leave no trace */ gpuMs = 0; /** newest single measurement */ gpuLast = 0; private gpuRing = new Float32Array(31); private gpuN = 0; cpuMs = 0; private timer: any = null; private timing = false; canvas: HTMLCanvasElement; film = film; /** parts switched off with ?cut=a,b for measuring */ cut: string[] = []; private env!: Ctx['env']; private fresh: { g: any; at: number }[] = []; /** megabytes of geometry let go after upload */ freed = 0; /** drawn again after that, a fault of whoever drew it */ lost: string[] = []
  constructor(canvas: HTMLCanvasElement) { this.canvas = canvas; running.engine = this }
  async init(ctx: Omit<Ctx, 'renderer'> & { renderer?: WebGPURenderer }) {
    const gl = ctx.params.has('gl'), q = ctx.quality.p
    const r = this.renderer = new WebGPURenderer({ canvas: this.canvas, antialias: false, reversedDepthBuffer: true, powerPreference: 'high-performance', forceWebGL: gl, alpha: false } as any)
    const gone = r.onDeviceLost.bind(r), wrong = r.onError.bind(r); r.onDeviceLost = (i: any) => { gone(i); this.chipLost(`${i.api} device lost: ${i.message}`) }; r.onError = (i: any) => { wrong(i); if (/OutOfMemory/i.test(i.type)) this.chipLost(`${i.api} out of memory: ${i.message}`) }
    await r.init(); this.backend = (r.backend as any).isWebGPUBackend ? 'webgpu' : 'webgl2'
    if (this.backend === 'webgpu' && ctx.params.get('beside') !== '0') this.compileBeside(); this.few = this.beside && ctx.params.get('few') === '1'
    r.toneMapping = NoToneMapping; (r as any).dithering = true // the film curve is in sky/tone.ts, applied once to the finished picture
    r.shadowMap.enabled = true; r.shadowMap.type = PCFShadowMap; r.info.autoReset = false
    this.scene.add(this.sun, this.sun.target); this.sun.castShadow = true
    const cut = this.cut = (ctx.params.get('cut') ?? '').split(','); this.shadow = new CityShadow(this.sun, shadowSpec(q.shadow), ctx.quality.level >= 2 && !cut.includes('soft')); this.shadow.env = ctx.env; for (let i = 0; i < 3; i++) if (cut.includes('c' + i)) this.shadow.skip.add(i); if (cut.includes('shadow')) this.sun.castShadow = false; this.env = ctx.env; (this.sun.shadow as any).shadowNode = this.shadow
    const how = ctx.params.get('ao'); if ((how === null ? q.ao : how !== '0') && !cut.includes('ao')) this.ao = new Ao(r, this.camera, ctx.env, ctx.quality, how ?? '')
    if (ctx.params.get('shade') !== '0') around(this.scene, ctx.env, ctx.params.get('shade'))
    this.scene.matrixWorldAutoUpdate = true; this.build(q.samples, q.bloom && !cut.includes('bloom'))
    if (this.backend === 'webgpu' && !cut.includes('lean')) this.lean(); if (ctx.quality.device) this.shed()
    if (!keepShaders(r)) console.warn('[engine] this three.js keeps its shaders another way: look at src/core/upload.ts')
    if (ctx.params.get('once') !== '0') sendOnce((r as any)._attributes) // ?once=0 is three.js' own way, for measuring
    // ?rest=1, a trial: half a millisecond less on the main thread. Off, because of four places compared (tests/ui-same.mjs) two once differed by 1.5 and 3 % and another time not at all.
    if (ctx.params.get('rest') === '1' && !restStill(r)) console.warn('[engine] this three.js looks after its objects another way: see src/core/upload.ts')
    try { this.timer = this.backend === 'webgpu' ? new (GPUTimer as any)(r) : null } catch { this.timer = null }
    this.resize(ctx.quality.p.pixelRatio * ctx.quality.scale)
  }
  build(samples: number, glow: boolean) {
    this.pipe = new RenderPipeline(this.renderer); const p = this.scenePass = pass(this.scene, this.camera, { samples } as any) as any
    const c: any = (p as any).getTextureNode('output'); const base = this.ao ? this.ao.over(p, c) : c.rgb, lit = glow ? base.add((new Glow(c) as any).rgb.mul(this.bloomAmt)) : base; this.pipe.outputNode = vec4(this.cut.includes('film') ? lit.mul(0.25) : develop(lit, this.env.u.exposure), 1) as any
  }
  /** things still being built or compiled beside the ride; pictures wait until it is 0 */ get pending() { return this.jobs + this.making + this.later.size } set pending(n: number) { this.jobs = n - this.making - this.later.size } /** the same without the shaders */ jobs = 0
  /** pipelines (a shader with its state) being compiled beside the game, and those finished so far */ making = 0; made = 0; /** ?beside=0 is the old way, one after the other at first use */ beside = false
  /** ?few=1, a trial until it has been looked at: fewer pipelines, and those that are only for cross-fades come after the loading screen */ few = false; private melt = new Set<object>()
  /** false while the pipelines for cross-fades are still missing: until then change from one level to the next at once, a thing that fades would not be drawn */ get fades() { return !this.melt.size }
  /** Transparent and two-sided: three.js draws that twice, back faces first, with a pipeline for each. Lights, marks and wires are flat and need no order; to be looked at: the visor. */
  onePass(root: any) { if (this.few) root.traverse((o: any) => { for (const m of [o.material].flat()) if (m?.transparent && m.side === DoubleSide) m.forceSinglePass = true }) }
  /** true while the loading screen is up: what the first view does not need is put off until it is gone */ private first = true; private later = new Map<object, () => void>()
  /**
   * For a first visitor no shader is compiled yet: the 110 pipelines of the start, made one after another in the first frame, took 20 s, and one made at once in the ride stops the picture
   * for up to 1.5 s, because the browser's GPU process does nothing else meanwhile. So they are made beside each other, and a thing is drawn as soon as its own is there: everything solid
   * and its shadow before the loading screen goes, grass, cables and the lake's mirror in the first seconds of the ride. Only pictures that are drawn once and then kept (clouds, ambient
   * light, what glass mirrors) still wait for theirs; far shadows and reflections are drawn again afterwards.
   */
  private compileBeside() {
    this.beside = true; const r = this.renderer as any, B = r.backend, P = r._pipelines, make = B.createRenderPipeline.bind(B), ready = P.isReady.bind(P)
    const inPicture = (o: any) => { const t = o.context?.textures; return o.scene === this.scene && (!t?.length || t[0] === (this.scenePass as any).renderTarget.texture) } // or in its shadows, whose map has no colour texture; not in the lake's mirror
    const melts = (o: any) => this.few && /-fade$/.test(o.material?.name ?? ''), soft = (o: any) => !inPicture(o) || SOFT.has(o.object?.name) || melts(o) // may come in during the first seconds of the ride; nothing solid may be missing, so that is waited for
    B.createRenderPipeline = (o: any, list: Promise<void>[] | null) => {
      const glass = !this.first && o.scene?.name === 'city reflection'; if (!list && o.scene !== this.scene && !glass) return make(o, null) // behind the loading screen the glass takes its reflections once: without a shader it would mirror black
      const key = o.pipeline, go = (l: Promise<void>[]) => { const n = l.length; make(o, l); for (let i = n; i < l.length; i++) { this.making++; const end = () => { this.made++; this.melt.delete(key); if (!--this.making) for (const c of this.shadow.cs) c.due = true; this.next() }; l[i].then(end, end) } }
      if (this.first && soft(o) && (this.spare || !list && !inPicture(o))) { if (melts(o)) this.melt.add(key); this.later.set(key, () => { try { go([]) } catch (e) { this.melt.delete(key); console.warn('[engine] no longer needed:', o.object?.name, e) } }) } else go(list ?? [])
    }
    // The shapes of the leaves (veg/material.ts) wait for the shader that lights them: alone they would be holes in the picture. Both are asked for together, and the small one is ready first.
    let lit = false
    P.isReady = (o: any) => { const n = o.object?.name; if (n === 'plants depth' && !lit && ready(o)) return false; if (ready(o)) { if (n === 'plants') lit = true; return true } const q = P.get(o).pipeline, job = this.later.get(q); if (job && !this.spare && inPicture(o)) { this.later.delete(q); job() } return false }
  }
  /** while true, what is asked for is not in view now: the soft part of it is made after the loading screen has gone */ private spare = false
  /** Those put off are begun one by one, 150 ms apart and at most three at a time: four begun together kept the picture waiting for 80 ms. */
  private next() { if (this.first || !this.later.size || this.making > 2 || performance.now() < this.begun + 150) return; this.begun = performance.now(); let k: object = this.later.keys().next().value!; for (const f of this.melt) if (this.later.has(f)) { k = f; break } const job = this.later.get(k)!; this.later.delete(k); job(); setTimeout(() => this.next(), 160) } private begun = 0
  /** Every kind of thing there is drawn once by `work`; what is soft or only in the lake's mirror is not waited for. */
  async spares(work: () => Promise<void>) { this.spare = true; try { await work() } finally { this.spare = false } }
  /** Until everything the first view needs is compiled; after 60 s the ride starts all the same, and what is missing comes in when it is ready. */
  async compiled(tell?: (done: number, all: number) => void) { const until = performance.now() + 60000; while (this.making && performance.now() < until) { tell?.(this.made, this.made + this.making); await new Promise(f => setTimeout(f, 12)) } }
  /** The loading screen goes: from now on the rest is compiled during the ride; with `all` at once, while the screen is still there. */
  open(all = false) { this.first = false; if (all) { const jobs = [...this.later.values()]; this.later.clear(); for (const j of jobs) j() } else setTimeout(() => this.next(), 160) }
  /** Makes everything `root` needs for the picture, a few milliseconds a frame, before it is shown. Keep what it replaces until this resolves. */
  async prepare(root: any) {
    const r = this.renderer as any, P = this.scenePass as any; if (this.backend !== 'webgpu' || !P.renderTarget) return; this.pending++; this.onePass(root)
    const t = r.getRenderTarget(), mrt = r.getMRT(), node = r.contextNode, cull: any[] = []; let done: Promise<void> | null = null; root.traverse((o: any) => { if (o.frustumCulled) { cull.push(o); o.frustumCulled = false } })
    try { r.setRenderTarget(P.renderTarget); r.setMRT(P._mrt); if (P.contextNode !== null) r.contextNode = P._getContextNode(r); done = r.compileAsync(root, this.camera, this.scene) } // takes what it needs from the state at once, the rest runs later
    finally { r.setRenderTarget(t); r.setMRT(mrt); r.contextNode = node; for (const o of cull) o.frustumCulled = true }
    try { await done } catch (e) { console.warn('[engine] made at first use instead:', root.name, e) } finally { this.pending-- }
  }
  /**
   * Geometry stays on the GPU once uploaded, so its copy in memory is let go a few seconds later: about 100 MB. Buffers that change, that
   * several geometries share, or whose geometry says userData.keep are left alone. Nobody may read `attribute.array` of a drawn mesh.
   */
  private lean() {
    const G = (this.renderer as any)._geometries, A = (this.renderer as any)._attributes; if (!G?.initGeometry || !A?.has) return
    const init = G.initGeometry.bind(G), users = this.users
    G.initGeometry = (g: any) => {
      init(g); this.fresh.push({ g, at: performance.now() }); let gone = false
      for (const b of buffers(g)) { users.set(b, (users.get(b) ?? 0) + 1); if (!b.array.length && b.count && !A.has(b)) gone = true }
      if (!gone) return // else it was disposed and is drawn again, with nothing left to upload. Nothing to count and a range that ends before it starts: three.js then makes no draw call
      for (const b of buffers(g)) if (!b.array.length) b.count = 0
      g.setDrawRange(1, 0); this.lost.push(g.name || 'geometry ' + g.id); if (this.lost.length < 20) console.error(`[engine] ${this.lost.at(-1)} was disposed and is drawn again after its copy was let go: it stays invisible. Drop the mesh, or set geometry.userData.keep`)
    }
  }
  /** Phones and tablets: a decoded picture is let go once it is on the chip; three.js would keep it for good. A drawing board or a table of numbers goes only where its maker says that nobody needs it again (texture.userData.once). */
  private shed() {
    const b = (this.renderer as any).backend, up = b.updateTexture.bind(b)
    b.updateTexture = (t: any, o: any) => {
      up(t, o); const i = t.image, pic = typeof ImageBitmap !== 'undefined' && i instanceof ImageBitmap; if (!i || !pic && !t.userData?.once) return
      setTimeout(() => { if (pic) { this.freed += i.width * i.height * 4 / 1e6; i.close() } else if (i.getContext) { this.freed += i.width * i.height * 4 / 1e6; i.width = i.height = 0 } else if (i.data?.length) { this.freed += i.data.byteLength / 1e6; i.data = new i.data.constructor(0) } }, 1000)
    }
  }
  private users = new WeakMap<object, number>()
  /** Three geometries a frame. Those with buffers not uploaded yet (used only by another pass) go to the back of the queue. */
  private release() { for (let i = 0; i < 3; i++) this.releaseOne() }
  private releaseOne() {
    const q = this.fresh, f = q[0]; if (!f || performance.now() - f.at < 4000) return; q.shift(); const A = (this.renderer as any)._attributes, g = f.g; if (g.userData.keep) return; let wait = false
    if (!g.boundingSphere && !g.isInstancedBufferGeometry && g.attributes.position?.array?.length) g.computeBoundingSphere() // somebody may ask later
    for (const b of buffers(g)) { if (!b.array.length || b.usage !== StaticDrawUsage || b.version !== 0 || (this.users.get(b) ?? 0) > 1) continue; if (!A.has(b)) { wait = true; continue } this.freed += b.array.byteLength / 1e6; b.array = new b.array.constructor(0) }
    if (wait && (this.renderer as any)._geometries.has(g)) q.push({ g, at: performance.now() })
  }
  resize(ratio: number) { const w = innerWidth, h = innerHeight; this.renderer.setPixelRatio(Math.min(ratio, 3)); this.renderer.setSize(w, h, false); this.canvas.style.width = '100%'; this.canvas.style.height = '100%'; this.camera.aspect = w / h; this.camera.updateProjectionMatrix() }
  render(ctx: Ctx) {
    const e = ctx.env; this.sun.position.copy(ctx.camera.position).addScaledVector(e.lightDir, 500); this.sun.target.position.copy(ctx.camera.position); this.sun.color.copy(e.sunColor); this.sun.intensity = e.sunPower
    this.shadow.eye.copy(ctx.camera.position); const d = ctx.camera.matrixWorld.elements; this.shadow.heading = Math.atan2(-d[8], d[10]); this.bloomAmt.value = 0.25 + 0.75 * e.night; film.contrast.value = 1.24 - 0.14 * e.night; film.colour.value = 1.32 - 0.2 * e.night
    this.renderer.info.reset(); const t = this.timer && !this.timing && ctx.frame % 4 === 0; if (t) try { this.timer.begin() } catch { this.timer = null }
    for (let i = 0; i < e.before.length; i++) e.before[i]()
    this.pipe.render(); this.release()
    if (t && this.timer) { this.timing = true; Promise.resolve(this.timer.end()).then((v: any) => { const ms = v?.delta ?? 0; if (ms > 0) { this.gpuLast = ms; this.gpuRing[this.gpuN++ % 31] = ms; const n = Math.min(this.gpuN, 31); this.gpuMs = this.gpuRing.slice(0, n).sort()[n >> 1] } this.timing = false }, () => { this.timer = null; this.timing = false }) }
  }
}
