// System 'towers': about 400 prominent buildings, each from its own recipe (docs/TOWERS.md, docs/research/towers-render.md).
// Far stand-ins for all of them are always there; near the rider blocks, cells and single towers add detail built in a worker.
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, PlaneGeometry, Sphere, Vector3, type Material } from 'three/webgpu'
import { attribute, cameraPosition, cameraProjectionMatrix, distance, float, fract, max, positionLocal, smoothstep, step, vec3 } from 'three/tsl'
import { LAYER, type Ctx, type System, type TileKey } from '../core/types.ts'
import { TILE } from '../core/geo.ts'
import { TEX } from '../core/texindex.ts'
import type { Built } from '../core/mesh.ts'
import { geometry } from '../core/mats.ts'
import { Blocks, cellAttr, fading } from './lod.ts'
import { Mesher } from '../core/mesh.ts'
import type { Landmark } from '../landmarks/index.ts'
import { claims } from './claims.ts'
import { running } from '../core/engine.ts'
import { SECTION, workerName } from '../districts/active.ts'
import type { Ask, Done, Info, Start, Started } from './worker.ts'
/** ?towers=lean: shorter reaches and smaller cells, a trial until it has been seen and measured (docs/research/towers-render.md, "Cost") */
const LEAN = typeof location !== 'undefined' && new URLSearchParams(location.search).get('towers') === 'lean'
const BLOCK = 512, CELLSZ = LEAN ? 96 : 192, LEAF = 40, REACH = LEAN ? { base: [420, 480, 560, 800], near: [90, 110, 120, 200], close: [45, 65, 80, 110], leaf: [12, 18, 24, 34] } : { base: [420, 560, 700, 1000], near: [100, 130, 150, 240], close: [45, 65, 80, 110], leaf: [12, 18, 24, 34] }, PLAIN = LEAN ? 160 : 210, /** closer than this balconies, hoods and fins cast shadows of their own; further off the closed boxes of `tower-shadow` do it alone */ CAST = 70, FADE = 0.55, MB2 = 2e6
interface Slot { kind: 'base' | 'near' | 'close' | 'leaf'; lv: number; list: number[]; bi: number; x0: number; z0: number; x1: number; z1: number; state: 0 | 1 | 2; want: boolean; g: Group | null; f: number; d: number; tris: number; ms: number; bytes: number; /** far enough for the cheap materials */ plain: boolean; wait: (() => void)[] }
const S = { ctx: null as unknown as Ctx, worker: null as unknown as Worker, info: [] as Info[], slots: [] as Slot[], blocks: null as unknown as Blocks, pend: new Map<number, Slot>(), next: 1, queue: [] as { s: Slot; built: Built[]; k: number }[], byTile: new Map<string, number[]>(), solid: new Set<string>(), cranes: null as Mesh | null, spin: [] as number[], ms: 0, n: 0, max: 0, startMs: 0, tick: 0, far: [] as Mesh[], bad: 0, gone: [] as string[], jibs: [] as Mesh[] }
const sizeOf = (b: Built[]) => b.reduce((n, k) => n + k.pos.byteLength + k.att.byteLength + k.index.byteLength, 0)
/** Buildings that landmarks have taken over (claims.ts), and the landmarks themselves. */
const IDS = import.meta.glob<{ ids?: readonly string[] }>('../landmarks/*/ids.ts'), MODELS = import.meta.glob<{ default?: Landmark; each?: Landmark[] }>('../landmarks/*/index.ts')

/** Adds the finished buffers of one slot, a bucket at a time so that no frame uploads more than about 2 MB. */
function pour() {
  let room = MB2
  while (S.queue.length && room > 0) {
    const q = S.queue[0], s = q.s; if (!s.want) { S.queue.shift(); clear(s); continue } while (q.k < 3 && !q.built[q.k]?.ni) q.k++
    if (q.k < 3) {
      const one = q.built.map((b, i) => i === q.k ? b : { ...b, ni: 0 }), bytes = sizeOf([q.built[q.k]]); if (bytes > room && room < MB2) return; room -= bytes; s.bytes += bytes
      for (const m of S.ctx.mats.meshes(one, `tower-${s.kind}`)) { m.castShadow = q.k === 0 && s.kind === 'near' && s.d < CAST; m.layers.set(LAYER.MAIN); if (q.k === 0 && s.kind === 'near') m.layers.enable(LAYER.SHADOW_NEAR); m.userData.casts = q.k === 0 && s.kind === 'near'; m.renderOrder = q.k === 1 ? 120 : 100; m.position.set(s.x0, 0, s.z0); m.updateMatrix(); m.updateMatrixWorld(true); m.matrixWorldAutoUpdate = false; m.userData.fade = s.f; m.userData.fine = m.material; m.userData.cheap = q.k === 0 ? S.ctx.mats.solidFar : q.k === 1 ? S.ctx.mats.glassFar : m.material; m.userData.hard = s.plain ? m.userData.cheap : m.userData.fine; m.material = fading(m.userData.hard as Material); m.visible = false; s.g!.add(m) }
      q.k++
    }
    if (q.k >= 3) { S.queue.shift(); s.state = 2; for (const m of s.g!.children) m.visible = true; for (const f of s.wait) f(); s.wait.length = 0 }
  }
}
function clear(s: Slot) { if (s.g) { S.ctx.scene.remove(s.g); for (const m of s.g.children as Mesh[]) m.geometry.dispose(); s.g = null } s.state = 0; s.f = 0; s.bytes = 0; if (s.bi >= 0) S.blocks.v[s.bi] = 0; for (const f of s.wait) f(); s.wait.length = 0 }
/** True while the engine still lacks the pipelines of cross-fades (?few=1): a mesh that fades would not be drawn, so levels change at once. */
const sudden = () => running.engine?.fades === false
/** Cross-fades towards the wanted state; meshes use the plain shared material once they are fully there. */
function fade(s: Slot, dt: number) {
  const goal = s.want ? 1 : 0; if (s.state !== 2 || s.f === goal) return; const was = s.f, step = sudden() ? 1 : dt / FADE; s.f = goal ? Math.min(1, s.f + step) : Math.max(0, s.f - step); if (s.bi >= 0) S.blocks.v[s.bi] = s.f
  for (const m of s.g!.children as Mesh[]) { m.userData.fade = s.f; if (s.f === 1) m.material = m.userData.hard; else if (was === 1 && s.f > 0) m.material = fading(m.userData.hard) } if (s.f === 0 && !s.want) clear(s)
}
function decide(px: number, pz: number) {
  const q = S.ctx.quality.level, rb = REACH.base[q], rn = REACH.near[q], rc = REACH.close[q], rl = REACH.leaf[q]
  for (const s of S.slots) { s.d = Math.hypot(Math.max(s.x0 - px, 0, px - s.x1), Math.max(s.z0 - pz, 0, pz - s.z1)); const r = s.kind === 'base' ? rb : s.kind === 'near' ? rn : s.kind === 'close' ? rc : rl; s.want = s.d < r + (s.state ? r * 0.1 + 8 : 0); if (s.kind === 'near' && s.g && s.state === 2) { const on = s.d < CAST; for (const m of s.g.children as Mesh[]) if (m.userData.casts) m.castShadow = on } if (s.kind === 'base') { const w = s.d > (s.plain ? PLAIN : PLAIN + 25); if (w !== s.plain) dress(s, w) } }
  while (S.pend.size < 2) { let b: Slot | null = null, bd = Infinity; for (const s of S.slots) if (s.want && s.state === 0) { const d = s.d + (s.kind === 'near' ? 60 : s.kind === 'base' ? 0 : 40); if (d < bd) { bd = d; b = s } } if (!b) break; ask(b) }
}
/** Blocks further off than PLAIN metres are drawn with the cheap materials: at that size nobody sees into a room. */
function dress(s: Slot, plain: boolean) { s.plain = plain; if (s.g) for (const m of s.g.children as Mesh[]) { const h = plain ? m.userData.cheap : m.userData.fine; if (m.material === m.userData.hard) m.material = h; else m.material = sudden() ? h : fading(h); m.userData.hard = h } }
function ask(s: Slot) { s.state = 1; s.g = new Group(); s.g.name = `tower ${s.kind}`; s.g.matrixAutoUpdate = false; S.ctx.scene.add(s.g); const id = S.next++; S.pend.set(id, s); const a: Ask = { type: 'ask', id, lv: s.lv, list: s.list, ox: s.x0, oy: 0, oz: s.z0, ...(s.kind === 'leaf' ? { sq: [s.x0, s.z0, s.x1, s.z1] } : {}) }; S.worker.postMessage(a) }
function done(d: Done) { const s = S.pend.get(d.id)!; S.pend.delete(d.id); S.ms += d.ms; S.n += s.list.length; S.max = Math.max(S.max, d.ms / s.list.length); s.tris = d.tris; s.ms = d.ms; S.queue.push({ s, built: d.built, k: 0 }) }
const slot = (kind: Slot['kind'], lv: number, list: number[], bi = -1): Slot => { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const i of list) { const q = S.info[i]; x0 = Math.min(x0, q.x - q.r); x1 = Math.max(x1, q.x + q.r); z0 = Math.min(z0, q.z - q.r); z1 = Math.max(z1, q.z + q.r) } return { kind, lv, list, bi, x0, z0, x1, z1, state: 0, want: false, g: null, f: 0, d: 0, tris: 0, ms: 0, bytes: 0, plain: false, wait: [] } }

/** Red lights on tall roofs: one draw, each blinking in its own time; at night never smaller than a pixel or two, whatever the lens, by day as small as they are. */
function beacons(ctx: Ctx, l: number[]) {
  const n = l.length / 4, g = new BufferGeometry(), O = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], F = [0, 2, 4, 4, 2, 1, 1, 2, 5, 5, 2, 0, 4, 3, 0, 1, 3, 4, 5, 3, 1, 0, 3, 5], pos = new Float32Array(n * 18), off = new Float32Array(n * 24), idx = new Uint32Array(n * 24)
  for (let i = 0; i < n; i++) { for (let j = 0; j < 6; j++) { pos.set([l[i * 4], l[i * 4 + 1], l[i * 4 + 2]], (i * 6 + j) * 3); off.set([...O[j], l[i * 4 + 3]], (i * 6 + j) * 4) } for (let j = 0; j < 24; j++) idx[i * 24 + j] = i * 6 + F[j] }
  g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('off', new BufferAttribute(off, 4)); g.setIndex(new BufferAttribute(idx, 1)); g.boundingSphere = new Sphere(new Vector3(), 6000)
  const m = new MeshBasicNodeMaterial(), o: any = attribute<'vec4'>('off', 'vec4'), t: any = fract(ctx.env.u.time.mul(0.5).add(o.w)), on: any = smoothstep(0.0, 0.08, t).mul(float(1).sub(smoothstep(0.42, 0.55, t)))
  m.positionNode = (positionLocal as any).add(o.xyz.mul(max(0.16, distance(cameraPosition, positionLocal as any).mul(ctx.env.u.night as any).mul(0.0016).div((cameraProjectionMatrix as any).element(1).y)))); m.colorNode = vec3(1, 0.045, 0.02).mul(on.mul(ctx.env.u.night).mul(5).add(0.12)) as any; m.name = 'tower-lights'
  const b = new Mesh(g, m); b.name = 'tower lights'; b.frustumCulled = false; b.matrixAutoUpdate = false; ctx.scene.add(b)
}
const sys: System = {
  name: 'towers', first: true,
  async init(ctx) {
    S.ctx = ctx; const gallery = ctx.params.get('gallery') === 'towers', g = ctx.ground; let towers: Start['towers'] = null
    if (gallery) { const { makeGallery } = await import('./gallery.ts'); towers = makeGallery(ctx); const f = new Mesh(new PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), new MeshStandardNodeMaterial({ color: 0x77736c, roughness: 0.9 })); f.name = 'gallery floor'; f.receiveShadow = true; ctx.scene.add(f) }
    S.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: workerName('hyd:towers') })
    const far = (l: Landmark) => { const [x, z] = l.at, y = g.base(x, z), m = new Mesher(); l.far(m, ctx, y); return { built: m.out(), x, y, z } }, msg: Start = { type: 'start', claims: gallery || SECTION ? [] : await claims(IDS, MODELS, ctx.params, far), towers, fonts: new URL(ctx.assets.url('assets/props/'), location.href).href, url: new URL(ctx.assets.url('world/towers.json'), location.href).href, tex: { ...TEX }, h: { x0: g.x0, z0: g.z0, nx: g.nx, nz: g.nz, step: g.step, data: g.h.length ? g.h.slice() : null }, block: BLOCK, cell: CELLSZ, leaf: LEAF }
    const st = await new Promise<Started>((ok, no) => { S.worker.onmessage = e => e.data.type === 'started' ? ok(e.data) : no(new Error(e.data.error)); S.worker.onerror = e => no(new Error('towers worker: ' + e.message)); S.worker.postMessage(msg) })
    S.worker.onmessage = e => { if (e.data.type === 'done') done(e.data) }; S.info = st.info; S.startMs = st.ms; S.bad = st.bad.length; S.gone = st.gone; for (const n of st.note) console.warn('[towers]', n); if (st.bad.length) console.warn('[towers] left out:', st.bad.slice(0, 5).join(' | '))
    S.blocks = new Blocks(st.blocks.length); st.blocks.forEach((b, i) => S.slots.push(slot('base', 1, b.list, i))); for (const c of st.cells) S.slots.push(slot('near', 2, c.list)); st.info.forEach((_, i) => S.slots.push(slot('close', 3, [i]))); for (const c of st.leaves) S.slots.push({ ...slot('leaf', 3, c.list), x0: c.x, z0: c.z, x1: c.x + LEAF, z1: c.z + LEAF })
    let bi = 0; const cells = st.farCell.filter((_, i) => st.far[i].ni); for (const m of ctx.mats.meshes(st.far, 'tower-far', true)) { cellAttr(m.geometry, cells[bi++]); m.material = S.blocks.far(m.material as Material); m.frustumCulled = false; m.castShadow = false; m.renderOrder = 130; ctx.scene.add(m); S.far.push(m) }
    for (const m of ctx.mats.meshes(st.hull, 'tower-shadow')) { m.layers.set(LAYER.SHADOW_NEAR); m.layers.enable(LAYER.SHADOW_FAR); m.castShadow = true; m.frustumCulled = false; ctx.scene.add(m) }
    st.info.forEach((q, i) => { const k = `${Math.floor(q.x / TILE)}_${Math.floor(q.z / TILE)}`; const l = S.byTile.get(k); if (l) l.push(i); else S.byTile.set(k, [i]) })
    if (st.lights.length) beacons(ctx, st.lights); const nc = st.cranes.length / 5
    // Nine cranes in the whole town: a mesh each, culled by itself. An InstancedMesh would need pipelines of its own for the picture, the lake's mirror and the shadow.
    for (const m of nc ? ctx.mats.meshes(st.jib, 'tower-crane') : []) for (let i = 0; i < nc; i++) { const j = new Mesh(m.geometry, m.material as Material); j.name = 'tower crane'; j.castShadow = true; j.receiveShadow = m.receiveShadow; j.layers.enable(LAYER.SHADOW_FAR); j.matrixAutoUpdate = false; j.userData.i = i; S.jibs.push(j); ctx.scene.add(j) } S.spin = st.cranes; turnCranes(0)
    // One invisible mesh for each fading material, so that its pipeline exists before the first cross-fade.
    const warm = new Group(); warm.name = 'tower warm-up'; for (const m of [ctx.mats.solid, ctx.mats.glass, ctx.mats.cut, ctx.mats.solidFar, ctx.mats.glassFar]) { const b = st.far.find(b => b.ni); if (!b) break; const w = new Mesh(geometry({ ...b, pos: new Float32Array(9) /* no size: it draws nothing */, att: b.att.slice(0, 48), index: b.index.constructor === Uint16Array ? new Uint16Array([0, 1, 2]) : new Uint32Array([0, 1, 2]), nv: 3, ni: 3 }), fading(m)); w.userData.fade = 0; w.receiveShadow = true /* part of the shader's key: must be as on the real meshes */; if (m === ctx.mats.solid && REACH.near[ctx.quality.level] < CAST) { w.castShadow = true; w.layers.enable(LAYER.SHADOW_NEAR) } w.frustumCulled = false; w.matrixAutoUpdate = false; warm.add(w); if (m !== ctx.mats.cut) { const h = w.clone(); (h as Mesh).material = m; h.castShadow = m === ctx.mats.solid; h.layers.set(LAYER.MAIN); if (h.castShadow) h.layers.enable(LAYER.SHADOW_NEAR); warm.add(h) } } ctx.scene.add(warm); setTimeout(() => { warm.visible = false }, 15000)
    decide(ctx.player.x, ctx.player.z)
  },
  update(dt, ctx) {
    const p = ctx.player; if (S.tick++ % 6 === 0) decide(p.x + p.vx * 1.5, p.z + p.vz * 1.5); if (S.queue.length) pour(); for (const s of S.slots) if (s.state === 2) fade(s, dt || 1 / 60); if (S.spin.length) turnCranes(ctx.time)
  },
  async tile(t: TileKey, on, ctx) {
    const l = S.byTile.get(t.key), own = 'tw:' + t.key; if (!l) return; const have = S.solid.has(t.key), need = on && t.lod === 0
    if (need && !have) { S.solid.add(t.key); ctx.solids.begin(own); for (const i of l) { const w = S.info[i].walls; for (let o = 0; o < w.length; o += 6) if (w[o + 2] !== w[o + 2]) ctx.solids.addCircle(w[o], w[o + 1], w[o + 3], w[o + 4], w[o + 5]); else ctx.solids.addWall(w[o], w[o + 1], w[o + 2], w[o + 3], w[o + 4], w[o + 5]) } ctx.solids.end() } else if (!need && have) { S.solid.delete(t.key); ctx.solids.remove(own) }
    // After a jump the picture must be complete before riding goes on; in normal riding everything here is long done.
    if (need) { decide(ctx.player.x, ctx.player.z); const todo = S.slots.filter(s => s.want && s.state !== 2 && s.list.some(i => l.includes(i))); if (todo.length) await Promise.race([Promise.all(todo.map(s => new Promise<void>(f => s.wait.push(f)))), new Promise(f => setTimeout(f, 4000)), pumpUntil(todo)]) }
  },
  stats: () => { let d = 0, tr = 0, b = 0, up = 0; for (const s of S.slots) if (s.state === 2) { d += s.g!.children.length; tr += s.tris; b += s.bytes; up++ } return { towers: S.info.length, takenOver: S.gone.length, bad: S.bad, slots: up, meshes: d, trisLoaded: Math.round(tr), mb: +(b / 1e6).toFixed(1), startMs: Math.round(S.startMs), msPerTower: +(S.ms / Math.max(1, S.n)).toFixed(1), msMax: +S.max.toFixed(1), waiting: S.queue.length + S.pend.size } },
}
/** While the loader waits no frames run, so work is moved along from here. */
async function pumpUntil(l: Slot[]) { while (l.some(s => s.want && s.state !== 2)) { decide(S.ctx.player.x, S.ctx.player.z); pour(); await new Promise(f => setTimeout(f, 4)) } for (const s of l) if (s.state === 2 && s.f < 1) fade(s, FADE) }
/** Cranes turn a little, stop, and turn back, as they do when they work. */
function turnCranes(time: number) { const c = S.spin; for (const j of S.jibs) { const o = j.userData.i * 5, p = c[o + 4] * 6.28, t = time * 0.028 + p, a = p * 3 + 1.5 * (Math.sin(t) + 0.35 * Math.sin(t * 2.3 + 1)); j.matrix.makeRotationY(a).setPosition(c[o], c[o + 1], c[o + 2]); j.matrixWorldNeedsUpdate = true } }
void step
export default sys
