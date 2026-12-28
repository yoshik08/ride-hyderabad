// System 'build': the generic buildings. Three workers hold the footprints. The whole city is always present as plain walls drawn
// by the facade shader; 128 m squares near the rider get projecting parts, the nearest 64 m cells get full relief.
// Buildings that a landmark really stands on (claims.ts) or with a recipe in world/towers.json are left out everywhere (docs/TOWERS.md).
import { BufferAttribute, BufferGeometry, DataTexture, Group as Node3, InterleavedBuffer, InterleavedBufferAttribute, LinearFilter, LinearMipmapLinearFilter, Mesh, RGFormat, Sphere, Vector3, type Material } from 'three/webgpu'
import { LAYER, type Ctx, type System, type TileKey } from '../core/types.ts'
import { running } from '../core/engine.ts'
import { clamp } from '../core/geo.ts'
import { Mesher } from '../core/mesh.ts'
import type { Landmark } from '../landmarks/index.ts'
import { askLandmarks } from './claims.ts'
import { CellFade, makeMaterials, type BuildMats } from './facade.ts'
import { CELL, CNX, CNZ, CX0, CZ0 } from './plan.ts'
import type { SkinOut } from './skin.ts'
import type { Ask, Claims, Init, Letters, Made, PartsOut, Ready } from './worker.ts'
import { hypot2, hypot3 } from '../core/hypot.ts'

interface Group { meshes: { m: Mesh; part: boolean }[]; cells: number[]; soft: number; tris: number; bytes: number }
interface Square { key: number; cells: number[]; x0: number; z0: number; x1: number; z1: number; state: 0 | 1 | 2; g: Group | null; want: boolean; d: number; kind: 'near' | 'close'; n: number }
const NC = CNX * CNZ
export const S = { mats: null as unknown as BuildMats, fade: null as unknown as CellFade, workers: [] as Worker[], busy: [] as number[], blocks: [] as Group[], city: [] as Block[], clutter: 700, real: 0, /** for measuring: 1 skyline, 2 near parts, 4 close relief, 8 their shadows are not drawn */ off: 0, near: [] as Square[], close: [] as Square[], ofNear: new Int32Array(NC).fill(-1), ofClose: new Int32Array(NC).fill(-1), ofBlock: new Int32Array(NC).fill(-1), wNear: new Float32Array(NC), wClose: new Float32Array(NC), active: new Set<number>(), queue: [] as { q: Square; m: Made }[], solids: [] as { owner: string; w: Float32Array; at: number }[], asks: [] as { a: Ask; d: number }[], pend: new Map<number, (m: Made) => void>(), id: 1, px: 1e9, pz: 1e9, cityMs: 0, lettersMs: 0, workMs: 0, workN: 0, workMax: 0, upBytes: 0, count: 0, left: 0, dirty: false }

function skinGeometry(s: SkinOut) {
  const g = new BufferGeometry(), a = new InterleavedBuffer(s.a, 6), n = new InterleavedBuffer(s.n, 4), c = new InterleavedBuffer(s.c, 8)
  g.setAttribute('position', new InterleavedBufferAttribute(a, 4, 0, true)); g.setAttribute('cell2', new InterleavedBufferAttribute(a, 2, 2, true)); g.setAttribute('uv', new InterleavedBufferAttribute(a, 2, 4, true)); g.setAttribute('normal', new InterleavedBufferAttribute(n, 4, 0, true)); g.setAttribute('nm4', new InterleavedBufferAttribute(n, 4, 0, true)); g.setAttribute('bA', new InterleavedBufferAttribute(c, 4, 0, true)); g.setAttribute('bB', new InterleavedBufferAttribute(c, 4, 4, true))
  g.setIndex(new BufferAttribute(s.index, 1)); g.boundingSphere = new Sphere(new Vector3((s.sphere[0] - s.o[0]) / s.s, (s.sphere[1] - s.o[1]) / s.s, (s.sphere[2] - s.o[2]) / s.s), s.sphere[3] / s.s); return g
}
function skinMesh(s: SkinOut, name: string) {
  const m = new Mesh(skinGeometry(s), S.mats.hard); m.name = name; m.matrixAutoUpdate = false; m.matrix.makeScale(s.s, s.s, s.s).setPosition(s.o[0], s.o[1], s.o[2]); m.updateMatrixWorld(true); m.matrixWorldAutoUpdate = false; m.castShadow = m.receiveShadow = true; return m
}
interface Block { shade: Mesh; base: Mesh; /** what is in view beyond the widest gap of the run */ tail: Mesh; extra: Mesh | null; sp: number[]; cl: number[]; ni: number; d: number }
/** A skyline block as meshes over one set of buffers: walls and rooftop clutter for the camera, all walls for the far shadow, the run of pieces round the rider for the near shadows. */
function cityMeshes(ctx: Ctx, s: SkinOut, name: string): Block {
  const g = skinGeometry(s), sp = s.split!, base = s.base!, piece = (a: number, n: number, layer: number) => {
    const p = new BufferGeometry(); for (const k in g.attributes) p.setAttribute(k, g.attributes[k]); p.setIndex(g.index); p.setDrawRange(a, n); p.boundingSphere = g.boundingSphere
    const m = new Mesh(p, S.mats.hard); m.matrixAutoUpdate = false; m.matrix.makeScale(s.s, s.s, s.s).setPosition(s.o[0], s.o[1], s.o[2]); m.updateMatrixWorld(true); m.matrixWorldAutoUpdate = false; m.receiveShadow = true; m.castShadow = layer !== LAYER.MAIN; m.name = name; m.layers.set(layer); ctx.scene.add(m); return m
  }
  const shade = piece(0, base, LAYER.SHADOW_NEAR); shade.visible = false
  piece(0, base, LAYER.SHADOW_FAR); const b = piece(0, base, LAYER.MAIN); b.frustumCulled = false; const tail = piece(0, 0, LAYER.MAIN); tail.frustumCulled = false; tail.visible = false; return { shade, base: b, tail, extra: s.ni > base ? piece(base, s.ni - base, LAYER.MAIN) : null, sp, cl: s.clutter ?? [], ni: base, d: 0 }
}
function hide(off: number) { S.off = off; for (const [l, b] of [[S.near, 2], [S.close, 4]] as const) for (const s of l) if (s.g) for (const q of s.g.meshes) { q.m.visible = !(off & b); q.m.castShadow = q.part && !(off & 8) } }
const eye = new Vector3(), ax = new Vector3(), ay = new Vector3(), az = new Vector3()
/** Cuts each block to the run of pieces the camera can see. Tested by hand, 20 m generous, because the camera may still turn this frame. */
/** half width and height of the view per metre, the same as cosines, and the distance `seen` found: not as numbers handed over, which V8 would box for every piece */ const V = new Float64Array(5)
/** Is piece i of p in the view? Its distance goes to V[4]. */
function seen(p: number[], i: number) {
  const x = p[i + 2] - eye.x, y = p[i + 3] - eye.y, z = p[i + 4] - eye.z, r = p[i + 5] + 20, f = -(x * az.x + y * az.y + z * az.z); if (f < -r || (Math.abs(x * ax.x + y * ax.y + z * ax.z) - f * V[0]) * V[2] > r || (Math.abs(x * ay.x + y * ay.y + z * ay.z) - f * V[1]) * V[3] > r) return false
  V[4] = hypot3(x, y, z) - r; return true
}
function cull(ctx: Ctx) {
  const off = S.off, c = ctx.camera as any, ty = Math.tan(c.fov * Math.PI / 360) / (c.zoom || 1), tx = ty * c.aspect, hx = 1 / hypot2(1, tx), hy = 1 / hypot2(1, ty); c.matrixWorld.extractBasis(ax, ay, az); eye.setFromMatrixPosition(c.matrixWorld)
  S.mats.high.value = eye.y - ctx.ground.base(eye.x, eye.z) > 5 ? 1 : 0
  V[0] = tx; V[1] = ty; V[2] = hx; V[3] = hy
  for (const b of S.city) {
    let a = -1, e = 0, near = 1e9, sa = -1, se = 0, gap = 2400, ga = -1, gb = 0; const p = b.sp, P = ctx.player
    for (let i = 0; i < p.length; i += 6) {
      if (hypot2(p[i + 2] - P.x, p[i + 4] - P.z) < p[i + 5] + 175) { if (sa < 0) sa = p[i]; se = p[i] + p[i + 1] }
      if (!seen(p, i)) continue; const d = V[4]
      if (a < 0) a = p[i]; else if (p[i] - e > gap) { gap = p[i] - e; ga = e; gb = p[i] } e = p[i] + p[i + 1]; near = Math.min(near, d)
    }
    b.shade.visible = sa >= 0 && !(off & 8); if (sa >= 0) b.shade.geometry.setDrawRange(sa, se - sa)
    b.base.visible = a >= 0 && !(off & 1); b.base.renderOrder = -18 + Math.min(9, Math.max(0, near) / 200 | 0); if (a >= 0) b.base.geometry.setDrawRange(a, (ga < 0 ? e : ga) - a)
    b.tail.visible = ga >= 0 && !(off & 1); b.tail.renderOrder = b.base.renderOrder; if (ga >= 0) b.tail.geometry.setDrawRange(gb, e - gb); if (!b.extra) continue
    // Rooftop clutter: only the pieces that are near enough to be made out.
    a = -1; if (near < S.clutter && !(off & 1)) for (let i = 0; i < b.cl.length; i += 6) if (seen(b.cl, i) && V[4] < S.clutter) { if (a < 0) a = b.cl[i]; e = b.cl[i] + b.cl[i + 1] }
    b.extra.visible = a >= 0; if (a >= 0) b.extra.geometry.setDrawRange(a, e - a)
  }
}
function partMeshes(ctx: Ctx, p: PartsOut, name: string) {
  const list = ctx.mats.meshes(p.built as any, name).filter(m => m.material === ctx.mats.solid)
  for (const m of list) { m.geometry.setAttribute('cell2', new InterleavedBufferAttribute(new InterleavedBuffer(p.codes, 2), 2, 0, true)); m.material = S.mats.partHard; m.updateMatrixWorld(true); m.matrixWorldAutoUpdate = false } return list
}
/** One hidden triangle or box for each of my materials, laid out and set like the real meshes. The start draws them once behind the loading screen
 *  (core/warm.ts), so that no shader is left to be made at the first cross-fade. */
export function standIns(ctx: Ctx, s: SkinOut) {
  const g = new Node3(), box = new Mesher(); g.name = 'building warm-up'; g.visible = false; box.look({ col: 0x808080 }).box(0, -60, 0, 0.01, 0.01, 0.01)
  for (const m of [S.mats.hard, S.mats.soft]) { const q = skinMesh({ ...s, a: s.a.slice(0, 18), n: s.n.slice(0, 12), c: s.c.slice(0, 24), index: new Uint16Array([0, 1, 2]), nv: 3, ni: 3 }, 'warm-build'); q.material = m as typeof q.material; q.castShadow = false; q.layers.set(LAYER.MAIN); g.add(q) }
  for (const m of [S.mats.partHard, S.mats.partSoft]) for (const q of partMeshes(ctx, { built: box.out(), codes: new Uint16Array(box.b[0].nv * 2), cast: 0 }, 'warm-build')) { q.material = m as Mesh['material']; q.layers.set(LAYER.MAIN); q.layers.enable(LAYER.SHADOW_NEAR); g.add(q) }
  ctx.scene.add(g)
}
const sizeOf = (m: Mesh) => { const b = new Set<any>(); for (const a of Object.values(m.geometry.attributes) as any[]) b.add(a.data?.array ?? a.array); b.add(m.geometry.index!.array); let n = 0; for (const v of b) n += v.byteLength; return n }
const groupOf = (cells: number[], tris: number, meshes: Group['meshes']): Group => ({ cells, tris, soft: 0, meshes, bytes: meshes.reduce((n, q) => n + sizeOf(q.m), 0) })
const setSoft = (g: Group, d: number) => { const was = g.soft > 0; g.soft += d; const now = g.soft > 0; if (was !== now) for (const q of g.meshes) { const own = q.m.geometry.attributes.bA, solid = !own; q.m.material = (now ? solid ? S.mats.partSoft : S.mats.soft : solid ? S.mats.partHard : S.mats.hard) as Material } }
const eachGroup = (c: number, d: number) => { const b = S.ofBlock[c], n = S.ofNear[c], k = S.ofClose[c]; if (b >= 0) setSoft(S.blocks[b], d); if (n >= 0 && S.near[n].g) setSoft(S.near[n].g!, d); if (k >= 0 && S.close[k].g) setSoft(S.close[k].g!, d) }
const drop = (ctx: Ctx, g: Group) => { for (const q of g.meshes) { ctx.scene.remove(q.m); q.m.geometry.dispose() } }

const ask = (a: Omit<Ask, 'id'>, d: number) => new Promise<Made>(done => { const id = S.id++; S.pend.set(id, done); S.asks.push({ a: { ...a, id }, d }) })
function pumpAsks() { while (S.asks.length) { let w = -1; for (let i = 0; i < S.busy.length; i++) if (S.busy[i] < 1) { w = i; break } if (w < 0) return; let b = 0; for (let i = 1; i < S.asks.length; i++) if (S.asks[i].d < S.asks[b].d) b = i; const q = S.asks.splice(b, 1)[0]; S.busy[w]++; S.workers[w].postMessage(q.a) } }

/** Which squares and cells should have detail, from where the rider is and is going. */
function want(ctx: Ctx, x: number, z: number) {
  const q = ctx.quality.level; S.clutter = [350, 400, 450, 1200][q]; const rNear = [50, 70, 95, 150][q], rClose = [0, 28, 42, 64][q], cap = [0, 50e3, 88e3, 360e3][q], capN = [30e3, 45e3, 60e3, 220e3][q]
  const nl: Square[] = []; for (const s of S.near) { s.d = hypot2(Math.max(s.x0 - x, 0, x - s.x1), Math.max(s.z0 - z, 0, z - s.z1)); s.want = false; if (s.d < rNear + (s.state ? 20 : 0)) nl.push(s) }
  nl.sort((a, b) => a.d - b.d); let tn = 0; for (const s of nl) { const e = s.g?.tris ?? s.n * 700; if (tn + e > capN * (s.state ? 1.15 : 1) && s.d > 30) continue; tn += e; s.want = true }
  const l: Square[] = []; for (const s of S.close) { s.d = hypot2(Math.max(s.x0 - x, 0, x - s.x1), Math.max(s.z0 - z, 0, z - s.z1)); s.want = false; if (s.d < rClose + (s.state ? 14 : 0)) l.push(s) }
  l.sort((a, b) => a.d - b.d); let t = 0; for (const s of l) { const e = s.g?.tris ?? s.n * 2600; if (t + e > cap && s.d > 12) continue; t += e; s.want = true }
  for (const list of [S.close, S.near]) for (const s of list) {
    if (s.want && s.state === 0 && !s.g) { s.state = 1; ask({ t: s.kind, key: s.key, list: s.cells }, s.d + (s.kind === 'near' ? 0 : 10)).then(m => { S.workMs += m.ms; S.workN++; S.workMax = Math.max(S.workMax, m.ms); S.queue.push({ q: s, m }) }) }
    else if (s.want && s.state === 0) { s.state = 2; s.cells.forEach(begin) }
    else if (!s.want && s.state === 2) { s.state = 0; s.cells.forEach(begin) }
  }
}
const target = (c: number, close: boolean) => { const s = close ? S.close[S.ofClose[c]] : S.near[S.ofNear[c]]; return s && s.state === 2 ? 1 : 0 }
/** Starts a cross-fade in one cell. Meshes that hold it use the dithering material until it ends. */
const begin = (c: number) => { if (!S.active.has(c)) { S.active.add(c); eachGroup(c, 1) } }
const write = (c: number) => { const o = c * 4, d = S.fade.data, n = S.wNear[c], k = S.wClose[c]; d[o] = Math.round((1 - k) * 255); d[o + 1] = k >= 1 ? 0 : Math.round(n * 255); d[o + 2] = Math.round(k * 255); d[o + 3] = Math.round((1 - Math.max(n, k)) * 255); S.dirty = true }
function arrive(ctx: Ctx, s: Square, m: Made) {
  if (!s.want) { s.state = 0; return 0 }
  const meshes: Group['meshes'] = [], name = `build-${s.kind}-${s.key}`; if (m.skin) meshes.push({ m: skinMesh(m.skin, name), part: false }); const casters: Mesh[] = []; if (m.parts) for (const k of partMeshes(ctx, m.parts, name)) { meshes.push({ m: k, part: false }); if (!m.parts.cast || +(ctx.params.get('bx') ?? 0) & 4) continue; const g = new BufferGeometry(); for (const a in k.geometry.attributes) g.setAttribute(a, k.geometry.attributes[a]); g.setIndex(k.geometry.index); g.boundingSphere = k.geometry.boundingSphere; g.setDrawRange(0, m.parts.cast); const c = new Mesh(g, k.material); c.name = name; c.matrixAutoUpdate = false; c.matrix.copy(k.matrix); c.updateMatrixWorld(true); c.matrixWorldAutoUpdate = false; casters.push(c) }
  // The plain block goes on casting the shadow of the walls; only what stands out of them adds its own.
  // Nearest first, so that what they hide is not shaded.
  for (const q of meshes) { q.m.renderOrder = s.kind === 'close' ? -20 : -19; q.m.layers.set(LAYER.MAIN); q.m.castShadow = false; ctx.scene.add(q.m) }
  s.g = groupOf(s.cells, m.tris, meshes); for (const c of casters) { c.layers.set(LAYER.SHADOW_NEAR); c.castShadow = true; s.g.meshes.push({ m: c, part: true }); ctx.scene.add(c) } s.state = 2; for (const c of s.cells) if (S.active.has(c)) setSoft(s.g, 1); else begin(c)
  S.upBytes += s.g.bytes; return s.g.bytes
}
function addSolids(ctx: Ctx, n: number) {
  while (n > 0 && S.solids.length) { const s = S.solids[0], w = s.w; ctx.solids.begin(s.owner); for (; s.at < w.length && n > 0; s.at += 7, n--) { const o = s.at; if (w[o] === 0) ctx.solids.addWall(w[o + 1], w[o + 2], w[o + 3], w[o + 4], w[o + 5], w[o + 6], 0); else ctx.solids.addCircle(w[o + 1], w[o + 2], w[o + 3], w[o + 5], w[o + 6], 0) } ctx.solids.end(); if (s.at >= w.length) S.solids.shift() }
}

/** The lettering arrives while the city is still being built; every material that shows boards then reads the new texture. */
function setLetters(l: Letters) {
  const t = new DataTexture(l.data, l.w, l.h, RGFormat); t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.unpackAlignment = 2; t.needsUpdate = true
  S.mats.signNode.value = t; S.mats.signH.value = l.h * 4096 / l.w; S.real = l.real; S.lettersMs = l.ms; if (!l.telugu) console.warn('[build] no Telugu font on this machine: boards are in English only')
}
let started = false, rushEnd = 0
/** What landmarks take over, and the landmarks themselves (claims.ts). */
import { GACHIBOWLI, MIYAPUR, SECTION } from '../districts/active.ts'
const IDS = () => SECTION ? {} : import.meta.glob<{ ids?: readonly string[] }>('../landmarks/*/ids.ts'), MODELS = () => GACHIBOWLI ? import.meta.glob<{ default?: Landmark; each?: Landmark[] }>('../districts/gachibowli/landmarks/*/index.ts') : MIYAPUR ? import.meta.glob<{ default?: Landmark; each?: Landmark[] }>('../districts/miyapur/landmarks/*/index.ts') : import.meta.glob<{ default?: Landmark; each?: Landmark[] }>('../landmarks/*/index.ts')
const gen = new Map<string, number>()
const sys: System = {
  name: 'build', first: true,
  async init(ctx) {
    const p = ctx.params, dir = p.get('bdir') ?? 'world/buildings/', base = ctx.assets.worldBase()
    S.fade = new CellFade(); const blank = new DataTexture(new Uint8Array([0, 0]), 1, 1, RGFormat); blank.needsUpdate = true; S.mats = makeMaterials(ctx, S.fade, blank)
    const g = ctx.ground, h = g.nx ? { x0: g.x0, z0: g.z0, nx: g.nx, nz: g.nz, step: g.step, data: g.h } : null, tiles: string[] = []; for (let i = -9; i <= 8; i++) for (let j = -10; j <= 9; j++) tiles.push(`${i}_${j}`)
    const far = (l: Landmark) => { const [x, z] = l.at, y = g.base(x, z), m = new Mesher(); l.far(m, ctx, y); return { built: m.out(), x, y, z } }
    const n = ctx.quality.lean || ctx.quality.device ? 1 /* each holds a copy of the city (core/rescue.ts) */ : clamp(Math.floor((navigator.hardwareConcurrency || 4) / 3), 2, 3), t0 = performance.now()
    const first = await Promise.all(Array.from({ length: n }, (_, index) => new Promise<Ready>((ok, no) => {
      const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }); S.workers.push(w); S.busy.push(0); w.onerror = e => no(new Error('building worker: ' + e.message))
      w.onmessage = e => { const m = e.data; if (m.t === 'ready') ok(m); else if (m.t === 'carry') askLandmarks(m.lm, IDS(), MODELS(), p, far).catch(e => { console.error('[build] landmarks', e); return [] }).then(list => { for (const q of S.workers) q.postMessage({ t: 'claims', list } satisfies Claims) }); else if (m.t === 'letters') setLetters(m); else if (m.t === 'failed') no(new Error(m.error)); else { S.busy[index]--; const f = S.pend.get(m.id); S.pend.delete(m.id); f?.(m); pumpAsks() } }
      const m: Init = { t: 'init', base, dir, index, of: n, tiles, h, letters: ctx.quality.level > 1 ? 1 : 0.5 }; w.postMessage(m)
    })))
    S.cityMs = performance.now() - t0; S.count = first[0].n - first[0].left; S.left = first[0].left
    for (const r of first) for (const b of r.blocks) { const k = cityMeshes(ctx, b.skin, 'build-city-' + b.key); S.city.push(k); for (const c of b.cells) S.ofBlock[c] = S.blocks.length; S.blocks.push(groupOf(b.cells, b.skin.ni / 3, [k.base, k.tail, k.extra].flatMap(m => m ? [{ m, part: false }] : []))) }
    const b0 = first.flatMap(r => r.blocks)[0]; if (b0) standIns(ctx, b0.skin)
    const { cells, count } = first[0], quads = new Map<number, Square>()
    for (let c = 0; c < NC; c++) { if (!count[c]) continue; const o = c * 4, b = { x0: cells[o], z0: cells[o + 1], x1: cells[o + 2], z1: cells[o + 3] }, i = c % CNX, j = Math.floor(c / CNX), k = (j >> 1) * CNX + (i >> 1)
      S.ofClose[c] = S.close.length; S.close.push({ key: c, cells: [c], ...b, state: 0, g: null, want: false, d: 0, kind: 'close', n: count[c] })
      const q = quads.get(k); if (q) { q.cells.push(c); q.n += count[c]; q.x0 = Math.min(q.x0, b.x0); q.z0 = Math.min(q.z0, b.z0); q.x1 = Math.max(q.x1, b.x1); q.z1 = Math.max(q.z1, b.z1) } else quads.set(k, { key: k, cells: [c], ...b, state: 0, g: null, want: false, d: 0, kind: 'near', n: count[c] }) }
    for (const q of quads.values()) { for (const c of q.cells) S.ofNear[c] = S.near.length; S.near.push(q) }
    want(ctx, ctx.player.x, ctx.player.z); S.px = ctx.player.x; S.pz = ctx.player.z; pumpAsks()
  },
  async tile(t: TileKey, on, ctx) {
    const owner = `build:${t.key}`, my = (gen.get(owner) ?? 0) + 1; gen.set(owner, my); ctx.solids.remove(owner); S.solids = S.solids.filter(s => s.owner !== owner); if (!on || t.lod > 0) return
    const list: number[] = [], i0 = (t.i * 256 - CX0) / CELL, j0 = (t.j * 256 - CZ0) / CELL; for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) { const i = i0 + a, j = j0 + b; if (i >= 0 && j >= 0 && i < CNX && j < CNZ) list.push(j * CNX + i) }
    const p = ask({ t: 'solids', key: 0, list }, 0).then(m => { if (m.walls && gen.get(owner) === my) S.solids.push({ owner, w: m.walls, at: 0 }) }); pumpAsks(); if (!started) { await p; addSolids(ctx, 1e9) }
  },
  update(dt, ctx) {
    const p = ctx.player, far = hypot2(p.x - S.px, p.z - S.pz); if (!started || far > 90) rushEnd = ctx.frame + 40; if (ctx.frame > 4) started = true; const rush = ctx.frame < rushEnd
    if (far > 6 || ctx.frame % 60 === 0) { S.px = p.x; S.pz = p.z; want(ctx, p.x + p.vx * 1.2, p.z + p.vz * 1.2); pumpAsks() }
    // Uploads: at most 2 MB a frame while riding; after a jump, everything that is ready.
    let room = rush ? 64e6 : 2e6; while (S.queue.length && room > 0) { let i = 0; for (let k = 1; k < S.queue.length; k++) if (S.queue[k].q.d < S.queue[i].q.d) i = k; const [q] = S.queue.splice(i, 1); room -= arrive(ctx, q.q, q.m) }
    addSolids(ctx, rush ? 4000 : 160)
    // A whole step begins and ends within this call, so the dithering materials never reach the screen: needed while their pipelines are missing (?few=1).
    const step = rush || running.engine?.fades === false ? 1 : clamp(dt, 0, 0.05) / 0.35
    for (const c of S.active) {
      const n = target(c, false), k = target(c, true); let a = S.wNear[c], b = S.wClose[c]; a = a < n ? Math.min(n, a + step) : Math.max(n, a - step); b = b < k ? Math.min(k, b + step) : Math.max(k, b - step); S.wNear[c] = a; S.wClose[c] = b; write(c)
      if (a !== n || b !== k) continue
      S.active.delete(c); eachGroup(c, -1); for (const s of [S.near[S.ofNear[c]], S.close[S.ofClose[c]]]) if (s?.g && s.state === 0 && s.cells.every(q => !S.active.has(q))) { drop(ctx, s.g); s.g = null }
    }
    if (ctx.params.has('boff')) hide(+ctx.params.get('boff')!); cull(ctx); if (S.dirty) { S.dirty = false; S.fade.tex.needsUpdate = true }
    const hr = ctx.env.hour < 12 ? ctx.env.hour + 24 : ctx.env.hour, eve = (a: number, b: number) => clamp(hr - a, 0, 1) * clamp(b - hr, 0, 1); S.mats.lit.value.set(Math.min(1, eve(17, 21.5) * 0.95 + eve(20.5, 32) * 0.3), Math.min(1, eve(17.5, 23.5) + eve(22.5, 31) * 0.1), Math.min(1, eve(17, 23) + eve(22, 32) * 0.12), Math.min(1, eve(17, 24) * 0.9 + eve(23, 31) * 0.35))
  },
  stats: () => ({ buildings: S.count, realNames: S.real, leftOut: S.left, cityMs: Math.round(S.cityMs), lettersMs: Math.round(S.lettersMs), near: S.near.filter(s => s.g).length, close: S.close.filter(s => s.g).length, closeTris: S.close.reduce((n, s) => n + (s.g?.tris ?? 0), 0), nearTris: S.near.reduce((n, s) => n + (s.g?.tris ?? 0), 0), cityTris: S.blocks.reduce((n, g) => n + g.tris, 0), workAvg: +(S.workMs / Math.max(1, S.workN)).toFixed(1), workMax: +S.workMax.toFixed(1), waiting: S.queue.length + S.asks.length + S.pend.size, mbUp: +(S.upBytes / 1e6).toFixed(1) }),
}
export default sys
