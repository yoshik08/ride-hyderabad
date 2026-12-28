// Everything past the detailed tiles. (1) One instanced patch per far tile of the play area, heights from the height grid, colour from a
// picture of the whole area seen from above. (2) A ring of plain ground out to 8 km. (3) The skyline: real buildings as plain boxes.
// All three are baked by bake/far_bake.py; sources are listed there.
import { unpackBin } from '../core/unpack.ts'
import { MIYAPUR } from '../districts/active.ts'
import { early } from '../core/early'
import { BoxGeometry, BufferAttribute, BufferGeometry, DataTexture, DynamicDrawUsage, FloatType, Frustum, InstancedBufferAttribute, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshStandardNodeMaterial, NearestFilter, RedFormat, SRGBColorSpace, Sphere, Texture, Vector3 } from 'three/webgpu'
import { attribute, float, floor, Fn, fract, int, ivec2, max, mix, normalize, normalGeometry, positionGeometry, sin, smoothstep, step, texture, transformNormalToView, varying, vec2, vec3 } from 'three/tsl'
import type { Ctx } from '../core/types'
import { BOUNDS, TILE } from '../core/geo'
import { dimLight, type GroundMats } from './material'
import overviewUrl from './far/overview.webp?url'
import ringUrl from './far/ring.webp?url'
import overviewSmall from './far/overview.s.webp?url'
import ringSmall from './far/ring.s.webp?url'
import ringBin from './far/ring.bin?url'
import blocksBin from './far/blocks.bin?url'
const T = (v: any): any => v
/** Night light on ground too far off for the map of lamps: the glow of the city plus the average of many lamp pools. guess: set by eye to meet the near ground without a step. */
const NIGHT = vec3(0.19, 0.17, 0.145)
const I0 = Math.floor(BOUNDS.x0 / TILE), I1 = Math.floor(BOUNDS.x1 / TILE), J0 = Math.floor(BOUNDS.z0 / TILE), J1 = Math.floor(BOUNDS.z1 / TILE), NI = I1 - I0 + 1, NJ = J1 - J0 + 1
/** Ring: half size and lattice step in metres; must match far_bake.py. */
const R = 8192, RS = 128, TX = (I1 + 1) * TILE, TZ = (J1 + 1) * TILE
const picture = async (url: string) => { const b = await (await fetch(url)).blob(), im = await createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), t = new Texture(im as any); t.colorSpace = SRGBColorSpace; t.flipY = false; t.generateMipmaps = true; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.anisotropy = 8; t.premultiplyAlpha = false; t.needsUpdate = true; return { t, bytes: b.size } }
const binary = async (url: string) => {
  const res = await fetch(url)
  if (!res.ok) throw Error(url + ' ' + res.status)
  return unpackBin(await res.arrayBuffer())
}
export class FarGround {
  private covered = new Uint8Array(NI * NJ); private lo = new Float32Array(NI * NJ); private hi = new Float32Array(NI * NJ); private off!: InstancedBufferAttribute; private mesh: Mesh | null = null; private fr = new Frustum(); private pm = new Matrix4(); private sp = new Sphere(new Vector3(), 1); visible = 0; blocks = 0
  private ctx: Ctx; private mats: GroundMats
  constructor(ctx: Ctx, mats: GroundMats) { this.ctx = ctx; this.mats = mats }
  cover(i: number, j: number, on: boolean) { const a = i - I0, b = j - J0; if (a >= 0 && b >= 0 && a < NI && b < NJ) this.covered[b * NI + a] = on ? 1 : 0 }
  async init() {
    const g = this.ctx.ground, hand = !!this.ctx.quality.small; if (!g.nx) return; const local = (p: string, fallback: string) => MIYAPUR ? this.ctx.assets.url('world/far/' + p) : fallback
    const [over, ring, rb, bb] = await Promise.all([
      picture(local(hand ? 'overview.s.webp' : 'overview.webp', hand ? overviewSmall : overviewUrl)),
      picture(local(hand ? 'ring.s.webp' : 'ring.webp', hand ? ringSmall : ringUrl)),
      binary(local('ring.bin', ringBin)), binary(local('blocks.bin', blocksBin))]); this.ctx.assets.bytes += over.bytes + ring.bytes + rb.byteLength + bb.byteLength; early(this.ctx, over.t, ring.t)
    const f = new Float32Array(g.nx * g.nz); for (let k = 0; k < f.length; k++) f[k] = g.h[k] * 0.01
    const ht = new DataTexture(f, g.nx, g.nz, RedFormat, FloatType); ht.minFilter = ht.magFilter = NearestFilter; ht.needsUpdate = true
    for (let b = 0; b < NJ; b++) for (let a = 0; a < NI; a++) { let l = 1e9, h = -1e9; for (let z = 0; z <= 64; z += 4) for (let x = 0; x <= 64; x += 4) { const u = Math.min(g.nx - 1, Math.round((((a + I0) * TILE + x * 4) - g.x0) / g.step)), v = Math.min(g.nz - 1, Math.round((((b + J0) * TILE + z * 4) - g.z0) / g.step)), y = f[Math.max(0, v) * g.nx + Math.max(0, u)]; l = Math.min(l, y); h = Math.max(h, y) } this.lo[b * NI + a] = l; this.hi[b * NI + a] = h }
    // One patch: 16 x 16 cells of 16 m, with a skirt.
    const N = 16, pos: number[] = [], idx: number[] = []; for (let z = 0; z <= N; z++) for (let x = 0; x <= N; x++) pos.push(x / N, 0, z / N); for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { const a = z * (N + 1) + x; idx.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2) }
    const rim: number[] = []; for (let x = 0; x < N; x++) rim.push(x); for (let z = 0; z < N; z++) rim.push(z * (N + 1) + N); for (let x = N; x > 0; x--) rim.push(N * (N + 1) + x); for (let z = N; z > 0; z--) rim.push(z * (N + 1)); const s0 = pos.length / 3; for (const r of rim) pos.push(pos[r * 3], -1, pos[r * 3 + 2]); rim.forEach((r, k) => { const q = rim[(k + 1) % rim.length], a = s0 + k, b = s0 + (k + 1) % rim.length; idx.push(r, q, a, q, b, a) })
    const geo = new InstancedBufferGeometry(); geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); geo.setIndex(idx); this.off = new InstancedBufferAttribute(new Float32Array(NI * NJ * 2), 2); this.off.setUsage(DynamicDrawUsage); geo.setAttribute('off', this.off); geo.instanceCount = 0
    const m = new MeshStandardNodeMaterial(); m.name = 'ground-far'; m.metalness = 0; const h = texture(ht) as any
    const at = (p: any) => T(h.load(ivec2(int(T(p.x).clamp(0, g.nx - 1)), int(T(p.y).clamp(0, g.nz - 1)))).x)
    const o = T(attribute('off', 'vec2')), p = T(positionGeometry), xz = T(vec2(p.x, p.z).mul(TILE).add(o)), cell = T(xz.sub(vec2(g.x0, g.z0)).div(g.step).add(0.5)).floor()
    m.positionNode = Fn(() => vec3(xz.x, at(cell).add(p.y.mul(6)), xz.y))()
    const n = T(varying(vec3(at(cell.sub(vec2(4, 0))).sub(at(cell.add(vec2(4, 0)))), 32, at(cell.sub(vec2(0, 4))).sub(at(cell.add(vec2(0, 4))))), 'vFn')); m.normalNode = transformNormalToView(normalize(n))
    const w = T(varying(xz, 'vFx')), pic = texture(over.t, w.add(vec2(TX, TZ)).div(vec2(TX * 2, TZ * 2))) as any
    const alb = T(pic.rgb.mul(this.mats.drift(vec2(w.x, w.y.negate())))).toVar(); m.colorNode = alb; m.emissiveNode = T(dimLight(alb, NIGHT)).mul(NIGHT).mul(T(this.ctx.env.u.night)); m.roughnessNode = mix(float(0.95), float(0.5), T(this.ctx.env.u.wet))
    this.mesh = new Mesh(geo, m); this.mesh.name = 'ground far'; this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.mesh.receiveShadow = true; this.mesh.renderOrder = 410; this.ctx.scene.add(this.mesh)
    this.ring(ring.t, new Int16Array(rb)); this.skyline(bb); this.cull()
  }
  private ring(tex: Texture, h: Int16Array) {
    const N = 2 * R / RS, W = N + 1, xs: number[] = [], zs: number[] = [], g = this.ctx.ground // lattice lines, with the edge of the tiles as a line of its own
    for (let k = 0; k <= N; k++) { xs.push(-R + k * RS); zs.push(-R + k * RS) }
    const at = (x: number, z: number) => { const u = Math.min(N - 1e-6, Math.max(0, (x + R) / RS)), v = Math.min(N - 1e-6, Math.max(0, (z + R) / RS)), a = Math.floor(u), b = Math.floor(v), fu = u - a, fv = v - b, q = (i: number, j: number) => h[j * W + i] / 100; return (q(a, b) * (1 - fu) + q(a + 1, b) * fu) * (1 - fv) + (q(a, b + 1) * (1 - fu) + q(a + 1, b + 1) * fu) * fv }
    const pos: number[] = [], uv: number[] = [], id = new Int32Array(W * W).fill(-1), idx: number[] = [], own = (x: number, z: number) => g.h[Math.max(0, Math.min(g.nz - 1, Math.round((z - g.z0) / g.step))) * g.nx + Math.max(0, Math.min(g.nx - 1, Math.round((x - g.x0) / g.step)))] / 100
    const put = (i: number, j: number) => { const k = j * W + i; if (id[k] < 0) { id[k] = pos.length / 3; const x = xs[i], z = zs[j], on = Math.abs(x) <= TX && Math.abs(z) <= TZ; pos.push(x, on ? own(x, z) : at(x, z), z); uv.push((x + R) / (2 * R), (z + R) / (2 * R)) } return id[k] }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = xs[i] + RS / 2, z = zs[j] + RS / 2; if (Math.abs(x) < TX && Math.abs(z) < TZ || Math.hypot(x, z) > R + 400) continue; const a = put(i, j), b = put(i, j + 1), c = put(i + 1, j), d = put(i + 1, j + 1); idx.push(a, b, c, c, b, d) }
    // A skirt hides what is left between the 128 m lattice and the finer rim of the tiles.
    const lip = (x0: number, z0: number, x1: number, z1: number) => { const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 16), s = pos.length / 3; for (let k = 0; k <= n; k++) { const x = x0 + (x1 - x0) * k / n, z = z0 + (z1 - z0) * k / n, y = own(x, z); for (const [d, out] of [[0, 0], [-14, 10]]) { pos.push(x + Math.sign(x) * (Math.abs(x) >= TX ? out : 0), y + d, z + Math.sign(z) * (Math.abs(z) >= TZ ? out : 0)); uv.push((x + R) / (2 * R), (z + R) / (2 * R)) } } for (let k = 0; k < n; k++) { const a = s + k * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3, a, a + 2, a + 1, a + 2, a + 3, a + 1) } }
    lip(-TX, -TZ, TX, -TZ); lip(TX, -TZ, TX, TZ); lip(TX, TZ, -TX, TZ); lip(-TX, TZ, -TX, -TZ)
    const geo = new BufferGeometry(); geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); geo.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); geo.setIndex(idx); geo.computeVertexNormals()
    const m = new MeshStandardNodeMaterial(); m.name = 'ground-ring'; m.metalness = 0; const c = texture(tex) as any, land = smoothstep(0.35, 0.65, c.a), w = T(varying(positionGeometry.xz, 'vRx')); const alb = T(c.rgb.mul(mix(float(1), this.mats.drift(vec2(w.x, w.y.negate())), land))).toVar(); m.colorNode = alb; m.emissiveNode = T(dimLight(alb, NIGHT)).mul(NIGHT).mul(land).mul(T(this.ctx.env.u.night)); m.roughnessNode = mix(float(0.12), mix(float(0.95), float(0.55), T(this.ctx.env.u.wet)), land)
    const mesh = new Mesh(geo, m); mesh.name = 'ground ring'; mesh.matrixAutoUpdate = false; mesh.renderOrder = 420; mesh.frustumCulled = false; this.ctx.scene.add(mesh)
  }
  private skyline(b: ArrayBuffer) {
    const count = new Int32Array(b, 0, 16), box = new BoxGeometry(1, 1, 1); box.translate(0, 0.5, 0); { // no bottom
      const i = box.index!.array as Uint16Array, keep: number[] = []; for (let k = 0; k < i.length; k += 3) if (!(k >= 18 && k < 24)) keep.push(i[k], i[k + 1], i[k + 2]); box.setIndex(keep) }
    const m = new MeshStandardNodeMaterial(); m.name = 'skyline'; m.metalness = 0; const e = this.ctx.env.u as any
    const a = T(attribute('bp', 'vec3')), s = T(attribute('bs', 'vec3')), c = T(attribute('bc', 'vec2')), p = T(positionGeometry), size = T(vec3(s.y, s.x, s.z).mul(0.1)), local = T(p.mul(size)); m.positionNode = local.add(vec3(a.x, a.z.mul(0.1), a.y))
    const tone = T(varying(c.x, 'vBt')), kind = T(varying(floor(c.y.mul(255).add(0.5)), 'vBk')), L = T(varying(local, 'vBl')), n = T(varying(normalGeometry, 'vBn')), H = T(varying(size.y, 'vBh'))
    const wall = Fn(() => { // floors and bays, painted plaster below thirty metres and glass bands above
      const side = step(0.5, T(n.y).abs().oneMinus()), u = mix(L.x, L.z, T(n.x).abs()), tall = step(0.5, fract(kind.mul(0.5)).mul(2)), r = fract(sin(tone.mul(255).mul(78.233)).mul(43758.5)), r2 = fract(sin(tone.mul(255).mul(12.9898)).mul(4375.85))
      const paint = mix(mix(vec3(0.50, 0.46, 0.39), vec3(0.40, 0.38, 0.35), r), mix(vec3(0.46, 0.33, 0.24), vec3(0.56, 0.55, 0.52), r2), step(0.55, r)), glass = mix(vec3(0.10, 0.13, 0.155), vec3(0.20, 0.215, 0.22), r2), fy = fract(L.y.div(3.3)), fx = fract(u.div(3.1))
      const win = smoothstep(0.28, 0.36, fy).mul(smoothstep(0.78, 0.7, fy)).mul(smoothstep(0.2, 0.28, fx)).mul(smoothstep(0.82, 0.74, fx)), band = smoothstep(0.3, 0.36, fy).mul(smoothstep(0.98, 0.9, fy)), face = mix(mix(paint, vec3(0.07, 0.075, 0.08), win.mul(0.75)), mix(paint.mul(0.8), glass, band), tall.mul(step(0.35, r2)))
      const roof = mix(vec3(0.36, 0.34, 0.31), vec3(0.25, 0.235, 0.22), r2); return mix(roof, face.mul(mix(float(0.62), float(1), smoothstep(0, 7, L.y))), side)
    })
    const lit = Fn(() => { const side = step(0.5, T(n.y).abs().oneMinus()), u = mix(L.x, L.z, T(n.x).abs()), cell = floor(vec2(u.div(3.1), L.y.div(3.3))), h = fract(sin(cell.x.mul(127.1).add(cell.y.mul(311.7)).add(tone.mul(255).mul(17.3))).mul(43758.5)), h2 = fract(h.mul(91.7)), fy = fract(L.y.div(3.3)), fx = fract(u.div(3.1)), win = smoothstep(0.28, 0.36, fy).mul(smoothstep(0.78, 0.7, fy)).mul(smoothstep(0.16, 0.26, fx)).mul(smoothstep(0.84, 0.74, fx)); return mix(vec3(1, 0.72, 0.42), vec3(0.8, 0.92, 1), step(0.55, h2)).mul(win).mul(step(h, 0.26)).mul(side).mul(e.night).mul(1.1).add(vec3(1, 0.05, 0.03).mul(smoothstep(1.6, 0, H.sub(L.y))).mul(step(45, H)).mul(e.night).mul(0.5)) })
    m.colorNode = wall(); m.emissiveNode = lit(); m.roughnessNode = float(0.85); m.normalNode = transformNormalToView(normalize(n))
    const ib = new Int16Array(b, 64), stride = 7, u8 = new Uint8Array(b, 64); void u8; let at = 0
    for (const nb of count) { if (nb) { const g = new InstancedBufferGeometry(); g.index = box.index; g.setAttribute('position', box.getAttribute('position')); g.setAttribute('normal', box.getAttribute('normal')); const f = new Float32Array(nb * 6), cb = new Uint8Array(nb * 4); let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9, y1 = 0
      for (let k = 0; k < nb; k++) { const q = (at + k) * stride; for (let i = 0; i < 6; i++) f[k * 6 + i] = ib[q + i]; const c2 = ib[q + 6]; cb[k * 4] = c2 & 255; cb[k * 4 + 1] = (c2 >> 8) & 255; x0 = Math.min(x0, f[k * 6]); x1 = Math.max(x1, f[k * 6]); z0 = Math.min(z0, f[k * 6 + 1]); z1 = Math.max(z1, f[k * 6 + 1]); y1 = Math.max(y1, f[k * 6 + 2] * 0.1 + f[k * 6 + 3] * 0.1) }
      const ib2 = new InstancedInterleavedBuffer(f, 6, 1); g.setAttribute('bp', new InterleavedBufferAttribute(ib2, 3, 0)); g.setAttribute('bs', new InterleavedBufferAttribute(ib2, 3, 3)); g.setAttribute('bc', new InstancedBufferAttribute(cb, 4, true)); g.instanceCount = nb
      g.boundingSphere = new Sphere(new Vector3((x0 + x1) / 2, y1 / 2, (z0 + z1) / 2), Math.hypot(x1 - x0, z1 - z0) / 2 + 120); const mesh = new Mesh(g, m); mesh.name = 'skyline'; mesh.matrixAutoUpdate = false; mesh.renderOrder = 380; this.ctx.scene.add(mesh); this.blocks += nb } at += nb }
    void max; void Fn
  }
  private cull() {
    if (!this.mesh) return; const c = this.ctx.camera; this.pm.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); this.fr.setFromProjectionMatrix(this.pm, c.coordinateSystem, (c as any).reversedDepth); let n = 0; const a = this.off.array as Float32Array
    for (let b = 0; b < NJ; b++) for (let i = 0; i < NI; i++) { const k = b * NI + i; if (this.covered[k]) continue; const y = (this.lo[k] + this.hi[k]) / 2, x = (i + I0 + 0.5) * TILE, z = (b + J0 + 0.5) * TILE; this.sp.center.set(x, y, z); this.sp.radius = 182 + (this.hi[k] - this.lo[k]) / 2; if (!this.fr.intersectsSphere(this.sp)) continue; a[n * 2] = (i + I0) * TILE; a[n * 2 + 1] = (b + J0) * TILE; n++ }
    this.visible = n; this.off.clearUpdateRanges(); this.off.addUpdateRange(0, n * 2); this.off.needsUpdate = true; (this.mesh.geometry as InstancedBufferGeometry).instanceCount = n; this.mesh.visible = n > 0
  }
  update(_ctx: Ctx) { this.cull() }
}
