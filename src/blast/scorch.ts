// What a burning vehicle does to the ground: a black star that stays, and the flicker of its light around it. Patches that follow the ground, one draw.
import { BufferAttribute, BufferGeometry, CustomBlending, DynamicDrawUsage, Mesh, MeshBasicNodeMaterial, OneFactor, OneMinusSrcAlphaFactor, Sphere, Vector3 } from 'three/webgpu'
import { Fn, attribute, float, mix, sin, smoothstep, varying, vec3, vec4 } from 'three/tsl'
import { LAYER, type Ctx } from '../core/types'
const MOST = 8, K = 9, V = K * K, R = 6.5
export class Scorch {
  readonly mesh: Mesh; private pos = new Float32Array(MOST * V * 3); private look = new Float32Array(MOST * V * 4); private P: BufferAttribute; private L: BufferAttribute; private at = 0; private used = 0; private last = new Float32Array(MOST * 2).fill(-1); private ctx: Ctx
  constructor(ctx: Ctx) {
    this.ctx = ctx; const g = new BufferGeometry(), ix: number[] = []; for (let m = 0; m < MOST; m++) for (let j = 0; j + 1 < K; j++) for (let i = 0; i + 1 < K; i++) { const a = m * V + j * K + i; ix.push(a, a + K, a + 1, a + 1, a + K, a + K + 1) }
    this.P = new BufferAttribute(this.pos, 3); this.L = new BufferAttribute(this.look, 4); this.P.setUsage(DynamicDrawUsage); this.L.setUsage(DynamicDrawUsage); g.setAttribute('position', this.P); g.setAttribute('look', this.L); g.setIndex(ix); g.boundingSphere = new Sphere(new Vector3(), 1e9)
    const m = new MeshBasicNodeMaterial(), E = ctx.env.u as any, q: any = varying(attribute('look', 'vec4') as any); m.name = 'blast-scorch'; m.transparent = true; m.depthWrite = false; m.fog = false; m.polygonOffset = true; m.polygonOffsetFactor = -3; m.polygonOffsetUnits = -3; m.blending = CustomBlending; m.blendSrc = OneFactor; m.blendDst = OneMinusSrcAlphaFactor
    // look: place in the patch -1..1, how black, how bright
    m.colorNode = Fn(() => { const r: any = q.xy.length().mul(R), rays = sin(q.x.mul(17).add(sin(q.y.mul(11)).mul(2))).mul(sin(q.y.mul(19).add(sin(q.x.mul(7)).mul(2)))).mul(.5), black = smoothstep(3.1, .9, r.add(rays)).mul(.88).mul(q.z), glow = float(1).div(r.mul(r).mul(.55).add(1)).mul(smoothstep(R, R * .5, r)).mul(q.w).mul(mix(.05, 1, E.night)); return (vec4 as any)(vec3(.010, .009, .008).mul(black).add(vec3(.62, .22, .045).mul(glow)), black) })() as any
    this.mesh = new Mesh(g, m); this.mesh.name = 'blast-scorch'; this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.mesh.castShadow = this.mesh.receiveShadow = false; this.mesh.layers.set(LAYER.MAIN); this.mesh.renderOrder = 1; this.mesh.visible = false; ctx.scene.add(this.mesh)
  }
  /** A new patch; its number. The oldest makes room. */
  add(x: number, y: number, z: number) { const m = this.at; this.at = (m + 1) % MOST; this.used = Math.max(this.used, m + 1); for (let j = 0; j < K; j++) for (let i = 0; i < K; i++) { const u = i / (K - 1) * 2 - 1, w = j / (K - 1) * 2 - 1, o = m * V + j * K + i, X = x + u * R, Z = z + w * R, h = this.ctx.ground.at(X, Z, y + .6).y; this.pos.set([X, (Math.abs(h - y) < 1.6 ? h : y) + .015, Z], o * 3); this.look.set([u, w, 0, 0], o * 4) } this.last[m * 2] = -1; this.P.needsUpdate = this.L.needsUpdate = true; this.mesh.visible = true; return m }
  set(m: number, black: number, glow: number) { const l = this.last, o = m * 2; if (Math.abs(l[o] - black) < .01 && Math.abs(l[o + 1] - glow) < .012) return; l[o] = black; l[o + 1] = glow; for (let k = m * V; k < (m + 1) * V; k++) { this.look[k * 4 + 2] = black; this.look[k * 4 + 3] = glow } this.L.needsUpdate = true }
}
