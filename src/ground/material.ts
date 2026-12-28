// One material for everything one rides on: ground, roads, paint, patches, kerbs, decks and their concrete. All in one shader so that a
// tile is one draw. Attributes: ga = id, ao, wear or seed, base id; gb, gc as in build.ts.
import { GroundMaterial, type GroundSurf } from './light'
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshStandardNodeMaterial, NearestFilter, NoColorSpace, RepeatWrapping, RGBAFormat, UnsignedByteType, Vector3, Vector4, type Texture } from 'three/webgpu'
import { Fn, If, abs, attribute, bool, cameraPosition, clamp, cos, cross, dFdx, dFdy, dot, exp, float, floor, fract, int, ivec2, length, max, min, mix, mod, normalize, positionGeometry, pow, property, renderGroup, select, sin, smoothstep, sqrt, step, texture, transformNormalToView, uniform, uniformArray, varying, vec2, vec3, vec4 } from 'three/tsl'
import { PUD } from './puddle'
import type { Ctx } from '../core/types'
import { SURF } from '../core/surfaces'
import { SOLIDS } from '../core/texindex'
import { ripples } from '../sky/wet'
import { lampLight } from '../props/lightgrid'
import { OV } from './build'
import { DECK, LAYER_OF, looks, meanColour, ST, useAerial } from './looks'
import { StandIn } from './standin'
import { Shade } from './shade'
export const TORUS = 2048 // texels of 0.5 m: the info raster of the tiles near the rider, wrapped every 1024 m
/** Light thrown back by the haze, by lit offices and shop fronts: an open street is never black. guess: level set by eye against wc_Night_in_Hyderabad__India__81726_ and __29950_ */
const CITY = vec3(0.115, 0.10, 0.086) as any
/** Surface colour times lamp light. Eyes lose colour in the dark: under the glow alone a lawn is a dull brown green, under a lamp it is green. guess: the two light levels. */
export const dimLight = (alb: any, light: any, keep: any = float(0)) => { const l = max((light as any).x, max((light as any).y, (light as any).z)), g = dot(alb, vec3(0.2126, 0.7152, 0.0722)); return mix(vec3(1.02, 0.96, 0.84).mul(g), alb, mix(smoothstep(0.1, 1.1, l).mul(0.45).add(0.5), float(1), keep)).mul(light) }
const T = (v: any): any => v // TSL's types are stricter than its maths
export interface GroundUniforms { headPos: any; headDir: any; head: any; info: any; /** How far relief and fine grit reach: 1 on quality 2 and 3, less below (index.ts). */ detail: any; /** box round the lake (least x, least z, most x, most z) and its level: mud and litter at the water line */ lake: any; lakeY: any }
export interface GroundMats { ground: MeshStandardNodeMaterial; /** the same for bridges */ deck?: MeshStandardNodeMaterial; /** for tiles and decks past the near ring */ mid: MeshStandardNodeMaterial; /** shade under people and vehicles at night */ shade?: Shade | null; u: GroundUniforms; setNoise(d: Uint8Array): void; /** false until every texture layer is on the GPU */ full(on: boolean): void; info: Texture; /** slow brightness drift by world position (x, -z), shared with the far ground */ drift(q: any): any }
export function groundMaterials(ctx: Ctx): GroundMats {
  const e = ctx.env.u as any, mats = ctx.mats as any, off = new Set((ctx.params.get('gx') ?? '').split('-')), wear = !off.has('nowear'), rain = off.has('rain') /* trial: soft puddle edges, darker wet tarmac, and what stands behind it mirrored in both */, aerial = off.has('aerial') /* trial: colours of the ground by the aerial pictures, light and dark roads (looks.ts, tones.ts) */, dark = off.has('dark') /* trial: the road class counts for lamps only, not for the floor of light */ // ?gx=flat-noover: parts left out, for measuring only
  const shade = new Shade()
  const noiseTex = new DataTexture(new Uint8Array(256 * 256 * 4).fill(128), 256, 256, RGBAFormat, UnsignedByteType); noiseTex.wrapS = noiseTex.wrapT = RepeatWrapping; noiseTex.minFilter = LinearMipmapLinearFilter; noiseTex.magFilter = LinearFilter; noiseTex.generateMipmaps = true; noiseTex.colorSpace = NoColorSpace; noiseTex.anisotropy = 4; noiseTex.needsUpdate = true
  if (aerial) useAerial()
  const infoTex = new DataTexture(new Uint8Array(TORUS * TORUS * 4), TORUS, TORUS, RGBAFormat, UnsignedByteType); infoTex.wrapS = infoTex.wrapT = RepeatWrapping; infoTex.minFilter = infoTex.magFilter = LinearFilter; infoTex.generateMipmaps = false; infoTex.userData.once = true; infoTex.colorSpace = NoColorSpace; infoTex.needsUpdate = true; void NearestFilter
  const noise = texture(noiseTex) as any, info = texture(infoTex) as any
  // Tables by id: layer, 1 / metres, relief or share, roughness; colours have the layer's own factor folded in.
  const late = new StandIn(), tA: Vector4[] = [], tB: Vector4[] = [], tT: Vector4[] = [], tU: Vector4[] = [], tint = (k: string, t: number[] = [1, 1, 1], w = 0) => { const m = LAYER_OF[k].mul; return new Vector4(m[0] * t[0], m[1] * t[1], m[2] * t[2], w) }
  for (const l of looks) { const a = LAYER_OF[l.a], b = LAYER_OF[l.b ?? l.a]; tA.push(new Vector4(a.id, 1 / a.m, l.bump ?? 1, l.rough ?? 1)); tB.push(new Vector4(b.id, 1 / b.m, l.share ?? 0, l.b ? 1 : 0)); tT.push(tint(l.a, l.tint, l.drift ?? 0.1)); tU.push(tint(l.b ?? l.a, l.tintB, l.soft ?? 0.1)); const n = tA.length - 1; late.add({ layer: a, row: tA[n], mul: tT[n] }); late.add({ layer: b, row: tB[n], mul: tU[n] }) }
  const names = ['asphalt_fresh', 'asphalt_cracked', 'concrete_road', 'dust_gravel', 'kerb_paint', 'leaf_litter'], extra = names.map(k => new Vector4(LAYER_OF[k].id, 1 / LAYER_OF[k].m, 0, 0)), extraMul = names.map(k => tint(k)); names.forEach((k, i) => late.add({ layer: LAYER_OF[k], row: extra[i], mul: extraMul[i] }))
  const Lm = uniformArray(SOLIDS.map(l => new Vector4(l.mean[0] / l.mul[0], l.mean[1] / l.mul[1], l.mean[2] / l.mul[2], l.rough)), 'vec4').setGroup(renderGroup) as any
  const A = uniformArray(tA, 'vec4').setGroup(renderGroup) as any, B = uniformArray(tB, 'vec4').setGroup(renderGroup) as any, Ta = uniformArray(tT, 'vec4').setGroup(renderGroup) as any, Tb = uniformArray(tU, 'vec4').setGroup(renderGroup) as any, X = uniformArray(extra, 'vec4').setGroup(renderGroup) as any, Xm = uniformArray(extraMul, 'vec4').setGroup(renderGroup) as any
  // Which surface creeps over which: same order as RANK in build.ts. 0 = keeps a hard edge.
  const once = <T,>(v: T) => (uniform(v as any) as any).setGroup(renderGroup) /* one value for all pieces of ground: they take a short way in core/upload.ts */, u: GroundUniforms = { headPos: once(new Vector3()), headDir: once(new Vector3(0, 0, -1)), head: once(0), info: once(1), detail: once(1), lake: once(new Vector4(0, 0, 0, 0)), lakeY: once(-1e9) }
  const ga = attribute<'vec4'>('ga', 'vec4'), gb = attribute<'vec4'>('gb', 'vec4'), gc = attribute<'vec4'>('gc', 'vec4'), gn = attribute<'vec4'>('normal', 'vec4')
  const vA = T(varying(ga, 'vGa')), vB = T(varying(gb, 'vGb')), vC = T(varying(gc, 'vGc')), vP = T(varying(positionGeometry, 'vGp')), vN = T(varying(T(gn).xyz, 'vGn'))
  const gCol = T(property('vec3', 'gCol')), gNor = T(property('vec3', 'gNor')), gRou = T(property('float', 'gRou')), gAo = T(property('float', 'gAo')), gEmi = T(property('vec3', 'gEmi')), gMet = T(property('float', 'gMet')), gEye = T(property('vec3', 'gEye'))
  // What a puddle sees from low down is not the sky but the trees, cars and houses along the street: seen flat, far puddles are dark, and only gaps between crowns shine. Without this they lay on the
  // road like spots of white paint. Until the map of the city can be asked: a ragged edge 2 to 15 m high, 22 m away. guess: heights and distance; over the lake and on flyovers there is little of it.
  const wall = (at: any, dir: any, rough: any) => { const run = T(length(dir.xz)).max(0.05).toVar(), q = T(at.xz).add(dir.xz.div(run).mul(22)).toVar(), n = T(texture(noiseTex, q.div(38)) as any).level(float(0)).toVar(), top = T(n.x.mul(0.65).add(n.y.mul(0.35)).sub(0.28).mul(2.2).clamp(0, 1).mul(13).add(2)).toVar(), ray = T(dir.y.div(run).mul(22)).toVar(), soft = T(rough.mul(rough).mul(3).add(0.12)).toVar(); return smoothstep(top.mul(soft.add(1)), top.mul(soft.oneMinus().max(0.2)), ray) }
  const std = !off.has('lean') && !rain, gMir = T(property('float', 'gMir')), city = rain && mats.mapped && ctx.quality.level >= 2 ? mats.mirror : null /* the map of the city is only there with ?glass=map */, surf: GroundSurf = { col: gCol, nor: gNor, rou: gRou, ao: gAo, met: gMet, eye: gEye, ...(city ? { mir: gMir, city, at: vP } : rain ? { mir: gMir, at: vP, wall } : {}) }, lit = (f: GroundSurf, name: string) => { const x = std ? new MeshStandardNodeMaterial() : new GroundMaterial(f, e.lightDir, off); x.name = name; x.metalness = 0; return x } // ?gx=lean: own light model (light.ts), on trial
  const m = lit(surf, 'ground')
  // Laid-on things move a hair towards the eye, along the view ray: same place on screen, always in front of the road below.
  m.positionNode = Fn(() => { const p = T(positionGeometry).toVar(), d = T(cameraPosition).sub(p), on = step(31.5, T(ga).x.mul(255)); return p.add(d.mul(on).mul(float(0.004).add(float(0.012).div(max(length(d), 1))))) })()
  const colorTex = mats.colorTex, normalTex = mats.normalTex
  const turnV = (p: any) => vec2(T(p).x.mul(0.829).add(T(p).y.mul(0.559)), T(p).y.mul(0.829).sub(T(p).x.mul(0.559)))
  /** Filtered read. `gx=grad` asks for explicit gradients instead of the quad's own; measured: no difference on an M4. */
  const rd = (t: any, a: any, b: any) => T(off.has('grad') ? t.grad(a, b) : t)
  /** The slowest noise changes over tens of metres: read per vertex. */
  const vSlow = T(varying(T(noise.sample(T(turnV(vec2(T(positionGeometry).x, T(positionGeometry).z.negate()))).div(283)).level(3)), 'vSlow'))
  const paintCol = (yellow: any) => mix(vec3(0.56, 0.55, 0.52), vec3(0.60, 0.36, 0.035), yellow)

  const turn = (p: any) => vec2(p.x.mul(0.829).add(p.y.mul(0.559)), p.y.mul(0.829).sub(p.x.mul(0.559)))
  const slow = (q: any, dx: any, dy: any) => T(rd(noise.sample(q.div(67).add(vec2(0.13, 0.4))), dx.div(67), dy.div(67))).mul(0.5).add(T(rd(noise.sample(turn(q).div(283)), turn(dx).div(283), turn(dy).div(283))).mul(0.5)).sub(0.5).mul(1.35).add(0.5)
  const drift = (q: any) => { const a = T(noise.sample(q.div(67).add(vec2(0.13, 0.4)))), b = T(noise.sample(turn(q).div(283))); return T(vec3(1).add(vec3(1, 0.96, 0.9).mul(a.x.add(b.x).sub(1).mul(0.45)))) }
  /** Asphalt under lamps comes out in photos hardly darker than by day beside other things (road #4f4c44 in wc_Night_in_Hyderabad__India__81726_): the eye and the camera open up. guess: by how much. */
  /** Asphalt under lamps throws far more light along the road than a matt surface: the CIE road class R3 has a luminance coefficient of 0.07 against 0.03 for a matt surface of albedo 0.095. `down`: 0 looking along the road, 1 straight down. Checked against kv_1721049625 and wc_Night_in_Hyderabad__India__47639_, where lit asphalt reads 54 to 83. */
  /** The night was set by its targets before the tarmac got its darker day colour (0.10 to 0.073): this takes the difference out again. */
  const tarDay = (id: any) => T(select(id.greaterThan(0.5).and(id.lessThan(2.5)), 1.37, 1))
  /** `high`: the new, dark tarmac of the cable bridge. */
  const tarNight = (id: any, high: any, down: any) => T(select(id.greaterThan(0.5).and(id.lessThan(2.5)), dark ? mix(float(0.95), float(0.65), smoothstep(0.08, 0.6, down)) : mix(float(2.4), float(1.5), smoothstep(0.08, 0.6, down)), dark ? 0.5 : 1)).mul(high.and(id.greaterThan(0.5)).and(id.lessThan(2.5)).select(1.6, 1))
  /** The same for barriers, class by hue: 1 yellow and black, 0 black and white, 0.5 green and white. */
  const barCol = (light: any) => mix(select(abs(vC.z.sub(0.5)).lessThan(0.2), vec3(0.055, 0.155, 0.075), vec3(0.024, 0.023, 0.022)), paintCol(step(0.75, vC.z)), light)
  /** Paint of a kerb block from its class (build.ts, KERB_PAINT): the dark one, then the light one. */
  const kerbCol = (light: any) => { const cls = floor(vA.w.mul(255).add(0.5)).sub(64); return mix(select(cls.greaterThan(1.5), vec3(0.055, 0.155, 0.075), vec3(0.024, 0.023, 0.022)), paintCol(cls.lessThan(0.5).select(1, 0)), light) }
  /** Two shaders out of one text: tiles know kerbs and borders, decks know barriers, panels and steel. What one never shows is left out of it. */
  const main = (deck: boolean) => Fn(() => {
    const P = vP, N = T(normalize(vN)).toVar(), V = T(cameraPosition).sub(P), dist = T(length(V)).toVar(), dir = V.div(dist)
    const raw = T(floor(vA.x.mul(255).add(0.5))).toVar(), over = T(raw.greaterThan(31.5)).toVar(), id = T(select(over, floor(vA.w.mul(255).add(0.5)), deck ? raw : select(N.y.lessThan(0.8).and(N.y.greaterThan(0.15)).and(raw.equal(SURF.footpath).or(raw.greaterThan(11.5).and(raw.lessThan(14.5)))), SURF.soil, raw)) /* nobody lays pavers on a bank steeper than 37 degrees */).toVar(), k = T(int(id)).toVar(), struct = deck ? T(id.greaterThan(21.5)).toVar() : T(bool(false))
    const onDeck = T(bool(deck)) // the info raster describes the ground, not what passes over it
    // Texture plane: the ground seen from above, or metres along and up a wall.
    const side = T(abs(N.y).lessThan(0.6)).toVar(), wall = T(select(struct, vec2(vC.x.mul(64), vC.y.mul(64)), vec2(select(id.greaterThan(6.5).and(id.lessThan(11.5)).and(id.notEqual(8)), vB.x.mul(64), select(abs(N.x).greaterThan(abs(N.z)), P.z, P.x)), P.y))).toVar(), q = T(select(struct.or(side), wall, vec2(P.x, P.z.negate()))).toVar()
    const dx = T(dFdx(q)).toVar(), dy = T(dFdy(q)).toVar(), near = T(smoothstep(110, 25, dist)).toVar(), close = T(smoothstep(26, 9, dist)).toVar()
    const nz = (s: number, ox = 0, oy = 0) => T(rd(noise.sample(q.mul(1 / s).add(vec2(ox, oy))), dx.mul(1 / s), dy.mul(1 / s)))
    // Slow drift over 283 m (vertices) and 67 m, blotches of 10 m, grit of 1.6 m. Each stops where it would be smaller than a pixel or show its repeat.
    const n0 = T(T(rd(noise.sample(q.div(67).add(vec2(0.13, 0.4))), dx.div(67), dy.div(67))).add(vSlow).sub(1).mul(0.675).add(0.5)).toVar(), n1 = T(vec4(0.5)).toVar(), n2 = T(vec4(0.5)).toVar()
    if (!off.has('non1')) If(dist.lessThan(200), () => { n1.assign(mix(n1, nz(9.7), smoothstep(200, 40, dist))) }); if (!off.has('non2')) If(dist.lessThan(u.detail.mul(60)), () => { n2.assign(mix(n2, nz(1.63, 0.5, 0.2), smoothstep(u.detail.mul(60), u.detail.mul(40), dist))) })
    const regular = T(id.greaterThan(5.5).and(id.lessThan(7.5)).or(id.equal(SURF.path)).or(id.equal(SURF.plaza)).select(0, 1)).toVar() // laid patterns are not shifted, or joints would run into each other
    // What the info raster says here: x own id, y neighbour, z signed metres to the border, w hollowness. One read for all who ask.
    const inf = T(vec4(0, 0, 1, 0.314)).toVar(), known = T(dist.lessThan(120).and(onDeck.not()).and(struct.not()).and(side.not()).and(u.info.greaterThan(0.5))).toVar()
    if (!deck) If(known, () => { inf.assign(info.sample(vec2(P.x, P.z).mul(2 / TORUS)).level(0)) }); const sd = T(inf.z.mul(255).sub(128).mul(4 / 127)).toVar()
    /** One layer: colour + height, then normal, roughness, ao. Texture only where one can see it: colour to 70 m, relief to 50 m, beyond that the layer's mean. `both`: two shifted copies swapped by slow noise so that no repeat shows; only the narrow seams read both. */
    const layer = (row: any, both: boolean, relief = !off.has('norelief')) => {
      const L = T(int(row.x.add(0.5))).toVar(), mean = T(Lm.element(L)).toVar(), c = T(vec4(mean.xyz, 0.5)).toVar(), nn = T(vec4(0.5, 0.5, mean.w, 1)).toVar()
      If(dist.lessThan(70), () => {
        const uv = T(q.mul(row.y)).toVar(), gx = T(dx.mul(row.y)).toVar(), gy = T(dy.mul(row.y)).toVar(), f1 = smoothstep(70, 50, dist), f2 = T(smoothstep(u.detail.mul(50), u.detail.mul(36), dist)).toVar(), deep = dist.lessThan(u.detail.mul(50))
        if (!both) { c.assign(mix(c, T(colorTex.sample(uv).depth(L).grad(gx, gy)), f1)); if (relief) If(deep, () => { nn.assign(mix(nn, T(normalTex.sample(uv).depth(L).grad(gx, gy)), f2)) }); return }
        const v = T(n0.w.mul(0.6).add(n1.z.mul(0.4)).mul(4.5)).toVar(), i = T(floor(v)).toVar(), j = T(floor(v.add(0.5))).toVar(), f = T(float(1).sub(abs(fract(v).mul(2).sub(1)))).toVar(), w = T(smoothstep(0.38, 0.62, f)).toVar()
        const o1 = T(fract(sin(vec2(j.mul(6), j.mul(14))).mul(43.31)).mul(regular)).toVar(), o2 = T(fract(sin(vec2(i.mul(6).add(3), i.mul(14).add(7))).mul(43.31)).mul(regular)).toVar(), a = T(uv.add(select(w.greaterThan(0.5), o2, o1))).toVar(), b = T(uv.add(select(w.greaterThan(0.5), o1, o2))).toVar(), k2 = T(min(w, float(1).sub(w)).mul(regular)).toVar()
        const ct = T(colorTex.sample(a).depth(L).grad(gx, gy)).toVar(), nt = T(vec4(nn)).toVar(), close2 = deep; if (relief) If(close2, () => { nt.assign(normalTex.sample(a).depth(L).grad(gx, gy)) })
        If(k2.greaterThan(0.02), () => { ct.assign(mix(ct, T(colorTex.sample(b).depth(L).grad(gx, gy)), k2)); if (relief) If(close2, () => { nt.assign(mix(nt, T(normalTex.sample(b).depth(L).grad(gx, gy)), k2)) }) })
        c.assign(mix(c, ct, f1)); if (relief) If(deep, () => { nn.assign(mix(nn, nt, f2)) })
      })
      return [c, nn]
    }
    const a0 = T(A.element(k)).toVar(), b0 = T(B.element(k)).toVar(), t0 = T(Ta.element(k)).toVar(), u0 = T(Tb.element(k)).toVar()
    const [ca, na] = layer(a0, true), col = T(ca.xyz.mul(t0.xyz)).toVar(), hgt = T(ca.w).toVar(), nor = T(na.xy.mul(2).sub(1).mul(a0.z)).toVar(), rou = T(na.z.mul(a0.w)).toVar(), ao = T(na.w).toVar()
    const road = T(id.greaterThan(0.5).and(id.lessThan(4.5))).toVar(), hard = T(id.greaterThan(0.5).and(id.lessThan(3.5))).toVar(), edge = T(select(id.lessThan(4.5), min(vB.x, float(1).sub(vB.x)).mul(vB.y).mul(32), vB.x.mul(32))).toVar(), rag = T(n1.x.sub(0.5).mul(1.5).add(n2.y.sub(0.5).mul(0.5))).toVar()
    // Where roads meet, the edge of one runs across the other. The info raster knows how far the next real border is: no dust or worn rim in the open.
    edge.assign(select(hard.and(known), max(edge, abs(sd).mul(smoothstep(0.9, 1.8, abs(sd)))), edge))
    // The neighbour's surface, read once for all below. Old tarmac beside new is no edge either: nothing collects there.
    const ids = T(vec4(0)).toVar(), nigh = T(bool(false)).toVar()
    if (!deck && !off.has('noinfo')) If(known.and(abs(sd).lessThan(1.7)), () => {
      const cell = T(ivec2 as any)(T(mod as any)(floor(T(vec2(P.x, P.z).mul(2))), float(TORUS))); ids.assign(info.load(cell)); nigh.assign(true)
      // Cells marked with 32 lie where the nearest neighbour changes and the distance jumps from plus to minus: read between them it passes zero in the middle of the road (a ribbon of dust at 12, 352). There the cell's own distance counts.
      const mk = ids.x.mul(255), o = mk.sub(select(mk.greaterThan(31.5), 32, 0)), tar = (v: any) => v.greaterThan(0.9).and(v.lessThan(3.1)); edge.assign(select(hard.and(mk.greaterThan(31.5)), max(edge, abs(ids.z.mul(255).sub(128)).mul(4 / 127)), edge)); edge.assign(select(hard.and(tar(o)).and(tar(ids.y.mul(255))), max(edge, 1.7), edge))
    })
    // ---- the second layer: cover grows from the noise, first in the low parts of the first
    const share = T(b0.z).toVar(), track = T(float(0)).toVar()
    if (!off.has('notrack')) If(hard, () => {
      // Wheel tracks: two bands a lane, rubbed smooth and free of dust; a line of oil drips between them.
      const f = fract(vB.x.mul(vB.z.mul(16))), wob = n1.y.sub(0.5).mul(0.07), t1 = f.sub(0.25).add(wob).div(0.11), t2 = f.sub(0.75).add(wob).div(0.11), inner = smoothstep(0.4, 1.4, edge), busy = vA.z.mul(over.select(0, 1))
      track.assign(exp(t1.mul(t1).negate()).add(exp(t2.mul(t2).negate())).mul(inner).mul(mix(float(0.55), float(1), n0.y)).mul(busy.mul(0.5).add(0.5)))
      const oil = f.sub(0.5).add(wob.mul(1.4)).div(0.09), drip = exp(oil.mul(oil).negate()).mul(inner).mul(smoothstep(0.35, 0.75, n1.z.mul(0.5).add(n2.x.mul(0.5))))
      if (wear) {
        // By the photos (kv3277305_0159 to 0167 seen from above, 7 to 20 m ahead): the bands where wheels run are 5 to 8 % lighter, the middle of a lane as much darker, the strip nobody drives on beside the edge is greyer
        // and a third darker. Lanes were laid one after the other, so their tone steps at the lane line. guess: how much the steps vary.
        const lane = floor(vB.x.mul(vB.z.mul(16))), laid = select(fract(lane.mul(0.5)).lessThan(0.25), n0.y, n0.z).sub(0.5).mul(0.26), strip = smoothstep(1.7, 0.85, edge.add(rag.mul(0.5))).mul(over.select(0, 1)).mul(smoothstep(0.35, 0.6, n0.w.mul(0.5).add(n1.x.mul(0.5))))
        col.mulAssign(vec3(0.95).mul(float(1).add(track.mul(0.11)).sub(drip.mul(0.17)).add(laid)).mul(vec3(1).sub(vec3(0.36, 0.27, 0.19).mul(strip))))
      } else col.mulAssign(float(1).sub(track.mul(0.13)).sub(drip.mul(0.2)))
      rou.subAssign(track.mul(0.13).add(drip.mul(0.1))); nor.mulAssign(float(1).sub(track.mul(0.4)))
    })
    if (!off.has('nosecond')) If(b0.w.greaterThan(0.5).and(share.greaterThan(0.001)), () => {
      const cover = n1.x.mul(0.45).add(n0.x.mul(0.3)).add(n2.x.mul(0.25)).sub(hgt.sub(0.5).mul(0.16)).toVar(), th = mix(float(0.72), float(0.3), share), w = smoothstep(th.sub(u0.w), th.add(u0.w), cover).toVar()
      If(w.greaterThan(0.01), () => { const [cb, nb] = layer(b0, false); col.assign(mix(col, cb.xyz.mul(u0.xyz), w)); nor.assign(mix(nor, nb.xy.mul(2).sub(1), w)); rou.assign(mix(rou, nb.z, w)); ao.assign(mix(ao, nb.w, w)); hgt.assign(mix(hgt, cb.w, w)) })
    })
    // The cable bridge and its approaches carry newer, smoother and much darker asphalt than the streets (DECK in looks.ts); older flyovers are as grey as the streets (kv_4379673_392).
    if (deck) { const tar = hard.and(id.lessThan(2.5)); const young = tar.and(vB.w.greaterThan(0.9)); col.mulAssign(select(young, vec3(...DECK), vec3(1))); nor.mulAssign(select(tar, 0.7, 1)) }
    else if (aerial) col.mulAssign(select(id.equal(SURF.asphalt).and(vB.w.greaterThan(0.05)), vB.w.mul(4), 1))
    // Dust: a thin film everywhere, thick along the edges, none where wheels run.
    const dust = T(float(0)).toVar()
    If(hard, () => {
      const wide = id.equal(2).select(0.5, id.equal(3).select(0.3, 0.26)), film = smoothstep(0.42, 0.72, n0.z.mul(0.6).add(n1.y.mul(0.4))).mul(id.equal(2).select(0.24, wear ? 0.09 : 0.2)) /* main roads are swept by their traffic: hardly a trace in kv_4379673_437 */
      dust.assign(max(smoothstep(0.5, -0.25, edge.sub(wide).add(rag.mul(0.9).mul(smoothstep(-0.05, 0.75, edge))).add(hgt.sub(0.5).mul(0.35))), film.mul(float(1).sub(track.mul(0.9))).add(smoothstep(1.6, 0.2, edge.add(rag)).mul(0.22))))
      if (deck) dust.mulAssign(0.3)
    }).ElseIf(struct.not(), () => { dust.assign(smoothstep(0.5, 0.8, n0.z.mul(0.5).add(n1.y.mul(0.5))).mul(0.12)) })
    if (!off.has('nodust')) If(dust.greaterThan(0.015), () => { // colour only, and texture only near by: a film of dust has no relief of its own
      const row = X.element(3), cd = T(vec4(T(Lm.element(int(row.x.add(0.5)))).xyz, 0.5)).toVar(); If(dist.lessThan(30).and(dust.greaterThan(0.06)), () => { cd.assign(mix(cd, T(colorTex.sample(q.mul(row.y)).depth(int(row.x.add(0.5))).grad(dx.mul(row.y), dy.mul(row.y))), smoothstep(30, 20, dist))) })
      const w = dust.mul(smoothstep(-0.15, 0.55, dust.add(float(0.5).sub(hgt).mul(0.7)))).clamp(0, 0.94).toVar(); col.assign(mix(col, cd.xyz.mul(Xm.element(3).xyz).mul(vec3(0.74, 0.74, 0.76)), w)); nor.mulAssign(float(1).sub(w.mul(0.7))); rou.assign(mix(rou, float(0.95), w))
    })
    // ---- the neighbour creeps over: a noisy border where two ground-level surfaces meet
    if (!deck && !off.has('noinfo')) If(nigh, () => {
      const mark = floor(ids.x.mul(255).add(0.5)), jump = mark.greaterThan(31.5), own = mark.sub(select(jump, 32, 0)), nid = floor(ids.y.mul(255).add(0.5))
      const mine = own.equal(id), oth = T(select(mine, nid, own)).toVar(), high = T(select(mine, ids.z.greaterThan(0.5), ids.z.lessThan(0.5))) /* the cell's own sign: read between cells it flips up to 25 cm from the border, and the joint ran in saw teeth */, wild = own.greaterThan(13.5).and(nid.greaterThan(13.5)).select(1, 0), wide2 = mix(float(0.14), float(0.45), wild), S0 = select(jump, ids.z.mul(255).sub(128).mul(4 / 127), sd), H = smoothstep(wide2.negate(), wide2, S0.add(rag.mul(mix(float(0.62), float(1.35), wild))).add(0.1)) /* soil, grass and rock run into each other over a metre, laid ground over a hand */, w = T(select(high, float(1).sub(H), H)).toVar()
      // Nothing holds back the soil beside pavers without a kerb: it spills over them for a hand or two, first into the joints, and lawn ends in a fringe of bare earth.
      const paved = (v: any) => v.equal(SURF.footpath).or(v.equal(SURF.median_hard)).or(v.equal(SURF.path)).or(v.equal(SURF.plaza)), earth = (v: any) => v.equal(SURF.dirt).or(v.equal(SURF.shoulder)).or(v.greaterThan(14.5).and(v.lessThan(17.5)))
      const spill = T(wear ? paved(own).and(earth(nid)).or(earth(own).and(paved(nid))) : bool(false)).toVar()
      if (wear) If(spill, () => { const e = S0.add(rag.mul(0.5)), over = smoothstep(-0.3, 0.0, e); w.assign(select(paved(id), over.mul(1.4).sub(hgt.mul(0.55)).clamp(0, 0.9), smoothstep(0.34, 0.0, e).mul(0.92))); oth.assign(SURF.soil) })
      const flat = (v: any) => v.greaterThan(0.5).and(v.lessThan(5.5)).or(v.greaterThan(11.5).and(v.lessThan(20.5)))
      If(w.greaterThan(0.01).and(oth.notEqual(id)).and(id.notEqual(SURF.shoulder).or(wear ? oth.greaterThan(4.5) : bool(false))) /* the rim of the tarmac lies under sand, so it does not show through on the shoulder either */.and(spill.or(flat(oth).and(flat(id)))), () => {
        const o = T(int(oth)).toVar(), [cn, nn] = layer(A.element(o), false, false), fade = w.mul(smoothstep(120, 70, dist)); col.assign(mix(col, cn.xyz.mul(Ta.element(o).xyz), fade)); nor.assign(mix(nor, nn.xy.mul(2).sub(1), fade)); rou.assign(mix(rou, nn.z, fade)); hgt.assign(mix(hgt, cn.w, fade))
      })
    })
    // Lawns beside the road are coarse: straw-coloured where it is dry, worn through to the red soil in patches a step wide (critic 33). guess: one part in eight bare.
    if (wear && !deck) If(id.equal(SURF.grass).and(dist.lessThan(140)), () => {
      const thin = T(n1.y.mul(0.5).add(n2.w.mul(0.32)).add(n0.z.mul(0.18)).sub(hgt.sub(0.5).mul(0.22))).toVar(), bare = T(smoothstep(0.57, 0.66, thin).mul(0.92)).toVar(); col.mulAssign(mix(vec3(1), vec3(1.42, 1.1, 0.74), smoothstep(0.4, 0.62, n0.x.mul(0.45).add(n2.y.mul(0.3)).add(n1.w.mul(0.25)))).mul(mix(float(0.84), float(1.12), n2.x)))
      If(bare.greaterThan(0.01), () => { const so = SURF.soil, [cs, ns] = layer(A.element(so), false, false); col.assign(mix(col, cs.xyz.mul(Ta.element(so).xyz).mul(0.9), bare)); nor.assign(mix(nor, ns.xy.mul(2).sub(1), bare)); rou.assign(mix(rou, ns.z, bare)); hgt.assign(mix(hgt, cs.w, bare)) })
    })
    // ---- the edge of the lake: churned, wet mud, above it a broken line of leaves, foam scum and plastic that the wind has washed up (critic L2; durgam_cheruvu_57285.jpg). guess: a hand high, the mud two.
    const damp = T(float(0)).toVar()
    if (wear && !deck) If(P.y.lessThan(u.lakeY.add(0.8)).and(P.x.greaterThan(u.lake.x)).and(P.z.greaterThan(u.lake.y)).and(P.x.lessThan(u.lake.z)).and(P.z.lessThan(u.lake.w)).and(id.greaterThan(3.5)), () => {
      const h = T(P.y.sub(u.lakeY).add(n0.x.sub(0.5).mul(0.22)).add(n1.y.sub(0.5).mul(0.16)).add(n2.x.sub(0.5).mul(0.05))).toVar(), soft = id.lessThan(5.5).or(id.greaterThan(13.5).and(id.lessThan(17.5)))
      const mud = T(smoothstep(0.42, 0.16, h).mul(soft.select(0.88, 0))).toVar(), tone = T(hgt.mul(0.5).add(0.6).add(n1.z.sub(0.5).mul(0.5))).toVar()
      col.assign(mix(col, vec3(0.088, 0.061, 0.041).mul(tone), mud)); damp.assign(smoothstep(0.34, 0.05, h).mul(0.62))
      // The line itself: rotting leaves with paler scum, in stretches.
      const lt = T(h.sub(0.1).div(0.05)).toVar(), lie = T(exp(lt.mul(lt).negate()).mul(smoothstep(0.42, 0.6, n0.y.mul(0.65).add(n1.x.mul(0.35))))).toVar()
      If(lie.greaterThan(0.03).and(dist.lessThan(60)), () => {
        const [cl, nl] = layer(X.element(5), false), w = T(lie.mul(1.5).mul(smoothstep(0.35, 0.6, cl.w.mul(0.6).add(n2.x.mul(0.4)))).clamp(0, 0.95)).toVar(); col.assign(mix(col, cl.xyz.mul(Xm.element(5).xyz).mul(0.6), w)); nor.assign(mix(nor, nl.xy.mul(2).sub(1), w)); hgt.assign(mix(hgt, cl.w, w))
        // Bottles, cups and bags, one to three a metre of shore: turned rectangles with round corners, 5 to 14 cm.
        const g2 = T(vec2(P.x, P.z).mul(2.4)).toVar(), ce = T(floor(g2)).toVar(), rn = T(fract(sin(vec4(dot(ce, vec2(12.99, 78.23)), dot(ce, vec2(39.35, 11.14)), dot(ce, vec2(73.16, 52.24)), dot(ce, vec2(27.17, 91.7)))).mul(4375.85))).toVar(), tu = rn.x.mul(6.283), lo = T(g2.sub(ce).sub(rn.yz.mul(0.4).add(0.3))).toVar()
        const px2 = max(dist.mul(0.0024), 0.012), ql = vec2(lo.x.mul(cos(tu)).add(lo.y.mul(sin(tu))), lo.y.mul(cos(tu)).sub(lo.x.mul(sin(tu)))), hx = rn.w.mul(0.1).add(0.07), hy = rn.y.mul(0.05).add(0.035), out = length(vec2(abs(ql.x).sub(hx).max(0), abs(ql.y).sub(hy).max(0))).sub(0.018), bit = smoothstep(px2, px2.negate(), out).mul(step(rn.z, 0.34)).mul(smoothstep(0.2, 0.5, lie)).mul(smoothstep(60, 35, dist))
        const hue = T(fract(rn.w.mul(7.3))).toVar(), pl = select(hue.lessThan(0.45), vec3(0.42, 0.42, 0.39), select(hue.lessThan(0.62), vec3(0.07, 0.16, 0.3), select(hue.lessThan(0.78), vec3(0.32, 0.09, 0.05), select(hue.lessThan(0.9), vec3(0.4, 0.3, 0.07), vec3(0.03, 0.03, 0.03)))))
        col.assign(mix(col, pl.mul(tone.mul(0.5).add(0.45)), bit)); rou.assign(mix(rou, float(0.45), bit))
      })
    })
    // Slow drift in brightness and warmth, so that nothing looks laid by the metre.
    const dr = n0.x.sub(0.5).mul(1.1).add(n1.w.sub(0.5).mul(0.8)).add(n2.w.sub(0.5).mul(0.35)).mul(t0.w).mul(2)
    col.mulAssign(max(vec3(0.4), vec3(1).add(vec3(1.0, 0.96, 0.9).mul(dr))))
    const met = T(float(0)).toVar(), emi = T(vec3(0)).toVar(), flatN = T(float(0)).toVar(), wetHold = T(float(0)).toVar(), retro = T(float(0)).toVar()
    // ---- painted kerbs and barriers, bare structure
    const painted = T(float(0)).toVar(), pc = T(vec3(0.02)).toVar(), pth = T(float(0.3)).toVar()
    if (!deck && !off.has('nopaint')) If(id.equal(SURF.kerb_yb).or(id.equal(SURF.kerb_bw)), () => { const s = step(0.5, fract(vB.x.mul(64))); painted.assign(1); pc.assign(kerbCol(s)); pth.assign(float(0.24).add(vA.z.mul(0.5))) })
    if (deck && !off.has('nostruct')) If(struct, () => {
      If(id.equal(ST.CHEVRON).or(id.equal(ST.STRIPES)), () => {
        const v = vC.y.mul(64), slope = id.equal(ST.CHEVRON).select(abs(v.sub(0.42)).mul(1.0), 0), s = fract(vC.x.mul(64).add(slope).div(1.5)), aa = max(dist.mul(0.0012), 0.012), y = smoothstep(0.5, float(0.5).add(aa), s).mul(smoothstep(1, float(1).sub(aa), s))
        painted.assign(step(v, 0.86)); pc.assign(barCol(y)); pth.assign(float(0.2).add(vA.z.mul(0.4)))
      })
      If(id.equal(ST.LIGHT), () => { emi.assign(vec3(1, 0.93, 0.8).mul(3.2)) })
      If(id.equal(ST.STEEL), () => { met.assign(0.55); rou.assign(0.45) })
      If(id.equal(ST.PIPE).and(vC.w.greaterThan(0.5)), () => { col.assign(vec3(0.33, 0.2, 0.045).mul(hgt.mul(0.3).add(0.85)).mul(float(1).sub(smoothstep(0.55, 0.75, n1.y).mul(0.35)))) }) // yellow-brown paint, dull in places. guess: the exact tone
      // Reinforced-earth panels, 1.6 by 1.5 m, set like bricks; rain streaks below every edge of the structure.
      If(id.equal(ST.PANEL), () => { const r = vec2(vC.x.mul(64 / 1.6) /* 30 to the 48 m after which the coordinate starts again */, vC.y.mul(64 / 1.5)).toVar(), row = floor(r.y), fx = fract(r.x.add(row.mul(0.5))), fy = fract(r.y), j = min(min(fx, float(1).sub(fx)).mul(1.6), min(fy, float(1).sub(fy)).mul(1.5)), aa = max(dist.mul(0.0012), 0.008); col.mulAssign(mix(float(0.35), float(1), smoothstep(0.008, float(0.012).add(aa), j)).mul(fract(sin(floor(r.x.add(row.mul(0.5))).mul(12.9).add(row.mul(78.2))).mul(437.5)).mul(0.12).add(0.92))) })
      const st = T(rd(noise.sample(vec2(q.x.mul(0.31), q.y.mul(0.021))), dx.mul(0.31), dy.mul(0.31))), streak = smoothstep(0.52, 0.78, st.x).mul(select(side, float(0.34), float(0.08))); col.mulAssign(float(1).sub(streak.mul(vec3(0.85, 0.9, 1))))
    })
    if (!off.has('nopaint')) If(painted.greaterThan(0.5), () => {
      const kp = X.element(4), cv = rd(colorTex.sample(q.mul(kp.y)).depth(int(kp.x.add(0.5))), dx.mul(kp.y), dy.mul(kp.y)), chip = smoothstep(pth.sub(0.12), pth.add(0.12), cv.w.mul(0.62).add(n2.x.mul(0.22)).add(n1.y.mul(0.16))).toVar()
      col.assign(mix(col.mul(0.9), pc.mul(cv.xyz.mul(1.1).add(0.45)), chip)); rou.assign(mix(rou, float(0.62), chip)); nor.mulAssign(float(1).sub(chip.mul(0.55))); retro.assign(chip.mul(0.25))
      const grime = smoothstep(0.62, 0.3, n1.z.mul(0.55).add(n2.y.mul(0.45))).mul(0.42); col.assign(mix(col, vec3(0.19, 0.155, 0.115), grime))
    })
    // ---- laid on the road: paint, cuts, cracks, covers
    if (!off.has('noover')) If(over, () => {
      const len = vC.z.mul(32).toVar(), wid = vC.w.mul(16).toVar(), lx = vC.x.sub(0.5).mul(len).toVar(), ly = vC.y.sub(0.5).mul(wid).toVar(), seed = vA.z.mul(255).toVar(), px = max(dist.mul(0.0011), 0.002).toVar(), rim = min(len.mul(0.5).sub(abs(lx)), wid.mul(0.5).sub(abs(ly))).toVar()
      If(raw.lessThan(35.5), () => { // white, yellow, black thermoplastic
        const worn = vA.z.mul(0.62).add(track.mul(0.16)).add(n0.y.sub(0.5).mul(0.3)), rub = n2.z.mul(0.36).add(n1.x.mul(0.2)).add(hgt.mul(0.54)).toVar(), crisp = mix(float(0.035), float(0.12), smoothstep(6, 40, dist)) /* paint comes off in flakes with sharp edges; soft ones looked like stray shadows */, w = smoothstep(worn.sub(0.1), worn.add(0.14), rub).mul(mix(float(0.86), float(1), near)).toVar()
        const c = select(raw.greaterThan(34.5), vec3(0.024), paintCol(select(raw.greaterThan(33.5), 1, 0))).toVar(); c.mulAssign(float(0.94).sub(track.mul(0.22)).sub(smoothstep(0.35, 0.75, n1.y).mul(0.22)).sub(n2.y.sub(0.5).mul(0.2)))
        { // measured on the same photos: an edge line is 3.8 times lighter than the road, a lane dash only 1.5 times: a grey film with chips out of it. Its white against the grey card of tools/colour.py: 0.52/0.48/0.41 (kv3277305_0159)
          const inner = smoothstep(0.45, 0.9, edge).mul(raw.greaterThan(34.5).select(0, 1)), old = vA.z.mul(0.75).add(n0.y.sub(0.5).mul(0.5)).clamp(0, 1), thin = mix(float(0.92), float(0.85).sub(old.mul(0.8)), inner), chip = smoothstep(worn.add(inner.mul(0.16)).sub(crisp), worn.add(inner.mul(0.16)).add(crisp), rub)
          const line = select(raw.greaterThan(34.5), vec3(0.024), select(raw.greaterThan(33.5), vec3(0.46, 0.285, 0.05), vec3(0.54, 0.5, 0.43))).mul(float(0.97).sub(smoothstep(0.35, 0.75, n1.y).mul(0.2)).sub(n2.y.sub(0.5).mul(0.24)))
          w.assign(chip.mul(thin)); c.assign(line)
        }
        col.assign(mix(col, c, w)); rou.assign(mix(rou, float(0.58), w)); nor.mulAssign(float(1).sub(w.mul(0.62))); retro.assign(w.mul(raw.greaterThan(34.5).select(0, 1)))
      }).ElseIf(raw.equal(OV.BUMP), () => { const [cf, nf] = layer(X.element(0), false); col.assign(cf.xyz.mul(Xm.element(0).xyz).mul(1.25)); nor.assign(nf.xy.mul(2).sub(1)); rou.assign(nf.z) })
        .ElseIf(raw.equal(OV.PATCH).or(raw.equal(OV.TRENCH)), () => { // cut open and filled again
          const tr = raw.equal(OV.TRENCH), r = rim.add(n2.x.sub(0.5).mul(tr.select(0.05, 0.12))).toVar(), w = smoothstep(0.0, px.mul(2).add(0.012), r.sub(0.02)).toVar(), cem = fract(seed.mul(0.137)).lessThan(tr.select(0.55, 0.12)), row = select(cem, X.element(2), X.element(0)), rm = T(select(cem, Xm.element(2), Xm.element(0))), [cf, nf] = layer(row, false), tone = fract(seed.mul(0.371)).mul(0.9).add(1.0)
          col.assign(mix(col, cf.xyz.mul(rm.xyz).mul(select(cem, float(0.8), tone)), w)); nor.assign(mix(nor, nf.xy.mul(2).sub(1).mul(1.3), w)); rou.assign(mix(rou, nf.z, w)); hgt.assign(mix(hgt, cf.w, w))
          const seam = smoothstep(px.add(0.028), 0.0, abs(r.sub(0.035))).mul(smoothstep(0, 0.012, r)); col.mulAssign(float(1).sub(seam.mul(0.55))); const film = smoothstep(0.4, 0.75, n1.y.mul(0.5).add(n2.z.mul(0.5))).mul(0.3).mul(w); col.assign(mix(col, vec3(0.3, 0.245, 0.185), film)); wetHold.addAssign(w.mul(0.12))
        }).ElseIf(raw.equal(OV.CRACK), () => { if (wear) {
          // A hairline that opens to a centimetre and closes again, with a branch; every one has its own bends. One in ten is filled with bitumen: black, a hand's breadth at most.
          const k1 = fract(seed.mul(0.6180)).toVar(), k2 = fract(seed.mul(0.7549)).toVar(), run = vC.x.mul(len).toVar(), s = noise.sample(vec2(run.mul(k2.mul(0.16).add(0.05)).add(k1.mul(7.3)), k1)).level(0), s2 = T(noise.sample(vec2(run.mul(0.9).add(k2.mul(3.1)), k2)).level(0)).toVar(), side = select(k2.lessThan(0.5), -1, 1), mid = T(s.x.sub(0.5).mul(wid).mul(side).mul(k1.mul(0.5).add(0.45)).add(s2.y.sub(0.5).mul(0.07))).toVar(), sealed = fract(seed.mul(0.217)).lessThan(0.1)
          const fork = vC.x.sub(k1.mul(0.4).add(0.25)), arm = fork.greaterThan(0).and(fork.lessThan(0.22)), d = min(abs(ly.sub(mid)), select(arm, abs(ly.sub(mid).add(fork.mul(len).mul(side).mul(0.45)).add(s2.w.sub(0.5).mul(0.05))).add(fork.mul(0.02)), float(9))).toVar()
          const open = smoothstep(0.34, 0.62, s2.z), half = select(sealed, float(0.02).add(s2.z.mul(0.014)), float(0.0016).add(open.mul(0.0055))).toVar(), ends = smoothstep(0, 0.12, vC.x).mul(smoothstep(1, 0.88, vC.x)), w = smoothstep(half.add(px), half, d).mul(ends).mul(min(half.mul(2.2).div(px), 1)).mul(select(sealed, float(1), open.mul(0.6).add(0.4))).toVar()
          const lip = smoothstep(float(0.03).add(half), half, d).mul(ends).mul(0.14); col.mulAssign(float(1).sub(lip)); col.assign(mix(col, select(sealed, vec3(0.016, 0.016, 0.017), col.mul(0.22)), w)); rou.assign(mix(rou, select(sealed, float(0.62), float(1)), w)); wetHold.addAssign(w.mul(select(sealed, 0, 0.3))) } else {
          const s = noise.sample(vec2(vC.x.mul(len).mul(0.13).add(seed.mul(0.173)), seed.mul(0.0371))).level(0), s2 = noise.sample(vec2(vC.x.mul(len).mul(0.9).add(seed.mul(0.31)), seed.mul(0.071))).level(0), mid = s.x.sub(0.5).mul(wid).mul(0.75).add(s2.y.sub(0.5).mul(0.05)), sealed = fract(seed.mul(0.217)).lessThan(0.22)
          const d = abs(ly.sub(mid)), half = select(sealed, float(0.032).add(s2.z.sub(0.5).mul(0.03)), float(0.0035).add(max(s2.w.sub(0.42), 0).mul(0.03))), ends = smoothstep(0, 0.12, vC.x).mul(smoothstep(1, 0.88, vC.x)), w = smoothstep(half.add(px), half, d).mul(ends).mul(min(half.mul(2.2).div(px), 1)).toVar()
          const lip = smoothstep(float(0.05).add(half), half, d).mul(ends).mul(0.18); col.mulAssign(float(1).sub(lip)); col.assign(mix(col, select(sealed, vec3(0.018), col.mul(0.16)), w)); rou.assign(mix(rou, select(sealed, float(0.42), float(1)), w)); wetHold.addAssign(w.mul(0.3)) }
        }).ElseIf(raw.equal(OV.CROC), () => {
          const r = rim.add(n2.x.sub(0.5).mul(0.7)).add(n1.y.sub(0.5).mul(0.3)), w = smoothstep(0.02, 0.32, r).toVar(), [cc, nc] = layer(X.element(1), false); col.assign(mix(col, cc.xyz.mul(Xm.element(1).xyz), w)); nor.assign(mix(nor, nc.xy.mul(2).sub(1).mul(1.5), w)); rou.assign(mix(rou, nc.z, w)); hgt.assign(mix(hgt, cc.w, w)); wetHold.addAssign(w.mul(0.22))
        }).ElseIf(raw.equal(OV.STAIN), () => { const r = length(vec2(lx.div(len), ly.div(wid)).mul(2)).add(n2.x.sub(0.5).mul(0.9)).add(n1.z.sub(0.5).mul(0.4)), w = smoothstep(0.95, 0.35, r).mul(fract(seed.mul(0.31)).mul(0.35).add(0.3)); col.mulAssign(float(1).sub(w)); rou.subAssign(w.mul(0.35)) })
        .ElseIf(raw.equal(OV.DUST), () => { const r = length(vec2(lx.div(len), ly.div(wid)).mul(2)).add(n1.x.sub(0.5).mul(1.1)).add(n2.y.sub(0.5).mul(0.5)), w = smoothstep(1.0, 0.45, r.add(hgt.sub(0.5).mul(0.5))).mul(0.85).toVar(), leaf = fract(seed.mul(0.29)).lessThan(0.3), [cd, nd] = layer(select(leaf, X.element(5), X.element(3)), false); const wl = w.mul(select(leaf, smoothstep(0.45, 0.6, cd.w.mul(0.6).add(n2.z.mul(0.4))), 1)); col.assign(mix(col, cd.xyz.mul(T(select(leaf, Xm.element(5), Xm.element(3))).xyz).mul(vec3(0.78, 0.77, 0.78)), wl)); nor.assign(mix(nor, nd.xy.mul(2).sub(1), wl)); rou.assign(mix(rou, float(0.95), wl)) })
        .ElseIf(raw.equal(OV.JOINT), () => { const steel = wid.greaterThan(0.2), d = abs(ly), gap = smoothstep(float(0.006).add(px), 0.006, d.sub(select(steel, 0.012, 0))), bar = steel.select(smoothstep(0.1, 0.095, d), 0); col.assign(mix(col, vec3(0.16, 0.15, 0.14), bar)); rou.assign(mix(rou, float(0.5), bar)); met.assign(bar.mul(0.5)); const side2 = steel.select(smoothstep(0.24, 0.2, d).mul(smoothstep(0.1, 0.12, d)).mul(0.5), 0); col.assign(mix(col, vec3(0.3, 0.29, 0.27), side2)); col.mulAssign(float(1).sub(gap.mul(min(float(0.012).div(px), 1)).mul(select(steel, 0.85, 0.62)))) }) /* a sawn joint is a thin slit half full of dust */
        .ElseIf(raw.equal(OV.MANHOLE), () => { // cast cover in its ring, in a square of concrete
          const r = length(vec2(lx, ly)).toVar(), sq = smoothstep(0, 0.02, rim.sub(0.12).add(n2.x.sub(0.5).mul(0.07))), [cc, nc] = layer(X.element(2), false); col.assign(mix(col, cc.xyz.mul(Xm.element(2).xyz).mul(0.74), sq)); nor.assign(mix(nor, nc.xy.mul(2).sub(1), sq)); rou.assign(mix(rou, nc.z, sq))
          const lid = smoothstep(float(0.302).add(px), 0.302, r).toVar(), gap = smoothstep(px.add(0.008), 0, abs(r.sub(0.306))), g = vec2(fract(lx.mul(14)), fract(ly.mul(14))).sub(0.5), stud = smoothstep(0.34, 0.2, max(abs(g.x), abs(g.y))).mul(smoothstep(0.27, 0.262, r)), ring = smoothstep(0.012, 0.008, abs(r.sub(0.275)))
          col.assign(mix(col, mix(vec3(0.055, 0.046, 0.038), vec3(0.115, 0.1, 0.088), max(stud, ring)).mul(n2.z.mul(0.7).add(0.65)), lid)); rou.assign(mix(rou, float(0.62), lid)); met.assign(lid.mul(0.45)); nor.assign(mix(nor, g.mul(stud.mul(float(1).sub(stud)).mul(5)).mul(close), lid)); col.mulAssign(float(1).sub(gap.mul(0.8)))
        }).ElseIf(raw.equal(OV.GRATE), () => { const slot = smoothstep(0.2, 0.3, abs(fract(lx.mul(16)).sub(0.5))).mul(1), frame = step(0.035, rim); col.assign(mix(vec3(0.1, 0.09, 0.08), mix(vec3(0.006), vec3(0.09, 0.08, 0.07), slot), frame)); rou.assign(0.6); met.assign(0.4) })
    })
    // ---- weather. A damp film darkens and smooths; water gathers first in hollows, gutters and the pits of the stone.
    const up = smoothstep(0.75, 0.97, N.y).toVar(), wet = T(wear ? max(e.wet, damp) : e.wet).toVar(), pud = T(float(0)).toVar(), lean = T(float(0)).toVar()
    const mir = T(float(0)).toVar()
    if (!off.has('nowet')) If(wet.greaterThan(0.002), () => {
      const pores = select(hard.or(struct), float(rain ? 0.42 : 0.52), float(0.62)), film = smoothstep(0, 0.45, wet.add(hgt.oneMinus().sub(0.5).mul(0.2))).mul(mix(float(0.55), float(1), up)); col.mulAssign(mix(float(1), pores, film.mul(painted.mul(0.6).oneMinus()))); rou.assign(mix(rou, rou.mul(0.42).add(0.07).add(hgt.sub(0.5).mul(0.12)), film)) /* a film over rough stone, not a mirror: only the pits fill */; lean.assign(film.mul(0.14)); if (rain) { rou.assign(mix(rou, max(rou.sub(0.1), 0.2), film.mul(select(hard, 1, 0)))); mir.assign(film.mul(up).mul(select(hard, 0.85, 0.5))) }
      If(up.greaterThan(0.2).and(struct.not().or(id.equal(ST.BAND).not())), () => {
        // Puddles lie along the kerb, in the wheel ruts and in hollows: the rule is in puddle.ts, where the wheels ask it too.
        const hol = inf.w.mul(255 / 160).sub(0.5).mul(select(onDeck, 0, 1)), low = hol.clamp(-0.35, 0.5).mul(PUD.hollow).add(n1.z.mul(PUD.blotch)).add(n0.y.mul(PUD.slow)).add(track.mul(PUD.rut)).add(select(hard, float(1.2).sub(edge).clamp(0, 1).mul(PUD.edge), 0)).add(float(0.5).sub(hgt).mul(0.1)).add(wetHold).sub(rain ? retro.mul(PUD.proud) : 0).toVar(), th = mix(float(PUD.half), float(PUD.full), wet.sub(0.5).mul(2)), where = smoothstep(150, 90, dist).mul(rain ? smoothstep(PUD.steep, PUD.level, length(N.xz)) : smoothstep(0.985, 0.998, N.y)).mul(select(road.or(id.greaterThan(10.5)), 1, 0.6)).toVar(); pud.assign(smoothstep(th, th.add(rain ? 0.03 : 0.045), low).mul(where))
        // Round the water the stone is soaked for a hand or two: darker and smoother, and so the edge comes on softly.
        if (rain) { const rim = T(smoothstep(th.sub(0.07), th, low).mul(where)).toVar(); col.mulAssign(float(1).sub(rim.mul(0.3))); rou.assign(mix(rou, min(rou, 0.2), rim)); mir.assign(max(mir, rim)) }
        If(pud.greaterThan(0.01), () => { if (rain) mir.assign(max(mir, pud)); col.assign(mix(col, col.mul(0.55).add(vec3(0.012, 0.01, 0.007)), pud)); rou.assign(mix(rou, float(0.035), pud)); nor.mulAssign(pud.oneMinus()); flatN.assign(pud); lean.mulAssign(pud.oneMinus()); met.mulAssign(pud.oneMinus()) })
        If(T(e.rain).greaterThan(0.01).and(dist.lessThan(30)), () => { // rings where drops land: two grids of cells, each ring lives a second
          const rings = T(ripples(P.xz, e.rain))
          nor.addAssign(rings.mul(vec2(-1, 1)).mul(pud.mul(0.8).add(0.2)).mul(smoothstep(30, 14, dist)))
        })
      })
    })
    // ---- normal in world space
    const k3 = mix(float(0.25), float(1), smoothstep(90, 20, dist)), nx = nor.x.mul(k3), ny = nor.y.mul(k3), T3 = T(select(struct.or(side), select(abs(N.y).greaterThan(0.9), vec3(1, 0, 0), normalize(cross(vec3(0, 1, 0), N))), vec3(1, 0, 0))).toVar(), B3 = T(select(struct.or(side), cross(N, T3), vec3(0, 0, -1))).toVar(), base = T(mix(N, vec3(0, 1, 0), flatN.mul(0.96)))
    // Seen low over wet stone only the slopes facing the eye throw light back, so the sheen shows higher sky, drawn out along the view.
    const bend = vec3(dir.x, 0, dir.z).mul(lean).mul(float(1).sub(dir.y).clamp(0, 1)); gNor.assign(normalize(base.add(T3.mul(nx)).add(B3.mul(ny)).add(bend)))
    const occ = vA.y.mul(ao); gAo.assign(mix(occ, max(occ, 0.75), pud)); gCol.assign(col.mul(mix(float(1), vA.y, 0.35))); gRou.assign(rou.clamp(0.03, 1)); gMet.assign(met); gEye.assign(dir); if (city) gMir.assign(mir.mul(smoothstep(140, 90, dist))); else if (rain) gMir.assign(mir.mul(select(onDeck, 0.35, 1)))
    // Glass beads in road paint throw the rider's own lamp straight back.
    if (!off.has('nonight')) If(retro.greaterThan(0.01).and(u.head.greaterThan(0.01)), () => { const L = T(P).sub(u.headPos), l = length(L), c = dot(L.div(max(l, 0.1)), u.headDir); emi.addAssign(col.mul(retro).mul(u.head).mul(smoothstep(0.90, 0.985, c)).mul(float(26).div(l.mul(l).mul(0.22).add(22))).mul(pud.oneMinus())) })
    // ---- night. No lamp is a real light: pools come from the map of lamps the props system paints, the rest is one floor of light.
    if (!off.has('nonight')) If(T(e.night).greaterThan(0.01), () => {
      const n = T(e.night), rough = gRou, look = T(gNor), tar = T(tarNight(id, deck ? vB.w.greaterThan(0.9) : bool(false), dir.y)), alb = T(gCol).mul(met.oneMinus()).mul(tarDay(id)).mul(dark ? float(1) : tar).toVar(), under = dark ? T(shade.light(P)).toVar() : float(1), pool = T(lampLight(P, look, n)).mul(dark ? tar : float(1)).mul(under).toVar()
      const city = T(CITY).mul(T(under).mul(0.6).add(0.4)).mul(n).mul(look.y.mul(0.35).add(0.65)).mul(gAo)
      // Plants lose their colour first; signal paint is made to keep it.
      const lit = T(pool.mul(mix(float(1), gAo, 0.5)).mul(0.6).add(city)).toVar(), lawn = id.equal(SURF.grass).or(id.equal(SURF.median)), plant = lawn.select(0.5, id.equal(SURF.scrub).select(0.25, 0))
      alb.mulAssign(lawn.select(0.6, 1)); emi.addAssign(dimLight(mix(alb, vec3(dot(alb, vec3(0.2126, 0.7152, 0.0722))), plant), lit, max(painted, retro).mul(0.6)))
      gCol.assign(mix(vec3(1.02, 0.96, 0.84).mul(dot(gCol, vec3(0.2126, 0.7152, 0.0722))), gCol, float(1).sub(n.mul(0.4).mul(max(painted, retro).mul(0.6).oneMinus())))) // what the night sky lights has hardly any colour left
      // Lamp heads mirrored in a wet or worn road: follow the mirrored ray up to 9 m and read the lamp map there. Low rays travel far for each metre up, which draws the long streaks by itself.
      const shine = smoothstep(0.62, 0.05, rough).toVar()
      If(shine.greaterThan(0.02).and(N.y.greaterThan(0.8)), () => {
const R = T(dir.negate().reflect(normalize(vec3(0, 1, 0).add(look.sub(N).mul(0.3)))) /* level water: the packed normals of the mesh step by half a degree, and a low ray would show every step */).toVar(), F = float(0.02).add(pow(float(1).sub(max(dir.y, 0)), 5).mul(0.6)), run = T(R.xz.div(max(R.y, 0.1))).toVar()
        // Three heights along the ray: a film of water is never flat, so a lamp smears towards the eye. Cubed, so that only the lamp itself shows, not its whole pool.
        const at = (h: number) => { const l = T(lampLight(T(P).add(vec3(run.x.mul(h), 0, run.y.mul(h))), vec3(0, 1, 0), n)).mul(0.62).min(1); return l.mul(l).mul(l) }
        emi.addAssign(at(6).mul(0.3).add(at(9).mul(0.45)).add(at(14).mul(0.25)).mul(F).mul(shine).mul(mix(float(2.4), float(0.9), pud)).mul(smoothstep(0.02, 0.1, R.y)))
      })
      // The rider's own lamp on the road: a bright patch 6 to 12 m ahead with a cut-off above, thin far out.
      If(u.head.greaterThan(0.01).and(dist.lessThan(70)), () => {
        const L = T(P).sub(u.headPos).toVar(), l = length(L).toVar(), d = T(L.div(max(l, 0.1))).toVar(), ahead = dot(d.xz, u.headDir.xz), across = d.x.mul(u.headDir.z).sub(d.z.mul(u.headDir.x)), cone = exp(across.mul(across).mul(-14)).mul(smoothstep(0.2, 0.75, ahead)), low = smoothstep(0.012, -0.03, d.y).mul(smoothstep(-0.62, -0.2, d.y).mul(0.85).add(0.15))
        emi.addAssign(alb.mul(vec3(1, 0.95, 0.86)).mul(u.head).mul(cone.mul(low)).mul(float(150).div(l.mul(l).add(60))))
      })
    })
    gEmi.assign(emi); void dir; void pow; void clamp; void cos; void close
    return vec4(gCol, 1)
  })
  // ---- the same ground from more than about 200 m: one colour a surface, the slow drift, paint, stripes, wet and night. No texture layers.
  const Tm = uniformArray(looks.map((l, k) => { const c = meanColour(k); return new Vector4(c[0], c[1], c[2], Math.min(1, LAYER_OF[l.a].rough * (l.rough ?? 1))) }), 'vec4').setGroup(renderGroup) as any, dustC = meanColour(SURF.shoulder)
  const mCol = T(property('vec3', 'mCol')), mEmi = T(property('vec3', 'mEmi')), mRou = T(property('float', 'mRou')), mNor = T(property('vec3', 'mNor')), mEye = T(property('vec3', 'mEye')), mid = lit({ col: mCol, nor: mNor, rou: mRou, ao: float(1), met: float(0), eye: mEye }, 'ground-mid')
  const farMain = Fn(() => {
    const raw = T(floor(vA.x.mul(255).add(0.5))).toVar(), over = T(raw.greaterThan(31.5)).toVar(), id = T(select(over, floor(vA.w.mul(255).add(0.5)), raw)).toVar(), t = T(Tm.element(int(id))).toVar(), N = T(normalize(vN)).toVar(), col = T(t.xyz).toVar(), dist = T(length(T(cameraPosition).sub(vP))).toVar()
    const edge = min(vB.x, float(1).sub(vB.x)).mul(vB.y).mul(32), paint = over.and(raw.lessThan(35.5)), high = vB.w.greaterThan(0.5), tar = id.greaterThan(0.5).and(id.lessThan(2.5))
    col.mulAssign(select(vB.w.greaterThan(0.9).and(tar), vec3(...DECK), vec3(1)))
    if (aerial) col.mulAssign(select(id.equal(SURF.asphalt).and(vB.w.greaterThan(0.05)).and(vB.w.lessThan(0.5)), vB.w.mul(4), 1))
    col.assign(mix(col, vec3(dustC[0], dustC[1], dustC[2]), smoothstep(0.7, 0.1, edge).mul(high.select(0.17, 0.55)).mul(id.greaterThan(0.5).and(id.lessThan(3.5)).select(1, 0))))
    col.assign(select(id.equal(SURF.kerb_yb).or(id.equal(SURF.kerb_bw)), kerbCol(step(0.5, fract(vB.x.mul(64)))).mul(0.85), col))
    col.assign(select(id.equal(ST.CHEVRON).or(id.equal(ST.STRIPES)).and(vC.y.mul(64).lessThan(0.86)), barCol(mix(float(0.5), step(0.5, fract(vC.x.mul(64).add(id.equal(ST.CHEVRON).select(abs(vC.y.mul(64).sub(0.42)), 0)).div(1.5))), smoothstep(500, 250, dist))).mul(0.85), col))
    col.assign(select(paint, mix(col, paintCol(raw.greaterThan(33.5).select(1, 0)), float(0.85).sub(vA.z.mul(0.5)).mul(raw.greaterThan(34.5).select(0, 1))), col))
    col.mulAssign(drift(vec2(vP.x, vP.z.negate())).mul(mix(float(1), vA.y, 0.6)))
    const wet = T(e.wet), up = smoothstep(0.75, 0.97, N.y), n = T(e.night), alb = T(col.mul(mix(float(1), float(0.6), smoothstep(0, 0.45, wet).mul(up)))).toVar()
    mNor.assign(N); mEye.assign(normalize(T(cameraPosition).sub(vP))); mCol.assign(alb); mRou.assign(mix(t.w, float(0.42), smoothstep(0, 0.5, wet).mul(up))); mEmi.assign(select(id.equal(ST.LIGHT), vec3(1, 0.93, 0.8).mul(3.2), dimLight((dark ? alb : alb.mul(tarNight(id, vB.w.greaterThan(0.9), mEye.y))).mul(tarDay(id)), T(T(lampLight(vP, N, n)).mul(dark ? tarNight(id, vB.w.greaterThan(0.9), mEye.y).mul(0.6) : 0.6).add(CITY.mul(n))).toVar())))
    return vec4(mCol, 1)
  })
  mid.positionNode = m.positionNode; mid.colorNode = farMain(); mid.roughnessNode = mRou; mid.emissiveNode = mEmi; mid.normalNode = transformNormalToView(normalize(vN))
  const md = lit(surf, 'ground-deck'); for (const [t, deck] of [[m, false], [md, true]] as const) { t.colorNode = main(deck)(); t.roughnessNode = gRou; t.metalnessNode = gMet; if (std) t.aoNode = gAo; t.emissiveNode = gEmi; t.normalNode = transformNormalToView(gNor) }
  return { ground: m, deck: md, mid, u, shade: dark ? shade : null, info: infoTex, drift, full: on => late.set(on), setNoise: d => { (noiseTex.image as any).data = d; noiseTex.needsUpdate = true } }
}
