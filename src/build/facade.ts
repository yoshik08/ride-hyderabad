// The facade material: one shader for every wall, window, shopfront, roof and sign of the generic buildings, at every distance.
// A wall is a flat quad with uv in bays and metres; openings, frames, curtains, rooms, paint schemes, rain streaks and night
// lights are worked out per pixel from the style table and integer hashes that plan.ts repeats on the CPU.
import { aoOn } from '../core/ao.ts'
import { lampLight } from '../props/lightgrid.ts'
import { DataTexture, DataUtils, DoubleSide, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, MeshStandardNodeMaterial, NearestFilter, NoColorSpace, RepeatWrapping, RGBAFormat, UnsignedByteType, Vector4, type Material, type Texture } from 'three/webgpu'
import { Fn, If, abs, attribute, bool, cameraPosition, clamp, cross, dFdx, dFdy, dot, float, floor, fract, frontFacing, fwidth, int, ivec2, log2, max, min, mix, modelScale, modelWorldMatrix, normalLocal, normalWorldGeometry, normalize, positionLocal, positionWorld, property, reflect, screenCoordinate, select, sign, sin, smoothstep, step, texture, textureLoad, transformNormalToView, uint, uniform, varying, vec2, vec3, vec4, renderGroup } from 'three/tsl'
import type { Ctx } from '../core/types.ts'
import { BAL_K, BLANK_K, PAT, WX, WZ, RECESS, VENT_K } from './plan.ts'
import { MODE } from './skin.ts'
import { BOARD } from './signs.ts'
import { LOOK_ROW, LOOK_STYLES } from './looks.ts'
import { STYLES, STYLE_IDS } from './styles.ts'

const lin = (h: string) => [1, 3, 5].map(i => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 })
/** Colour of a light by temperature, linear, brightest channel 1. Tanner Helland's fit. */
export const kelvin = (k: number) => { const t = k / 100, r = t <= 66 ? 255 : 329.7 * (t - 60) ** -0.1332, g = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * (t - 60) ** -0.0755, b = t >= 66 ? 255 : 138.52 * Math.log(t - 10) - 305.04, c = [r, g, b].map(v => (Math.min(255, Math.max(0, v)) / 255) ** 2.2), m = Math.max(...c); return c.map(v => v / m) }
const CLASS: Record<string, number> = { apt_balcony: 1, apt_tower: 1, house: 1, villa: 1, brick_bare: 1, mixed_shop: 1, mall: 2, hotel: 3, hospital: 3, temple: 3, mosque: 3 }
export const TABLE_W = 40
function table() {
  const rows = [...STYLE_IDS.map((id, row) => ({ s: STYLES[id], row })), ...LOOK_STYLES.map((s, i) => ({ s, row: LOOK_ROW + i }))], H = LOOK_ROW + LOOK_STYLES.length, d = new Uint16Array(TABLE_W * H * 4), h = DataUtils.toHalfFloat
  rows.forEach(({ s, row }) => {
    const id = s.id, put = (x: number, v: number[]) => v.forEach((q, i) => { d[(row * TABLE_W + x) * 4 + i] = h(q) })
    put(0, [PAT[s.pattern], s.glass, s.win[0], s.win[1]]); put(1, [s.win[2], s.balcony[1], s.balcony[0], s.fins[0]]); put(2, [s.fins[1], s.parapet, s.dirt, s.lit]); put(3, [s.rough, s.metal, s.glassRough, CLASS[id] ?? 0]); put(4, [...kelvin(s.litK), s.clutter.ac])
    for (let p = 0; p < 8; p++) { const q = s.palettes[p % s.palettes.length]; put(8 + p * 4, lin(q.wall)); put(9 + p * 4, lin(q.trim)); put(10 + p * 4, lin(q.glass)); put(11 + p * 4, lin(q.accent)) }
  })
  // The row after the styles: shop board colours, ground 0..15 and lettering 16..31.
  BOARD.forEach((b, i) => b.forEach((c, k) => lin('#' + c.toString(16).padStart(6, '0')).forEach((q, j) => { d[(STYLE_IDS.length * TABLE_W + i + k * 16) * 4 + j] = h(q) })))
  const t = new DataTexture(d, TABLE_W, H, RGBAFormat, HalfFloatType); t.minFilter = t.magFilter = NearestFilter; t.colorSpace = NoColorSpace; t.needsUpdate = true; return t
}
/** Tiling noise: r soft clouds, g upright streaks, b grain, a blots. */
export function noisePixels(N = 256) {
  const d = new Uint8Array(N * N * 4), rnd = (s: number) => { const n = 64, a = new Float32Array(n * n); let q = s; for (let i = 0; i < a.length; i++) { q = Math.imul(q ^ q >>> 15, 0x2C1B3C6D) + 0x6D2B79F5 | 0; a[i] = (q >>> 8 & 0xffff) / 65535 } return a }
  const A = rnd(11), B = rnd(23), C = rnd(37), D = rnd(51)
  const val = (a: Float32Array, u: number, v: number, px: number, py: number) => { const x = u * px, y = v * py, i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); const P = (p: number, q: number) => a[(q % py) * 7 % 64 * 64 + ((p % px) * 5 + (q % py) * 13) % 64]; return (P(i, j) * (1 - f) + P(i + 1, j) * f) * (1 - g) + (P(i, j + 1) * (1 - f) + P(i + 1, j + 1) * f) * g }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, o = (y * N + x) * 4, r = val(A, u, v, 4, 4) * 0.5 + val(B, u, v, 9, 9) * 0.28 + val(C, u, v, 21, 21) * 0.15 + val(D, u, v, 47, 47) * 0.07
    const g = val(B, u, v, 52, 2) * 0.5 + val(C, u, v, 23, 1) * 0.3 + val(D, u, v, 61, 5) * 0.2, b = val(A, u, v, 61, 59) * 0.6 + val(C, u, v, 31, 29) * 0.4, a = 1 - Math.abs(val(D, u, v, 7, 7) * 2 - 1) * 0.6 - Math.abs(val(A, u, v, 17, 17) * 2 - 1) * 0.4
    d[o] = r * 255; d[o + 1] = g * 255; d[o + 2] = b * 255; d[o + 3] = a * 255
  } return d
}
const noiseTex = () => { const t = new DataTexture(noisePixels(), 256, 256, RGBAFormat, UnsignedByteType); t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.colorSpace = NoColorSpace; t.anisotropy = 4; t.needsUpdate = true; return t }

/** Weights of the levels per 64 m cell (its wrapped number, plan.ts): r whole-city walls, g near parts, b close relief, a city roof clutter. 255 = fully shown. */
export class CellFade {
  data = new Uint8Array(WX * WZ * 4); tex: DataTexture
  constructor() { for (let i = 0; i < WX * WZ; i++) { this.data[i * 4] = 255; this.data[i * 4 + 3] = 255 } this.tex = new DataTexture(this.data, WX, WZ, RGBAFormat, UnsignedByteType); this.tex.minFilter = this.tex.magFilter = NearestFilter; this.tex.colorSpace = NoColorSpace; this.tex.needsUpdate = true }
}

/** Same numbers as cellHash in plan.ts. One function of the shader instead of a copy at every call. */
const cellHashN: any = (Fn as any)(([sd, i, k]: any[]) => { const h = sd.mul(uint(0x9E3779B1)).bitXor(i.add(int(1)).toUint().mul(uint(0x85EBCA6B))).bitXor(k.add(int(1)).toUint().mul(uint(0xC2B2AE35))).toVar(); h.assign(h.bitXor(h.shiftRight(uint(15))).mul(uint(0x2C1B3C6D))); h.assign(h.bitXor(h.shiftRight(uint(12))).mul(uint(0x297A2D39))); return h.bitXor(h.shiftRight(uint(15))) }).setLayout({ name: 'cellHashN', type: 'uint', inputs: [{ name: 'sd', type: 'uint' }, { name: 'i', type: 'int' }, { name: 'k', type: 'int' }] })
export function makeMaterials(ctx: Ctx, fade: CellFade, signs: Texture) {
  /** Every board samples through this one node; index.ts gives it the finished atlas. It must exist before the shaders are first built. */
  const signNode: any = texture(signs), /** full height of the lettering, texels */ signH: any = (uniform(2048) as any).setGroup(renderGroup), /** 1 when the camera is high enough to look into roofs */ high: any = (uniform(0) as any).setGroup(renderGroup)
  const u = ctx.env.u as any, tab = table(), noise = noiseTex(), lit = (uniform(new Vector4(0.6, 0.6, 1, 0.8)) as any).setGroup(renderGroup)
  const c2: any = attribute<'vec2'>('cell2', 'vec2'), code = c2.y.mul(65535).add(0.5).toUint()
  const weight = (off = false) => { const id = code.bitAnd(uint(8191)), t: any = textureLoad(fade.tex, ivec2(id.mod(uint(WX)).toInt(), id.div(uint(WX)).toInt())), l = code.shiftRight(uint(13)); void off; return select(l.equal(uint(0)), t.x, select(l.equal(uint(1)), t.y, select(l.equal(uint(2)), t.z, t.w))) as any }
  const inv = code.shiftRight(uint(13)).equal(uint(0)).or(code.shiftRight(uint(13)).equal(uint(3)))
  const dither: any = fract(float(52.9829189).mul(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715)))))
  /** Hides cells that another level draws. */
  const shown = (pos: any, soft: boolean) => select(weight().lessThan(soft ? 0.002 : 0.5), vec3(0), pos)
  const vw: any = varying(weight()), vi: any = varying(select(inv, float(1), float(0)))
  const mask: any = select(vi.greaterThan(0.5), dither.greaterThanEqual(vw.oneMinus()), dither.lessThan(vw))

  /**
   * `trial` is for measuring only (tests/build-cost.mjs), 0 in the game; its bits leave parts of the shader out: 1 surface textures, 2 everything but
   * the colour of the wall, 4 fine noise, 8 windows near by, 16 stains, 32 curtain glass, 64 shop glass, 128 street lamps, 256 patterns other than plaster, 512 modes other than walls, 1024 the wall's own drawing, 2048 weathering, 4096 normal and roughness detail.
   */
  // `thin` (?fcheap=1, off until it has been measured and looked at): the same picture for less work a pixel. Levels of detail by hand instead of gradients,
  // each stain only where it can be, fine noise and surface textures end nearer, the detailed window ends at 17 cm a pixel instead of 26.
  const cheap = ctx.params.get('fcheap') === '1'
  const make = (soft: boolean, trial = 0, thin = cheap) => {
    const m = new MeshStandardNodeMaterial(); m.name = soft ? 'facade-fade' : 'facade'; m.side = DoubleSide
    const A8: any = varying(attribute<'vec4'>('bA', 'vec4')).setInterpolation('flat' as any), B8: any = varying(attribute<'vec4'>('bB', 'vec4')).setInterpolation('flat' as any), md: any = varying((attribute<'vec4'>('nm4', 'vec4') as any).w).setInterpolation('flat' as any), uvr: any = attribute<'vec2'>('uv', 'vec2')
    const CT: any = (ctx.mats as any).colorTex, NT: any = (ctx.mats as any).normalTex, texOn: any = (ctx.mats as any).ready ?? float(0)
    const wide: any = thin ? (uniform(1024) as any).onRenderUpdate(() => CT.value.image?.width ?? 1) : null // width of the texture arrays, 1 until they are in
    const oR: any = property('float', 'fRough'), oM: any = property('float', 'fMetal'), oE: any = property('vec3', 'fEmit'), oT: any = property('vec3', 'fTilt'), oA: any = property('float', 'fAo')
    // Washing and banners swing in the shared wind, more towards their lower edge.
    const isCloth = (attribute<'vec4'>('nm4', 'vec4') as any).w.mul(127).add(0.5).toInt().equal(int(MODE.CLOTH)), wx: any = positionLocal.x.mul((modelScale as any).x), wz: any = positionLocal.z.mul((modelScale as any).x), gust = sin(u.time.mul(2.3).add(wx.mul(0.9)).add(wz.mul(0.7))).mul(0.6).add(sin(u.time.mul(5.1).add(wx.mul(3))).mul(0.25)).add(0.35)
    // Walls that face away are dropped here, so they are never shaded; from high up they stay, as the inner side of the parapet.
    const mdv: any = (attribute<'vec4'>('nm4', 'vec4') as any).w.mul(127).add(0.5).toInt(), isWall = mdv.lessThanEqual(int(10)).or(mdv.greaterThanEqual(int(MODE.HOLES))).or(mdv.greaterThanEqual(int(MODE.SHOPS)).and(mdv.lessThanEqual(int(MODE.LOBBY)))).or(mdv.equal(int(MODE.PLINTH)))
    // The normal has 8 bits, so on a long wall the test errs by up to 0.0055 of the distance. The margin is wider, so a wall that faces the
    // camera is never dropped. Dropped corners sink straight down: if the corners of a wall disagree, it stays in its own plane, no streaks.
    const toCam: any = cameraPosition.sub((modelWorldMatrix as any).mul(vec4(positionLocal, 1)).xyz), away: any = isWall.and(high.lessThan(0.5)).and(dot(normalLocal, toCam).lessThan(toCam.length().mul(-0.008).sub(0.02)))
    const seen = (p: any): any => { const q: any = vec3(p).toVar(); return select(away, vec3(q.x, 0, q.z), q) }
    m.positionNode = seen(shown(positionLocal.add(select(isCloth, (normalLocal as any).mul(uvr.y.oneMinus().mul(gust).mul((u.wind as any).length()).mul(0.075).div((modelScale as any).x)), vec3(0))), soft))
    // The shadow caster is the plain block drawn in by 30 cm, always present, so that window recesses of the close level see the sun.
    m.castShadowPositionNode = select(inv, positionLocal.sub((normalLocal as any).mul(0.3).div((modelScale as any).x)), shown(positionLocal, true)) as any
    if (soft) { m.maskNode = mask; (m as any).maskShadowNode = bool(true) }
    m.colorNode = Fn(() => {
      const M = md.mul(127).add(0.5).toInt().toVar(), a: any = floor(A8.mul(255).add(0.5)).toVar(), b: any = B8.mul(255).toVar()
      const style = a.x.toInt().bitAnd(31), kind: any = a.x.toInt().shiftRight(5).toVar(), pal = a.y.toInt().bitAnd(7).toVar(), scheme = a.y.toInt().shiftRight(3).bitAnd(7).toVar(), age = a.y.toInt().shiftRight(6).toFloat().div(3).toVar()
      const seed = a.z.toUint().add(a.w.toUint().mul(uint(256))).toVar(), T = (x: any): any => textureLoad(tab, ivec2(x, style))
      const t0 = T(int(0)).toVar(), t1 = T(int(1)).toVar(), t2 = T(int(2)).toVar(), t3 = T(int(3)).toVar(), t4 = T(int(4)).toVar(), po = pal.mul(4)
      const cWall = T(po.add(8)).rgb.toVar(), cTrim = T(po.add(9)).rgb.toVar(), cGlass = T(po.add(10)).rgb.toVar(), cAcc = T(po.add(11)).rgb.toVar()
      const lv = floor(b.x.add(0.5)).toVar(), bw = b.y.div(select(M.equal(int(MODE.SHOPS)), 15, 32)).toVar(), gh = b.z.div(32).toVar(), fh = b.w.div(32).toVar()
      const U = uvr.x.mul(256).toVar(), y = uvr.y.mul(256).sub(8).toVar(), night = u.night
      const px = max(fwidth(uvr.x).mul(256).mul(max(bw, 0.03)), 1e-4).toVar(), py = max(fwidth(uvr.y).mul(256), 1e-4).toVar(), pm = max(px, py).toVar()
      const us = U.mul(bw).add(seed.bitAnd(uint(255)).toFloat().mul(1.37)).toVar()
      const uvm = vec2(us, y).toVar(), dX: any = thin ? null : dFdx(uvm).toVar(), dY: any = thin ? null : dFdy(uvm).toVar(), foot: any = thin ? max(min(px, py), pm.mul(0.45)).toVar() : null, n1: any = texture(noise, uvm.div(23)).toVar(), n2: any = vec4(0.5).toVar(), n3: any = vec4(0.5).toVar(), tpp = max(fwidth(uvr.x).mul(4096), fwidth(uvr.y).mul(signH)), sw = tpp.mul(0.55).clamp(0.1, 0.5), sg: any = vec2(0).toVar(), ux = dFdx(uvr).toVar(), uy = dFdy(uvr).toVar()
      If(M.equal(int(MODE.SIGN)), () => { sg.assign(smoothstep(sw.oneMinus().sub(0.5).max(0), sw.add(0.5), (signNode.sample(uvr) as any).grad(ux, uy).xy)) })
      // The fine noise is read only where it can be seen.
      if (!(trial & 4)) { if (thin) If(pm.lessThan(0.09), () => { const f = smoothstep(0.09, 0.055, pm); n2.assign(mix(n2, (texture(noise, uvm.mul(vec2(1 / 7.3, 1 / 31))) as any).level(log2(max(px.div(7.3), py.div(31)).mul(256))), f)); n3.assign(mix(n3, (texture(noise, uvm.div(2.9)) as any).level(log2(foot.div(2.9).mul(256))), f)) })
      else If(pm.lessThan(0.16), () => { const f = smoothstep(0.16, 0.11, pm), k2 = vec2(1 / 7.3, 1 / 31); n2.assign(mix(n2, (texture(noise, uvm.mul(k2)) as any).grad(dX.mul(k2), dY.mul(k2)), f)); n3.assign(mix(n3, (texture(noise, uvm.div(2.9)) as any).grad(dX.div(2.9), dY.div(2.9)), f)) }) }
      const hashOf = (sd: any, i: any, k: any): any => cellHashN(sd, i, k)
      const hash = (i: any, k: any): any => hashOf(seed, i, k)
      const byte = (h: any, k: number): any => h.shiftRight(uint(k * 4)).bitAnd(uint(255)).toFloat().div(255)
      // Surface texture from the shared arrays: plaster new, stained or old; brick; concrete on roofs; corrugated sheet; shutter.
      // `own` is one number of the whole building; `seed` belongs to one wall.
      const own = scheme.mul(5).add(a.y.toInt().shiftRight(6).mul(3)).add(pal).bitAnd(int(7)).toVar(), stone = own.lessThan(int(3)), yg = float(0).toVar()
      const wallM = M.lessThanEqual(int(10)).or(M.greaterThanEqual(int(MODE.HOLES))), PP: any = select(M.greaterThanEqual(int(MODE.HOLES)), M.sub(int(MODE.HOLES)), M), yB = select(own.lessThan(int(4)).or(PP.equal(int(PAT.curtain))).or(PP.equal(int(PAT.fins))), 0, 0.38), ledge = scheme.equal(int(0)).or(scheme.equal(int(6))).or(scheme.equal(int(2))).or(own.greaterThanEqual(int(1))), base0 = wallM.and(y.lessThan(yB)).and(PP.notEqual(int(PAT.sheet))).and(PP.notEqual(int(PAT.net))), isBrick = wallM.and(PP.equal(int(PAT.bare))).and(base0.not()), isSheet = wallM.and(PP.equal(int(PAT.sheet))).or(M.equal(int(MODE.SHEET)))
      const lay: any = select(isBrick, int(21), select(isSheet, int(25), select(M.equal(int(MODE.SHUTTER)), int(26), select(M.equal(int(MODE.PLINTH)).or(base0).and(stone), int(16), select(M.equal(int(MODE.ROOF)), int(20), int(17).add((min as any)(age.mul(2.9).toInt(), int(2))) as any) as any) as any) as any) as any).toVar(), tm = select(isBrick, 1.4, select(M.equal(int(MODE.ROOF)), 2.7, select(isSheet.or(M.equal(int(MODE.SHUTTER))).or(lay.equal(int(17))), 2, 3)))
      const tuv = vec2(us, y).div(tm).toVar(), gx: any = thin ? null : dX.div(tm).toVar(), gy: any = thin ? null : dY.div(tm).toVar(), lod: any = thin ? log2(foot.div(tm).mul(wide)).toVar() : null, floorNo = select(y.greaterThan(gh), floor(y.sub(gh).div(max(fh, 0.5))).add(1), 0)
      // The plaster repeats every three metres, a floor's height: each floor takes another part of it. Where no ledge hides the seam it is only made weaker.
      const banded = wallM.and(isBrick.not()).and(isSheet.not()), part: any = hash(floorNo.toInt(), int(77)).toVar(); tuv.addAssign(select(banded.and(ledge), vec2(byte(part, 1), byte(part, 3)), vec2(0))); const calm = select(banded.and(ledge.not()), 0.5, select(banded, 0.8, 1))
      // Read only where a texel can be seen; beyond that the mean colour of the layer stands in, blended so that no edge shows.
      const textured = wallM.or(M.equal(int(MODE.PLINTH))).or(M.equal(int(MODE.ROOF))).or(M.equal(int(MODE.SHEET))).or(M.equal(int(MODE.SHUTTER))), near = smoothstep(thin ? 0.075 : 0.12, thin ? 0.012 : 0.015, pm).mul(texOn).mul(select(textured, 1, 0)).toVar()
      const tc: any = vec4((select as any)(isBrick, vec3(0.314, 0.11, 0.063), vec3(0.25, 0.22, 0.187)), 1).toVar(), tn: any = vec4(0.5, 0.5, 0.85, 1).toVar(), rel: any = float(1).toVar()
      if (!(trial & 1)) If(near.greaterThan(0.003), () => { const at = (t: any): any => { const q = t.sample(tuv).depth(lay); return thin ? q.level(lod) : q.grad(gx, gy) }, c4 = at(CT), f = smoothstep(0, 0.25, near); tc.assign(mix(tc, c4, f)); rel.assign(mix(1, tc.rgb.dot(vec3(0.3333)).mul(select(isBrick, 6.4, 2)), f.mul(calm))); if (thin) If(near.greaterThan(0.2), () => { tn.assign(mix(tn, at(NT), smoothstep(0.2, 0.4, near))) }); else tn.assign(at(NT)) })
      const N: any = normalize(normalWorldGeometry).toVar(), V: any = normalize(positionWorld.sub(cameraPosition)).toVar(), Tn: any = normalize(cross(vec3(0, 1, 0), N).add(vec3(1e-5, 0, 0))).toVar()
      const vt: any = vec3(dot(V, Tn), V.y, max(dot(V, N).negate(), 0.04)).toVar()
      const col: any = cWall.toVar(); oR.assign(t3.x); oM.assign(t3.y); oE.assign(vec3(0)); oT.assign(vec3(0)); oA.assign(1)
      const litShare = select(t3.w.lessThan(0.5), lit.x, select(t3.w.lessThan(1.5), lit.y, select(t3.w.lessThan(2.5), lit.z, lit.w))).mul(t2.w).toVar()
      // Openings found below are shaded together at the end: w* for windows with frames, g* for curtain-wall glass.
      const wm = float(0).toVar(), lx = float(0).toVar(), ly = float(0).toVar(), ww = float(1).toVar(), wh = float(1).toVar(), hh = uint(0).toVar(), wt = float(0).toVar()
      const gm = float(0).toVar(), gu = float(0).toVar(), gv = float(0).toVar(), gw = float(1).toVar(), gH = float(1).toVar(), gi = float(0).toVar(), gk = float(0).toVar(), mir = float(0.6).toVar()
      const line = (d: any, w: any, p: any): any => clamp(w.sub(abs(d)).div(p).add(0.5), 0, 1)
      const dirt = t2.z.mul(age.mul(0.7).add(0.5)).toVar(), streak = float(0).toVar(), plaster = float(0).toVar(), mended = float(0).toVar()

      const wallMode = M.lessThanEqual(int(10)).or(M.greaterThanEqual(int(MODE.HOLES)))
      const walls: any = If(wallMode, () => { if (trial & 1024) { plaster.assign(1); return }
        const holes = M.greaterThanEqual(int(MODE.HOLES)), P: any = select(holes, M.sub(int(MODE.HOLES)), M).toVar()
        const y1 = y.sub(gh), up = y1.greaterThanEqual(0).and(lv.greaterThan(1.5)), k = select(up, floor(y1.div(fh)).add(1), 0).toVar(), fy = select(up, y1.sub(k.sub(1).mul(fh)), y).toVar(), H = select(up, fh, gh).toVar(), top = gh.add(lv.sub(1).mul(fh)).toVar(), par = y.greaterThan(top).toVar()
        const i = floor(U).toVar(), fx = U.sub(i).sub(0.5).mul(bw).toVar(), hc = hash(i.toInt(), int(255)).toVar(), h = hash(i.toInt(), k.toInt()).toVar(); plaster.assign(1)
        // Paint schemes: slab bands, a coloured bay, a darker base, a painted parapet.
        const band = max(clamp(float(0.04).sub(fy).div(pm).add(0.5), 0, 1).mul(step(0.5, k)), clamp(fy.sub(H.sub(0.16)).div(pm).add(0.5), 0, 1).mul(step(k, lv.sub(1.5)))), rc = byte(hc, 0), bal = t1.y.mul(select(kind.equal(int(0)), BAL_K[0], select(kind.equal(int(1)), BAL_K[1], 0))).toVar(), vent = select(kind.equal(int(1)), VENT_K[1], select(kind.equal(int(2)), VENT_K[2], 0)), blank = select(kind.equal(int(0)), BLANK_K[0], select(kind.equal(int(1)), BLANK_K[1], select(kind.equal(int(2)), BLANK_K[2], 1)))
        const type: any = select(rc.lessThan(bal), float(1), select(rc.lessThan(bal.add(vent)), 2, select(rc.lessThan(bal.add(vent).add(blank)), 3, 0))).toVar()
        const facing = kind.lessThan(int(2))
        If(scheme.equal(int(0)).or(scheme.equal(int(6))), () => { col.assign(mix(col, cTrim, band.mul(select(facing, 0.9, 0)))) })
        // Ledges on the other houses, in the second colour or in that of the wall, and the shadow below every ledge.
        const relief = select(ledge.and(facing).and(P.equal(int(PAT.punched)).or(P.equal(int(PAT.balcony))).or(P.equal(int(PAT.arches)))), 1, 0); If(relief.greaterThan(0.5).and(scheme.notEqual(int(0))).and(scheme.notEqual(int(6))).and(scheme.notEqual(int(2))), () => { col.assign(mix(col, (select as any)(own.bitAnd(int(1)).equal(int(0)), cTrim, min(cWall.mul(1.12), vec3(0.85))), band.mul(0.9))) })
        col.mulAssign(line(fy.sub(H.sub(0.2)), float(0.04), pm).mul(step(k, lv.sub(1.5))).mul(relief).mul(0.4).oneMinus())
        If(scheme.equal(int(1)), () => { col.assign(mix(col, cTrim, select(type.equal(1).and(facing), 0.85, 0))) })
        If(scheme.equal(int(2)), () => { col.assign(mix(col, cTrim, select(k.lessThan(0.5), 0.8, 0))); col.assign(mix(col, cAcc, band.mul(0.5))) })
        If(scheme.equal(int(3)), () => { col.assign(mix(col, cAcc, select(floor(lv.mul(0.37).add(i)).mod(4).lessThan(0.5).and(facing), 0.75, 0))) })
        If(scheme.equal(int(4)), () => { col.assign(mix(col, cTrim, select(par, 0.9, 0))) })
        If(scheme.equal(int(5)), () => { col.assign(mix(col, cTrim, select(k.greaterThan(lv.sub(1.5)), 0.7, 0))) })
        // Sides are seldom painted with the front: raw cement on some houses, a paler coat on others. The paint of the front ends a little way round the corner.
        const softP = P.equal(int(PAT.punched)).or(P.equal(int(PAT.balcony))).or(P.equal(int(PAT.arches))), sideW = kind.greaterThanEqual(int(2)).and(softP), rawW = own.equal(int(1)).or(own.equal(int(4))).or(own.equal(int(6))), turnP = smoothstep(0.02, 0.05, U.mul(bw).sub(n3.r.sub(0.5).mul(0.35)).sub(n1.a.mul(0.3)).sub(0.25))
        col.assign(mix(col, (select as any)(rawW, vec3(0.27, 0.255, 0.23).mul(n1.r.mul(0.7).add(0.65)), mix(col, vec3(0.44, 0.42, 0.37), 0.4)), select(sideW, turnP, 0)))
        mended.assign(select(softP, 1, 0))
        // Unpainted walls: brick or block infill between grey concrete columns and slabs.
        if (!(trial & 256)) { If(P.equal(int(PAT.bare)), () => {
          const fr = max(line(fy.sub(H).add(0.16), float(0.2), pm), line(abs(fx).sub(bw.mul(0.5)), float(0.16), pm)), red = step(cWall.b.mul(1.7), cWall.r)
          const br = mix(vec3(rel), tc.rgb.mul(vec3(3.18, 8.6, 14.4)).add(vec3(0, 0.05, 0.09)), red.mul(0.75)); col.assign(mix(col.mul(mix(vec3(1), br, texOn)), cTrim.mul(n1.r.mul(0.5).add(0.72)), max(fr, select(par, 1, 0)))); rel.assign(1) })
        If(P.equal(int(PAT.sheet)), () => {
          // One colour, with a sheet here and there replaced; the paint schemes of houses do not count.
          const sq: any = hash(floor(U.mul(bw).div(0.93)).toInt(), int(303)).toVar(); col.assign(mix(cWall, (select as any)(byte(sq, 3).lessThan(0.5), cAcc, vec3(0.3, 0.31, 0.315)), step(byte(sq, 1), 0.09)))
          col.assign(mix(col, vec3(0.2, 0.085, 0.035), smoothstep(0.52, 0.8, n1.a.mul(0.6).add(n2.g.mul(0.5))).mul(dirt).mul(0.8))); plaster.assign(0.3)
          type.assign(select(rc.lessThan(0.16).and(k.lessThan(0.5)), 0, 3)) })
        If(P.equal(int(PAT.big)), () => { const pu = fract(U.mul(4)).sub(0.5).abs().sub(0.5).mul(bw.div(4)), pv = fract(y.div(1.2)).sub(0.5).abs().sub(0.5).mul(1.2), j = max(line(pu, float(0.012), px), line(pv, float(0.012), py)); col.mulAssign(j.mul(0.45).oneMinus().mul(byte(hash(floor(U.mul(4)).toInt(), floor(y.div(1.2)).toInt()), 1).mul(0.06).add(0.96))); plaster.assign(0.25); type.assign(select(byte(hc, 1).lessThan(t0.y).and(facing), 0, 3)) })
        If(P.equal(int(PAT.net)), () => {
          const op = max(line(fy, float(0.18), pm), line(fy.sub(H), float(0.18), pm)), cm = max(op, line(abs(fx).sub(bw.mul(0.5)), float(0.28), pm)), q = vec2(fx, fy).add(vt.xy.div(vt.z).mul(3)), deep = vec3(0.045, 0.042, 0.04).add(vec3(0.05).mul(smoothstep(H.mul(0.2), H, q.y)))
          col.assign(mix(deep, mix(cWall, vec3(0.27, 0.26, 0.24), 0.8).mul(n1.r.mul(0.5).add(0.7)), cm)); const nt = step(byte(hc, 2).mul(0.5).add(byte(hash(floor(i.div(3)).toInt(), floor(k.div(3)).toInt()), 1).mul(0.6)), 0.5), wv = n1.r.sub(0.5).mul(0.5).add(n2.g.mul(0.3)); col.assign(mix(col, mix(cAcc, vec3(dot(cAcc, vec3(0.3, 0.6, 0.1))), 0.5).mul(0.62).add(vec3(0.02, 0.02, 0.016)).mul(wv.add(0.85)), nt.mul(0.86))); plaster.assign(0.4); oR.assign(0.95); type.assign(3) })
        If(P.equal(int(PAT.curtain)).or(P.equal(int(PAT.fins))).or(P.equal(int(PAT.ribbon))), () => {
          // Glass from slab to slab, or a band of it between solid spandrels.
          const rib = P.equal(int(PAT.ribbon)), s0 = select(rib, t1.x, float(0.0)), s1 = select(rib, t1.x.add(min(t0.w, H.sub(t1.x).sub(0.4))), H), pier = select(rib, select(i.add(floor(lv)).mod(3).lessThan(0.5), 0.45, 0.0), 0.0)
          const mk = clamp(min(fy.sub(s0), s1.sub(fy)).div(py).add(0.5), 0, 1).mul(clamp(U.sub(i).mul(bw).sub(pier).div(px).add(0.5), 0, 1)).mul(select(par, 0, 1)).mul(select(facing.or(rib.not()), 1, 0.0)); gm.assign(select(holes, 0, mk))
          const sub = select(P.equal(int(PAT.fins)), 2, select(rib, 2, 1)); gw.assign(bw.div(sub.toFloat())); gu.assign(U.mul(sub.toFloat())); gH.assign(s1.sub(s0)); gv.assign(fy.sub(s0)); gi.assign(floor(gu)); gk.assign(k); mir.assign(select(rib, 0.45, 0.72)); plaster.assign(select(t3.y.greaterThan(0.05), 0.2, 1))
          // Panels of the spandrel: joints, and no two quite the same shade. Dressed fronts are smooth.
          const dressed = (select as any)(facing.and(rib), 1, 0), pU = U.mul(2), pV = fy.sub(s0).div(0.6), pj = max(line(fract(pU).sub(0.5).abs().sub(0.5).mul(bw.div(2)), float(0.009), px), line(fract(pV).sub(0.5).abs().sub(0.5).mul(0.6), float(0.009), py)), pt = byte(hash(floor(pU).toInt(), floor(pV).add(k.mul(9)).toInt().add(int(60))), 1).sub(0.5)
          near.mulAssign(dressed.mul(0.85).oneMinus()); col.mulAssign(mix(1, pj.mul(0.5).oneMinus().mul(pt.mul(0.13).add(1)), dressed)); streak.assign(smoothstep(1.3, 0, s0.sub(fy)).mul(step(fy, s0)).mul(smoothstep(0.45, 0.7, n2.g)).mul(select(rib, 0.8, 0)))
          const j = max(line(fract(U).sub(0.5).abs().sub(0.5).mul(bw), float(0.01), px), line(fy.sub(s0).add(0.02), float(0.012), py)); col.mulAssign(j.mul(0.4).oneMinus()); type.assign(3) }) }
        // Punched openings.
        const winH = select(type.equal(1), min(2.15, H.sub(0.45)), select(type.equal(2), 0.55, min(t0.w, H.sub(t1.x).sub(0.35)))), winW = select(type.equal(1), min(1.8, bw.sub(0.6)), select(type.equal(2), 0.6, min(t0.z, bw.sub(0.45)))), sill = select(type.equal(1), 0.06, select(type.equal(2), min(1.75, H.sub(0.95)), t1.x))
        const has = type.notEqual(3).and(par.not()).and(winH.greaterThan(0.3)).and(winW.greaterThan(0.3)), ty = fy.sub(sill)
        const arch = select(P.equal(int(PAT.arches)), max(ty.sub(winH.mul(0.62)), 0).mul(0.75), 0), d = max(abs(fx).add(arch).sub(winW.mul(0.5)), abs(ty.sub(winH.mul(0.5))).sub(winH.mul(0.5)))
        const cov = winW.mul(winH).div(bw.mul(H)), sharp = clamp(float(0.5).sub(d.div(pm)), 0, 1)
        const mw = select(has, mix(sharp, cov, smoothstep(0.7, 1.9, pm)), 0); wm.assign(select(holes, 0, mw)); lx.assign(fx); ly.assign(ty); ww.assign(winW); wh.assign(winH); hh.assign(h.bitAnd(uint(0xfff8)).bitOr(seed.bitAnd(uint(7)))); wt.assign(type.toFloat())
        const ringed = select(k.greaterThan(0.5).and(own.equal(int(2)).or(own.equal(int(5))).or(own.equal(int(7)))).and(mended.greaterThan(0.5)).and(type.equal(0)).and(has).and(facing), smoothstep(0.12, 0.06, pm), 0), rd = max(abs(fx).sub(winW.mul(0.5)), abs(ty.sub(winH.mul(0.5))).sub(winH.mul(0.5)))
        col.assign(mix(col, (select as any)(own.equal(int(5)), cTrim, mix(cWall, vec3(0.62, 0.6, 0.55), 0.7)), line(rd.sub(0.06), float(0.06), pm).mul(ringed))); col.mulAssign(line(rd.sub(0.14), float(0.02), pm).mul(step(ty, winH.mul(0.5))).mul(ringed).mul(0.45).oneMinus())
        // Drawn balconies and sunshades for the far level: a slab edge, a rail and the shade under them.
        const far = select(holes, 0, 1), isB = select(type.equal(1).and(k.greaterThan(0.5)).and(par.not()), 1, 0), rail = clamp(min(fy, float(1.02).sub(fy)).div(pm).add(0.5), 0, 1).mul(line(fx, bw.mul(0.47), pm)); col.assign(mix(col, mix(cWall, cTrim, 0.5).mul(0.8), far.mul(isB).mul(rail).mul(smoothstep(0.065, 0.11, pm)).mul(0.75)))
        const sh = smoothstep(0.55, 0.0, sill.add(winH).sub(fy)).mul(step(0, sill.add(winH).sub(fy))).mul(select(has.and(holes.not()), 1, 0)).mul(line(fx, winW.mul(0.5).add(0.12), pm)); oA.assign(sh.mul(0.45).oneMinus())
        // Rain streaks below sills, the parapet and slab edges; red dust above the ground.
        if (thin && !(trial & 16)) If(pm.lessThan(0.09), () => {
          const seen = smoothstep(0.09, 0.05, pm), wob = n3.r.sub(0.5).mul(0.22).toVar(), run = float(0).toVar(), under = float(0).toVar(), down = top.sub(y).toVar(), fall = down.add(t2.y).toVar(), flat = has.and(type.notEqual(1))
          If(flat.and(ty.lessThan(0)), () => { under.assign(smoothstep(-1.1, 0, ty).mul(line(fx, winW.mul(0.5).add(0.1), px)).mul(smoothstep(0.42, 0.7, n2.g.add(n3.r.sub(0.5).mul(0.3)))).mul(smoothstep(0.3, 0.75, byte(h, 3)))) })
          If(type.equal(0).and(k.greaterThan(0.5)).and(par.not()), () => {
            const ran = (x0: any, y0: any, w0: any, len: any): any => smoothstep(w0, w0.mul(0.25), abs(fx.sub(x0).add(wob))).mul(smoothstep(len, 0, y0.sub(fy))).mul(step(fy, y0)), low = byte(h, 6).lessThan(0.6)
            If(byte(h, 1).lessThan(t4.a), () => { run.assign(ran(select(low, 0.2, winW.mul(0.5).add(0.72)), select(low, sill.sub(0.68), sill.add(winH.mul(0.3))), float(0.14), float(1.9)).mul(0.9)) })
            If(ty.lessThan(0), () => { If(byte(hashOf(h.bitAnd(uint(0xffff)), int(3), int(733)), 0).greaterThan(0.96), () => { run.assign(max(run, ran(float(0), sill.sub(0.12), float(0.3), float(1.5)).mul(0.9))) }) })
          })
          If(down.lessThan(8.5).and(down.greaterThan(0)), () => { const sp: any = hash(i.toInt(), int(301)).toVar(); If(byte(sp, 0).lessThan(0.2), () => { run.assign(max(run, smoothstep(0.26, 0.04, abs(fx.sub(byte(sp, 2).sub(0.5).mul(bw).mul(0.6)).add(wob))).mul(smoothstep(byte(sp, 3).mul(6).add(2.5), 0, down)).mul(0.85))) }) })
          If(fall.lessThan(2.6), () => { run.addAssign(smoothstep(2.6, 0, fall).mul(smoothstep(0.45, 0.7, n2.g)).mul(smoothstep(0.75, 0.1, fall))) })
          streak.assign(clamp(max(streak, run.add(under)).add(select(par, 0.35, 0).mul(n1.a)), 0, 1).mul(seen))
          // Dust and shade gather below the ledge of each slab.
          const below = H.sub(0.16).sub(fy).toVar(); If(below.lessThan(0.42).and(below.greaterThan(0)).and(ledge).and(facing).and(mended.greaterThan(0.5)).and(k.lessThan(lv.sub(1.5))), () => { const lowL = smoothstep(0.42, 0.02, below); col.mulAssign(lowL.mul(seen).mul(n3.r.mul(0.5).add(0.12)).oneMinus()); oA.mulAssign(lowL.mul(0.35).oneMinus()) }) })
        if (!thin && !(trial & 16)) If(pm.lessThan(0.15), () => { const seen = smoothstep(0.15, 0.1, pm)
        const under: any = (select as any)(has.and(type.notEqual(1)), smoothstep(1.1, 0, sill.sub(fy)).mul(step(fy, sill)).mul(line(fx, winW.mul(0.5).add(0.1), px)), 0), drip = smoothstep(2.6, 0, top.add(t2.y).sub(y))
        // Every stain has a cause: a sill, an air conditioner, a cooler, a spout of the roof, the coping. Nothing in between.
        const wob = n3.r.sub(0.5).mul(0.22), ran = (x0: any, y0: any, w0: any, len: any): any => smoothstep(w0, w0.mul(0.25), abs(fx.sub(x0).add(wob))).mul(smoothstep(len, 0, y0.sub(fy))).mul(step(fy, y0)), plainB = type.equal(0).and(k.greaterThan(0.5)).and(par.not())
        const acOn = plainB.and(byte(h, 1).lessThan(t4.a)), acLow = byte(h, 6).lessThan(0.6), ce: any = hashOf(h.bitAnd(uint(0xffff)), int(3), int(733)), coolOn = plainB.and(byte(ce, 0).greaterThan(0.96)), wet = max(select(acOn, ran(select(acLow, 0.2, winW.mul(0.5).add(0.72)), select(acLow, sill.sub(0.68), sill.add(winH.mul(0.3))), float(0.14), float(1.9)), 0), select(coolOn, ran(float(0), sill.sub(0.12), float(0.3), float(1.5)), 0))
        const sp: any = hash(i.toInt(), int(301)).toVar(), spout = smoothstep(0.26, 0.04, abs(fx.sub(byte(sp, 2).sub(0.5).mul(bw).mul(0.6)).add(wob))).mul(smoothstep(byte(sp, 3).mul(6).add(2.5), 0, top.sub(y))).mul(step(y, top)).mul(step(byte(sp, 0), 0.2)), run = max(wet.mul(0.9), spout.mul(0.85))
        streak.assign(clamp(max(streak, drip.mul(smoothstep(0.45, 0.7, n2.g)).mul(smoothstep(0.75, 0.1, top.add(t2.y).sub(y))).add(run).add(under.mul(smoothstep(0.42, 0.7, n2.g.add(n3.r.sub(0.5).mul(0.3)))).mul(smoothstep(0.3, 0.75, byte(h, 3))))).add(select(par, 0.35, 0).mul(n1.a)), 0, 1).mul(seen))
        // Dust and shade gather below the ledge of each slab.
        const lowL = smoothstep(0.42, 0.02, H.sub(0.16).sub(fy)).mul(step(fy, H.sub(0.16))).mul(select(ledge.and(facing).and(mended.greaterThan(0.5)).and(k.lessThan(lv.sub(1.5))), 1, 0)); col.mulAssign(lowL.mul(seen).mul(n3.r.mul(0.5).add(0.12)).oneMinus()); oA.mulAssign(lowL.mul(0.35).oneMinus()) })
        // The base: stone, cement or a dark coat, up to the ground floor, with a lip over it.
        yg.assign(0.3); If(base0, () => { col.assign((select as any)(stone, mix(vec3(0.25, 0.22, 0.187), tc.rgb, texOn), (select as any)(own.lessThan(int(5)), vec3(0.24, 0.228, 0.205), (select as any)(own.equal(int(5)), vec3(0.12, 0.045, 0.036), mix(cTrim.mul(0.7), vec3(0.24, 0.228, 0.205), 0.45))))); rel.assign(select(stone, 1, rel)); streak.assign(0); mended.assign(0) })
        oA.mulAssign(mix(1, 0.6, line(y.sub(yB).add(0.05), float(0.05), pm).mul(select(isSheet, 0, 1))))
      }); if (!(trial & 512)) walls.ElseIf(M.equal(int(MODE.PANE)), () => {
        ww.assign(b.y.div(32)); wh.assign(b.z.div(32)); lx.assign(uvr.x.sub(0.5).mul(ww)); ly.assign(uvr.y.mul(wh)); hh.assign(seed); wt.assign(b.w); wm.assign(1); pm.assign(max(fwidth(uvr.x).mul(ww), fwidth(uvr.y).mul(wh)))
      }).ElseIf(M.equal(int(MODE.LOBBY)), () => {
        const s1 = gh.sub(0.55); gm.assign(clamp(s1.sub(y).div(py).add(0.5), 0, 1).mul(step(0.1, y))); gw.assign(bw); gu.assign(U); gH.assign(s1); gv.assign(y); gi.assign(floor(U)); gk.assign(0); mir.assign(0.3); col.assign(cTrim); plaster.assign(0.3)
      }).ElseIf(M.equal(int(MODE.SHOPS)), () => {
        // One shop a bay: pier, signboard, and a shutter, a half-open shutter or a lit room below it.
        const i = floor(U).toVar(), fx = U.sub(i).sub(0.5).mul(bw).toVar(), h = hash(i.toInt(), int(200)).toVar(), top = gh.sub(1.25), inW = clamp(bw.mul(0.5).sub(0.14).sub(abs(fx)).div(px).add(0.5), 0, 1), op = inW.mul(clamp(top.sub(y).div(py).add(0.5), 0, 1)), bd = inW.mul(clamp(y.sub(top.add(0.05)).div(py).add(0.5), 0, 1)).mul(clamp(gh.sub(0.12).sub(y).div(py).add(0.5), 0, 1))
        const st = lv.toInt().bitAnd(3), ci = lv.toInt().shiftRight(2).bitAnd(15), sort = lv.toInt().shiftRight(6), shut = select(st.equal(int(0)), 0.0, select(st.equal(int(1)), top.mul(0.55), top)), slat = sin(y.mul(6.2832).div(0.09)).mul(smoothstep(0.06, 0.02, pm)), q = byte(h, 2), sc = select(q.lessThan(0.4), vec3(0.3, 0.31, 0.32), select(q.lessThan(0.65), vec3(0.06, 0.13, 0.27), select(q.lessThan(0.85), vec3(0.23, 0.24, 0.2), vec3(0.09, 0.2, 0.15))))
        const depth = min(bw.mul(0.5).add(fx.mul(sign(vt.x).negate())).div(max(abs(vt.x), 1e-3)), float(3.4).div(vt.z)), hz = clamp(depth.mul(vt.z).div(3.4), 0, 1), hy = y.add(depth.mul(vt.y)), hx = fx.add(depth.mul(vt.x)), shelf = step(0.12, fract(hy.div(0.42))), it: any = texture(noise, vec2(hx.add(hz.mul(3)), floor(hy.div(0.42)).mul(0.37)).div(6)).level(float(0))
        const goods = mix(vec3(0.07, 0.065, 0.06), mix(vec3(0.34, 0.12, 0.08), mix(vec3(0.4, 0.33, 0.16), vec3(0.13, 0.2, 0.3), step(0.5, it.g)), step(0.45, it.b)).mul(it.r.mul(0.9).add(0.25)), shelf.mul(step(0.35, hy)).mul(step(hy, 2.3))), plain = mix(mix(vec3(0.42, 0.41, 0.38), (select as any)(sort.equal(int(1)), vec3(0.23, 0.06, 0.04), vec3(0.3, 0.33, 0.35)), step(abs(hy.sub(2.1)), 0.25)), vec3(0.13, 0.085, 0.05), step(hy, 0.95)), room = mix(vec3(0.42, 0.41, 0.38), (select as any)(sort.equal(int(0)), goods, plain), 0.75).mul(mix(0.55, 0.3, hz)), open = clamp(shut.sub(y).div(py).add(0.5), 0, 1)
        const row = int(STYLE_IDS.length), bg = (textureLoad(tab, ivec2(ci, row)) as any).rgb, fc = (textureLoad(tab, ivec2(ci.add(int(16)), row)) as any).rgb, txt = step(0.5, n3.b.add(n1.b).mul(0.5)).mul(line(y.sub(top.add(0.6)), float(0.2), py)).mul(line(fx, bw.mul(0.32), px)).mul(0.75)
        col.assign(mix(col, mix(sc.mul(slat.mul(0.16).add(0.92)), room.mul(0.22), open), op)); oE.assign(room.mul(vec3(1, 0.97, 0.9)).mul(open).mul(op).mul(mix(0.35, 1.5, night)).mul(mix(1, lit.z, night))); col.assign(mix(col, mix(bg, fc, txt), bd)); oE.addAssign(mix(bg, fc, txt).mul(bd).mul(night).mul(lit.z).mul(1.3)); oR.assign(mix(oR, 0.45, max(op, bd)))
        oA.assign(mix(1, 0.7, op.mul(smoothstep(0.9, 0, top.sub(y))))); plaster.assign(max(op, bd).oneMinus()); yg.assign(0.3)
        const low = step(y, 0); col.assign(mix(col, vec3(0.26, 0.245, 0.22), low)); oE.mulAssign(low.oneMinus()); plaster.assign(max(plaster, low))
      }).ElseIf(M.equal(int(MODE.STILT)), () => {
        // Open parking: square columns, a beam, and the dim far side of the floor.
        const i = floor(U), fx = U.sub(i).mul(bw), c = max(max(line(fx, float(0.24), px), line(fx.sub(bw), float(0.24), px)), clamp(y.sub(gh.sub(0.42)).div(py).add(0.5), 0, 1)), q = y.add(vt.y.div(vt.z).mul(6)), r = byte(hash(i.toInt(), int(201)), 1), car = step(q, 1.35).mul(step(0.45, r)).mul(step(0.2, y))
        col.assign(mix(mix(vec3(0.075, 0.07, 0.062), mix(vec3(0.16), cAcc, 0.3).mul(0.35), car).mul(smoothstep(-0.5, 2.6, y).mul(0.6).add(0.7)), col, c)); oA.assign(mix(0.45, 1, c)); plaster.assign(c); oE.assign(vec3(1, 0.93, 0.8).mul(0.035).mul(night).mul(c.oneMinus()).mul(smoothstep(0, 2.5, q)))
      }).ElseIf(M.equal(int(MODE.PLINTH)), () => {
        // Below the ground floor where the land falls away. b.x: drop in decimetres. Same bays as plinthBay in plan.ts.
        const drop = b.x.div(10), i = floor(U), fx = U.sub(i).sub(0.5).mul(bw), h = hash(i.toInt(), int(202)).toVar(), ht = min(float(2.1), drop.sub(0.95)), on = drop.greaterThan(1.75).and(byte(h, 0).lessThanEqual(0.62)).and(kind.lessThan(int(2))), shutB = byte(h, 1).lessThan(0.3)
        const op: any = (select as any)(on, clamp(bw.mul(0.5).sub(0.35).sub(abs(fx)).div(px).add(0.5), 0, 1).mul(line(y.add(0.5).add(ht.mul(0.5)), ht.mul(0.5), py)), 0), q = y.add(vt.y.div(vt.z).mul(5)), bars = line(fract(y.add(0.605).div(0.16)).sub(0.5).mul(0.16), float(0.015), py), car = step(q, drop.negate().add(1.4)).mul(step(0.4, byte(h, 2)))
        const base: any = (select as any)(stone, mix(vec3(0.25, 0.22, 0.187), tc.rgb, texOn), mix(cWall, vec3(0.27, 0.26, 0.235), 0.55)), cop = clamp(y.add(0.15).div(py).add(0.5), 0, 1), hole = mix(vec3(0.03, 0.028, 0.025), vec3(0.1, 0.105, 0.11), car.mul(0.6)).mul(smoothstep(drop.negate(), drop.negate().add(2.6), q).mul(0.6).add(0.6))
        const shutC = vec3(0.24, 0.25, 0.255).mul(sin(y.mul(6.2832).div(0.09)).mul(smoothstep(0.06, 0.02, pm)).mul(0.14).add(0.9)); col.assign(mix(mix(base, cTrim, cop), select(shutB, shutC, mix(hole, vec3(0.06, 0.062, 0.065), bars)), op)); rel.assign(select(stone, 1, rel)); yg.assign(drop); plaster.assign(op.oneMinus()); streak.assign(smoothstep(0.35, 0.72, n2.g).mul(smoothstep(-2.8, -0.1, y)).mul(0.9)); oR.assign(0.92); oM.assign(0); oA.assign(mix(1, 0.6, op)); oE.assign(vec3(1, 0.93, 0.8).mul(0.03).mul(night).mul(select(shutB, 0, op)))
      }).ElseIf(M.equal(int(MODE.ROOF)), () => {
        // b.x: 0 bare cement, 1 white lime or cool-roof paint, 2 clay tile, 3 sheet, 4 dark membrane. uv are metres.
        const r = b.x.add(0.5).toInt(), n = n1.r.mul(0.6).add(n1.a.mul(0.4)), g = vec3(0.30, 0.285, 0.26), base = select(r.equal(int(1)), vec3(0.58, 0.57, 0.53), select(r.equal(int(2)), vec3(0.36, 0.13, 0.065), select(r.equal(int(3)), cWall, select(r.equal(int(4)), vec3(0.16, 0.16, 0.155), g))))
        col.assign(base.mul(mix(0.62, 1.22, n))); col.assign(mix(col, vec3(0.09, 0.085, 0.07), smoothstep(0.55, 0.85, n1.a).mul(0.5).mul(select(r.greaterThanEqual(int(2)), 0.3, 1))))
        If(r.equal(int(2)).or(r.equal(int(3))), () => { const p = select(r.equal(int(2)), 0.24, 0.076), f = smoothstep(0.2, 0.07, px), s = sin(us.mul(6.2832).div(p)); oT.x.assign(s.mul(0.5).mul(f)); col.mulAssign(mix(1, s.mul(0.16).add(0.92), f)); const e = fract(y.div(0.33)); col.mulAssign(select(r.equal(int(2)), mix(1, e.mul(0.35).add(0.75), smoothstep(0.2, 0.07, py)), 1)) })
        oR.assign(0.92); oM.assign(0)
      }).ElseIf(M.equal(int(MODE.SIGN)), () => {
        // Flex board or painted board: A = ground colour and glow, B = lettering colour and second colour (as grey level of the mix).
        const bg = A8.rgb.mul(A8.rgb), fg = B8.rgb.mul(B8.rgb), s2 = mix(bg, fg, 0.5).mul(0.6).add(B8.a.mul(0.64)), plain = B8.a.greaterThan(0.82); col.assign(mix(mix(bg, s2, select(plain, 0, sg.g)), fg, select(plain, select(B8.a.greaterThan(0.96), sg.g, sg.r), sg.r))); oE.assign(col.mul(A8.a).mul(night).mul(lit.z).mul(2.2)); oR.assign(0.42); oM.assign(0); col.mulAssign(n1.r.mul(0.24).add(0.86))
      }).ElseIf(M.equal(int(MODE.SHEET)), () => {
        col.assign(A8.rgb.mul(A8.rgb)); col.assign(mix(col, vec3(0.2, 0.085, 0.035), smoothstep(0.55, 0.85, n1.a.mul(0.6).add(n2.g.mul(0.45))).mul(0.7))); oR.assign(0.5); oM.assign(0.4)
      }).ElseIf(M.equal(int(MODE.SHUTTER)), () => { col.assign(A8.rgb.mul(A8.rgb).mul(n1.r.mul(0.5).add(0.72))); oR.assign(0.5); oM.assign(0.3)
      }).ElseIf(M.equal(int(MODE.CLOTH)), () => { col.assign(A8.rgb.mul(A8.rgb).mul(sin(uvr.x.mul(256 * 21)).mul(0.1).add(0.95))); oR.assign(0.95); oM.assign(0)
      }).Else(() => { col.assign(A8.rgb.mul(A8.rgb)); oR.assign(B8.x); oM.assign(B8.y); oE.assign(col.mul(B8.z).mul(night).mul(6)); streak.assign(smoothstep(0.55, 0.85, n2.g).mul(B8.w).mul(0.7)); plaster.assign(B8.w); dirt.assign(0.8) })
      col.mulAssign(mix(1, rel, near.mul(0.9).add(texOn.mul(0.1).mul(select(textured, 1, 0))))); oT.xy.addAssign(tn.xy.mul(2).sub(1).mul(near)); oR.mulAssign(mix(1, tn.z.mul(1.18), near))
      // Plaster and paint: patchy fading, grain, streaks, dust near the ground, damp at the foot.
      const fade1 = n1.r.sub(0.5).mul(0.26).add(n3.b.sub(0.5).mul(0.08)).add(1), yd = y.add(yg).toVar(), soil = clamp(dirt, 0.55, 1), dust = smoothstep(1.15, 0.05, yd.add(n1.r.sub(0.5).mul(2.4)).add(n3.r.sub(0.5).mul(0.9))).mul(soil), damp = smoothstep(0.4, 0.05, yd.add(n3.r.sub(0.5).mul(0.8)).add(n1.a.sub(0.6).mul(0.35))).mul(soil)
      // Repairs: blots of cement or of a fresher coat, more of them on old houses.
      if (!(trial & 2048)) { const blot = smoothstep(0.885, 0.9, n1.a.add(n3.r.sub(0.47).mul(0.26))).mul(mended).mul(age.mul(0.4).add(0.2)); col.assign(mix(col, (select as any)(own.lessThan(int(3)), mix(col, vec3(0.3, 0.285, 0.255), 0.8), min(col.mul(1.2), vec3(0.8))), blot)); col.mulAssign(mix(1, smoothstep(0.34, 0.58, n1.r).mul(0.16).add(0.88), mended))
      const pcol = mix(mix(col.mul(fade1), vec3(0.055, 0.052, 0.045), streak.mul(clamp(dirt.mul(1.15), 0.45, 0.95)).mul(0.8)), vec3(0.235, 0.145, 0.085), dust.mul(0.62)).mul(damp.mul(0.5).oneMinus()); col.assign(mix(col, pcol, plaster)); col.mulAssign(u.wet.mul(0.22).mul(plaster).oneMinus()) }
      If(wallMode.or(M.equal(int(MODE.PLINTH))).or(M.equal(int(MODE.SHOPS))).or(M.equal(int(MODE.LOBBY))), () => { oA.mulAssign(mix(mix(0.6, 1, aoOn as any), 1, smoothstep(-0.3, 1.8, y.add(yg)))) })

      // Windows with frames, bars, curtains and rooms.
      const plainFrom = thin ? 0.17 : 0.26
      if (!(trial & 8)) If(wm.greaterThan(0.004).and(pm.lessThan(plainFrom)), () => {
        const h1 = byte(hh, 0), h2 = byte(hh, 2), dp = float(RECESS), qx = lx.add(vt.x.div(vt.z).mul(dp)), qy = ly.add(vt.y.div(vt.z).mul(dp)), pane = M.equal(int(MODE.PANE)), X = select(pane, lx, qx).toVar(), Y = select(pane, ly, qy).toVar()
        const rv = select(pane, 0, max(step(ww.mul(0.5), abs(X)), max(step(Y, 0), step(wh, Y)))).toVar(), e = min(ww.mul(0.5).sub(abs(X)), min(Y, wh.sub(Y))), seedy = seed.bitAnd(uint(7)).toFloat(), three = step(1.75, ww), mid = select(three.greaterThan(0.5), abs(abs(X).sub(ww.div(6))), abs(X))
        const fr = max(line(e, float(0.036), pm), line(mid, float(0.021), pm)).mul(select(wt.equal(2), 0.6, 1)), fc = select(seedy.lessThan(3), vec3(0.62, 0.61, 0.58), select(seedy.lessThan(5), vec3(0.115, 0.052, 0.024), select(seedy.lessThan(6.5), vec3(0.11, 0.115, 0.12), vec3(0.3, 0.32, 0.33))))
        // Sun in the opening: the head and one side of the recess throw their shadow on the glass. The mesh cannot do it, its caster stands 30 cm back.
        const Ld: any = u.lightDir, ln = dot(Ld, N), sunny = smoothstep(0.02, 0.12, ln).mul(smoothstep(0.35, 0.15, pm)), cx = X.add(dot(Ld, Tn).div(max(ln, 0.06)).mul(dp)), cy = Y.add(Ld.y.div(max(ln, 0.06)).mul(dp)), shade = max(clamp(cy.sub(wh).div(pm).add(0.5), 0, 1), clamp(abs(cx).sub(ww.mul(0.5)).div(pm).add(0.5), 0, 1)).mul(sunny).mul(0.62).oneMinus()
        // Not every window is glass: a few are boarded up, papered over or covered with film.
        const odd = hh.shiftRight(uint(3)).bitAnd(uint(63)).toInt(), plainW = wt.lessThan(0.5), shutW = plainW.and(odd.lessThan(int(2))), filmW = plainW.and(odd.greaterThanEqual(int(2))).and(odd.lessThan(int(6))), oddC: any = (select as any)(shutW, vec3(0.2, 0.13, 0.08).mul(n3.r.mul(0.6).add(0.6)), (select as any)(odd.lessThan(int(4)), vec3(0.33, 0.35, 0.36), vec3(0.36, 0.31, 0.22).mul(n3.b.mul(0.4).add(0.7)))), oddM: any = (select as any)(shutW.or(filmW), 1, 0)
        // The room: a lit or dark box with a back wall, behind curtains in four windows of ten.
        const cw: any = (select as any)(h1.lessThan(0.6), (select as any)(h2.lessThan(0.42), ww, ww.mul(h2.mul(0.35).add(0.1))), 0), cur = step(ww.mul(0.5).sub(cw), abs(X)).mul(step(wt, 1.5)), ch = byte(hh, 1), cc = select(ch.lessThan(0.4), vec3(0.62, 0.57, 0.47), select(ch.lessThan(0.54), vec3(0.34, 0.085, 0.07), select(ch.lessThan(0.68), vec3(0.17, 0.27, 0.38), select(ch.lessThan(0.84), vec3(0.48, 0.32, 0.11), vec3(0.24, 0.33, 0.19)))))
        const fold = sin(X.mul(46).add(h2.mul(6))).mul(0.18).mul(smoothstep(0.05, 0.02, pm)).add(0.82), on = step(byte(hh, 1).mul(0.61).add(h2.mul(0.39)), litShare), rz = clamp(Y.div(wh).add(vt.y.div(vt.z).mul(0.6)), 0, 1), room = mix(vec3(0.05, 0.047, 0.043), vec3(0.085, 0.08, 0.072), rz)
        const lamp = mix(t4.rgb, vec3(0.86, 0.95, 1), step(0.6, byte(hh, 1))).mul(rz.mul(0.7).add(0.3)), day = night.oneMinus(), gone = step(abs(X.sub(ww.mul(select(h2.lessThan(0.5), 0.25, -0.25)))), ww.mul(0.25)).mul(step(fract(h1.mul(7.3)), 0.3)).mul(select(plainW, 1, 0)), g = mix(mix(room, cc.mul(fold).mul(0.8), cur), oddC, oddM)
        const pane2 = fract(h1.mul(5.7).add(step(0, X).mul(0.43))), gl = mix(cGlass, vec3(0.2, 0.225, 0.23), pane2).mul(pane2.mul(0.9).add(0.5)), wc = mix(mix(mix(gl, room, 0.45).mul(0.6), mix(g, vec3(0.13, 0.135, 0.13), gone.mul(0.45)), mix(0.7, 0.97, max(gone, oddM))), fc, fr).mul(shade), wood = wt.equal(1), dr = step(0, X).mul(step(h1, 0.6)).mul(select(wood, 1, 0)), door = mix(wc, fc.mul(0.9), dr)
        col.assign(mix(col, mix(door, cWall.mul((select as any)(Y.lessThan(0), 0.95, (select as any)(Y.greaterThan(wh), 0.34, 0.58))), rv), wm)); oR.assign(mix(oR, mix(mix(t3.z, 0.5, max(fr, dr)), 0.9, max(rv, cur.mul(0.0))), wm)); oM.assign(mix(oM, 0, wm)); oA.assign(mix(oA, 0.62, wm.mul(fr.oneMinus()))); void day
        // Shop glass: what stands three metres back, by trade (3 shelves, 4 clothes, 5 food, 6 counters, 7 racks, 8 desk), under tube lights that burn all day.
        if (!(trial & 64)) If(wt.greaterThan(2.5), () => {
          const is = (n: number): any => wt.sub(n).abs().lessThan(0.5), pick = (a: number, c: number, b2: number, r: number, o: number): any => (select as any)(is(3), a, (select as any)(is(4), c, (select as any)(is(6), b2, (select as any)(is(7), r, o))))
          const sx = lx.add(vt.x.div(vt.z).mul(3)), sy = ly.add(vt.y.div(vt.z).mul(3)), rowH = pick(0.42, 1.1, 0.5, 0.62, 1), wide = pick(0.17, 0.075, 0.4, 0.33, 1), row = floor(sy.div(rowH)), cell = floor(sx.div(wide)), stocked = wt.lessThan(4.5).or(is(6)).or(is(7))
          const it: any = texture(noise, vec2(cell.mul(0.173).add(seedy.mul(0.31)), row.mul(0.37).add(cell.mul(0.029)))).level(float(0)), up = fract(sy.div(rowH)), gap = abs(fract(sx.div(wide)).sub(0.5)).mul(2), far = smoothstep(0.03, 0.1, pm)
          const thing = step(up, it.r.mul(0.55).add(0.4)).mul(step(gap, 0.9)).mul(step(0.07, up)).mul(step(0.3, sy)).mul(step(sy, 2.25)), hue = mix(mix(vec3(0.34, 0.12, 0.08), vec3(0.4, 0.33, 0.16), step(0.45, it.b)), mix(vec3(0.13, 0.2, 0.3), vec3(0.42, 0.4, 0.36), step(0.5, it.r)), step(0.5, it.g))
          const wallC = mix(vec3(0.34, 0.33, 0.3), vec3(0.3, 0.33, 0.33), step(3.5, seedy)), shelves = mix(mix(wallC.mul(0.8), hue, thing), mix(wallC, vec3(0.25, 0.22, 0.18), 0.55), far)
          const post = step(0.55, (texture(noise, vec2(floor(sx.div(1.3)).mul(0.21).add(seedy.mul(0.17)), 0.4)).level(float(0)) as any).g).mul(step(abs(fract(sx.div(1.3)).sub(0.5)), 0.3)).mul(step(abs(sy.sub(1.75)), 0.36)), menu = step(abs(sy.sub(2.2)), 0.27).mul(step(0.12, abs(fract(sx.div(1.6)).sub(0.5)).oneMinus().sub(0.45)))
          const room2 = mix(mix((select as any)(is(5), mix(wallC, vec3(0.42, 0.4, 0.36), step(sy, 1.3)), wallC), (select as any)(is(5), vec3(0.23, 0.06, 0.04), vec3(0.16, 0.24, 0.32)), (select as any)(is(5), menu, post)), vec3(0.13, 0.085, 0.05), step(sy, 0.95).mul(step(0.12, sy)).mul(step(abs(fract(sx.div(2.7)).sub(0.5)), 0.33)))
          const ins = step(0.05, sy).mul(step(sy, 2.7)), goods = (select as any)(stocked, shelves, room2).mul(mix(0.35, 1, ins)), fz = pow5(vt.z.div(max(vt.length(), 1e-3)).clamp(0, 1).oneMinus()), sky = mix(vec3(0.2, 0.23, 0.26), vec3(0.5, 0.56, 0.62), smoothstep(-0.1, 0.5, V.y)).mul(night.oneMinus()).mul(fz.mul(0.75).add(0.07))
          // Half a metre behind the glass, in the daylight: figures in clothes shops, stacked goods, posters on the panes of all others.
          const dx = lx.add(vt.x.div(vt.z).mul(0.45)), dy = ly.add(vt.y.div(vt.z).mul(0.45)), cwd = pick(0.46, 1.05, 0.95, 0.6, 1.35), ci = floor(dx.div(cwd)), cx = dx.sub(ci.add(0.5).mul(cwd)), dh: any = hashOf(hh, ci.toInt(), int(611)).toVar(), ax = abs(cx), r6 = byte(dh, 6)
          const body = max(step(ax, abs(dy.sub(1.12)).mul(0.24).add(0.12)).mul(step(0.5, dy)).mul(step(dy, ax.mul(-0.3).add(1.47))), max(step((vec2 as any)(cx, dy.sub(1.62)).length(), 0.1), step(abs(ax.sub(0.07)), 0.035).mul(step(dy, 0.5)))).mul(step(0.12, dy)).mul(step(r6, 0.8)), pile = step(ax, cwd.mul(0.46)).mul(step(dy, r6.mul(0.75).add(0.15))), bi = floor(lx.div(1.35)), bx = abs(lx.sub(bi.add(0.5).mul(1.35))), bh: any = hashOf(hh, bi.toInt(), int(613)).toVar(), by = ly.sub(byte(bh, 4).mul(0.35).add(1.25)), bill = step(bx, byte(bh, 2).mul(0.12).add(0.17)).mul(step(abs(by.sub(0.27)), 0.27)).mul(step(byte(bh, 6), 0.45))
          const show = (select as any)(is(4), body, (select as any)(stocked, pile, bill)).mul(far.oneMinus()), dc: any = vec3(byte(dh, 0), byte(dh, 2), byte(dh, 4)).pow(1.6).mul(0.5).add(0.05), carton: any = mix(vec3(0.36, 0.28, 0.18), dc, 0.3).mul(step(0.05, fract(dy.div(0.27))).mul(0.5).add(0.5)).mul(step(0.012, abs(fract(cx.div(0.42)).sub(0.5))).mul(0.4).add(0.6)), sheet: any = mix(vec3(byte(bh, 0), byte(bh, 1), byte(bh, 3)).mul(0.5).add(0.06), vec3(0.62, 0.6, 0.55), step(by, 0.33).mul(line(fract(by.div(0.075)).sub(0.5).mul(0.075), float(0.012), pm).mul(step(bx, 0.15)).mul(0.75).oneMinus())), dcol: any = (select as any)(stocked, (select as any)(is(4), mix(dc, vec3(0.42, 0.33, 0.25), max(step(1.47, dy), step(dy, 0.5))), carton).mul(smoothstep(0.0, 0.9, dy).mul(0.45).add(0.55)), sheet)
          col.assign(mix(vec3(0.02), fc, fr)); oE.addAssign(mix(goods.mul(mix(0.17, 0.55, night)), dcol.mul(mix(0.4, 0.5, night)), show).mul(mix(1, lit.z, night)).add(sky).mul(fr.oneMinus())) })
        oE.addAssign((select(wt.greaterThan(2.5), float(0), float(1)) as any).mul(mix(vec3(0.5).mul(lamp), cc.mul(lamp).mul(fold).mul(1.5).add(lamp.mul(0.06)), cur).mul(on).mul(oddM.mul(0.92).oneMinus()).mul(night).mul(max(fr, max(rv, dr)).oneMinus()).mul(wm).mul(1.15))); oT.xy.mulAssign(wm.oneMinus())
      })
      // From afar a window is a dark or a pale spot, lit or not.
      If(wm.greaterThan(0.004).and(pm.greaterThanEqual(plainFrom)), () => {
        const h1 = byte(hh, 0), on = step(byte(hh, 1).mul(0.61).add(byte(hh, 2).mul(0.39)), litShare); col.assign(mix(col, mix(cGlass.mul(0.3).add(0.02), vec3(0.27, 0.225, 0.17), step(h1, 0.34).mul(0.75)), wm)); oR.assign(mix(oR, 0.4, wm)); oM.assign(mix(oM, 0, wm))
        oE.addAssign(mix(t4.rgb, vec3(0.86, 0.95, 1), step(0.6, byte(hh, 1))).mul(on).mul(night).mul(wm).mul(0.36)); oT.xy.mulAssign(wm.oneMinus())
      })
      // Curtain-wall glass with rooms, ceiling lights, mullions, spandrels and panes that are never quite flat.
      if (!(trial & 32)) If(gm.greaterThan(0.004), () => {
        const f = gu.sub(gi).sub(0.5).mul(gw).toVar(), ph = hash(gi.toInt(), gk.toInt().add(int(40))).toVar(), sp = select(M.equal(int(MODE.LOBBY)), 0, select(mir.lessThan(0.5), 0, 0.85)), ml = max(line(abs(f).sub(gw.mul(0.5)), float(0.032), px), max(line(gv.sub(sp), float(0.03), py), max(line(gv, float(0.035), py), line(gv.sub(gH), float(0.035), py)))), sd = clamp(sp.sub(gv).div(py).add(0.5), 0, 1)
        const rW = gw.mul(select(M.equal(int(MODE.LOBBY)), 4, 3)), ri = floor(gi.div(select(M.equal(int(MODE.LOBBY)), 4, 3))), rx = gu.mul(gw).sub(ri.mul(rW)), D = float(7), tx = select(vt.x.greaterThan(0), rW.sub(rx), rx).div(max(abs(vt.x), 1e-3)), ty = select(vt.y.greaterThan(0), gH.sub(gv), gv).div(max(abs(vt.y), 1e-3)), tz = D.div(vt.z), t = min(tx, min(ty, tz)), hp = vec3(rx, gv, 0).add(vt.mul(t)).toVar(), ce = step(ty, min(tx, tz)).mul(step(0, vt.y)), fl = step(ty, min(tx, tz)).mul(step(vt.y, 0)), bk = step(tz, min(tx, ty))
        const rh = hash(ri.toInt(), gk.toInt().add(int(90))), fz = hash(floor(ri.div(4)).toInt(), gk.toInt().add(int(150))), on = step(byte(fz, 0).mul(0.75).add(byte(rh, 0).mul(0.25)), litShare).toVar(), lp = smoothstep(0.13, 0.09, abs(fract(hp.x.div(1.5)).sub(0.5)).mul(1.5).sub(0.08)).mul(smoothstep(0.42, 0.36, abs(fract(hp.z.div(2.4)).sub(0.5)))), wl = mix(vec3(0.42, 0.4, 0.36), vec3(0.24, 0.29, 0.33), byte(rh, 2))
        const sf = mix(mix(wl, vec3(0.55), ce), vec3(0.13, 0.125, 0.12), fl).mul(step(hp.y, 1.1).mul(bk).mul(0.55).oneMinus()), fall = hp.z.div(D).oneMinus().mul(0.75).add(0.25), blind = step(byte(ph, 0), 0.22).mul(step(gH.mul(byte(ph, 1).mul(0.5).add(0.4)), gv)), dayL = night.oneMinus()
        const ins = sf.mul(fall).mul(dayL.mul(0.10).add(0.002)).add(sf.mul(on).mul(mix(0.10, 0.75, night)).mul(mix(t4.rgb, vec3(1), 0.35))).add(vec3(1, 0.97, 0.92).mul(lp).mul(ce).mul(on).mul(mix(0.6, 2.6, night))), see = mix(ins, vec3(0.45, 0.44, 0.41).mul(dayL.mul(0.16).add(on.mul(night).mul(0.4))), blind)
        const far = smoothstep(0.35, 1.3, pm), flat = sf.mul(0).add(mix(vec3(0.035, 0.036, 0.036).mul(dayL), t4.rgb.mul(0.5).mul(on), night)), rm = mix(see, flat, far)
        const fres = pow5(dot(V, N).abs().oneMinus()), tilt = vec2(byte(ph, 1).sub(0.5), byte(ph, 2).sub(0.5)).mul(0.022).add(vec2(n1.r.sub(0.5), n1.a.sub(0.5)).mul(0.02)), Nt = normalize(N.add(Tn.mul(tilt.x)).add(vec3(0, 1, 0).mul(tilt.y))), R: any = reflect(V, Nt)
        // Streets are full of buildings: a reflected skyline takes the place of the bare horizon.
        const az = R.xz.div(max(R.xz.length(), 1e-3)), sk = texture(noise, vec2(az.x.add(az.y.mul(1.7)).mul(0.33).add(positionWorld.x.add(positionWorld.z).mul(0.0007)), 0.31)).level(float(0)).b.mul(0.26).add(0.03).sub(positionWorld.y.sub(cameraPosition.y).clamp(0, 60).mul(0.0022)), city = smoothstep(sk.add(0.02), sk.sub(0.02), R.y).mul(smoothstep(60, 5, positionWorld.y.sub(cameraPosition.y)).mul(0.6).add(0.3))
        const tint = cGlass, mc = mix(vec3(0.42, 0.43, 0.44), cTrim, 0.5), body = mix(mix(tint, vec3(0.29, 0.33, 0.37), 0.36).mul(mix(1.2, 0.78, sd)), vec3(1), fres.mul(0.6)), met = mix(mir, 0.95, fres).mul(sd.mul(0.25).oneMinus())
        col.assign(mix(col, mix(body, mc, ml), gm)); oM.assign(mix(oM, mix(met, 0.6, ml), gm)); oR.assign(mix(oR, mix(t3.z, 0.35, ml), gm)); oA.assign(mix(oA, mix(city.mul(0.62).oneMinus(), 1, ml), gm)); oT.assign(mix(oT, vec3(tilt, 0), gm.mul(ml.oneMinus()).mul(smoothstep(1.2, 0.1, pm).mul(0.8).add(0.2))))
        oE.addAssign(rm.mul(mix(vec3(1), tint.mul(2.2), 0.55)).mul(fres.oneMinus()).mul(mir.mul(0.75).oneMinus()).mul(sd.oneMinus()).add(mix(vec3(0.24, 0.22, 0.2), tint, 0.3).mul(city).mul(met).mul(dayL).mul(0.30)).mul(ml.oneMinus()).mul(gm))
      })
      // Street lamps reach the lowest storeys, as on everything else.
      if (!(trial & 128)) If(night.greaterThan(0.02).and(y.lessThan(13)), () => { oE.addAssign(col.mul(oM.oneMinus()).mul((lampLight as any)(positionWorld, N, night)).mul(smoothstep(13, 4, y))) })
      If(frontFacing.not(), () => { oE.assign(vec3(0)); col.assign(select(M.equal(int(MODE.CLOTH)).or(M.equal(int(MODE.SIGN))), col, mix(cWall, vec3(0.3, 0.29, 0.27), 0.45).mul(n1.r.mul(0.4).add(0.75)))); oR.assign(0.9); oM.assign(0) })
      if (trial & 2) { col.assign(cWall); oE.assign(vec3(0)); oR.assign(0.9); oM.assign(0); oT.assign(vec3(0)); oA.assign(1) }
      return vec4(col, 1)
    })()
    m.roughnessNode = oR.clamp(0.04, 1); m.metalnessNode = oM; m.emissiveNode = oE; m.aoNode = oA
    if (!(trial & 4096)) m.normalNode = Fn(() => { const N: any = normalize(normalWorldGeometry), T: any = normalize(cross(vec3(0, 1, 0), N).add(vec3(1e-5, 0, 0))), B = cross(N, T); return transformNormalToView(normalize(N.add(T.mul(oT.x)).add(B.mul(oT.y)))) })()
    return m
  }
  const pow5 = (x: any): any => { const q = x.mul(x); return q.mul(q).mul(x) }
  /** The shared material with weather and reflections, plus the cell switch and, for `soft`, the dither. */
  const wrap = (soft: boolean) => { const m: any = ctx.mats.solid.clone(); m.name = 'city-solid-b' + (soft ? '-fade' : ''); m.positionNode = shown(positionLocal, soft); if (soft) { m.maskNode = mask; m.maskShadowNode = bool(true) } return m as Material }
  return { hard: make(false), soft: make(true), variant: (trial: number, thin = cheap) => make(false, trial, thin), partHard: wrap(false), partSoft: wrap(true), lit, noise, signNode, signH, high }
}
export type BuildMats = ReturnType<typeof makeMaterials>
