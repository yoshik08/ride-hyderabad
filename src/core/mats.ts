// The city's shared materials. Everything built with Mesher is drawn with `solid`, `glass` or `cut`; `solidFar` and `glassFar`
// are the cheap versions for far meshes and for quality 0 and 1. A sixth, `mirror`, paints the small cube map that glass and
// metal reflect. docs/research/materials.md explains every number a modeller can set.
import { Box3, BufferAttribute, BufferGeometry, Color, CubeCamera, CubeRenderTarget, CubeTexture, DataArrayTexture, DataTexture, DataUtils, DoubleSide, HalfFloatType, InterleavedBuffer, InterleavedBufferAttribute, LightingModel, LinearFilter, LinearMipmapLinearFilter, LinearMipmapNearestFilter, LinearSRGBColorSpace, Mesh, NearestFilter, NodeMaterial, NoColorSpace, RedFormat, RendererUtils, RepeatWrapping, RGBAFormat, Scene, Sphere, SphereGeometry, SRGBColorSpace, BackSide, UnsignedByteType, Vector2, Vector3, Vector4, type Texture } from 'three/webgpu'
import * as TSL from 'three/tsl'
import { lampLight } from '../props/lightgrid'
import type { Env } from './env'
import type { Built } from './mesh'
import { CityMirror } from './reflect'
import type { Ctx } from './types'
import { SOLIDS, TEX_SETS, TexArrays } from './texindex'
type N = any
// The typings of the shading language reject most vector maths, so the functions are taken untyped.
const { abs, attribute, cameraPosition, cameraWorldMatrix, clamp, cross, cubeTexture, diffuseColor, dFdx, dFdy, dot, exp, exp2, float, floor, fract, If, int, inverseSqrt, ivec2, log2, max, min, mix, modelWorldMatrix, normalize, positionGeometry, positionView, positionWorld, pow, reflect, renderGroup, select, sign, Fn, bool, property, transformNormalToView, smoothstep, sqrt, step, texture, uniform, uniformArray, varying, vec2, vec3, vec4, normalWorldGeometry, normalViewGeometry, frontFacing, isolate, pmremTexture, screenCoordinate } = TSL as N
const PI = Math.PI, LAYERS = 64
/** Wraps the two buffers of a Bucket. No copying, no loop over vertices. */
export function geometry(b: Built) {
  const g = new BufferGeometry(), a = new InterleavedBuffer(b.att, 16), B = b.box, at = (n: string, o: number) => g.setAttribute(n, new InterleavedBufferAttribute(a, 4, o, true))
  g.setAttribute('position', new BufferAttribute(b.pos, 3)); at('normal', 0); at('nw', 0); at('uvq', 4); at('tint', 8); at('look', 12)
  g.setIndex(new BufferAttribute(b.index, 1)); g.boundingBox = new Box3(new Vector3(B[0], B[1], B[2]), new Vector3(B[3], B[4], B[5])); g.boundingSphere = g.boundingBox.getBoundingSphere(new Sphere()); return g
}

// ---- small textures made in code ------------------------------------------------------------------------------------------
const rand = (s: number) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
/** Periodic value noise summed over octaves, 0..1, stretched to use the full range. */
function noise(W: number, fx: number, fy: number, oct: number, seed: number, gain = 0.5) {
  const o = new Float32Array(W * W); let amp = 1
  for (let q = 0; q < oct && fx <= W && fy <= W; q++, amp *= gain, fx *= 2, fy *= 2) {
    const r = rand(seed * 977 + q), g = Float32Array.from({ length: fx * fy }, r), xi = new Uint16Array(W), xj = new Uint16Array(W), xt = new Float32Array(W)
    for (let x = 0; x < W; x++) { const u = (x + 0.5) / W * fx, i = Math.floor(u), t = u - i; xi[x] = i % fx; xj[x] = (i + 1) % fx; xt[x] = t * t * (3 - 2 * t) }
    for (let y = 0; y < W; y++) { const v = (y + 0.5) / W * fy, j = Math.floor(v), t = v - j, s = t * t * (3 - 2 * t), a = (j % fy) * fx, b = ((j + 1) % fy) * fx; for (let x = 0; x < W; x++) { const p = g[a + xi[x]] + (g[a + xj[x]] - g[a + xi[x]]) * xt[x], k = g[b + xi[x]] + (g[b + xj[x]] - g[b + xi[x]]) * xt[x]; o[y * W + x] += (p + (k - p) * s) * amp } }
  }
  let lo = 9, hi = -9; for (const v of o) { if (v < lo) lo = v; if (v > hi) hi = v } for (let i = 0; i < o.length; i++) o[i] = (o[i] - lo) / (hi - lo); return o
}
const setup = <T extends Texture>(t: T, mip = true, near = false) => { t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = near ? NearestFilter : LinearFilter; t.minFilter = near ? NearestFilter : mip ? LinearMipmapLinearFilter : LinearFilter; t.generateMipmaps = mip; t.colorSpace = NoColorSpace; t.needsUpdate = true; return t }
/** r: soft blotches, g: fine grain, b: vertical run-off streaks, a: skyline height by direction. */
function weather() {
  const W = 256, a = noise(W, 4, 4, 5, 1, 0.55), b = noise(W, 32, 32, 3, 2, 0.6), c = noise(W, 64, 3, 3, 3, 0.6), d = noise(W, 24, 1, 1, 4), e = noise(W, 90, 1, 1, 5), o = new Uint8Array(W * W * 4)
  for (let i = 0; i < W * W; i++) { o[i * 4] = a[i] * 255; o[i * 4 + 1] = b[i] * 255; o[i * 4 + 2] = c[i] * 255; o[i * 4 + 3] = Math.floor((d[i] * 0.6 + e[i] * 0.4) * 9) / 9 * 255 }
  return setup(new DataTexture(o, W, W, RGBAFormat, UnsignedByteType))
}
/** Four independent random numbers per texel. */
function white() { const r = rand(12345), o = new Uint8Array(128 * 128 * 4); for (let i = 0; i < o.length; i++) o[i] = r() * 256; return setup(new DataTexture(o, 128, 128, RGBAFormat, UnsignedByteType), false, true) }
/**
 * Cut-outs that stand in the rooms, 8 m wide and 3.2 m high, tiling sideways. Layers 0-3: things near the window for office, flat, shop, lobby
 * (alpha = there is something). Layers 4-7: the back wall of the same four.
 */
function rooms() {
  const W = 512, H = 128, L = 8, out = new Uint8Array(W * H * 4 * L), cv = new OffscreenCanvas(W, H), g = cv.getContext('2d', { willReadFrequently: true })!, r = rand(77), M = W / 8, Y = H / 3.2
  const box = (x: number, y: number, w: number, h: number, c: string) => { g.fillStyle = c; for (const o of [0, -8, 8]) g.fillRect((x + o) * M, H - (y + h) * Y, w * M, h * Y) }
  const blob = (x: number, y: number, a: number, b: number, c: string) => { g.fillStyle = c; for (const o of [0, -8, 8]) { g.beginPath(); g.ellipse((x + o) * M, H - y * Y, a * M, b * Y, 0, 0, 7); g.fill() } }
  const pick = (l: string[]) => l[Math.floor(r() * l.length)], SHIRT = ['#5b7fae', '#dfe3e8', '#8c3f3a', '#3b4656', '#c9b27a', '#6d8f6a', '#e7d9c9', '#445c88', '#b7bcc4'], SKIN = ['#8a5a3c', '#76482f', '#9c6b4a', '#6a4029']
  const person = (x: number, base: number, h: number) => { const c = pick(SHIRT), s = pick(SKIN); if (h > 1.4) { box(x - 0.15, base, 0.13, h * 0.5, '#2b2f38'); box(x + 0.02, base, 0.13, h * 0.5, '#2b2f38') } const t = h > 1.4 ? base + h * 0.46 : base; blob(x, t + (h > 1.4 ? h * 0.2 : 0.28), 0.21, h > 1.4 ? h * 0.21 : 0.3, c); blob(x, base + h - 0.12, 0.1, 0.13, s); blob(x, base + h - 0.07, 0.105, 0.1, '#17130f') }
  const plant = (x: number, h: number) => { box(x - 0.15, 0, 0.3, 0.35, '#b9b2a4'); for (let i = 0; i < 16; i++) blob(x + (r() - 0.5) * 0.5, 0.45 + r() * (h - 0.5), 0.1, 0.13, pick(['#35522b', '#47683a', '#2b4224'])) }
  const DRAW = [
    () => { for (let i = 0; i < 5; i++) { const x = i * 1.6 + 0.1; box(x, 0.7, 1.45, 0.05, '#d8d2c6'); box(x + 0.02, 0, 0.05, 0.72, '#9a9a98'); box(x, 0.35, 1.45, 0.75, i % 2 ? '#7c8794' : '#8b9088'); if (r() < 0.9) { box(x + 0.25, 0.86, 0.52, 0.33, '#14171b'); box(x + 0.49, 0.75, 0.05, 0.12, '#222') } if (r() < 0.6) box(x + 0.82, 0.86, 0.5, 0.32, '#181c22'); if (r() < 0.65) person(x + 0.55 + r() * 0.3, 0.55, 0.78); else { blob(x + 0.7, 1.0, 0.24, 0.26, '#22252b') } } person(2.9, 0, 1.72); person(6.4, 0, 1.62); plant(7.7, 1.5) },
    () => { box(0.4, 0.2, 2.1, 0.45, '#7a5b46'); box(0.4, 0.5, 2.1, 0.42, '#8d6a50'); box(3.1, 0, 0.05, 2.4, '#5e4a3a'); plant(3.6, 1.2); box(4.4, 0.72, 1.3, 0.05, '#6b4a30'); box(4.5, 0, 0.06, 0.72, '#5b3f2a'); box(5.55, 0, 0.06, 0.72, '#5b3f2a'); person(5.0, 0.3, 1.0); person(6.9, 0, 1.6); box(7.3, 0, 0.6, 1.9, '#8b7a66') },
    () => { for (let i = 0; i < 4; i++) { const x = i * 2; box(x + 0.1, 0, 0.9, 0.9, '#e9e4da'); box(x + 0.1, 0.9, 0.9, 0.04, '#b08d57'); for (let k = 0; k < 4; k++) box(x + 0.15 + k * 0.21, 0.94, 0.15, 0.2 + r() * 0.25, pick(['#c0392b', '#2e86ab', '#e0a030', '#3d7a4f', '#f4f1ea', '#7a3b69'])); if (i % 2) { box(x + 1.42, 0, 0.05, 0.6, '#888'); blob(x + 1.45, 1.15, 0.17, 0.42, pick(['#a3324a', '#27496d', '#d9a441'])); blob(x + 1.45, 1.68, 0.08, 0.11, '#e8dccb') } else person(x + 1.5, 0, 1.68) } },
    () => { box(0.6, 0, 2.6, 1.05, '#8a7a66'); box(0.6, 1.05, 2.6, 0.06, '#e6e0d4'); person(1.6, 0.35, 1.3); person(4.2, 0, 1.74); person(4.75, 0, 1.62); plant(5.6, 2.1); plant(0.2, 1.9); box(6.2, 0.15, 1.5, 0.35, '#4a4f58'); box(6.2, 0.45, 1.5, 0.35, '#59606b'); person(7.9, 0, 1.7) },
    () => { g.fillStyle = '#cfcabf'; g.fillRect(0, 0, W, H); box(0, 0, 8, 0.12, '#6b6b6b'); box(0.5, 0, 1.0, 2.1, '#8a6b4c'); box(0.58, 0.1, 0.84, 1.95, '#9b7a58'); box(2.0, 0.9, 1.9, 1.15, '#f4f5f3'); box(2.0, 0.9, 1.9, 0.04, '#777'); box(4.3, 0, 1.6, 2.5, '#6f8796'); box(4.35, 0.05, 0.72, 2.4, '#8fa5b2'); box(5.12, 0.05, 0.72, 2.4, '#8fa5b2'); box(6.3, 0, 1.4, 1.5, '#a9a69c'); box(6.3, 0.72, 1.4, 0.03, '#777'); box(6.4, 1.75, 0.5, 0.35, '#b34d3f'); box(7.05, 1.75, 0.5, 0.35, '#3f6fa3') },
    () => { g.fillStyle = '#d9cbb2'; g.fillRect(0, 0, W, H); box(0.4, 0, 0.95, 2.1, '#6d4a30'); box(2.0, 1.3, 1.3, 0.8, '#7b3f36'); box(2.1, 1.4, 1.1, 0.6, '#d9a65c'); box(4.0, 0, 1.6, 2.2, '#9a7452'); box(4.78, 0, 0.03, 2.2, '#5f4531'); box(6.1, 0.9, 1.2, 0.7, '#14161a'); box(6.0, 0.4, 1.4, 0.45, '#5b4433'); box(7.6, 1.6, 0.3, 0.5, '#e9e4d8') },
    () => { g.fillStyle = '#e6e0d3'; g.fillRect(0, 0, W, H); for (let i = 0; i < 4; i++) { box(i * 2 + 0.08, 0, 1.84, 2.4, '#b3a58f'); for (let k = 0; k < 5; k++) { for (let q = 0; q < 8; q++) box(i * 2 + 0.14 + q * 0.215, 0.12 + k * 0.46, 0.18, 0.2 + r() * 0.18, pick(['#c0392b', '#2e86ab', '#e8b23a', '#3d7a4f', '#efe9dd', '#7a3b69', '#d96c2c', '#44546a'])); box(i * 2 + 0.08, 0.08 + k * 0.46, 1.84, 0.035, '#8c7f6b') } } },
    () => { g.fillStyle = '#b9a88c'; g.fillRect(0, 0, W, H); for (let i = 0; i < 8; i++) box(i, 0, 0.02, 3.2, '#8c7d64'); box(2.4, 0, 1.1, 2.3, '#3f454c'); box(3.8, 0, 1.1, 2.3, '#3f454c'); box(2.94, 0, 0.02, 2.3, '#9aa'); box(4.34, 0, 0.02, 2.3, '#9aa'); box(0.4, 1.5, 1.4, 0.5, '#e8e2d2'); box(5.8, 0.9, 1.6, 1.2, '#54695e') },
  ]
  DRAW.forEach((f, l) => { g.clearRect(0, 0, W, H); f(); const d = g.getImageData(0, 0, W, H).data; let R = 0, G = 0, B = 0, n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 127) { R += d[i]; G += d[i + 1]; B += d[i + 2]; n++ } R /= n || 1; G /= n || 1; B /= n || 1
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const s = (y * W + x) * 4, o = ((H - 1 - y) * W + x + l * W * H) * 4, a = d[s + 3] / 255, lin = (v: number) => (v / 255) ** 2.2 * 255; out[o] = lin(a ? d[s] : R); out[o + 1] = lin(a ? d[s + 1] : G); out[o + 2] = lin(a ? d[s + 2] : B); out[o + 3] = d[s + 3] } })
  const t = new DataArrayTexture(out, W, H, L); t.format = RGBAFormat; t.type = UnsignedByteType; setup(t as unknown as Texture); t.minFilter = LinearMipmapNearestFilter; return t as unknown as Texture
}
const flat = (r: number, g: number, b: number, a: number, srgb: boolean) => { const t = new DataArrayTexture(new Uint8Array([r, g, b, a]), 1, 1, 1); t.format = RGBAFormat; t.type = UnsignedByteType; t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace; t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.anisotropy = 8; t.needsUpdate = true; return t as unknown as Texture } // same sampler settings as the real arrays: three.js may keep the first sampler when the texture is exchanged
const flatCube = () => { const t = new CubeTexture(); (t as N).isRenderTargetTexture = true; return t }

// ---- one material class, own light model ----------------------------------------------------------------------------------
type Kind = 'solid' | 'solidFar' | 'glass' | 'glassFar' | 'cut'
/** What the light model needs to know about the point being shaded. Every entry is a shader variable. */
/** How much of the evening's lit rooms still burn at an hour of the clock: offices, flats, shops, lobbies. guess: nobody has counted windows; built on office
 * hours, the night shifts of the IT parks and shops closing about 22 h. Between two rows it runs straight, so rooms go dark one by one. */
const LATE = [[0, 0.2, 0.32, 0.12, 0.85], [2, 0.09, 0.06, 0.08, 0.8], [4.5, 0.07, 0.05, 0.08, 0.8], [6, 0.12, 0.42, 0.12, 0.85], [7.5, 0.4, 0.6, 0.35, 1], [9.5, 1, 0.6, 1, 1], [18.5, 1, 0.8, 1, 1], [19.5, 0.86, 1, 1, 1], [21, 0.55, 1, 0.95, 1], [22.5, 0.33, 0.75, 0.35, 0.95], [24, 0.2, 0.32, 0.12, 0.85]]
export function lateAt(hour: number, out: { set(a: number, b: number, c: number, d: number): unknown }) {
  const h = ((hour % 24) + 24) % 24; let k = 1; while (k < LATE.length - 1 && LATE[k][0] < h) k++
  const a = LATE[k - 1], b = LATE[k], t = (h - a[0]) / (b[0] - a[0]), m = (i: number) => a[i] + (b[i] - a[i]) * t; out.set(m(1), m(2), m(3), m(4)); return out
}
const lateNow = new Vector4()
interface Surf { base: N; n: N; v: N; rough: N; f0: N; ao: N; /** light from inside or from a lamp */ glow: N; /** reflected surroundings, already weighted */ spec: N; irr: N; /** takes sunlight as if lit from both sides: blinds, nets */ thin?: N; /** width of the sun's mirror image */ gloss: N; far: boolean; dark?: boolean; /** sunlight to use instead of the shadow maps */ sun?: N }
/** ?sunlost=1 shows the fault of before 24 December 16:05, for comparison only. */
const SUN_LOST = typeof location !== 'undefined' && location.search.includes('sunlost=1')
class CityLight extends (LightingModel as any) {
  s: Surf; constructor(s: Surf) { super(); this.s = s }
  direct({ lightDirection, lightColor, reflectedLight }: N) {
    const s = this.s, L = normalize((cameraWorldMatrix as N).mul(vec4(lightDirection, 0)).xyz).toVar(), nl = dot(s.n, L).toVar()
    // Faces turned away from the sun skip the shadow maps.
    if (s.dark) return
    // three.js sets such a sum to zero where it is first used. Were that inside the If, it would be set to zero again behind it, and the sun would be lost.
    if (!SUN_LOST) { reflectedLight.directDiffuse.addAssign(vec3(0)); reflectedLight.directSpecular.addAssign(vec3(0)) }
    If(nl.greaterThan(0), () => {
      const h = normalize(L.add(s.v)), nh = clamp(dot(s.n, h), 0, 1), lh = clamp(dot(L, h), 0, 1), a = max(s.gloss.mul(s.gloss), 0.0009).toVar(), a2 = a.mul(a), d = nh.mul(nh).mul(a2.sub(1)).add(1), V = float(0.25).div(lh.mul(lh).mul(a.add(0.5)).add(0.0001).max(0.05))
      const F = s.f0.add(s.f0.oneMinus().mul(pow(lh.oneMinus(), 5))), spec = F.mul(min(a2.div(d.mul(d).mul(PI)).mul(V), 24)).toVar(), diff = (s.thin ? s.base.add(s.thin) : s.base).mul(1 / PI)
      const add = () => { const E = (s.sun ?? vec3(lightColor)).mul(nl).toVar(); reflectedLight.directDiffuse.addAssign(E.mul(diff)); reflectedLight.directSpecular.addAssign(E.mul(spec)) }
      add()
    })
  }
  indirect(b: N) { const s = this.s, r = b.context.reflectedLight; r.indirectDiffuse.addAssign(s.irr.mul(s.base).mul(s.ao)); r.directDiffuse.addAssign(s.glow); r.indirectSpecular.addAssign(s.spec) }
}
class CityMaterial extends NodeMaterial {
  kind: Kind; mats: Mats; private surf!: Surf; /** parts left out, only for measuring what each costs */ off = ''
  /** quality 0 and 1: `solid` and `glass` turn into their cheap versions without becoming another material */ lite = false
  constructor(mats: Mats, kind: Kind) { super(); this.mats = mats; this.kind = kind; this.name = 'city-' + kind; this.lights = true; this.fog = true; if (kind === 'solid' || kind === 'solidFar') { const n = mats.nodes(); (this as N).colorNode = n.color; (this as N).emissiveNode = n.emissive; (this as N).roughnessNode = n.rough; (this as N).metalnessNode = n.metal; (this as N).normalNode = n.normal } else (this as N).colorNode = attribute('tint', 'vec4'); mats.family.push(this); if (kind === 'cut') { this.side = DoubleSide; this.alphaTest = 0.3; this.alphaToCoverage = true; (this as N).colorNode = vec4(0, 0, 0, step(mats.dither().mul(0.9).add(0.05), mats.cover())) } }
  /** Others add to a copy: `maskNode` to fade, `colorNode` built on the old one, `emissiveNode` in place of the glow. */
  clone() { return new CityMaterial(this.mats, this.kind).copy(this as N) as unknown as this }
  customProgramCacheKey() { return super.customProgramCacheKey() + this.kind + +this.lite + this.off }
  setupEnvironment() { return null as N }
  setupDiffuseColor(b: N) { const m = this.mats; m.off = this.off; m.useSky(b); if (this.maskNode) bool(this.maskNode).not().discard(); const s = this.surf = this.kind === 'glass' || this.kind === 'glassFar' ? m.glassSurf(this.lite || this.kind === 'glassFar', m.mapped && !this.lite) : m.solidSurf(this.lite && this.kind === 'solid' ? 'solidFar' : this.kind, b, this); s.dark = this.off.includes('sun'); (diffuseColor as N).assign(vec4(s.base, 1)); if (this.kind === 'cut') { const c = m.cover().toVar(), d = m.dither(), soft = b.renderer.currentSamples > 1; if (soft) { c.assign(sat(c.add(d.sub(0.5).mul(0.25)))); c.lessThan(0.12).discard() } else c.lessThanEqual(d).discard(); (diffuseColor as N).a.assign(soft ? c : 1) } }
  setupLightingModel() { return new CityLight(this.surf) as N }
}
/** Paints the small reflection cube: plain light, no shadows; alpha holds one over the distance. `back` is the sky and the open ground. */
class MirrorMaterial extends NodeMaterial {
  mats: Mats; back: boolean; constructor(mats: Mats, back: boolean) { super(); this.mats = mats; this.back = back; this.name = 'city-mirror' + (back ? '-back' : ''); this.lights = false; this.fog = !back; (this as N).colorNode = vec4(1); if (back) { this.side = BackSide; this.depthTest = this.depthWrite = false } }
  customProgramCacheKey() { return this.name }
  setupDiffuseColor(b: N) { this.mats.useSky(b); (diffuseColor as N).assign(this.back ? this.mats.mirrorBack() : this.mats.mirrorCity()) }
}
const paint: N = property('vec4', 'cityPaint')
const at = (n: string): N => attribute(n, 'vec4')
/** 0..254 from a signed byte. */
const by = (a: N): N => a.mul(127).add(127)
const flatly = (n: N): N => (varying(n) as N).setInterpolation('flat')
const sat = (x: N): N => clamp(x, 0, 1)

export class Mats {
  readonly env: Env; ctx: Ctx | null = null; level = 2
  colorTex: N = texture(flat(255, 255, 255, 128, true)); normalTex: N = texture(flat(128, 128, 200, 255, false)); /** 1 when the texture arrays are in */ ready = (uniform(0) as N).setGroup(renderGroup)
  /** by texture layer: mean of the picture, tiles per metre */ layer = Array.from({ length: LAYERS }, (_, i) => { const s = SOLIDS[i]; return s ? new Vector4(s.mean[0] / s.mul[0], s.mean[1] / s.mul[1], s.mean[2] / s.mul[2], 1 / s.m) : new Vector4(0.5, 0.5, 0.5, 0.5) }); /** factor that gives a layer its natural colour; w holds two values: metalness in whole hundredths, mean roughness of the picture behind the point */ layerMul = Array.from({ length: LAYERS }, (_, i) => { const s = SOLIDS[i]; return s ? new Vector4(s.mul[0], s.mul[1], s.mul[2], Math.round(s.metal * 100) + Math.min(0.99, s.rough)) : new Vector4(2, 2, 2, 0.85) })
  solid: CityMaterial; glass: CityMaterial; cut: CityMaterial; solidFar: CityMaterial; glassFar: CityMaterial
  private wx: N; private rnd: N; private room: N; private ground: N = texture(setup(new DataTexture(new Uint16Array([0]), 1, 1, RedFormat, HalfFloatType), false)); private groundBox = uniform(new Vector4(0, 0, 0, 0)).setGroup(renderGroup)
  private city: N = cubeTexture(flatCube()); private cityAt = uniform(new Vector3()).setGroup(renderGroup); private cityOn = uniform(0).setGroup(renderGroup)
  private trial = typeof location === 'undefined' ? [] : (new URLSearchParams(location.search).get('glass') ?? '').split(',')
  /** `?glass=map`: glass follows its mirrored rays across a map of the city (reflect.ts) instead of reading the cube. On trial. */ readonly mapped = this.trial.includes('map'); readonly mirror: CityMirror
  /** `?glass=deep`: light comes back out of the rooms, rays going down meet ground instead of haze, the coating mirrors a little less and greyer: docs/research/glass.md. On trial. */ readonly deep = this.trial.includes('deep')
  /** `?glass=panels`: clad walls differ a little in tone, gloss and tilt from panel to panel. On trial. */ readonly panels = this.trial.includes('panels')
  private u: Record<string, N>; /** the sky, by direction and roughness, as the sky system lights everything else with it */ private E: (dir: N, rough: N) => N = () => vec3(0.4)
  constructor(env: Env) {
    this.env = env; const t0 = performance.now(), ru = (v: N, f: (fr: N) => N): N => (uniform(v) as N).setGroup(renderGroup).onRenderUpdate(f)
    this.wx = texture(weather()); this.rnd = texture(white()); this.room = texture(rooms()); this.times.textures = performance.now() - t0
    this.u = { night: ru(0, () => env.night), late: ru(new Vector4(1, 1, 1, 1), () => lateAt(env.hour, lateNow)), wet: ru(0, () => env.wet), open: ru(1, () => env.u.ambient ? 1 / env.u.ambient.value : 1), haze: ru(new Color(), () => env.hazeColor), hazeK: ru(0, () => env.haze), floor: ru(new Color(), () => env.u.ground.value), sunDir: ru(new Vector3(), () => env.lightDir), sun: ru(new Color(), () => sunNow.copy(env.sunColor).multiplyScalar(env.sunPower)) }
    this.mirror = new CityMirror({ ...this.u, rnd: this.rnd, wx: this.wx } as N)
    this.solid = new CityMaterial(this, 'solid'); this.solidFar = new CityMaterial(this, 'solidFar'); this.glass = new CityMaterial(this, 'glass'); this.glassFar = new CityMaterial(this, 'glassFar'); this.cut = new CityMaterial(this, 'cut'); (env as N).before?.push(() => this.tick())
  }
  times: Record<string, number> = {}; off = ''

  // ---- pieces shared by the shaders
  private uv(): N { return varying(this.uvRaw()) }
  private uvRaw(): N { const q = at('uvq'), e = by(at('look').w).add(0.5).floor().mod(16); return (vec2(q.x.mul(255 / 256).add(q.y.div(256)), q.z.mul(255 / 256).add(q.w.div(256))).mul(exp2(e))) }
  private tint(): N { const c = at('tint').mul(0.5).add(0.5); return c.mul(c) }
  /** Light arriving from the whole sky on a surface facing `n`, as the sky system gives it to every other material. */
  private irr(n: N): N { return this.off.includes('irr') ? vec3(0.3) : this.E(n, float(1)) }
  useSky(b: N) {
    let e = b.environmentNode; if (!e) { this.E = () => vec3(0); return } if (e.isTextureNode) e = pmremTexture(e.value)
    this.E = (dir, rough) => isolate(e.context({ getUV: () => dir, getTextureLevel: () => rough })).rgb
  }
  /** Metres above the ground, taken per vertex from the height map. */
  private above(): N { return varying(this.aboveRaw()) }
  private aboveRaw(): N { const w = (modelWorldMatrix as N).mul(vec4(positionGeometry, 1)).xyz; return this.over(w, (positionGeometry as N).y) }
  private over(w: N, other: N): N { const b = this.groundBox; return select(b.z.greaterThan(0), w.y.sub(this.ground.sample(w.xz.sub(b.xy).mul(b.zw)).level(0).x), other) }
  /** Sine of the height of a made-up skyline in a direction: blocks a degree and a half wide. */
  private skyline(x: N, z: N): N { return this.wx.sample(vec2(floor(x.div(abs(x).add(abs(z)).add(1e-4)).mul(select(z.greaterThan(0), 1, -1)).mul(128)).add(0.5).div(256), 0.37)).level(0).a.mul(0.1).add(0.004) }
  /** Skyline seen in glass that is too far away, or too cheap, for the real reflection. */
  private farSky(r: N, rough: N): N {
    const h = this.skyline(r.x, r.z), up = vec3(r.x, abs(r.y).add(0.02), r.z)
    const s = this.E(up, rough).mul(this.u.open).toVar(), low = smoothstep(h, h.add(0.012), r.y)
    const base = mix(this.u.haze.mul(0.42), s.mul(0.5), 0.35)
    // Seen from a height, glass mirrors streets, roofs and trees. guess: their mean colour; 0.17 brings `ground` to light given back per unit of albedo (0.44 at 16.4 h).
    if (this.deep) return mix(mix(base, this.u.floor.mul(vec3(0.13, 0.135, 0.10).mul(0.17)), smoothstep(0.02, -0.12, r.y).mul(this.u.night.oneMinus())), s, max(low, smoothstep(0.1, 0.5, rough)))
    return mix(base, s, max(low, smoothstep(0.1, 0.5, rough)))
  }
  /**
   * The real surroundings: a small cube map drawn round the rider, corrected for where on the wall we are by its stored distances
   * (alpha is one over the distance, 0 for the sky). What a wall mirrors across a street mostly stands parallel to it, so what is
   * found in the direction of the ray is taken as part of a plane parallel to the wall: opposite facades then keep straight edges.
   * One look when that is the sky, else two.
   */
  private citySky(p: N, r: N, n: N, lod: N): N {
    const c = this.city.sample(r).level(lod).toVar(); If(c.a.greaterThan(1 / 3000), () => {
      const o = p.sub(this.cityAt), h = normalize(select(abs(n.y).greaterThan(0.7), vec3(r.x.negate(), 0.0001, r.z.negate()), vec3(n.x, 0, n.z))).toVar(), rn = dot(r, h).toVar(), t = max(rn.div(c.a).sub(dot(o, h)).div(select(rn.lessThan(0), min(rn, -0.02), max(rn, 0.02))), 1).toVar()
      If(r.y.lessThan(-0.005), () => { t.assign(min(t, max(p.y.sub(this.floorY), 0.1).div(r.y.negate()))) })
      c.assign(this.city.sample(o.add(r.mul(t))).level(lod)); If(c.a.lessThan(1 / 6000).and(r.y.greaterThan(0)), () => { c.assign(vec4(this.E(r, float(0)).mul(this.u.open), 0)) })
    }); return c
  }
  /** The surroundings by the map: colour, and how much of it is not sky. Until the map is in: the sky over a made-up skyline. */
  private mapSky(p: N, r: N, n: N, dist: N, above: N, irr: N, steps: N, blur: N = float(0)): N {
    const c = vec4(0).toVar(), on = this.mirror.on
    If(on.greaterThan(0), () => { const sky = this.E(vec3(r.x, max(r.y, 0.02), r.z), blur.mul(8).min(0.5)).mul(this.u.open).toVar(); c.assign(this.mirror.trace({ p, r, lift: dot(r, n), dist, above, sky, land: mix(this.u.haze.mul(0.42), sky.mul(0.5), 0.35), irr, blur, steps })) })
    If(on.lessThan(1), () => { c.assign(mix(vec4(this.farSky(r, float(0)), 0), c, on)) }); return c
  }
  /**
   * For materials of other systems (car paint, car windows): what houses, trees and street change in a mirrored picture that shows only the sky so far. rgb: add it, times the share
   * the surface mirrors, to emissiveNode; it is negative where a dark wall hides bright sky. w: share of the picture that is not sky. Zero, and no cost, without `?glass=map`.
   * `p` world position, `r` mirrored direction, `n` normal of the surface, both world and of length 1, `dist` metres from the eye. Traffic is left out, or a car would mirror itself.
   */
  houses(p: N, r: N, n: N, dist: N, rough: N = float(0.1), steps = 8): N {
    if (!this.mapped) return vec4(0)
    return Fn(([P, R, n1, far, ro]: N, b: N) => {
      const was = this.E; this.useSky(b); const E = this.E; this.E = was; const c = vec4(0).toVar(), on = this.mirror.on
      If(on.greaterThan(0), () => {
        const shown = E(R, ro).toVar(), sky = E(vec3(R.x, max(R.y, 0.02), R.z), ro).mul(this.u.open).toVar(), irr = E(vec3(0, 1, 0), float(1)), above = max(this.over(P, float(1.2)), 0.2)
        const t = this.mirror.trace({ p: P, r: R, lift: max(dot(R, n1), 0.05), dist: far, above, sky, land: sky, irr, blur: ro.mul(ro).mul(0.8), steps: steps as N, plain: true }).toVar()
        c.assign(vec4(t.rgb.sub(sky.mul(t.a.oneMinus())).sub(shown.mul(t.a)), t.a).mul(on))
      }); return c
    })(p, r, n, dist, rough)
  }
  /** Up to 150 m the real surroundings, beyond that the sky with a made-up skyline. */
  private nearSky(p: N, r: N, n: N, dist: N): N {
    if (this.mapped) return this.mapSky(p, r, n, dist, max(this.over(p, float(1.2)), 0.2), this.E(vec3(0, 1, 0), float(1)), 14, float(0.004))
    const c = vec4(0).toVar(), k = this.off.includes('city') ? float(1) : max(smoothstep(110, 150, dist), this.cityOn.oneMinus()).toVar()
    If(k.lessThan(1), () => { c.assign(this.citySky(p, r, n, float(0))) }); If(k.greaterThan(0), () => { c.assign(mix(c, vec4(this.farSky(r, float(0)), 0), k)) }); return c
  }
  private envSpec(p: N, r: N, n: N, rough: N, far: boolean): N {
    if (far || this.off.includes('city')) return vec4(this.farSky(r, rough), 0)
    return select(this.cityOn.greaterThan(0.5), this.citySky(p, r, n, rough.mul(6)), vec4(this.farSky(r, rough), 0))
  }

  /** Copies of the solid material, and every material there is: quality changes go to all. */ family: CityMaterial[] = []
  private kit: Record<'color' | 'emissive' | 'rough' | 'metal' | 'normal', N> | null = null
  /**
   * What `solid` shows to code that builds on it. Inside a CityMaterial these stand for what the shader has already worked out; a
   * plain MeshStandardNodeMaterial that borrows them gets the colour, texture, roughness, relief and glow, but not the weathering.
   */
  nodes() {
    if (this.kit) return this.kit
    const c4 = varying(this.tint()), lk = varying(by(at('look'))), id = floor(lk.x.add(0.5)), lay = int(id.sub(step(126.5, id).mul(127))), mb = floor(lk.z.add(0.5)), row = (uniformArray(this.layer as N, 'vec4') as N).setGroup(renderGroup).element(lay), mul = (uniformArray(this.layerMul as N, 'vec4') as N).setGroup(renderGroup).element(lay)
    const tx = step(0.5, id), on = this.ready.mul(tx), uv = this.uv().mul(row.w), A: N = this.colorTex.sample(uv).depth(lay), B: N = this.normalTex.sample(uv).depth(lay), mean = row.xyz.max(0.02), own = step(0.99, min(c4.x, min(c4.y, c4.z))).mul(tx), base = mix(c4.rgb, mul.xyz.mul(mean), own).mul(mix(vec3(1), A.rgb.div(mean), on))
    const either = (v: N, inside: N) => Fn((b: N) => b.material instanceof CityMaterial ? inside : v)(), rough = lk.y.div(254)
    return this.kit = { color: either(vec4(base, 1), paint), emissive: either(base.mul(c4.a.mul(this.u.night.mul(1.75).add(0.12)).add(lampLight(positionWorld, normalize(normalWorldGeometry), this.u.night).mul(smoothstep(13, 4, this.above())))), vec3(0)), rough: either(mix(rough, clamp(rough.mul(B.z).div(fract(mul.w)), 0.05, 1), on), float(1)), metal: either(max(floor(mb.div(16)).div(14), floor(mul.w).div(100)), float(0)),
      normal: either(Fn(() => { const N0 = normalize(normalWorldGeometry), T = normalize(select(abs(N0.y).greaterThan(0.9), cross(vec3(0, 0, -1), N0), cross(vec3(0, 1, 0), N0))), k = B.xy.mul(2).sub(1).mul(on); return transformNormalToView(normalize(N0.add(T.mul(k.x)).add(cross(N0, T).mul(k.y)))) })(), normalViewGeometry) }
  }

  // ---- solid -------------------------------------------------------------------------------------------------------------
  solidSurf(kind: Kind, b: N, mat: CityMaterial): Surf {
    const far = kind !== 'solid', u = this.u, c4 = this.tint(), lk = by(at('look')), id = kind === 'cut' ? float(0) : floor(lk.x.add(0.5)), tri = step(126.5, id), lay = id.sub(tri.mul(127)), mb = floor(lk.z.add(0.5)), bb = floor(lk.w.add(0.5))
    const table: N = uniformArray(this.layer as N, 'vec4').setGroup(renderGroup), muls: N = uniformArray(this.layerMul as N, 'vec4').setGroup(renderGroup), row = table.element(int(lay)), mul = muls.element(int(lay)), own = step(0.996, min(c4.x, min(c4.y, c4.z))).mul(step(0.5, lay)), on = this.ready.mul(step(0.5, lay)), mean = row.xyz.max(0.02)
    const asked = lk.y.div(254) // the surface is as rough as asked for, the picture only varies it: near by its value over its mean, far off not at all
    const vCol = flatly(vec4(mix(c4.rgb, mul.xyz.mul(mean), own).mul(mix(vec3(1), vec3(1).div(mean), on)), c4.a)), vLook = flatly(vec4(lay, far ? asked : mix(asked, asked.div(fract(mul.w)), on), max(floor(mb.div(16)).div(14), floor(mul.w).div(100)), mb.mod(16).div(14))), vMore = flatly(vec4(row.w, floor(bb.div(16)).div(14), on, tri))
    const p: N = positionWorld, V = normalize((cameraPosition as N).sub(p)).toVar(), N0 = normalize(normalWorldGeometry).toVar(), up = abs(N0.y).toVar()
    if (kind === 'cut') N0.assign(select(frontFacing, N0, N0.negate()))
    const layer = int(vLook.x.add(0.5)), T = vec3(0).toVar(), uv = vec2(0).toVar(), gx = vec2(0).toVar(), gy = vec2(0).toVar(), pack = varying(vec4(this.uvRaw(), this.aboveRaw(), by(at('nw').w).div(4))), uv0 = pack.xy, px = dFdx(p).toVar(), py = dFdy(p).toVar(), foot = max(dot(px, px), dot(py, py)).sqrt().toVar()
    uv.assign(uv0.mul(vMore.x)); gx.assign(dFdx(uv0).mul(vMore.x)); gy.assign(dFdy(uv0).mul(vMore.x)); if (this.panels) { const crisp = select(vLook.x.greaterThan(21.5).and(vLook.x.lessThan(23.5)), float(0.6), float(1)); gx.mulAssign(crisp); gy.mulAssign(crisp) } T.assign(normalize(select(up.greaterThan(0.9), cross(vec3(0, 0, -1), N0), cross(vec3(0, 1, 0), N0))))
    // Organic shapes: the texture comes from the side the surface faces most; the border between sides is broken up by noise.
    if (!far) If(vMore.w.greaterThan(0.5), () => {
      const j = this.wx.sample(p.xz.add(p.y).mul(0.61)).g.sub(0.5).mul(0.35), a = abs(N0).toVar(), k = vMore.x, X = a.x.add(j).greaterThan(max(a.y, a.z)), Y = a.y.greaterThan(a.z.add(j)), on2 = (q: N) => select(X, vec2(q.z, q.y), select(Y, vec2(q.x, q.z.negate()), q.xy)).mul(k)
      uv.assign(on2(p)); gx.assign(on2(px)); gy.assign(on2(py)); T.assign(normalize(select(X, vec3(0, 0, 1), vec3(1, 0, 0))))
    })
    const tex: N = this.colorTex.sample(uv).depth(layer).grad(gx, gy).toVar(), base = vCol.rgb.mul(mix(vec3(1), tex.rgb, vMore.z)).toVar(), rough = vLook.y.toVar(), metal = vLook.z.toVar(), ao = float(1).toVar(), n = N0.toVar(), wetness = float(0).toVar()
    paint.assign(vec4(base, 1)); if (kind !== 'cut' && (mat as N).colorNode !== this.nodes().color) base.assign((mat as N).colorNode.rgb)
    const wall = smoothstep(0.75, 0.3, up).toVar(), h = pack.z, age = vLook.w
    if (!far) {
      const nm: N = this.normalTex.sample(uv).depth(layer).grad(gx, gy).toVar(), k = nm.xy.mul(2).sub(1).mul(vMore.z).mul(vMore.y), B = cross(N0, T)
      n.assign(normalize(N0.mul(sqrt(max(float(1).sub(dot(k, k)), 0.05))).add(T.mul(k.x)).add(B.mul(k.y)))); rough.assign(mix(rough, clamp(rough.mul(nm.z), 0.05, 1), vMore.z)); ao.assign(mix(float(1), nm.w, vMore.z))
      // No two panels of a clad wall are quite alike: each has its own tone, gloss and a tilt of a fraction of a degree, so it catches a slightly different bit of sky. The
      // panels are those of the texture: 1.2 x 2.4 m sheets, 0.6 x 0.9 m granite slabs. Joints take a finer level of the picture, or they are gone at 60 m; in photos they are not.
      if (this.panels) If(vLook.x.greaterThan(21.5).and(vLook.x.lessThan(23.5)).and(foot.lessThan(0.7)), () => {
        const sheet = step(22.5, vLook.x), cell = floor(uv.mul(mix(vec2(3, 2), vec2(2, 1), sheet))), q: N = this.rnd.load(ivec2(int(cell.x.add(floor(N0.x.mul(7)).mul(11))).bitAnd(127), int(cell.y.add(floor(N0.z.mul(7)).mul(5))).bitAnd(127))), k1 = smoothstep(0.7, 0.25, foot).toVar()
        base.mulAssign(q.x.sub(0.5).mul(mix(float(0.16), float(0.09), sheet)).mul(k1).add(1)); rough.mulAssign(q.y.sub(0.5).mul(0.35).mul(k1).add(1)); n.assign(normalize(n.add(T.mul(q.z.sub(0.5)).add(B.mul(q.w.sub(0.5))).mul(0.012).mul(k1).mul(sheet))))
      })
      // Weather. s runs along the wall. Run-off darkens below upper edges, laterite dust climbs from the ground, tops bleach and collect dirt.
      const s = p.x.mul(N0.z).sub(p.z.mul(N0.x)), top = pack.w, w1 = this.wx.sample(select(wall.greaterThan(0.5), vec2(s.mul(0.045), p.y.mul(0.05)), p.xz.mul(0.045))).toVar(), w2 = this.wx.sample(vec2(s.mul(0.065), p.y.mul(0.012)).add(select(wall.greaterThan(0.5), vec2(0), p.xz.mul(0.31)))).toVar()
      const soak = metal.oneMinus().mul(smoothstep(0.15, 0.7, rough)).mul(0.8).add(0.2), run = smoothstep(0.52, 0.85, w2.b).mul(exp(top.mul(w1.g.mul(-0.7).sub(0.12)))).mul(step(top, 62)).mul(0.75).add(smoothstep(0.66, 0.95, w2.b).mul(smoothstep(0.45, 0.85, w1.r)).mul(0.35)), dirt = run.mul(wall).mul(age).mul(soak).toVar()
      base.mulAssign(vec3(1).sub(vec3(0.62, 0.66, 0.72).mul(dirt))); base.mulAssign(w1.r.sub(0.5).mul(age).mul(0.42).mul(soak).add(1))
      const dust = exp(max(h, 0).mul(-1.5)).mul(wall).mul(0.75).add(float(1).sub(wall).mul(step(0, N0.y)).mul(sat(w1.r.mul(1.5).sub(0.25))).mul(0.55)).mul(w2.r.mul(0.8).add(0.35)).mul(age).toVar()
      base.assign(mix(base, vec3(0.31, 0.2, 0.125), sat(dust))); rough.assign(mix(rough, float(0.95), sat(dirt.mul(0.5).add(dust)))); metal.mulAssign(sat(dust.add(dirt.mul(0.4))).oneMinus())
      const roof = step(0.9, N0.y).mul(age); base.assign(mix(base, vec3(dot(base, vec3(0.3, 0.6, 0.1))).mul(1.12), roof.mul(0.35))); base.mulAssign(vec3(1).sub(vec3(0.5, 0.46, 0.52).mul(roof).mul(smoothstep(0.6, 0.8, w2.r)).mul(0.8)))
      ao.mulAssign(mix(float(0.62), float(1), smoothstep(-0.1, 2.2, h)).max(wall.oneMinus()))
    } else { rough.assign(rough.mul(0.95)); if (kind !== 'cut') base.mulAssign(this.wx.sample(vec2(p.x.add(p.z), p.y).mul(0.02)).r.sub(0.5).mul(age).mul(0.3).add(1)) }
    // Wet: porous things go darker, level things get a film of water.
    const wet = u.wet; wetness.assign(wet.mul(smoothstep(0.6, 0.97, N0.y).mul(0.75).add(0.25))); base.mulAssign(wetness.mul(smoothstep(0.3, 0.9, rough)).mul(metal.oneMinus()).mul(0.42).oneMinus()); rough.assign(mix(rough, float(0.13), wetness.mul(0.8)))
    // Mirror-like detail that is smaller than a pixel becomes roughness.
    if (!far) { const dn = max(dot(dFdx(n), dFdx(n)), dot(dFdy(n), dFdy(n))); rough.assign(sqrt(sat(rough.mul(rough).add(min(dn.mul(0.5), 0.25))))) }
    const f0 = mix(vec3(0.04), base, metal).toVar(), nv = clamp(dot(n, V), 0.001, 1), r = reflect(V.negate(), n), irr = this.irr(n).toVar()
    // Split-sum fit (Karis) instead of a lookup.
    const q = vec4(-1, -0.0275, -0.572, 0.022).mul(rough).add(vec4(1, 0.0425, 1.04, -0.04)), a004 = min(q.x.mul(q.x), exp2(nv.mul(-9.28))).mul(q.x).add(q.y), ab = vec2(-1.04, 1.04).mul(a004).add(q.zw)
    const plain = () => this.E(vec3(r.x, max(r.y, 0.02), r.z), rough).mul(u.open), env = plain().toVar()
    if (!far && !this.off.includes('city')) If(this.cityOn.greaterThan(0.5).and(rough.lessThan(0.4)), () => { env.assign(mix(this.citySky(p, r, N0, rough.mul(6)).rgb, env, smoothstep(0.2, 0.4, rough))) }) // painted walls show a broad sheen, never the outline of a cloud
    if (!far && this.mapped) If(rough.lessThan(0.4), () => { env.assign(mix(this.mapSky(p, r, N0, sqrt(dot(p.sub(cameraPosition), p.sub(cameraPosition))), h, irr, 8, rough.mul(rough).mul(0.8)).rgb, env, smoothstep(0.2, 0.4, rough))) })
    const horizon = sat(dot(r, N0).mul(4).add(1)), spec = env.mul(f0.mul(ab.x).add(ab.y)).mul(ao).mul(horizon).toVar(), top = max(vCol.x, max(vCol.y, vCol.z)), glow = vCol.rgb.mul(vCol.a).mul(u.night.mul(mix(float(0.95), float(1.75), min(vCol.x, min(vCol.y, vCol.z)).div(top.max(0.01)))).add(0.12)).mul(mix(vec3(1), tex.rgb, vMore.z)).mul(kind !== 'cut' && (mat as N).emissiveNode !== this.nodes().emissive ? 0 : 1).toVar(); void b; void foot
    // Street lamps and lit stalls on the lowest storeys.
    If(u.night.greaterThan(0.02).and(h.lessThan(13)), () => { glow.addAssign(base.mul(metal.oneMinus()).mul(lampLight(p, n, u.night)).mul(smoothstep(13, 4, h))) })
    return { base: base.mul(metal.oneMinus()).toVar(), n, v: V, rough, gloss: rough, f0, ao, glow, spec, irr, far }
  }
  /**
   * Share of a pixel that a railing, net or mesh covers. Not looked up but worked out: the exact average of the pattern over the
   * pixel, so bars never flicker and thin out evenly until, far off, only their mean density is left.
   */
  cover(): N {
    const lk = by(at('look')), id = floor(lk.x.add(0.5)), set = flatly(vec4(id.mod(8), float(1).div(exp2(floor(id.div(8)).div(4)).mul(0.01)), floor(floor(lk.w.add(0.5)).div(16)).div(14), 0)), k = set.x, fill = set.z, q = this.uv().mul(set.y).toVar(), dx = dFdx(q).toVar(), dy = dFdy(q).toVar()
    const bars = (x: N, w: N): N => { const o = max(w, 0.001), I = (t: N) => floor(t).mul(fill).add(min(fract(t), fill)); return sat(I(x.add(o.mul(0.5))).sub(I(x.sub(o.mul(0.5)))).div(o)) }, w = abs(dx).add(abs(dy)).toVar()
    const u = bars(q.x, w.x), v = bars(q.y, w.y), a = bars(q.x.add(q.y).mul(0.7071), abs(dx.x.add(dx.y)).add(abs(dy.x.add(dy.y))).mul(0.7071)), b = bars(q.x.sub(q.y).mul(0.7071), abs(dx.x.sub(dx.y)).add(abs(dy.x.sub(dy.y))).mul(0.7071)), both = (m: N, n: N) => float(1).sub(m.oneMinus().mul(n.oneMinus()))
    const c = fract(q).sub(0.5), ww = max(w.x, w.y), hole = mix(sat(sqrt(dot(c, c)).sub(sqrt(fill.oneMinus().div(PI))).div(max(ww, 0.01)).add(0.5)), fill, smoothstep(0.4, 1.2, ww))
    return select(k.lessThan(0.5), u, select(k.lessThan(1.5), v, select(k.lessThan(2.5), both(u, v), select(k.lessThan(3.5), both(a, b), select(k.lessThan(4.5), both(u, v).mul(0.8).add(0.2), hole)))))
  }
  /** A steady fine dither, one value per pixel. */
  dither(): N { return fract(float(52.9829189).mul(fract(dot((screenCoordinate as N).xy, vec2(0.06711056, 0.00583715))))) }

  // ---- glass -------------------------------------------------------------------------------------------------------------
  glassSurf(far: boolean, mapped = false): Surf {
    const u = this.u, night = u.night, lk = by(at('look')), c4 = this.tint(), style = floor(by(at('tint').w).add(0.5)), k4 = floor(lk.w.add(0.5))
    const vTint = flatly(vec4(c4.rgb, lk.x.div(254))), vA = flatly(vec4(style.mod(8).div(14), floor(style.div(8)).mod(4), floor(style.div(32)), floor(k4.div(16)))), vB = flatly(vec2(lk.y.div(254), floor(lk.z.add(0.5))))
    const uv = this.uv(), p: N = positionWorld, pv: N = positionView, Nv = normalize(normalViewGeometry).toVar(), N0 = normalize(normalWorldGeometry).toVar()
    // The size of a bay and a floor, and their directions, from how uv and position change across the pixel. Exact on flat glass.
    const dx = dFdx(uv).toVar(), dy = dFdy(uv).toVar(), X = dFdx(pv).toVar(), Y = dFdy(pv).toVar(), det0 = dx.x.mul(dy.y).sub(dx.y.mul(dy.x)), det = select(abs(det0).lessThan(1e-14), float(1e-14), det0).toVar()
    const Pu = X.mul(dy.y).sub(Y.mul(dx.y)).div(det).toVar(), Pv = Y.mul(dx.x).sub(X.mul(dy.x)).div(det).toVar(), bay = clamp(sqrt(dot(Pu, Pu)), 0.2, 40).toVar(), fh = clamp(sqrt(dot(Pv, Pv)), 0.2, 40).toVar(), T = Pu.div(bay).toVar(), B = Pv.div(fh).toVar()
    const dist = sqrt(dot(pv, pv)).toVar(), I = pv.div(dist).toVar(), fu = abs(dx.x).add(abs(dy.x)).toVar(), fv = abs(dx.y).add(abs(dy.y)).toVar(), mu = fu.mul(bay).toVar(), mv = fv.mul(fh).toVar()
    const cell = floor(uv).toVar(), f = uv.sub(cell).toVar(), sp = vA.x, vis = sp.oneMinus(), seed = vB.y, spand = step(vis, f.y).toVar(), detail = smoothstep(0.42, 0.1, max(fu, fv)).mul(smoothstep(150, 115, dist)).toVar(), kind = vA.w
    const rnd = (x: N, y: N): N => this.rnd.load(ivec2(int(x).bitAnd(127), int(y).bitAnd(127)))
    const mirror = vTint.a, tint = vTint.rgb, lit = vB.x
    // Panes are never quite flat nor quite in line: each has its own small tilt and bulge, which breaks reflections up from pane to pane.
    const pr = rnd(cell.x.add(seed.mul(13)), cell.y.mul(2).add(spand).add(seed.mul(7))).toVar(), wob = smoothstep(0.5, 0.16, max(fu, fv)).toVar(), fy = select(spand.greaterThan(0.5), f.y.sub(vis).div(max(sp, 0.01)), f.y.div(vis))
    const tilt = pr.xy.sub(0.5).mul(mapped ? 0.0024 : 0.007).add(vec2(f.x, fy).sub(0.5).mul(pr.zw.sub(0.35)).mul(mapped ? 0.0045 : 0.012)).mul(wob)
    const n = N0.toVar(), Tw = (cameraWorldMatrix as N).mul(vec4(T, 0)).xyz, Bw = (cameraWorldMatrix as N).mul(vec4(B, 0)).xyz; if (!far) n.assign(normalize(N0.add(Tw.mul(tilt.x)).add(Bw.mul(tilt.y))))
    const V = normalize((cameraPosition as N).sub(p)).toVar(), nv = clamp(dot(n, V), 0.001, 1).toVar(), hue = tint.div(max(max(tint.x, max(tint.y, tint.z)), 0.02)).toVar()
    // What the panes give back is measured on two photos of Knowledge City at 7:58 (kc-0159, kc-0165 of data/dossier/colour.json): far less of the sky than theory has it, and bluer.
    // guess: bronze and gold coatings colour their picture less than what they let through. No pane is quite as dark as the next.
    const deep = this.deep, R0 = mirror.mul(mirror).mul(deep ? 0.085 : 0.115).add(deep ? 0.03 : 0.035).mul(pr.w.sub(0.5).mul(wob).mul(0.16).add(1)), fr = pow(nv.oneMinus(), 5).mul(0.55).toVar(), F = R0.add(R0.oneMinus().mul(fr)).toVar(), f0 = mix(hue, vec3(1), mix(mix(float(deep ? 0.42 : 0.36), float(0.68), step(hue.z, hue.x)), float(1), fr)).mul(F).toVar()
    const r = reflect(V.negate(), n).toVar(), irr = (this.off.includes('irr') ? vec3(0.3) : flatly(this.E(normalize(normalWorldGeometry), float(1)))).toVar(), h = this.above(), refl4 = (mapped ? this.mapSky(p, r, N0, dist, h, irr, 18, wob.oneMinus().mul(0.006)) : far ? vec4(this.farSky(r, float(0)), 0) : this.nearSky(p, r, N0, dist)).toVar(), refl = refl4.rgb
    const through = mix(vec3(1), tint.mul(1.5), 0.8).mul(mirror.mul(0.72).oneMinus()).toVar()

    // ---- rooms
    const office = step(kind, 0.5), isFlat = step(0.5, kind).mul(step(kind, 1.5)), shop = step(1.5, kind).mul(step(kind, 2.5)), lobby = step(2.5, kind).mul(step(kind, 3.5)), bare = step(3.5, kind).mul(step(kind, 4.5)), dark = step(4.5, kind)
    const skip = (k: string) => this.off.includes(k), daylight = irr.mul(through).mul(0.5).toVar()
    const gain = mix(float(0.05), select(isFlat.greaterThan(0.5), float(3.2), float(0.62)), night).toVar(), lampGain = mix(smoothstep(0.45, 0.08, mirror).mul(0.47).add(0.03), float(4.2), night).toVar(), zone = select(office.greaterThan(0.5), 4, 1).toVar(), coarse = smoothstep(0.9, 0.35, max(fu.div(zone), fv)).toVar()
    // Offices are lit floor by floor, as in photos of the district at night: of 41 floors of the Sattva tower 17 burned from end to end, 13 in part, 11 not at all, each
    // in one colour of lamp; some change crew and colour half way along. Late in the evening rooms go dark one by one, but about one office floor in seventeen works through the night, lit from end to end.
    const late: N = u.late, floors = rnd(cell.y.add(seed.mul(19)), seed.mul(7).add(41)).toVar(), part = step(0.7, floors.w).mul(floor(uv.x.add(floors.y.mul(40)).div(28))).mul(0.618), crew = fract(floors.x.add(part)).toVar(), lampOf = fract(floors.z.add(part)).toVar(), shift = mix(float(0.06), step(fract(cell.y.mul(0.7548777).add(seed.mul(0.5698403))), 0.06), coarse).mul(office).mul(smoothstep(0.75, 0.4, late.x)), due = lit.mul(dot(vec4(office, isFlat, shop, lobby), late)).toVar(), burn = mix(mix(due, sat(due.sub(crew).mul(3).add(0.5)).mul(step(0.004, lit)), office), float(0.93), shift)
    const share = mix(max(lit, 0.72).mul(office).add(isFlat.mul(0.12)).add(shop.add(lobby)), burn, night).mul(bare.add(dark).oneMinus()).toVar()
    // Flats, counted in two night photos of My Home Bhooja: seven of ten lit windows warm, and a lit window at least 11 to 25 times as bright as the wall high up.
    const crewLamp = select(lampOf.lessThan(0.25), vec3(1, 0.7, 0.38), select(lampOf.lessThan(0.8), vec3(1, 0.93, 0.83), vec3(0.84, 0.95, 1))).toVar()
    const warmth = (q: N): N => select(office.greaterThan(0.5), crewLamp, select(isFlat.greaterThan(0.5), mix(vec3(1, 0.72, 0.42), vec3(0.8, 0.94, 1), step(0.7, q)), mix(vec3(1, 0.86, 0.68), vec3(0.9, 0.97, 1), max(lobby, smoothstep(0.1, 0.45, q)))))
    // What a room looks like from so far away that nothing in it can be told apart: the bright ceiling as deep as one sees it from here, darker walls and desks below, the same
    // blinds as near by, all with edges as sharp as the pixel allows. Means of what is drawn near by, so nothing jumps where one takes over from the other.
    const z0 = rnd(floor(uv.x.div(zone)).add(seed.mul(5)), cell.y.add(seed)).toVar(), on0 = step(z0.x, share).mul(z0.z.mul(0.7).add(0.6)), onAvg = mix(share, on0, coarse), hf = rnd(cell.y.add(seed.mul(3)), seed.add(11)).toVar(), hang = select(hf.z.greaterThan(0.5), 3, 1), bl = rnd(floor(uv.x.div(hang)).add(seed.mul(17)), cell.y.add(seed.mul(29))).toVar()
    const dropH = skip('blind') ? float(0) : select(bl.x.lessThan(0.42), 0, select(bl.x.lessThan(0.68), bl.y.mul(0.25).add(0.1), select(bl.x.lessThan(0.88), 0.55, 0.97))).mul(office.add(isFlat)).toVar(), d = vec3(dot(I, T), dot(I, B), max(dot(I, Nv).negate(), 0.02)).toVar(), H = fh.mul(vis).toVar()
    const e0 = f.y.div(vis), w0 = max(fv.div(vis), 0.001), cut = sat(d.y.div(d.z).mul(8).div(H)).oneMinus(), roofed = mix(sat(e0.sub(cut).div(w0).add(0.5)), cut.oneMinus(), smoothstep(0.5, 1, w0)), clear1 = smoothstep(0.9, 0.35, fu.div(hang)), hung = mix(dropH, sat(e0.sub(dropH.oneMinus()).div(w0).add(0.5)).mul(step(0.001, dropH)), smoothstep(1, 0.5, w0)).mul(clear1).add(clear1.oneMinus().mul(0.33).mul(office.add(isFlat)))
    const avg = daylight.mul(0.11).add(warmth(z0.y).mul(onAvg).mul(mix(mix(gain.mul(mix(float(0.42), bl.z.mul(0.3).add(0.27), clear1)), gain.mul(0.72).add(lampGain.mul(office.mul(0.085).add(0.015))), roofed), gain.mul(0.28), hung))).toVar()
    const inside = avg.toVar(), thin = vec3(0).toVar()
    if (!far && !this.off.includes('rooms')) If(detail.greaterThan(0.01).and(spand.lessThan(0.5)), () => {
      const inv = vec3(1).div(max(abs(d), 1e-4)).toVar()
      // The width of a bay is worked out from the change between neighbouring pixels and off by up to half a percent at grazing angles. So nothing in a room may be placed by
      // metres from the end of the wall: sixty bays on that is 0.3 m of noise from pixel to pixel, white grains round every lamp. Places are counted in bays, spacings are whole bays.
      // Nor may that width be rounded where walls have it: Argus at 1.57 m had two or one bays between lamps in turn from pixel to pixel. Limits lie where no facade has a bay: 1.16, 2.3 and 5 m.
      const bays = (a: number, b: number, c: number): N => select(bay.lessThan(1.16), a, select(bay.lessThan(2.3), b, select(bay.lessThan(5), c, 1)))
      const seen = avg.toVar(), on = on0.toVar(), warm = warmth(z0.y).toVar(), shows0 = select(night.greaterThan(0.8), share.greaterThan(0.004).or(dist.lessThan(14)), night.greaterThan(0.25).or(mirror.lessThan(0.45)).or(dist.lessThan(14))).toVar()
      If(shows0, () => {
      // Rooms take in one or more bays; most office floors are one open space from end to end.
      const W = select(office.greaterThan(0.5), select(hf.x.lessThan(0.55), 24, select(hf.x.lessThan(0.8), 4, 2)), select(isFlat.greaterThan(0.5), 2, select(shop.greaterThan(0.5), 4, 24))).toVar(), zr = floor(uv.x.div(W)).toVar(), rr = rnd(zr.add(seed), cell.y.add(seed.mul(9))).toVar()
      const ub = uv.x.sub(zr.mul(W)).toVar(), x0 = ub.mul(bay).toVar(), nf = bays(7, 5, 2).toVar(), y0 = f.y.mul(fh).toVar(), D = select(office.greaterThan(0.5), hf.y.mul(6).add(6), select(isFlat.greaterThan(0.5), 4.5, 8)).toVar()
      const tx = select(d.x.greaterThan(0), W.mul(bay).sub(x0), x0).mul(inv.x), ty = select(d.y.greaterThan(0), H.sub(y0), y0).mul(inv.y), tz = D.mul(inv.z), t = min(tx, min(ty, tz)).toVar(), hit = vec3(x0, y0, 0).add(d.mul(t)).toVar(), hb = ub.add(d.x.mul(t).div(bay)).toVar(), per = dist.add(t).div(dist).toVar()
      const isBack = step(tz, min(tx, ty)), isY = step(ty, min(tx, tz)).mul(isBack.oneMinus()).toVar(), ceil = isY.mul(step(0, d.y)).toVar(), flr = isY.sub(ceil), mm = max(mu, mv).mul(per).toVar(), lodOf = (m: N) => log2(max(m.mul(64), 1))
      const lay = int(select(office.greaterThan(0.5), 0, select(isFlat.greaterThan(0.5), 1, select(shop.greaterThan(0.5), 2, 3)))), any = bare.add(dark).oneMinus()
      const shows = skip('rows') ? mm.lessThan(-1) : mm.lessThan(0.1), paper = vec3(0.42, 0.4, 0.36).toVar(); If(shows, () => { paper.assign(this.room.sample(vec2(hb.div(nf).add(hit.z.mul(isBack.oneMinus()).div(8)).add(rr.x), hit.y.div(3.2))).depth(lay.add(4)).level(lodOf(mm)).rgb) })
      const conc = vec3(0.3, 0.29, 0.27), wallC = mix(conc, paper, any), col = mix(mix(wallC, mix(conc, vec3(0.72), any), ceil), mix(vec3(0.2, 0.19, 0.17), vec3(0.16, 0.15, 0.15), any), flr).toVar(), depth = hit.z.toVar(), px = hb.toVar(), lamp = float(0).toVar()
      // Ceiling lights: panels in offices, one fitting a room in flats, rows of small ones in shops and lobbies.
      const g = select(office.greaterThan(0.5), vec4(2.4, 3, 0.3, 0.6), select(isFlat.greaterThan(0.5), vec4(4, 4.5, 0.6, 0.06), vec4(1.5, 1.6, 0.12, 0.12))), mz = mm.mul(inv.y.min(12)), lb = select(office.greaterThan(0.5), bays(2, 2, 1), select(isFlat.greaterThan(0.5), bays(4, 3, 1), 1)).toVar(), box1 = (x: N, per1: N, half: N, m: N) => { const e = abs(fract(x).sub(0.5)).mul(per1); return sat(half.sub(e).div(max(m, 0.004)).add(0.5)).mul(min(float(1), half.mul(2).div(max(m, 0.001)).add(0.3))) }
      if (!skip('lamp')) lamp.assign(mix(g.z.mul(g.w).mul(4).div(g.x.mul(g.y)), box1(hb.div(lb).add(hf.z), lb.mul(bay), g.z, mm).mul(box1(hit.z.add(0.7).div(g.y), g.y, g.w, mz)), smoothstep(1.4, 0.5, max(mm, mz))).mul(ceil).mul(any))
      // Concrete columns just inside, one every third bay or so.
      const tc = float(0.9).mul(inv.z), cx = ub.add(d.x.mul(tc).div(bay)).toVar(), cy = y0.add(d.y.mul(tc)), cs = bays(8, 6, 2).toVar(), ce = fract(cx.add(zr.mul(W)).div(cs)).sub(0.5).mul(cs).mul(bay)
      const isCol = step(abs(ce), 0.36).mul(step(tc, t)).mul(step(0, cy)).mul(step(cy, H)).mul(isFlat.oneMinus()).toVar(); col.assign(mix(col, vec3(0.6, 0.59, 0.56).mul(ce.mul(1.3).add(0.75)), isCol)); depth.assign(mix(depth, float(0.9), isCol)); px.assign(mix(px, cx, isCol)); lamp.mulAssign(isCol.oneMinus())
      // Two rows of furniture and people, as cut-outs standing at some depth.
      const row = (z: N, k: number) => { const tt = z.mul(inv.z), x = ub.add(d.x.mul(tt).div(bay)), y = y0.add(d.y.mul(tt)), s: N = this.room.sample(vec2(x.div(nf).add(rr.y).add(k * 0.37).add(hf.w), y.div(3.2))).depth(lay).level(lodOf(max(mu, mv).mul(dist.add(tt)).div(dist))).toVar(), a = smoothstep(0.3, 0.7, s.a).mul(step(tt, t)).mul(step(0, y)).mul(step(y, 3.1)).mul(any).mul(select(z.greaterThan(0.95), isCol.oneMinus(), 1)); col.assign(mix(col, s.rgb, a)); depth.assign(mix(depth, z, a)); px.assign(mix(px, x, a)); lamp.mulAssign(a.oneMinus()) }
      // Behind mirror glass by day hardly more than the lamps and columns can be made out, so the furniture is only drawn where it shows.
      If(shows, () => { row(rr.z.mul(1.2).add(4.2), 1); row(rr.w.mul(0.9).add(1.5), 0) })
      const zl = rnd(floor(clamp(px, 0.03, W.sub(0.03)).add(zr.mul(W)).div(zone)).add(seed.mul(5)), cell.y.add(seed)).toVar(), day = exp(depth.mul(-0.42)).mul(0.62).add(0.035), corner = sat(min(hit.y, H.sub(hit.y)).mul(1.6).add(0.55))
      on.assign(step(zl.x, share).mul(zl.z.mul(0.7).add(0.6))); warm.assign(warmth(zl.y)); seen.assign(col.mul(daylight.mul(day).add(warm.mul(on.mul(0.95).add(0.05)).mul(gain))).mul(mix(corner, float(1), isY)).add(warm.mul(lamp).mul(on).mul(lampGain)))
      }).Else(() => {
        // Behind mirror glass by day only the ceiling lamps can be made out, over a dim room.
        const t = H.sub(f.y.mul(fh)).mul(inv.y), q = d.xz.mul(t), dim = daylight.mul(0.1), k = exp(q.y.mul(-0.3)).mul(step(0, d.y)), m1 = max(mu, 0.02)
        const lb = bays(2, 2, 1).toVar(), e = abs(fract(vec2(uv.x.add(q.x.div(bay)).div(lb), q.y.add(0.7).div(3))).sub(0.5)).mul(vec2(lb.mul(bay), 3)), lz = m1.mul(inv.y.min(12)), lp = mix(float(0.1), sat(float(0.3).sub(e.x).div(m1).add(0.5)).mul(sat(float(0.6).sub(e.y).div(lz).add(0.5))), smoothstep(1.4, 0.5, max(m1, lz)))
        seen.assign(dim.add(daylight.mul(0.4).mul(k)).add(warm.mul(on).mul(gain.mul(0.42).add(select(q.y.lessThan(10), lp.mul(step(0, d.y)), 0).mul(lampGain)))))
      })
      // Roller blinds, let down in groups of bays to a few usual heights.
      const edge = sat(f.y.div(vis).sub(dropH.oneMinus()).mul(H).div(max(mv, 0.004)).add(0.5)).mul(step(0.001, dropH)).toVar()
      const cloth = mix(vec3(0.62, 0.6, 0.55), select(isFlat.greaterThan(0.5), vec3(0.5, 0.36, 0.26), vec3(0.4, 0.42, 0.44)), step(0.7, hf.w)).toVar(); thin.assign(cloth.mul(edge).mul(through).mul(through).mul(0.55).mul(detail))
      inside.assign(mix(avg, mix(seen, cloth.mul(daylight.mul(0.6).add(warm.mul(on).mul(gain).mul(0.5))), edge), detail))
    })
    // Behind the spandrel there is a dark box with insulation, not a room.
    const spA = mix(spand, sp, smoothstep(0.5, 1.2, fv)), box0 = daylight.mul(0.09); inside.assign(mix(inside, box0, spA))

    // ---- what lies on the glass: print, joints, dust, water marks
    const fmode = vA.y, dots = (s: number, c: N) => { const q = fract(vec2(f.x.mul(bay), f.y.mul(fh)).div(s)).sub(0.5), rr = sqrt(c.mul(1 / PI)), w = max(mu, mv).div(s); return mix(sat(rr.sub(sqrt(dot(q, q))).div(max(w, 0.01)).add(0.5)), c, smoothstep(0.25, 0.8, w)) }
    const frit = float(0).toVar(); If(fmode.greaterThan(0.5), () => { const e = f.y.div(vis); frit.assign(select(fmode.lessThan(1.5), dots(0.03, smoothstep(0.42, 0.98, abs(e.sub(0.5)).mul(2)).mul(0.72)), select(fmode.lessThan(2.5), mix(step(fract(f.y.mul(fh).div(0.06)), 0.4), float(0.4), smoothstep(0.012, 0.04, mv)), dots(0.025, float(0.42))))) })
    const jm = vA.z, jw = select(jm.lessThan(1.5), 0.022, 0.065), line = (q: N, size: N, w: N, m: N) => { const e = min(q, q.oneMinus()).mul(size); return max(sat(w.mul(0.5).sub(e).div(max(m, 0.002)).add(0.5)).mul(min(float(1), w.div(max(m, 1e-4)))), 0) }
    const lu = line(f.x, bay, jw, mu).mul(step(0.5, jm)).mul(step(jm, 2.5)), lv = line(f.y, fh, jw, mv).mul(step(0.5, jm)), ls = line(fract(f.y.sub(vis).add(1)), fh, float(0.02), mv).mul(step(0.5, jm)).mul(step(0.01, sp)), joint = sat(max(lu, max(lv, ls))).toVar(), cap = step(1.5, jm)
    const grime = far || this.off.includes('grime') ? float(0.05) : (() => { const s = p.x.mul(N0.z).sub(p.z.mul(N0.x)), g = float(0.035).toVar(); If(mu.lessThan(0.09).and(h.lessThan(28)), () => { const g1 = this.wx.sample(vec2(s.mul(0.09), p.y.mul(0.02))).toVar(); g.assign(exp(max(h, 0).mul(-0.8)).mul(0.3).mul(g1.r.add(0.35)).add(sat(g1.b.sub(0.5)).mul(0.14).mul(g1.r)).mul(smoothstep(0.09, 0.06, mu)).mul(smoothstep(28, 16, h)).add(0.035)) }); return g })()
    const film = sat(max(grime.mul(u.wet.mul(0.6).oneMinus()), 0)).toVar(), print = frit.mul(joint.oneMinus()).toVar(), clear = joint.oneMinus().toVar()
    // Part of the light that goes in meets blinds, floor and desks and comes out again, coloured by the glass both ways: 2 to 5 % of what falls on the wall. In the shade next to nothing is left of it.
    // Panes one can look through (low mirror) have their rooms drawn instead. The amounts are fitted to the owner's pictures 01, 02 and 13 to 15.
    const back = deep ? mix(vec3(0.74, 1, 0.98), hue, mix(float(0.2), float(0.7), step(hue.z, hue.x))).mul(sqrt(dot(tint, vec3(0.2126, 0.7152, 0.0722))).mul(0.17)).mul(smoothstep(0.2, 0.45, mirror)).sub(vec3(0.33, 0.28, 0.22).mul(0.02)).max(0) : null
    const base = mix(mix(back ? vec3(0.33, 0.28, 0.22).mul(film).add(back) : vec3(0.33, 0.28, 0.22).mul(film), vec3(0.62, 0.63, 0.62), print), mix(vec3(0.025), vec3(0.42, 0.43, 0.44), cap), joint).toVar()
    const keep = film.mul(0.8).oneMinus().mul(clear).toVar(), T1 = F.oneMinus().mul(keep).mul(print.oneMinus())
    thin.mulAssign(T1)
    // The eye and every camera take the light of lit rooms for white, whatever the glass; by day the tint shows.
    const gloss = mix(float(0.06), float(0.032), wob), leaving = mix(through, vec3(dot(through, vec3(0.35, 0.45, 0.2))), night.mul(0.7))
    return { base, n, v: V, sun: u.sun.mul(mix(float(1), mapped ? refl4.a.oneMinus() : step(refl4.a, 0.0005), 0.85)).mul(mix(float(1), float(0.25), night)), rough: float(0.05), gloss, f0: f0.mul(clear), ao: float(1), glow: inside.mul(leaving).mul(T1), spec: refl.mul(f0).mul(keep).add(refl.mul(joint).mul(cap).mul(0.12)), irr, thin, far }
  }

  // ---- upkeep ------------------------------------------------------------------------------------------------------------
  /** Give the materials the game context: textures, ground heights, quality. Safe to call more than once. */
  attach(ctx: Ctx) {
    if (this.ctx) return; this.ctx = ctx; this.setLevel(ctx.quality.level); this.load(ctx); ctx.bus.on('quality' as N, (e: N) => this.setLevel(e.level))
    const g = ctx.ground; if (g?.nx) { const t0 = performance.now(), F16 = (globalThis as N).Float16Array, n = g.h.length, out = F16 ? new F16(n) : new Uint16Array(n); if (F16) for (let i = 0; i < n; i++) out[i] = g.h[i] * 0.01; else for (let i = 0; i < n; i++) out[i] = DataUtils.toHalfFloat(g.h[i] * 0.01); const t = new DataTexture(new Uint16Array(out.buffer), g.nx, g.nz, RedFormat, HalfFloatType); t.magFilter = t.minFilter = LinearFilter; t.generateMipmaps = false; t.needsUpdate = true; this.ground.value = t; (this.groundBox.value as Vector4).set(g.x0 - g.step / 2, g.z0 - g.step / 2, 1 / (g.nx * g.step), 1 / (g.nz * g.step)); this.times.heights = performance.now() - t0 }
  }
  private tex: TexArrays | null = null
  /** The texture arrays come in the background; until then every surface shows the mean colour of its texture. */
  private load(ctx: Ctx) {
    if (!ctx.renderer) return; const small = this.level < 1, set = TEX_SETS.solid, A = ctx.assets; A.pending++; const t0 = performance.now()
    TexArrays.open(ctx.renderer, set, p => A.url(p), small, 8, ctx.quality.device ? 1 : 3).then(t => {
      const R = ctx.renderer as N; R.initTexture(t.a); R.initTexture(t.b); // all of it once, before pump() sends single layers
      this.tex = t; this.colorTex.value = t.a; this.normalTex.value = t.b; (this.ready as N).value = 1; this.times.firstTextures = performance.now() - t0
      return t.ready.then(() => { this.times.allTextures = performance.now() - t0; for (const p of set.parts) for (const f of p.files[small ? 1 : 0]) A.bytes += f[1] })
    }).catch(e => { console.error('[mats] textures:', e); A.failed.push('textures: ' + e) }).finally(() => { A.pending-- })
  }
  private meshList = new Set<Mesh>()
  setLevel(l: number) { this.level = l; for (const m of this.family) if (m.lite !== l < 2) { m.lite = l < 2; m.needsUpdate = true } }
  private pick(bucket: number, far: boolean) { return bucket === 2 ? this.cut : bucket === 1 ? far ? this.glassFar : this.glass : far ? this.solidFar : this.solid }
  /** Turns Mesher output into meshes, one draw per bucket. `far`: seen only from a distance (names ending in ':far' are too). */
  meshes(built: Built[], name = '', far = name.endsWith(':far')): Mesh[] {
    const out: Mesh[] = []
    built.forEach((b, i) => { if (!b.ni) return; const m = new Mesh(geometry(b), this.pick(i, far)); m.name = name + ['', '-glass', '-cut'][i]; m.matrixAutoUpdate = false; (m as N).static = true; m.receiveShadow = m.castShadow = true; m.userData.bucket = i; m.userData.far = far; this.meshList.add(m); if (this.mapped && far && i < 2 && name.endsWith(':far')) this.mirror.keep(m, b, i === 1); m.geometry.addEventListener('dispose', () => { this.meshList.delete(m); this.untwin(m) }); out.push(m) }); return out
  }
  // ---- the reflection cube ---------------------------------------------------------------------------------------------------
  private seen = { hour: -99, cloud: 0 }; private floorY = (uniform(0) as N).setGroup(renderGroup); private isGlass = (uniform(0) as N).onObjectUpdate(({ object }: N) => object.userData.glass ? 1 : 0); private glows = (uniform(0) as N).onObjectUpdate(({ object }: N) => object.userData.glows ? 1 : 0)
  private cap: { scene: Scene; cams: CubeCamera; rt: CubeRenderTarget[]; back: Mesh; mat: MirrorMaterial; twin: Map<Mesh, Mesh>; face: number; show: number; at: Vector3; age: number; state: N } | null = null
  /** one face of the reflection cube every so many frames; 0 stops it */ mirrorEvery = 6; mirrors = 0
  /** a landmark is still coming in, or has just come in and is missing in the reflection */ private coming = false; private again = false
  mirrorBack(): N {
    const p: N = normalize((positionWorld as N).sub(cameraPosition)), t = (cameraPosition as N).y.sub(this.floorY).div(max(p.y.negate(), 1e-4)), sky = Fn(() => { const h = this.skyline(p.x, p.z), s = this.E(vec3(p.x, abs(p.y), p.z), float(0)).mul(this.u.open).toVar(), out = smoothstep(h, h.add(0.004), p.y); return vec4(mix(mix(this.u.haze.mul(0.42), s.mul(0.5), 0.35), s, out), out.oneMinus().div(500)) })(), k = exp(t.mul(this.u.hazeK).negate()), land = mix(this.u.haze, this.u.floor.mul(vec3(0.062, 0.054, 0.045)), k)
    return select(p.y.lessThan(-0.002), vec4(land, float(1).div(t)), sky)
  }
  mirrorCity(): N {
    const c4 = this.tint(), lk = by(at('look')), lay = floor(lk.x.add(0.5)), table: N = uniformArray(this.layer as N, 'vec4').setGroup(renderGroup), muls: N = uniformArray(this.layerMul as N, 'vec4').setGroup(renderGroup), li = int(lay.sub(step(126.5, lay).mul(127))), row = table.element(li).mul(muls.element(li)), own = step(0.996, min(c4.x, min(c4.y, c4.z)))
    const col = flatly(mix(c4.rgb, row.xyz, own.mul(step(0.5, lay)))), more = flatly(vec4(c4.a, lk.y.div(254), floor(lk.z.add(0.5)), lk.x.div(254))), uv = this.uv(), n = normalize(normalWorldGeometry).toVar(), v = (positionWorld as N).sub(cameraPosition).toVar(), d = sqrt(dot(v, v)), nl = max(dot(n, this.u.sunDir), 0)
    const wall = col.mul(this.E(n, float(1)).add(this.u.sun.mul(nl).mul(0.8 / PI))).add(col.mul(more.x).mul(this.u.night).mul(this.glows).mul(1.75)), r = reflect(v.div(d), n), hue = col.div(max(max(col.x, max(col.y, col.z)), 0.02))
    const cell = floor(vec2(uv.x.div(4), uv.y)), z: N = this.rnd.load(ivec2(int(cell.x.add(more.z.mul(5))).bitAnd(127), int(cell.y.add(more.z)).bitAnd(127))), lit = step(z.x, more.y.mul(this.u.late.x)).mul(step(fract(uv.y), 0.8)).mul(this.u.night).mul(this.rnd.load(ivec2(int(floor(uv.x)).bitAnd(127), int(uv.y).bitAnd(127))).x.mul(0.3).add(0.06))
    const pane = this.farSky(r, float(0)).mul(mix(vec3(1), hue, 0.35)).mul(more.w.mul(more.w).mul(0.5).add(0.1)).add(this.E(n, float(1)).mul(0.05)).add(mix(vec3(1, 0.86, 0.68), vec3(0.9, 0.97, 1), z.y).mul(lit))
    return vec4(mix(wall, pane, this.isGlass), float(1).div(d))
  }
  private mirrorInit(ctx: Ctx) {
    const size = 384, rt = [0, 1].map(() => { const t = new CubeRenderTarget(size, { type: HalfFloatType, format: RGBAFormat, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter } as N); t.texture.name = 'city reflection'; return t })
    const scene = new Scene(), cams = new CubeCamera(0.4, 7000, rt[0]), mat = new MirrorMaterial(this, false), back = new Mesh(new SphereGeometry(5, 32, 16), new MirrorMaterial(this, true) as N); scene.name = 'city reflection'; scene.matrixWorldAutoUpdate = false; back.frustumCulled = false; back.renderOrder = -1; back.matrixAutoUpdate = false; scene.add(back)
    ;(cams as N).coordinateSystem = (ctx.renderer as N).coordinateSystem; (cams as N).updateCoordinateSystem(); this.cap = { scene, cams, rt, back, mat, twin: new Map(), face: 0, show: 1, at: new Vector3(1e9, 0, 0), age: 1e9, state: {} }
  }
  /** A mesh is gone: its twin goes at once. A round takes some 30 frames, and drawing a disposed geometry would upload it again. */
  private untwin(m: Mesh) { const c = this.cap, t = c?.twin.get(m); if (c && t) { c.scene.remove(t); c.twin.delete(m) } }
  /** Which city meshes are on show now. Each has a twin in the reflection scene that shares its geometry. */
  private mirrorSync() {
    const c = this.cap!; for (const m of [...c.twin.keys()]) if (!this.meshList.has(m)) this.untwin(m)
    for (const m of this.meshList) {
      if (m.userData.bucket === 2) continue; let on = true, o: N = m; while (o.parent) { on &&= o.visible; o = o.parent } on &&= o.visible && o === this.ctx!.scene; const b = m.geometry.boundingSphere!; if (on) on = v3.copy(b.center).applyMatrix4(m.matrixWorld).distanceTo(this.ctx!.camera.position) < b.radius + 350 // what is further hides in the haze
      let t = c.twin.get(m); if (!t) { if (!on) continue; t = new Mesh(m.geometry, c.mat as N); t.matrixAutoUpdate = false; t.userData.glass = m.userData.bucket === 1; t.userData.glows = m.material instanceof CityMaterial && (m.material as N).emissiveNode === this.nodes().emissive; c.twin.set(m, t); c.scene.add(t) }
      t.visible = on; if (on) t.matrixWorld.copy(m.matrixWorld)
    }
  }
  private then = 0
  private mirrorStep(ctx: Ctx) {
    // The map is fetched and baked once the first picture is up; it never holds up the start.
    if (this.mapped) { if (this.level < 2) return; const now = performance.now(), dt = Math.min(0.1, (now - this.then) / 1000); this.then = now; if ((globalThis as N).__hyd) this.mirror.load(ctx); this.mirror.tick(ctx, dt); return }
    if (this.level < 2 || !this.mirrorEvery) { (this.cityOn as N).value = 0; return } if (!this.cap) this.mirrorInit(ctx)
    const c = this.cap!, r = ctx.renderer as N, p = ctx.camera.position, e = this.env; c.age++
    // A jump in time or weather: one quick round, a little later, when the sky has caught up. While the clock runs forward and with slow change: a slow round now and then.
    const change = Math.abs((((e.hour - this.seen.hour) % 24) + 36) % 24 - 12) + 2 * Math.abs(e.cloud - this.seen.cloud); if (change > 0.5 && this.mirrors >= 3 && !e.skipping) { this.mirrors = 2; c.face = 0; c.age = 0; this.seen.hour = e.hour; this.seen.cloud = e.cloud }
    const busy = !!((globalThis as N).__hyd?.engine?.pending); if (this.coming && !busy) this.again = true; this.coming = busy
    if (c.face === 0) { const far = p.distanceTo(c.at); if (this.mirrors < 3 ? c.age < 12 : !this.again && far < 12 && c.age < (change > 0.12 ? 120 : 900)) return; this.again = false; this.seen.hour = e.hour; this.seen.cloud = e.cloud; this.mirrorSync(); c.at.copy(p); c.at.y = Math.max(p.y, ctx.player.y + 2); this.floorY.value = ctx.player.y; c.back.matrixWorld.makeTranslation(c.at.x, c.at.y, c.at.z); c.cams.position.copy(c.at); c.cams.updateMatrixWorld(true); c.scene.environmentNode = ctx.scene.environmentNode; c.scene.environment = ctx.scene.environment; c.scene.fogNode = ctx.scene.fogNode; c.age = 0 }
    // Behind the loading screen a round is drawn at once; after a jump two faces a frame, while riding one face every few frames. The pair is swapped when all six are new.
    const first = this.mirrors < 3; if (!first && c.age % this.mirrorEvery) return; let many = !first ? 1 : (globalThis as N).__hyd ? 2 : 6
    const t = c.rt[c.show ^ 1], S = RendererUtils as N; c.state = S.resetRendererState(r, c.state)
    do { t.texture.mipmapsAutoUpdate = c.face === 5; r.setRenderTarget(t, c.face); r.render(c.scene, c.cams.children[c.face]); c.face++ } while (--many > 0 && c.face < 6)
    S.restoreRendererState(r, c.state)
    if (c.face === 6) { c.face = 0; c.show ^= 1; this.city.value = t.texture; (this.cityAt as N).value.copy(c.at); (this.cityOn as N).value = 1; this.mirrors++ }
  }
  private tick() {
    // Hand the layers over even when nothing textured is in view: the copies in main memory are let go soon after.
    if (this.tex) { const t = this.tex, done = t.pump(), R = this.ctx!.renderer as N; if (done) this.tex = null; else { R.initTexture(t.a); R.initTexture(t.b) } }
     if (!this.ctx) { const c = (globalThis as N).__hyd?.ctx; if (c) this.attach(c) } if (this.ctx?.renderer && (this.ctx.scene.environmentNode || this.ctx.scene.environment)) try { this.mirrorStep(this.ctx) } catch (e) { console.error('[mats] reflections off:', e); this.mirrorEvery = 0 } }
}
const sunNow = new Color(), v3 = new Vector3()
export { LinearFilter, LinearMipmapLinearFilter, RepeatWrapping }
void [Vector2, LinearSRGBColorSpace, inverseSqrt]
