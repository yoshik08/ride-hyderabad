// Trees and plants. Every plant of the city is one line in a table. Close ones are drawn from quads kept in a texture (all kinds and
// levels in one draw), distant ones as pictures (one draw), grass near the rider (one draw), and two draws for shadows.
import { VEG } from '../core/ahead'
import { early } from '../core/early'
import { BufferAttribute, DynamicDrawUsage, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, Vector3 } from 'three/webgpu'
import { LAYER, type Ctx, type System, type TileKey } from '../core/types'
import { PLANTS } from '../core/kinds'
import { CHUNK } from './expand'
import { Grass, type Ring } from './grass'
import { LESS, PICTURED, has, inCascade, limits, sunAxes } from './limits'
import { shrubMark, shrubsReset } from './shrubs'
import type { VegData } from './load.worker'
import { HEAD, vegMaterials, type VegMats } from './material'
const CELL = 32, S = 8, MAXC = [2600, 5200, 8192, 10500], MAXF = [16000, 30000, 48000, 64000]
/** A list of instances rebuilt when the view has moved. */
class List {
  g = new InstancedBufferGeometry(); a: Float32Array; n = 0; readonly max: number; mesh: Mesh; /** the same shapes, drawn before them into the depth map only */ depth: Mesh | null = null; private b: InstancedInterleavedBuffer; private s: number; readonly tri: number
  constructor(mat: any, name: string, max: number, stride: number, quads: number, layer: number, corner = false) {
    this.max = max; this.s = stride; this.tri = quads * 2; this.a = new Float32Array(max * stride); const b = this.b = new InstancedInterleavedBuffer(this.a, stride, 1), g = this.g, p = new Float32Array(quads * 12), idx = new Uint16Array(quads * 6); b.setUsage(DynamicDrawUsage)
    for (let i = 0; i < quads * 4; i++) if (corner) { p[i * 3] = i === 1 || i === 2 ? 1 : -1; p[i * 3 + 1] = i > 1 ? 1 : -1 } else p[i * 3] = i
    for (let i = 0; i < quads; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6)
    g.setAttribute('position', new BufferAttribute(p, 3)); g.setIndex(new BufferAttribute(idx, 1)); if (stride === 8) { g.setAttribute('iA', new InterleavedBufferAttribute(b, 4, 0)); g.setAttribute('iB', new InterleavedBufferAttribute(b, 4, 4)) } else g.setAttribute('iP', new InterleavedBufferAttribute(b, 1, 0)); g.instanceCount = 0
    const m = this.mesh = new Mesh(g, mat); m.name = name; m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; m.layers.set(layer); m.castShadow = layer !== LAYER.MAIN; m.receiveShadow = layer === LAYER.MAIN; m.renderOrder = name === 'plants-far' ? 392 : 390 /* after buildings, which hide many of them, and before the ground (400), which they hide */
  }
  before(mat: any) { const m = this.depth = new Mesh(this.g, mat); m.name = 'plants depth'; m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; m.layers.mask = this.mesh.layers.mask; m.renderOrder = this.mesh.renderOrder - 1; return m }
  flush() { this.g.instanceCount = this.n; this.mesh.visible = this.n > 0; if (this.depth) this.depth.visible = this.mesh.visible; if (this.n) { this.b.clearUpdateRanges(); this.b.addUpdateRange(0, this.n * this.s); this.b.needsUpdate = true } }
}
/** Cells round a point, nearest first: [di, dj] each. */
const rings = (R: number) => { const o: number[][] = []; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const d = Math.hypot(i, j); if (d <= R + 0.5) o.push([i, j, d]) } o.sort((a, b) => a[2] - b[2]); const a = new Int16Array(o.length * 2); o.forEach((q, k) => { a[k * 2] = q[0]; a[k * 2 + 1] = q[1] }); return a }
const HERE = new Vector3()
class Veg implements System {
  name = 'veg'; after = ['sky', 'ground', 'props']; ready = false
  private n = 0; private x!: Float32Array; private y!: Float32Array; private z!: Float32Array; private k!: Uint8Array; private yaw!: Float32Array; private sc!: Float32Array; private own!: Float32Array; private vr!: Uint8Array; private near!: Float32Array; private mid!: Float32Array; private farD!: Float32Array; private gone!: Float32Array; private hh!: Float32Array; /** from the middle of a plant to the furthest corner of the box round it, m */ private wide!: Float32Array
  private paved = (x: number, z: number) => { const i = Math.floor(x * 2), j = Math.floor(z * 2), a = this.floor.get(((i >> 4) + 2048) * 4096 + (j >> 4) + 2048); return a !== undefined && (this.floors.getUint16(a + (j & 15) * 2, true) >> (i & 15) & 1) === 1 }
  /** Floors that landmarks lay over the ground: 8 m blocks of 0.5 m cells, see tools/assets-veg/paving.ts */ private floor = new Map<number, number>(); private floors!: DataView
  /** Lopped over a lane: 0, or 16384 + turn of the road (8 bits) + clear height, distance and sides (6 bits), see `lopped` in the planting script. */ private lop!: Uint16Array
  private x0 = 0; private z0 = 0; private nx = 0; private nz = 0; private start!: Uint32Array; private cTop!: Float32Array; private cGone!: Float32Array; private cY!: Float32Array; private order = rings(5); private farOrder = rings(29)
  private d!: VegData; private m!: VegMats; private chunks!: List; private shade!: List; private far!: List; private farShade!: List; private grass!: Grass; private p = new Float32Array(6); private at = new Vector3(1e9, 0, 0); private dir = new Vector3(); private fAt = new Vector3(1e9, 0, 0); private fDir = new Vector3(); private sAt = new Vector3(1e9, 0, 0); private fwd = new Vector3(); private off = new Set<string>(); private green: Uint8Array | null = null; private rings: Ring[] = []
  /** Trials of `?veg=…`, see limits.ts and paint.ts: off by default until measured and looked at. */ private trial: ReadonlySet<string> = new Set(); private lv = limits(this.trial); private sorts = false; private culls = false; private pics = false; private part = 1
  private key = new Float64Array(6000); private low = new Uint32Array(6000); private ax = new Float64Array(5); /** pieces in the near shadow map, pictures in the middle one */ private inNear = 0; private inMid = 0; private cAt = new Vector3(1e9, 0, 0); private sun = new Vector3()
  private stat = { draws: 0, tris: 0, shadowTris: 0, plants: 0, near: 0, mid: 0, far: 0, grass: 0, over: 0, bytes: 0, rebuilds: 0, ms: 0, worst: 0 }
  async init(ctx: Ctx) {
    const q = ctx.quality.level, w = new Worker(new URL('./load.worker.ts', import.meta.url), { type: 'module' }), base = new URL(ctx.assets.url('assets/veg/'), location.href).href
    const half = ctx.quality.small, held = await ctx.assets.handed(VEG(half)) // what came ahead goes along with the message
    const [d, raw] = await Promise.all([new Promise<VegData>((ok, no) => { w.onmessage = e => e.data.error ? no(new Error(e.data.error)) : ok(e.data); w.onerror = e => no(new Error('veg worker: ' + e.message)); w.postMessage({ base, half: half ? 2 : 1, held }, Object.values(held)) }), ctx.assets.bin((import.meta.env.DEV && ctx.params.get('vegfile')) /* a trial planting, for looking at before it is published */ || 'world/scatter/plants_all.bin')]); w.terminate()
    // ?vegoff=grass,models,far,shadow leaves parts out, for measuring; ?vegoff=pre lights every leaf, also those behind others; ?vegoff=free keeps the sources of the textures in memory
    this.d = d; this.off = new Set((ctx.params.get('vegoff') ?? '').split(',')); const on = this.trial = new Set((ctx.params.get('veg') ?? '').split(',')); this.lv = limits(on); this.sorts = has(on, 'sort'); this.culls = has(on, 'cull'); this.pics = has(on, 'pic') && this.culls && ctx.quality.p.shadow[2] > 0; this.part = has(on, 'less') ? LESS : 1; this.read(raw, ctx.quality.p.trees); this.stat.bytes = d.bytes + raw.byteLength
    const W = 1024, V = d.meta.plants.length, head = HEAD.at = Math.ceil(this.n * 2 / W) * W, table = new Float32Array(W * (head / W + Math.ceil(V / W)) * 4)
    for (let i = 0; i < this.n; i++) { const o = i * 8; table[o] = this.x[i]; table[o + 1] = this.y[i]; table[o + 2] = this.z[i]; table[o + 3] = this.sc[i]; table[o + 4] = this.vr[i]; table[o + 5] = this.yaw[i]; table[o + 6] = this.own[i]; table[o + 7] = this.farD[i] }
    for (let i = 0; i < V; i++) { const p = d.meta.plants[i], o = (head + i) * 4; table[o] = p.box[0]; table[o + 1] = p.box[1]; table[o + 2] = p.box[2]; table[o + 3] = p.H } // no closure: it would keep the table alive
    const before = this.off.has('new') ? await import('./material-before') : null; if (before) { this.lop.fill(0); before.HEAD.at = HEAD.at } const m = this.m = ((before?.vegMaterials ?? vegMaterials) as typeof vegMaterials)(d, ctx.env, table, W, ctx.quality.p.samples > 1, this.off.has('free'), on, !this.off.has('pre')), L = (n: string) => d.meta.layers.indexOf(n), asp = (n: string) => { const f = d.meta.fits[L(n)]; return (f.x1 - f.x0) / (f.y1 - f.y0) }
    early(ctx, ...m.early ?? [])
    this.chunks = new List(m.leaves, 'plants', MAXC[q], S, CHUNK, LAYER.MAIN); if (m.leavesDepth) ctx.scene.add(this.chunks.before(m.leavesDepth)); this.shade = new List(m.leavesShadow, 'plants-shadow', MAXC[q] >> 1, S, CHUNK, LAYER.SHADOW_NEAR); this.far = new List(m.far, 'plants-far', MAXF[q], 1, 1, LAYER.MAIN, true); this.farShade = new List(m.farShadow, 'plants-far-shadow', 16000, 1, 1, LAYER.SHADOW_FAR, true)
    this.grass = new Grass(m.grass, d.meta.grass.map(L), d.meta.grass.map(asp), [22, 30, 40, 46][q], [0.45, 0.75, 1, 1.25][q], [3000, 7000, 13000, 18000][q]); this.grass.green = this.green; this.grass.paved = this.paved; this.grass.bar(this.rings); this.grass.patch = on.has('patch')
    if (this.culls) { // One list serves two maps: what the near one can see stands first. The count is set just before each draw and put back after it, for others read it (core/shadows.ts counts casters).
      const L = this.shade, F = this.farShade, half = (c: unknown) => (c as { right: number }).right; L.mesh.onBeforeRender = (_r, _s, c) => { L.g.instanceCount = half(c) < 40 ? this.inNear : L.n }; L.mesh.onAfterRender = () => { L.g.instanceCount = L.n }
      if (this.pics) { F.mesh.layers.enable(LAYER.SHADOW_NEAR); F.mesh.onBeforeRender = (_r, _s, c) => { const h = half(c); F.g.instanceCount = h < 40 ? 0 : h < 200 ? this.inMid : F.n }; F.mesh.onAfterRender = () => { F.g.instanceCount = F.n } }
    }
    for (const o of [this.chunks.mesh, this.shade.mesh, this.far.mesh, this.farShade.mesh, this.grass.mesh]) ctx.scene.add(o)
    ctx.bus.on('tile', (t: any) => { if (t.on) this.grass.forget(t.i * 256, t.j * 256, (t.i + 1) * 256, (t.j + 1) * 256) }); this.ready = true; this.refresh(ctx, true)
  }
  /** Reads the packed list and works out, per plant, which model it is and how far each level reaches. */
  private read(raw: ArrayBuffer, k: number) {
    // PLT3, written by pack() in pipeline/scatter_plants.py: counts per 32 m cell, then one plane per byte: x and z inside the cell, height difference (2 cm, zigzag), kind, turn, scale (128 more: half bare)
    const v = new DataView(raw); if (v.getUint32(0, true) !== 0x33544c50) throw new Error('plants_all.bin is of another format')
    const n = this.n = v.getUint32(4, true), x0 = this.x0 = v.getFloat32(8, true), z0 = this.z0 = v.getFloat32(12, true), w = v.getFloat32(16, true), h = v.getFloat32(20, true), cells = Math.round(w / CELL) * Math.round(h / CELL), many32 = new Uint16Array(raw, 24, cells), B = 24 + 2 * cells, P = (k: number) => new Uint8Array(raw, B + k * n, n), px = P(0), pz = P(1), lo = P(2), hi = P(3), kd = this.k = P(4), hd = P(5), sc = P(6); const G = B + 7 * n, R = G + 288 * 320; if (raw.byteLength >= R) this.green = new Uint8Array(raw, G, 288 * 320)
    const lop = this.lop = new Uint16Array(n)
    // Rings that landmarks keep clear: no weeds in them, and in paved ones no grass either.
    if (raw.byteLength > R + 2) { let o = R + 2; for (let k = v.getUint16(R, true); k > 0; k--) { const m = v.getUint16(o, true), paved = v.getUint16(o + 2, true) > 0, p = new Float32Array(m * 2); o += 4; for (let i = 0; i < m * 2; i++, o += 4) p[i] = v.getFloat32(o, true); this.rings.push({ p, paved }) }
      if (raw.byteLength >= o + 8 && v.getUint32(o, true) === 0x31504f4c) { const m = v.getUint32(o + 4, true), b = new Uint8Array(raw, o + 8); for (let i = 0, at = 0; i < m; i++) { at += b[i] | b[m + i] << 8; if (at < n) lop[at] = 16384 | b[2 * m + i] | b[3 * m + i] << 8 } o += 8 + 4 * m }
      if (raw.byteLength >= o + 8 && v.getUint32(o, true) === 0x31564150) { const m = v.getUint32(o + 4, true); this.floors = v; for (let i = 0, a = o + 8; i < m; i++, a += 36) this.floor.set((v.getInt16(a, true) + 2048) * 4096 + v.getInt16(a + 2, true) + 2048, a + 4) } }
    const F = () => new Float32Array(n), first: number[] = [], many: number[] = [], M = this.d.meta.plants; for (const p of PLANTS) { first[p.id] = M.findIndex(m => m.key === p.key); many[p.id] = M.filter(m => m.key === p.key).length }
    this.x = F(); this.y = F(); this.z = F(); this.yaw = F(); this.sc = F(); this.own = F(); this.near = F(); this.mid = F(); this.farD = F(); this.gone = F(); this.hh = F(); this.wide = F(); this.vr = new Uint8Array(n); const nx = this.nx = Math.round(w / CELL), nz = this.nz = Math.round(h / CELL); this.start = new Uint32Array(nx * nz + 1); this.cTop = new Float32Array(nx * nz); this.cGone = new Float32Array(nx * nz); this.cY = new Float32Array(nx * nz); let i = 0, yq = 0
    shrubsReset(x0, z0, w, h)
    const box = new Set(PLANTS.filter(p => p.key === 'hedge' || p.key === 'ixora' || p.key === 'duranta').map(p => p.id))
    for (let c = 0; c < cells; c++) { this.start[c] = i; const cx = x0 + (c % nx) * CELL, cz = z0 + Math.floor(c / nx) * CELL; for (const end = i + many32[c]; i < end; i++) {
      const id = kd[i], s = this.sc[i] = (sc[i] & 127) / 25, d = lo[i] | hi[i] << 8, sd = Math.imul(i + 1, 0x9e3779b1) >>> 20; yq += d & 1 ? -(d + 1 >> 1) : d >> 1; const have = many[id] > 0, vr = this.vr[i] = have ? first[id] + sd % many[id] : 0, H = this.hh[i] = have ? M[vr].H * s : 0; /* kinds without a model yet stay out */ if (have) { const B = M[vr].box /* half width, bottom, top */, r = B[0] * s, t = Math.max(Math.abs(B[1] * s - H / 2), Math.abs(B[2] * s - H / 2)); this.wide[i] = Math.sqrt(2 * r * r + t * t) } this.x[i] = cx + (px[i] + 0.5) / 256 * CELL; this.z[i] = cz + (pz[i] + 0.5) / 256 * CELL; this.y[i] = yq / 50; this.yaw[i] = hd[i] === 8 && !box.has(id) ? sd * 0.0061 % 6.28318 : hd[i] / 256 * 6.28318; /* 8 on anything but a hedge: any way round */ this.own[i] = (sd * 97 + 13) % 256 / 256 + (sc[i] > 127 ? 2 : 0)
      this.near[i] = this.lv.near(H) * k; this.farD[i] = this.mid[i] = this.lv.mid(H) * k; /* then the far picture, sharp enough from here */ this.gone[i] = H * this.lv.gone * Math.min(1, k)
      if (have && !PLANTS[id - 1].tree && !PLANTS[id - 1].r && H > 0.35) shrubMark(this.x[i], this.z[i], M[vr].box[0] * s * 0.75)
      this.cTop[c] = Math.max(this.cTop[c], H); this.cGone[c] = Math.max(this.cGone[c], this.gone[i]); this.cY[c] = this.y[i]
    } }
    this.start[cells] = n; this.stat.plants = n
  }
  /** Left and right planes of the view, on the map, widened by `slack` radians. */
  private planes(cam: Ctx['camera'], slack: number) {
    const f = this.fwd, half = Math.tan(cam.fov * Math.PI / 360) * cam.aspect, l = Math.hypot(f.x, f.z), p = this.p; if (l < 0.55) { p.fill(0); return }
    const a = Math.atan2(f.z, f.x), h = Math.min(1.5, Math.atan(half / Math.max(0.3, l)) + slack); for (let s = 0; s < 2; s++) { const b = a + (s ? h : -h), nx = s ? Math.sin(b) : -Math.sin(b), nz = s ? -Math.cos(b) : Math.cos(b); p[s * 3] = nx; p[s * 3 + 1] = nz; p[s * 3 + 2] = -(nx * cam.position.x + nz * cam.position.z) }
  }
  private put(l: List, i: number, lod: number, from: number, to: number, part = 1) {
    const t = this.d.table, v = this.vr[i] * 6 + lod * 2, first = t[v], c = Math.ceil(t[v + 1] * part), a = l.a; if (l.n + c > l.max) { this.stat.over++; return } let o = l.n * S; const code = Math.round(from) + Math.round(to) * 1024
    for (let q = 0; q < c; q++) { a[o++] = this.x[i]; a[o++] = this.y[i]; a[o++] = this.z[i]; a[o++] = this.sc[i]; a[o++] = first + q * CHUNK * 4; a[o++] = this.yaw[i] + this.lop[i] * 8; a[o++] = code; a[o++] = this.own[i] } l.n += c
  }
  private closeUp(cam: Ctx['camera']) {
    const ex = cam.position.x, ey = cam.position.y, ez = cam.position.z, ci = Math.floor((ex - this.x0) / CELL), cj = Math.floor((ez - this.z0) / CELL), L = this.chunks, P = this.p, o = this.order, K = this.key; L.n = 0; let a = 0, b = 0, m = 0
    for (let k = 0; k < o.length; k += 2) {
      const i = ci + o[k], j = cj + o[k + 1]; if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) continue; const cell = j * this.nx + i, s0 = this.start[cell], s1 = this.start[cell + 1]; if (s0 === s1) continue
      const x = this.x0 + (i + 0.5) * CELL, z = this.z0 + (j + 0.5) * CELL, R = 23 + this.cTop[cell] * 0.6; if (P[0] * x + P[1] * z + P[2] < -R || P[3] * x + P[4] * z + P[5] < -R) continue
      for (let q = s0; q < s1; q++) {
        const px = this.x[q], pz = this.z[q], dx = px - ex, dy = this.y[q] - ey, dz = pz - ez, d = Math.sqrt(dx * dx + dy * dy + dz * dz), f = this.farD[q]; if (d > f * 1.16 || !this.hh[q]) continue
        const r = 1.2 + this.hh[q] * 0.62; if (P[0] * px + P[1] * pz + P[2] < -r || P[3] * px + P[4] * pz + P[5] < -r) continue
        const n = this.near[q], far = this.mid[q], one = d < n * 1.16, two = d > n * 0.98 && d < far * 1.16; if (one) a++; if (two) b++
        if (this.sorts && m < K.length - 1) { const at = Math.floor(d * 64) * 1048576 + q * 2; if (one) K[m++] = at; if (two) K[m++] = at + 1; continue } /* number of the plant < 2^19, the level in the last bit */ if (one) this.put(L, q, 0, 0, n); if (two) this.put(L, q, 1, n, far)
      }
    }
    if (m) { K.subarray(0, m).sort(); for (let i = 0; i < m; i++) { const v = K[i] % 1048576, q = Math.floor(v / 2); if (v % 2) this.put(L, q, 1, this.near[q], this.mid[q]); else this.put(L, q, 0, 0, this.near[q]) } }
    L.flush(); this.stat.near = a; this.stat.mid = b
  }
  /** Casters for the two near shadow maps, all round because shade falls into view from behind too. */
  private shadows(cam: Ctx['camera']) {
    const ex = cam.position.x, ez = cam.position.z, L = this.shade, ci = Math.floor((ex + this.fwd.x * 55 - this.x0) / CELL), cj = Math.floor((ez + this.fwd.z * 55 - this.z0) / CELL), o = this.order; L.n = 0
    for (let k = 0; k < o.length; k += 2) { const i = ci + o[k], j = cj + o[k + 1]; if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) continue; const cell = j * this.nx + i; for (let q = this.start[cell]; q < this.start[cell + 1]; q++) { const d = Math.hypot(this.x[q] - ex, this.z[q] - ez), h = this.hh[q]; if (h < 0.5 || (h < 1 && d > 30) || (h < 2.2 && d > 60)) continue; this.put(L, q, d < Math.max(14, h * 2.6) ? 1 : 2, 0, 1023) } } L.flush()
  }
  private distant(cam: Ctx['camera'], reach: number) {
    const ex = cam.position.x, ey = cam.position.y, ez = cam.position.z, P = this.p, L = this.far, B = 4, bi = Math.floor((ex - this.x0) / CELL / B), bj = Math.floor((ez - this.z0) / CELL / B), o = this.farOrder, a = L.a, nx = this.nx, nz = this.nz; let n = 0
    for (let k = 0; k < o.length && n < L.max - 600; k += 2) {
      const I = bi + o[k], J = bj + o[k + 1]; if (I < 0 || J < 0 || I * B >= nx || J * B >= nz) continue; const cx = this.x0 + (I + 0.5) * CELL * B, cz = this.z0 + (J + 0.5) * CELL * B; if (P[0] * cx + P[1] * cz + P[2] < -100 || P[3] * cx + P[4] * cz + P[5] < -100 || Math.hypot(cx - ex, cz - ez) - 92 > reach) continue
      for (let j = J * B; j < Math.min(nz, (J + 1) * B); j++) for (let i = I * B; i < Math.min(nx, (I + 1) * B); i++) {
        const c = j * nx + i, s0 = this.start[c], s1 = this.start[c + 1]; if (s0 === s1) continue; const x = this.x0 + (i + 0.5) * CELL, z = this.z0 + (j + 0.5) * CELL, d = Math.max(0, Math.sqrt((x - ex) ** 2 + (z - ez) ** 2 + (this.cY[c] - ey) ** 2) - 24); if (d > this.cGone[c] || P[0] * x + P[1] * z + P[2] < -34 || P[3] * x + P[4] * z + P[5] < -34) continue
        // Tallest first in every cell: once one is too small to see, the rest are too. Those near enough for a model are listed too, for the mirror of the lake; for the eye the shader folds them up.
        for (let q = s0; q < s1 && n < L.max; q++) { if (this.gone[q] < d) break; a[n++] = q }
      }
    }
    L.n = n; L.flush(); this.stat.far = n
  }
  /** The same with `cull`: first the pieces of plants that the near map can see (nearest to the sun first), then what only the middle map needs: shrubs, and trees too unless they cast there as pictures. */
  private casters(cam: Ctx['camera'], light: Vector3) {
    const p = cam.position, f = this.fwd, l = Math.hypot(f.x, f.z) || 1, cx = p.x + f.x / l * 18, cz = p.z + f.z / l * 18, L = this.shade, o = this.order, K = this.key, W = this.low, A = sunAxes(light.x, light.y, light.z, this.ax), ci = Math.floor((p.x + f.x * 55 - this.x0) / CELL), cj = Math.floor((p.z + f.z * 55 - this.z0) / CELL); let m = 0, w = 0; L.n = 0
    for (let k = 0; k < o.length; k += 2) { const i = ci + o[k], j = cj + o[k + 1]; if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) continue; const cell = j * this.nx + i; for (let q = this.start[cell]; q < this.start[cell + 1]; q++) {
      const h = this.hh[q]; if (h < 0.5) continue; const dx = this.x[q] - p.x, dz = this.z[q] - p.z; if (this.lv.shade(h, Math.sqrt(dx * dx + dz * dz)) < 0) continue; const y = this.y[q] + h / 2 - p.y
      if (inCascade(A, this.x[q] - cx, y, this.z[q] - cz, Math.max(h * 0.75, this.wide[q]) + 7 + 0.026 * Math.sqrt(dx * dx + dz * dz + y * y) /* 1 m of play, 6 m that the rider may go or turn before the next list, and the way the shade goes while the sun moves on by 1.5 degrees */, 26, false)) { if (m < K.length) K[m++] = (this.sorts ? Math.floor((2000 - dx * light.x - y * light.y - dz * light.z) * 8) : m) * 1048576 + q } else if ((!this.pics || h < PICTURED) && w < W.length) W[w++] = q
    } }
    if (this.sorts) K.subarray(0, m).sort(); const add = (q: number) => { const dx = this.x[q] - p.x, dz = this.z[q] - p.z; this.put(L, q, this.lv.shade(this.hh[q], Math.sqrt(dx * dx + dz * dz)), 0, 1023, this.part) }
    for (let i = 0; i < m; i++) add(K[i] % 1048576); this.inNear = L.n; for (let i = 0; i < w; i++) add(W[i]); L.flush()
  }
  private farShadows(x: number, z: number) {
    const L = this.farShade, a = L.a, R = 860, i0 = Math.max(0, Math.floor((x - R - this.x0) / CELL)), i1 = Math.min(this.nx - 1, Math.floor((x + R - this.x0) / CELL)), j0 = Math.max(0, Math.floor((z - R - this.z0) / CELL)), j1 = Math.min(this.nz - 1, Math.floor((z + R - this.z0) / CELL)); let n = 0; this.inMid = 0
    // With `pic` in two rounds: first the cells within 260 m, whose trees also cast into the middle map (110 m to each side of a point 70 m ahead, in any direction, and what stands towards the sun).
    for (let turn = this.pics ? 0 : 1; turn < 2; turn++) { for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { if (this.pics && Math.hypot(this.x0 + (i + 0.5) * CELL - x, this.z0 + (j + 0.5) * CELL - z) < 260 === (turn === 1)) continue; const c = j * this.nx + i; for (let q = this.start[c]; q < this.start[c + 1] && n < L.max; q++) { if (this.hh[q] < PICTURED) break; a[n++] = q } } if (!turn) this.inMid = n } L.n = n; L.flush()
  }
  private refresh(ctx: Ctx, all = false) {
    const cam = ctx.camera, t = performance.now(), p = cam.position, odd = ctx.frame & 1; cam.getWorldDirection(this.fwd)
    const moved = all || p.distanceToSquared(this.at) > 0.6 || this.fwd.distanceToSquared(this.dir) > 0.0022, grown = this.grass.follow(p.x, p.z, ctx, all ? 500 : 6)
    // Lists are spread over frames so that no single frame pays for all of them.
    if (moved || grown) { this.planes(cam, 0.09); if (!this.off.has('grass')) this.grass.pack(p.x, p.y, p.z, this.p) }
    if (moved) { this.at.copy(p); this.dir.copy(this.fwd); if (!this.off.has('models')) this.closeUp(cam); this.stat.rebuilds++ }
    if (all || (odd && (p.distanceToSquared(this.fAt) > 36 || this.fwd.distanceToSquared(this.fDir) > 0.0022))) { this.fAt.copy(p); this.fDir.copy(this.fwd); this.planes(cam, 0.12); if (!this.off.has('far')) this.distant(cam, Math.min(3700, ctx.quality.p.far)) }
    if (this.culls && !this.off.has('shadow') && (all || !odd)) { const f = this.fwd, l = Math.hypot(f.x, f.z) || 1, s = ctx.env.lightDir; HERE.set(p.x + f.x / l * 18, p.y, p.z + f.z / l * 18); if (all || HERE.distanceToSquared(this.cAt) > 25 || s.dot(this.sun) < 0.9997 /* 1.4 degrees */) { this.cAt.copy(HERE); this.sun.copy(s); this.casters(cam, s) } }
    if (all || (!odd && p.distanceToSquared(this.sAt) > 64)) { this.sAt.copy(p); if (!this.off.has('shadow')) { if (!this.culls) this.shadows(cam); if (ctx.quality.p.shadow[2]) this.farShadows(p.x, p.z) } }
    const ms = performance.now() - t; this.stat.ms = this.stat.ms * 0.98 + ms * 0.02; if (!all) this.stat.worst = Math.max(this.stat.worst, ms)
  }
  update(_dt: number, ctx: Ctx) { if (this.ready) this.refresh(ctx) }
  tile(t: TileKey, on: boolean, ctx: Ctx) {
    const key = 'veg_' + t.key; ctx.solids.remove(key); if (!on || t.lod > 0 || !this.n) return; ctx.solids.begin(key)
    const i0 = Math.round((t.i * 256 - this.x0) / CELL), j0 = Math.round((t.j * 256 - this.z0) / CELL); for (let j = Math.max(0, j0); j < Math.min(this.nz, j0 + 8); j++) for (let i = Math.max(0, i0); i < Math.min(this.nx, i0 + 8); i++) { const c = j * this.nx + i; for (let q = this.start[c]; q < this.start[c + 1]; q++) { const r = PLANTS[this.k[q] - 1].r * this.sc[q]; if (r > 0) ctx.solids.addCircle(this.x[q], this.z[q], r, this.y[q] - 0.5, this.y[q] + this.hh[q] * 0.45, 2) } }
    ctx.solids.end()
  }
  stats(): Record<string, number> {
    if (!this.ready) return {}; const s = this.stat, on = (m: Mesh) => +m.visible; s.draws = on(this.chunks.mesh) + on(this.far.mesh) + on(this.grass.mesh); s.tris = this.chunks.n * this.chunks.tri + this.far.n * 2 + this.grass.n * 6; s.shadowTris = this.shade.n * 64; s.grass = this.grass.n; return { ...s }
  }
}
export default new Veg()
