// The lakes: Durgam Cheruvu, its neighbours and the ponds. Flat sheets; waves live in the normals. Depth comes from the height lattice.
import { BufferAttribute, BufferGeometry, Box3, DataTexture, Frustum, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshStandardNodeMaterial, NoColorSpace, RedFormat, RepeatWrapping, RGBAFormat, Sphere, UnsignedByteType, Vector3, Vector4 } from 'three/webgpu'
import { isolate, Fn, If, cameraPosition, cameraViewMatrix, clamp, dot, exp, float, max, mix, normalize, positionGeometry, property, sin, smoothstep, sqrt, texture, transformNormalToView, uniform, uniformArray, varying, vec2, vec3, vec4, specularColor, specularColorBlended, specularF90 } from 'three/tsl'
import type { Ctx, System } from '../core/types'
import { ripples } from '../sky/wet'
import { Mirror } from './mirror'
import { depths, inside, sheet, type Body, type Sheet } from './shape'
import { waveTile } from './waves'
const T = (v: any): any => v
const FULL = 4 // metres of depth in one byte
let bodies: Body[] = [], sheets: Sheet[] = [], meshes: Mesh[] = [], mirror: Mirror | null = null, shown = 0, inWater = false, level = -1e9, asked = false, drops = 0, old = false, turn = 0, fresh = -1
const seen: number[] = []; let share = 0, count = 0, cell = 0, busy = false // part of the picture that shows water, 0 to 1
const mixAmt = uniform(0), mirrorY = uniform(0), mirrorVP = uniform(new Matrix4()), rings = Array.from({ length: 4 }, () => new Vector4(0, 0, -99, 0)), ringU = uniformArray(rings, 'vec4') as any
const fr = new Frustum(), pm = new Matrix4(), ball = new Sphere(new Vector3(), 48)
function material(ctx: Ctx, d: Uint8Array) {
  const g = ctx.ground, e = ctx.env.u as any, wt = waveTile(); const wave = new DataTexture(wt.data, 256, 256, RGBAFormat, UnsignedByteType); wave.wrapS = wave.wrapT = RepeatWrapping; wave.magFilter = LinearFilter; wave.minFilter = LinearMipmapLinearFilter; wave.generateMipmaps = true; wave.colorSpace = NoColorSpace; wave.anisotropy = 8; wave.needsUpdate = true
  const dt = new DataTexture(d as Uint8Array<ArrayBuffer>, g.nx, g.nz, RedFormat, UnsignedByteType); dt.magFilter = dt.minFilter = LinearFilter; dt.colorSpace = NoColorSpace; dt.unpackAlignment = 1; dt.needsUpdate = true
  const m = new MeshStandardNodeMaterial(); m.name = 'lake'; m.metalness = 0; m.transparent = true; m.depthWrite = false
  const P = T(varying(positionGeometry, 'vWp')), wn = T(property('vec3', 'wNor')), wr = T(property('float', 'wRou')), wa = T(property('float', 'wAlp')), sl = T(property('vec2', 'wSlo')), refl = T(property('vec4', 'wRef')), under = T(property('vec3', 'wUnd')), dome = (ctx.scene as any).environmentNode as any
  const waves = texture(wave) as any, deep = texture(dt) as any
  const main = Fn(() => {
    const q = T(vec2(P.x, P.z)).toVar(), V = T(cameraPosition).sub(P).toVar(), dist = T(V.length()).toVar(), t = T(e.time), w = T(e.wind), speed = T(w.length()).toVar(), dir = T(w.div(max(speed, 0.05))).toVar()
    const depth = T(deep.sample(q.sub(vec2(g.x0, g.z0)).div(g.step).add(0.5).div(vec2(g.nx, g.nz))).level(0).x.mul(FULL)).toVar()
    // Wind frame. Four sizes of wave, each running at its own speed (deep water: sqrt(g L / 2 pi)); the tile holds waves of L/2 down to L/24.
    const a = T(vec2(dot(q, dir), dot(q, vec2(dir.y.negate(), dir.x)))).toVar(), s = T(vec2(0)).toVar()
    const size: [number, number, number, number][] = [[2.3, 0.55, 0.3, 0.42], [7.1, 0.95, -0.35, 0.38], [23, 1.6, 0.2, 0.27], [61, 2.4, -0.15, 0.16]]
    for (const [L, c, turn, share] of size) { const co = Math.cos(turn), si = Math.sin(turn), b = vec2(a.x.mul(co).add(a.y.mul(si)), a.y.mul(co).sub(a.x.mul(si))).sub(vec2(t.mul(c), 0)).div(L), k = T(waves.sample(b)).xy.sub(0.5).mul(2 * wt.slope * share); s.addAssign(vec2(k.x.mul(co).sub(k.y.mul(si)), k.x.mul(si).add(k.y.mul(co)))) }
    // Gusts: darker, rougher patches that wander over the lake; calm streaks between them and in the lee of the banks.
    const gust = T(smoothstep(0.32, 0.68, T(waves.sample(a.sub(vec2(t.mul(0.8), 0)).div(vec2(420, 260))).z).mul(0.6).add(T(waves.sample(a.yx.div(vec2(170, 230)).add(t.mul(0.002))).z).mul(0.4)))).toVar(), lee = T(smoothstep(0, 1.8, depth)).toVar()
    // Mean square slope of a small lake: the clean-sea law of Cox and Munk, cut to a third because the wind has only a kilometre to work.
    const rms = T(sqrt(T(speed.mul(0.00512).add(0.003)).mul(0.36))).toVar(), amp = T(rms.mul(mix(float(0.35), float(1.15), gust)).mul(mix(float(0.35), float(1), lee))).toVar(); s.mulAssign(amp); const ws = vec2(dir.x.mul(s.x).sub(dir.y.mul(s.y)), dir.y.mul(s.x).add(dir.x.mul(s.y))).toVar()
    ws.addAssign(T(ripples(q, e.rain)).mul(smoothstep(45, 15, dist)))
    // Rings where something fell in.
    for (let i = 0; i < 4; i++) { const r = T(ringU.element(i)), age = t.sub(r.z).toVar(); If(age.lessThan(9).and(age.greaterThan(0)), () => { const d2 = q.sub(r.xy), l = max(d2.length(), 0.05).toVar(), x = l.sub(age.mul(1.1)).toVar(); ws.addAssign(d2.div(l).mul(sin(x.mul(5.2))).mul(exp(x.mul(x).mul(-0.5))).mul(exp(age.mul(-0.45))).mul(r.w).mul(0.5)) }) }
    const far = T(smoothstep(12, 260, dist)).toVar(); sl.assign(ws.mul(mix(float(1), float(0.55), far))); wn.assign(normalize(vec3(sl.x.negate(), 1, sl.y.negate())))
    // What the texture can no longer show of the waves goes into roughness (Beckmann: alpha squared = 2 x variance of one axis).
    wr.assign(clamp(sqrt(sqrt(amp.mul(amp).mul(mix(float(0.05), float(1), far)).add(0.00002))), 0.05, 0.42))
    // The mirror picture, bent by the slope and smeared upwards with distance, as long reflections are.
    const vs = T(cameraViewMatrix).mul(vec4(sl.x, 0, sl.y, 0)).xyz.toVar(), off = T(vec2(vs.x.mul(0.32), vs.z.mul(-0.5).add(vs.y.mul(0.5)))).mul(mix(float(0.5), float(1), far)).toVar(), mc = T(mirrorVP).mul(vec4(P.x, mirrorY, P.z, 1)), uv = T(mc.xy.div(max(mc.w, 0.001)).mul(vec2(0.5, -0.5)).add(0.5)).toVar() /* through the camera the picture was taken with, so one that is a frame old still lies right on the water */, sm = amp.mul(mix(float(0.05), float(0.42), far)).toVar()
    refl.assign(0)
    if (mirror) If(mixAmt.greaterThan(0.01).and(P.y.sub(mirrorY).abs().lessThan(0.05)), () => { const pic = texture(mirror!.rt.texture) as any, at = (k: number, w2: number) => T(pic.sample(clamp(uv.add(vec2(off.x.negate(), off.y.add(sm.mul(k)))), 0.002, 0.998)).level(0)).mul(w2); refl.assign(at(-0.9, 0.2).add(at(-0.3, 0.3)).add(at(0.3, 0.3)).add(at(0.9, 0.2)).mul(mixAmt)) })
    // Colour under the surface, full of algae, clear for about a hand's depth. Measured against the sunlit stone pitching in the two aerial photos without a colour filter (aerial_view_of_durgam_cheruvu_*.jpg),
    // haze and mirrored sky taken off: 0.055 to 0.075 red, 0.07 to 0.08 green, 0.04 to 0.06 blue. guess: the pitching reflects 0.38.
    const see = exp(depth.mul(-2.6)), body = mix(vec3(0.062, 0.080, 0.055), vec3(0.086, 0.084, 0.056), see).mul(mix(float(0.85), float(1.15), gust)), cosv = max(dot(normalize(V), wn), 0.02), fres = float(1).sub(cosv).pow(5)
    wa.assign(clamp(float(1).sub(see).mul(0.98).add(fres.mul(smoothstep(0, 0.12, depth))), 0, 1).mul(smoothstep(0.0, 0.05, depth)))
    // The mirror stands in for the sky in front of the lake (envNode below), which three.js also takes for the light that falls into the water. That light still comes from the open sky,
    // or the water would turn black wherever a dark crown is mirrored: the difference is given back here. guess: a tenth is lost to what stands on the shore.
    under.assign(vec3(0)); if (dome && !ctx.params.has('blackwater')) If(refl.w.greaterThan(0.004), () => { const open = T(isolate(dome.context({ getUV: () => vec3(0, 1, 0), getTextureLevel: () => float(1) }))).rgb.div(T(e.ambient)).mul(0.9); under.assign(body.mul(open.mul(refl.w).sub(refl.xyz))) })
    return body
  })
  m.colorNode = main(); m.emissiveNode = under as any; m.opacityNode = wa; m.roughnessNode = wr; m.normalNode = transformNormalToView(wn)
  ;(m as any).setupSpecular = () => { T(specularColor).assign(vec3(0.02)); T(specularColorBlended).assign(vec3(0.02)); T(specularF90).assign(0.7) } // water, not glass: seen low, the slopes of the waves show higher and darker sky, so the lake stays below the sky in every photo (durgam_cheruvu_panorama.jpg)
  // Open sky over the lake: the streets' share of the dome does not apply here. In front of it, whatever the mirror saw.
  const sky = (ctx.scene as any).environmentNode; if (sky) m.envNode = T(sky).div(T(e.ambient)).mul(T(refl.w).oneMinus()).add(vec3(refl.xyz)) as any
  return m
}
const sys: System = {
  name: 'water', after: ['ground', 'sky'],
  async init(ctx) {
    const g = ctx.ground; if (!g.nx || ctx.params.has('synth')) return
    const got = await ctx.assets.each<Body[]>('world/water.json').catch(() => null); if (!got) return; bodies = got.flatMap(b => b ?? []); sheets = bodies.map(b => sheet(b)); const d = depths(sheets, g, FULL)
    if (ctx.quality.level >= 2 && !ctx.params.has('nomirror')) { old = ctx.params.get('mirror') === 'old'; mirror = new Mirror(old ? 0.4 : ctx.quality.level === 3 ? 0.4 : 0.25, old ? 14 : ctx.quality.level === 3 ? 16 : 22, ctx.quality.p.samples, (ctx.renderer as any).reversedDepthBuffer, ctx.params.get('mirror') === 'share'); mirror.woods = ctx.params.has('woods') }
    const m = material(ctx, d)
    for (const s of sheets) {
      const geo = new BufferGeometry(); geo.setAttribute('position', new BufferAttribute(s.pos, 3)); const nr = new Int8Array(s.pos.length / 3 * 4); for (let i = 1; i < nr.length; i += 4) nr[i] = 127; geo.setAttribute('normal', new BufferAttribute(nr, 4, true)); geo.setIndex(new BufferAttribute(s.index, 1)); geo.boundingBox = new Box3(new Vector3(s.box[0], s.y - 1, s.box[1]), new Vector3(s.box[2], s.y + 1, s.box[3])); geo.boundingSphere = geo.boundingBox.getBoundingSphere(new Sphere())
      const o = new Mesh(geo, m); o.name = 'lake ' + s.name; o.matrixAutoUpdate = false; o.receiveShadow = true; o.renderOrder = 5; (o as any).occlusionTest = true; const k = meshes.length; seen.push(-99); o.onBeforeRender = (r: any) => { if (r.isOccluded?.(o) !== true) seen[k] = ctx.frame }; ctx.scene.add(o); meshes.push(o)
    }
    ctx.env.before.push(() => reflectNow(ctx)); ctx.bus.on('splash', e => { if (Math.abs(e.y - level) < 2.5) ring(ctx, e.x, e.z, e.force) })
  },
  update(dt, ctx) {
    const p = ctx.player; if (!sheets.length) return
    if (ctx.frame % 10 === 0) { level = -1e9; for (let i = 0; i < sheets.length; i++) { const s = sheets[i]; if (p.x > s.box[0] && p.x < s.box[2] && p.z > s.box[1] && p.z < s.box[3] && inside(bodies[i], p.x, p.z)) level = s.y } }
    const now = level > -1e8 && p.y < level - 0.25 && p.mode !== 'free'; if (now && !inWater) { const f = Math.min(4, 0.6 + Math.hypot(p.vx, p.vy, p.vz) * 0.3); ctx.bus.emit('splash', { x: p.x, y: level, z: p.z, force: f }) } else if (now && ctx.frame % 40 === 0 && Math.hypot(p.vx, p.vz) > 0.4) ring(ctx, p.x, p.z, 0.25); inWater = now
    const want = asked ? 1 : 0; shown += (want - shown) * Math.min(1, dt * 6); mixAmt.value = shown < 0.02 ? 0 : shown
  },
  /** The mirror's shaders are made behind the loading screen, water in sight or not: 12 of them, else all in the frame the lake first shows. */
  warm(ctx) { if (mirror && sheets.length) { mirror.render(ctx, sheets[0].y, sheets[0].parts, true); fresh = -1 } },
  stats: () => ({ mirrorDraws: asked ? mirror?.draws ?? 0 : 0, mirrored: mirror?.chosen ?? 0, waterShare: +share.toFixed(3), bodies: sheets.length, splashes: drops }),
}
function ring(ctx: Ctx, x: number, z: number, force: number) { rings[drops++ % 4].set(x, z, ctx.time, Math.min(1.2, 0.3 + force * 0.3)) }
const NX = 16, NY = 10, RAYS = 10, eye = new Vector3(), dirv = new Vector3()
/** How much of the picture is water? A few rays a frame through a 16 by 10 grid, stopped by land and walls; one answer every 16 frames. A sliver behind houses is not worth a second look at the city: there the sky's own reflection serves. */
function look(ctx: Ctx, i: number) {
  const c = ctx.camera, s = sheets[i]; eye.setFromMatrixPosition(c.matrixWorld)
  for (let n = 0; n < RAYS; n++, cell++) {
    if (cell >= NX * NY) { share = share ? share * 0.4 + count / cell * 0.6 : count / cell; cell = count = 0 }
    dirv.set(((cell % NX) + 0.5) / NX * 2 - 1, 1 - (Math.floor(cell / NX) + 0.5) / NY * 2, 0.5).unproject(c).sub(eye); if (dirv.y > -1e-4 * dirv.length()) continue
    const t = (s.y - eye.y) / dirv.y, dx = dirv.x * t, dz = dirv.z * t, x = eye.x + dx, z = eye.z + dz, far = Math.hypot(dx, dz); if (far > 900 || x < s.box[0] || x > s.box[2] || z < s.box[1] || z > s.box[3] || !inside(bodies[i], x, z)) continue
    let free = true; for (let k = 1; k < 7 && free; k++) { const f = k / 7; free = ctx.ground.base(eye.x + dx * f, eye.z + dz * f) < eye.y + (s.y - eye.y) * f + 0.2 } if (free && far > 1) free = ctx.solids.ray(eye.x, eye.y, eye.z, dx / far, dz / far, Math.min(far, 160)) >= Math.min(far, 160) - 0.5; if (free) count++
  }
}
/** Before the frame is drawn: is a lake on screen and near enough to be worth a second look at the city? */
function reflectNow(ctx: Ctx) {
  if (!mirror) return; const c = ctx.camera, e = c.position; pm.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); fr.setFromProjectionMatrix(pm, c.coordinateSystem, (c as any).reversedDepth)
  let best = -1, near = 1e9; for (let i = 0; i < sheets.length; i++) { const s = sheets[i], dx = Math.max(s.box[0] - e.x, 0, e.x - s.box[2]), dz = Math.max(s.box[1] - e.z, 0, e.z - s.box[3]), d = Math.hypot(dx, dz); if (d > 700 || d >= near || e.y < s.y + 0.2 || !meshes[i].visible) continue; const P = s.parts; for (let k = 0; k < P.length; k += 2) { ball.center.set(P[k], s.y, P[k + 1]); if (fr.intersectsSphere(ball)) { best = i; near = d; break } } }
  const hidden = best < 0 || ctx.frame - seen[best] > 12 // the last frames had not one visible pixel of this water
  if (hidden) { asked = busy = false; share = count = cell = 0; fresh = -1; return }
  look(ctx, best); if (!old) busy = share > (busy ? 0.013 : 0.022); asked = old || busy; if (!asked) { fresh = -1; mirror.draws = 0; return }
  // Every second frame is enough: the shader looks the picture up through the camera it was taken with, and waves smear it anyway.
  if (!old && fresh === best && (turn ^= 1)) { mirror.draws = 0; return } fresh = best; mirrorY.value = sheets[best].y; mirror.render(ctx, sheets[best].y, sheets[best].parts); mirrorVP.value.multiplyMatrices(mirror.cam.projectionMatrix, mirror.cam.matrixWorldInverse)
}
export default sys
