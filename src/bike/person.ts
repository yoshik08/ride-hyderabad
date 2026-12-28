// The rider from the people assets (public/assets/people/rider.glb): one mesh for body, bag and both helmets, one for the visor, on the same 32 bones
// and in the same palette as the machine. The file is read by hand because its skin is not used: the bones are posed by rig.ts.
import { build } from './muscle'
import { BufferAttribute, BufferGeometry, DoubleSide, LinearFilter, LinearMipmapLinearFilter, MeshStandardNodeMaterial, NoColorSpace, SRGBColorSpace, Sphere, Texture, Vector3 } from 'three/webgpu'
import { Fn, abs, attribute, bool, cross, dFdx, dFdy, dot, float, frontFacing, highpModelViewMatrix, max, mix, modelNormalMatrix, positionGeometry, positionLocal, positionView, positionViewDirection, positionWorld, select, smoothstep, texture, transformNormalToView, uv, varying, vec2, vec3, vec4 } from 'three/tsl'
import { lampLight } from '../props/lightgrid'
import { dull, fabricTile, FOLD } from '../people/fabric'
import { PARTS } from './cycle'
import { ARM, B, BONES, NB, Rig } from './rig.ts'
import type { Look } from './view'

export type Range = [number, number, number, number]
export interface Person { rig: Rig; geo: BufferGeometry; visor: BufferGeometry | null; /** places in the index: 0 full-face helmet, [0] what the saddle sees (arms, legs, lap), [1] trunk and head, [2] open helmet, [3] end */ range: Range; maps: { color: Texture; normal: Texture; orm: Texture } }
/** bones that would stand in front of the rider's own eyes */ const OWN = new Set<number>([B.spine2, B.chest, B.neck, B.head, B.clavi, B.clavi + ARM])
/** From the saddle the arm begins somewhere between shoulder (0) and elbow (1): `look.arms`, set by `armsFrom` so that the cut lies outside the picture. */ const LOW = .02, HIGH = .86
type Point = { x: number; y: number; z: number }
/** Where to cut a sleeve, shoulder and elbow given as the camera sees them (z back), tan of half the lens: as near to the elbow as the opening is still below the edge
 * of the picture (its rim lies 7.5 cm from the bone, square to it: on an arm that points down and ahead the rim is ahead too, and so higher in the picture). When no place on the arm is, the lowest one. */
export function armsFrom(s: Point, e: Point, tan: number) {
  let best = 9, at = HIGH, y1 = 9; const dx = e.x - s.x, dy = e.y - s.y, dz = e.z - s.z, D = dx * dx + dy * dy + dz * dz || 1, uy = 1 - dy * dy / D, uz = -dy * dz / D, U = .075 / Math.sqrt(Math.max(.05, uy)) // up, square to the arm
  for (let i = 0; i <= 8; i++) { const k = HIGH + (LOW - HIGH) * i / 8, z = s.z + dz * k + Math.min(0, uz * U), y = z > -.04 ? -9 : (s.y + dy * k + uy * U) / -z / tan; if (y < -1.05) return i === 0 || y < -8 ? k : k + (HIGH - LOW) / 8 * Math.max(0, Math.min(1, (-1.05 - y) / (y1 - y))); if (y < best) { best = y; at = k } y1 = y }
  return at
}

/** `small`: pictures at half size, for phones and tablets. */
export async function readPerson(bytes: ArrayBuffer, small = false): Promise<Person> {
  const dv = new DataView(bytes), n = dv.getUint32(12, true), j = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, n))), bin = 28 + n
  const view = (i: number) => { const v = j.bufferViews[i]; return new Uint8Array(bytes, bin + (v.byteOffset ?? 0), v.byteLength) }
  /** accessor as plain numbers; normalised integers become 0..1 or -1..1 */
  const read = (i: number) => {
    const a = j.accessors[i], v = j.bufferViews[a.bufferView], c = ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 } as any)[a.type], [size, get, top] = ({ 5120: [1, 'getInt8', 127], 5121: [1, 'getUint8', 255], 5123: [2, 'getUint16', 65535], 5125: [4, 'getUint32', 1], 5126: [4, 'getFloat32', 1] } as any)[a.componentType], step = v.byteStride ?? c * size, o = bin + (v.byteOffset ?? 0) + (a.byteOffset ?? 0), r = new Float64Array(a.count * c), k = a.normalized ? 1 / top : 1
    for (let e = 0; e < a.count; e++) for (let q = 0; q < c; q++) r[e * c + q] = (dv as any)[get](o + e * step + q * size, true) * k; return r
  }
  // ---- joints: rest rotations are identity, so places simply add up
  const joints: number[] = j.skins[0].joints, up = new Map<number, number>(); j.nodes.forEach((q: any, i: number) => (q.children ?? []).forEach((c: number) => up.set(c, i)))
  const rest = new Float64Array(NB * 3), name = (i: number) => j.nodes[i].name; joints.forEach(i => { const b = BONES.indexOf(name(i)); if (b < 0) throw new Error('bone ' + name(i)); for (let k: number | undefined = i; k !== undefined; k = up.get(k)) { const t = j.nodes[k].translation; if (t) for (let q = 0; q < 3; q++) rest[b * 3 + q] += t[q] } })
  const strong = build(rest), rig = new Rig(rest), bone = joints.map(i => BONES.indexOf(name(i))); for (const [s, h] of [[0, 'handL'], [1, 'handR']] as const) { const e = j.nodes.find((q: any) => q.name === h).extras; if (e?.grip) { const l = Math.hypot(...(e.gripAxis as number[])); rig.grip.set(e.grip, s * 3); rig.knuckle.set(e.gripAxis.map((v: number) => v / l), s * 3) } }
  /** how far down the arm a point lies: 0 trunk and shoulder .. 1 elbow, forearm, hand; hips and legs 1 */
  const show = (b: number, x: number, y: number, z: number) => {
    if (OWN.has(b)) return 0; const s = b >= B.uparm && b <= B.fing ? 0 : b >= B.uparm + ARM && b <= B.fing + ARM ? ARM : -1; if (s < 0) return 1
    const i = (B.uparm + s) * 3, e = (B.fore + s) * 3, dx = rest[e] - rest[i], dy = rest[e + 1] - rest[i + 1], dz = rest[e + 2] - rest[i + 2]; return Math.max(0, Math.min(1, ((x - rest[i]) * dx + (y - rest[i + 1]) * dy + (z - rest[i + 2]) * dz) / (dx * dx + dy * dy + dz * dz)))
  }
  // ---- meshes in one buffer
  const pick = (want: string[]) => {
    let bag = 0
    const P: number[] = [], N: number[] = [], U: number[] = [], J: number[] = [], W: number[] = [], L: number[] = [], near: number[] = [], keep: number[] = [], own: number[] = [], hat: number[] = [], full: number[] = []
    for (const id of want) {
      const q = j.nodes.find((x: any) => x.name === id); if (!q) continue; const p = j.meshes[q.mesh].primitives[0], A = p.attributes, base = P.length / 3, pos = read(A.POSITION), nor = read(A.NORMAL), t = A.TEXCOORD_0 !== undefined ? read(A.TEXCOORD_0) : null, w = read(A.WEIGHTS_0), jo = read(A.JOINTS_0), lo = A._LOOSE !== undefined ? read(A._LOOSE) : null, ix = read(p.indices), m = pos.length / 3
      if (id === 'body' || id === 'backpack') for (let i = 0; i < m; i++) { // the player's build
        let arm = 0, leg = 0; for (let k = 0; k < 4; k++) { const b = bone[jo[i * 4 + k]], v = w[i * 4 + k]; if (b >= B.uparm && b <= B.fing || b >= B.uparm + ARM && b <= B.fing + ARM) arm += v; else if (b >= B.thigh && b < 28) leg += v }
        const o = i * 3, q: [number, number, number] = [pos[o], pos[o + 1], pos[o + 2]], v: [number, number, number] = [nor[o], nor[o + 1], nor[o + 2]]; strong(q, v, Math.min(1, arm), Math.min(1 - arm, leg), id === 'backpack'); pos.set(q, o); nor.set(v, o)
      }
      for (let i = 0; i < m; i++) {
        P.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); N.push(Math.round(nor[i * 3] * 127), Math.round(nor[i * 3 + 1] * 127), Math.round(nor[i * 3 + 2] * 127), 0); U.push(t ? Math.round(t[i * 2] * 65535) : 0, t ? Math.round(t[i * 2 + 1] * 65535) : 0); let top = 0
        for (let k = 0; k < 4; k++) { J.push(bone[jo[i * 4 + k]] + PARTS); W.push(Math.round(w[i * 4 + k] * 255)); if (w[i * 4 + k] > w[i * 4 + top]) top = k } const b = bone[jo[i * 4 + top]], own = id === 'backpack' || id.startsWith('helmet') ? 0 : show(b, pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); near.push(own); L.push(200, Math.round(own * 255), 0, lo ? Math.round(lo[i] * 255) : 0)
      }
      if (id === 'backpack') bag = ix.length // follows the body at the very end of own
      for (let i = 0; i < ix.length; i += 3) { const a = ix[i] + base, b = ix[i + 1] + base, c = ix[i + 2] + base; (id === 'helmet' ? hat : id === 'helmet_full' ? full : Math.max(near[a], near[b], near[c]) <= LOW ? own : keep).push(a, b, c) }
    }
    if (!P.length) return null; const g = new BufferGeometry(), all = [...full, ...keep, ...own, ...hat], n0 = full.length, n1 = n0 + keep.length; g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new BufferAttribute(new Int8Array(N), 4, true)); g.setAttribute('uv', new BufferAttribute(new Uint16Array(U), 2, true)); g.setAttribute('bone', new BufferAttribute(new Uint8Array(J), 4, true)); g.setAttribute('wgt', new BufferAttribute(new Uint8Array(W), 4, true)); g.setAttribute('look', new BufferAttribute(new Uint8Array(L), 4, true))
    g.userData.bag = bag
    g.setIndex(new BufferAttribute(new Uint16Array(all), 1)); g.boundingSphere = new Sphere(new Vector3(0, .8, 0), 2.2); return { g, range: [n0, n1, n1 + own.length, all.length] as Range }
  }
  const main = pick(['body', 'backpack', 'helmet', 'helmet_full'])!, glass = pick(['visor'])
  // ---- pictures
  const pic = async (i: number, srgb: boolean) => { const T = j.textures[i], im = j.images[T.source ?? T.extensions.EXT_texture_webp.source], blob = new Blob([view(im.bufferView) as any], { type: im.mimeType }), how: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }; let bmp = await createImageBitmap(blob, how)
    if (small) { const b = await createImageBitmap(bmp, { ...how, resizeWidth: bmp.width >> 1, resizeHeight: bmp.height >> 1, resizeQuality: 'high' }).catch(() => null); if (b) { bmp.close(); bmp = b } } const t = new Texture(bmp as any); t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace; t.flipY = false; t.generateMipmaps = true; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t }
  const M = j.materials[0], [color, normal, orm] = await Promise.all([pic(M.pbrMetallicRoughness.baseColorTexture.index, true), pic(M.normalTexture.index, false), pic(M.pbrMetallicRoughness.metallicRoughnessTexture.index, false)])
  return { rig, geo: main.g, visor: glass?.g ?? null, range: main.range, maps: { color, normal, orm } }
}

/** Cloth and skin from the maps, or the visor's glass when there are none. */
export function personMaterial(look: Look, maps: Person['maps'] | null) {
  const m = new MeshStandardNodeMaterial(), E = look.ctx.env.u as any, nor: any = varying(vec3(0, 1, 0), maps ? 'v_pn' : 'v_pnV'); m.name = maps ? 'bike-person' : 'bike-visor'; m.side = DoubleSide; (m as any).setupPositionView = () => (highpModelViewMatrix as any).mul(positionLocal).xyz
  m.positionNode = Fn(() => look.skin(nor, true))() as any; (m as any).castShadowPositionNode = Fn(() => look.skin(null, true))()
  const face: any = select(frontFacing as any, float(1), float(-1)), N: any = (transformNormalToView(nor.normalize()) as any).normalize().mul(face)
  if (!maps) { m.transparent = true; m.depthWrite = false; m.normalNode = N; m.colorNode = vec4(.03, .035, .04, .5) as any; m.roughnessNode = float(.06) as any; m.metalnessNode = float(0) as any; return m }
  const c: any = texture(maps.color, uv()), o: any = texture(maps.orm, uv()), q: any = (texture(maps.normal, uv()) as any).xyz.mul(2).sub(1), wn: any = (modelNormalMatrix as any).mul(nor.normalize()).normalize().mul(face), wet = E.wet as any
  const real = !(look.ctx.params.get('cut') ?? '').split(',').includes('fabric'), tl: any = real ? (texture(fabricTile(), (uv() as any).mul(FOLD)) as any).toVar() : null, cloth: any = smoothstep(.62, .8, o.g)
  // tangents from the screen (Mikkelsen), on the posed surface
  m.normalNode = Fn(() => {
    const n = N.toVar(), px = dFdx(positionView as any) as any, py = dFdy(positionView as any) as any, ux = dFdx(uv()) as any, uy = dFdy(uv()) as any, a: any = cross(py, n), b: any = cross(n, px), T: any = a.mul(ux.x).add(b.mul(uy.x)).toVar(), S: any = a.mul(ux.y).add(b.mul(uy.y)).toVar(), k: any = (max(dot(T, T) as any, dot(S, S) as any) as any).max(1e-20).inverseSqrt()
    const g: any = real ? tl.xy.sub(.5).mul(2).mul(cloth).mul(.35) : vec2(0); return T.mul((q.x as any).add(g.x).mul(k)).add(S.mul((q.y as any).add(g.y).mul(k))).add(n.mul(q.z)).normalize()
  })() as any
  // Matt fibres that catch light at the outline, creases a little darker, and none of the mirror three.js gives everything (0.04, like plastic).
  const rim: any = real ? (float(1) as any).sub(abs(dot(N, positionViewDirection as any) as any)).clamp(0, 1).toVar() : float(0), base = c.rgb.mul((float(1) as any).sub(wet.mul(.3))).mul(real ? mix(float(1), tl.z.sub(.5).mul(.35).add(1).mul(rim.mul(rim).mul(rim).mul(.35).add(.98)), cloth) : float(1))
  // seen from the saddle, the inside of a sleeve is dark cloth, never skin: should an opening get into the picture it reads as a fold
  const skinless: any = select((look.air as any).z.greaterThan(.5).and((frontFacing as any).not()), mix(vec3(.012, .012, .014), base.mul(.2), cloth), base); if (real) dull(m, mix(mix(.03, .018, cloth), float(.04), wet), mix(mix(.8, .3, cloth), float(1), wet)); m.colorNode = vec4(skinless, c.a) as any; m.alphaTest = .5; m.maskNode = (look.air as any).z.lessThan(.5).or((varying((attribute('look', 'vec4') as any).y.sub(select((positionGeometry as any).x.lessThan(0), (look.arms as any).x, (look.arms as any).y)), 'v_arm') as any).greaterThan(0)) as any; m.maskShadowNode = bool(true) as any /* the shadow keeps the whole man */; m.aoNode = o.r; m.roughnessNode = (mix(real ? mix(o.g, (o.g as any).max(.9), cloth) : o.g, o.g.mul(.6), wet) as any).max(.08); m.metalnessNode = float(0) as any
  m.emissiveNode = skinless.mul(lampLight(positionWorld, wn, E.night)).mul(o.r) as any; return m
}
