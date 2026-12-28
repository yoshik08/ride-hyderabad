// Things the game layer puts in the street: the twelve hidden finds, the ghost of your best run, and the auto that follows you.
import { letGo } from '../core/upload'
import { BufferAttribute, BufferGeometry, Color, Euler, Group, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, Quaternion, Vector3, type Material } from 'three/webgpu'
import { abs, attribute, cameraPosition, dot, normalWorld, normalize, positionWorld, uniform, vec3, vec4 } from 'three/tsl'
import type { Ctx } from '../core/types'
import { Mesher, type V3 } from '../core/mesh'
import { TEX } from '../core/texindex'
import type { Vehicle } from './route.ts'

const steel = (m: Mesher) => m.look({ col: 0xc3c7c9, rough: 0.28, metal: 0.95, age: 0.1 }), plain = (m: Mesher, col: number, rough = 0.7) => m.look({ col, rough, age: 0.15 })
const hoop = (m: Mesher, c: V3, r: number, t: number, axis: 'x' | 'y' | 'z', from = 0, to = 360, n = 14) => { for (let i = 0; i < n; i++) { const a = (from + (to - from) * i / n) * Math.PI / 180, b = (from + (to - from) * (i + 1) / n) * Math.PI / 180, p = (q: number): V3 => axis === 'x' ? [c[0], c[1] + Math.cos(q) * r, c[2] + Math.sin(q) * r] : axis === 'y' ? [c[0] + Math.cos(q) * r, c[1], c[2] + Math.sin(q) * r] : [c[0] + Math.cos(q) * r, c[1] + Math.sin(q) * r, c[2]]; m.bar(p(a), p(b), t, t, 6) } }
/** `lift`: metres above the ground at its foot. Sizes are real ones, small things a little larger so that they can be seen from a saddle. */
export const FINDS: Record<string, { lift: number; build: (m: Mesher) => void }> = {
  tiffin: { lift: 0, build: m => { m.look({ tex: TEX.granite_rock, tri: true, rough: 0.95 }).push().turn(20).lathe(0, 0, 0, [[0.4, -0.15], [0.44, 0.02], [0.42, 0.14], [0.34, 0.26], [0.2, 0.335], [0, 0.35]], 18).pop(); m.push().move(0.03, -0.128, 0); steel(m); for (let i = 0; i < 3; i++) m.lathe(0, 0.47 + i * 0.085, 0, [[0.086, 0], [0.09, 0.006], [0.09, 0.072], [0.094, 0.078], [0.086, 0.084]], 20); m.lathe(0, 0.725, 0, [[0.088, 0], [0.08, 0.016], [0.02, 0.024], [0, 0.024]], 20); m.bar([-0.105, 0.47, 0], [-0.105, 0.8, 0], 0.006).bar([0.105, 0.47, 0], [0.105, 0.8, 0], 0.006).bar([-0.105, 0.8, 0], [0.105, 0.8, 0], 0.011); m.pop() } },
  kite: { lift: 0.9, build: m => { m.push().tilt(-62).turn(12); for (const s of [1, -1]) { plain(m, 0xd8261c); const a: V3 = [0, 0, -0.34], b: V3 = [0.34, 0.03, 0], c: V3 = [0, 0, 0.36], d: V3 = [-0.34, 0.03, 0]; if (s > 0) m.quad(c, b, a, d); else m.quad(d, a, b, c) } plain(m, 0xb79a63).bar([0, 0.012, -0.34], [0, 0.012, 0.38], 0.005).bar([-0.34, 0.036, 0], [0, 0.075, 0.03], 0.004).bar([0, 0.075, 0.03], [0.34, 0.036, 0], 0.004); plain(m, 0xf2c21a); m.quad([-0.07, 0.004, 0.52], [0.07, 0.004, 0.52], [0, 0.006, 0.36], [0, 0.006, 0.36]); m.pop() } },
  ball: { lift: 0, build: m => { const s: [number, number][] = []; for (let i = 0; i <= 10; i++) { const a = -Math.PI / 2 + i / 10 * Math.PI; s.push([Math.cos(a) * 0.05, 0.05 + Math.sin(a) * 0.05]) } plain(m, 0xc8d63a, 0.95).lathe(0, 0, 0, s.slice(0, 6), 18); plain(m, 0xc9281e, 0.35).lathe(0, 0, 0, s.slice(5), 18) } },
  cassette: { lift: 0, build: m => { m.push().move(0, 0.055, 0).tilt(-70); plain(m, 0x2a2826, 0.4).box(0, 0, 0, 0.15, 0.018, 0.096, ''); plain(m, 0xe9dcc0).box(0, 0.018, -0.008, 0.132, 0.0015, 0.062); plain(m, 0xd9612a).box(0, 0.0195, -0.03, 0.132, 0.001, 0.012); plain(m, 0x111111, 0.3).box(0, 0.0195, 0.002, 0.07, 0.001, 0.024); steel(m); for (const x of [-0.021, 0.021]) m.lathe(x, 0.0205, 0.002, [[0.009, 0], [0.009, 0.001], [0, 0.001]], 10); m.pop(); plain(m, 0x8f7d6c, 0.95).box(0, 0, -0.05, 0.2, 0.05, 0.08) } },
  keyboard: { lift: 0, build: m => { m.push().turn(24).tilt(-8); plain(m, 0xd8d2c0, 0.55); const b = 0.05, t = 0.036, h = 0.034; m.quad([-b, 0, b], [b, 0, b], [t, h, t], [-t, h, t]).quad([b, 0, b], [b, 0, -b], [t, h, -t], [t, h, t]).quad([b, 0, -b], [-b, 0, -b], [-t, h, -t], [t, h, -t]).quad([-b, 0, -b], [-b, 0, b], [-t, h, t], [-t, h, -t]).quad([-t, h, t], [t, h, t], [t, h, -t], [-t, h, -t]); plain(m, 0xa8322a); const w = (x: number, z: number, a: number, c: number) => m.box(x, h, z, a, 0.0012, c); /* E s c in small bars */ w(-0.022, -0.01, 0.003, 0.02); w(-0.017, -0.0185, 0.012, 0.003); w(-0.018, -0.01, 0.009, 0.003); w(-0.017, -0.0015, 0.012, 0.003); w(0, -0.011, 0.011, 0.003); w(0, -0.0065, 0.011, 0.003); w(0, -0.0015, 0.011, 0.003); w(-0.004, -0.009, 0.003, 0.005); w(0.004, -0.004, 0.003, 0.005); w(0.017, -0.011, 0.011, 0.003); w(0.017, -0.0015, 0.011, 0.003); w(0.013, -0.006, 0.003, 0.011); m.pop() } },
  bangles: { lift: 0, build: m => { plain(m, 0x7c2f3e).box(0, 0, 0, 0.22, 0.05, 0.1, 'b'); plain(m, 0xd8a53a, 0.4).box(0, 0.05, 0, 0.2, 0.002, 0.08); const G = [0x1f7a3d, 0x2fa35a, 0x0f5c3a, 0x57b86b, 0x8ccf4d, 0x1b8f7a]; for (let i = 0; i < 12; i++) { m.look({ col: G[i % 6], rough: 0.2, age: 0 }); hoop(m, [-0.088 + i * 0.016, 0.085, 0], 0.034, 0.0045, 'x') } } },
  bus: { lift: 0, build: m => { plain(m, 0xb3261c, 0.35).box(0, 0.035, 0, 0.1, 0.14, 0.27, ''); plain(m, 0xf0e6cf, 0.4).box(0, 0.1, 0, 0.102, 0.012, 0.272, '').box(0, 0.175, 0, 0.096, 0.006, 0.262); plain(m, 0x1c2a30, 0.15); for (const x of [-0.0506, 0.0506]) for (const y of [0.065, 0.122]) for (let i = 0; i < 5; i++) m.box(x, y, -0.1 + i * 0.05, 0.001, 0.028, 0.038, ''); m.box(0, 0.12, -0.1356, 0.08, 0.034, 0.001, '').box(0, 0.06, -0.1356, 0.08, 0.034, 0.001, ''); plain(m, 0x151515); for (const x of [-0.045, 0.045]) for (const z of [-0.085, 0.085]) m.bar([x - 0.008, 0.028, z], [x + 0.008, 0.028, z], 0.028, 0.028, 14, true) } },
  boat: { lift: 0.01, build: m => { plain(m, 0xf4f1e6, 0.9); const L = 0.13, w = 0.045, h = 0.06; for (const s of [1, -1]) { const a: V3 = [0, 0.004, L * 0.55], b: V3 = [0, 0.004, -L * 0.55], c: V3 = [s * w, h, -L], d: V3 = [s * w, h, L]; if (s > 0) m.quad(a, b, c, d).quad(d, c, b, a); else m.quad(b, a, d, c).quad(c, d, a, b) } for (const s of [1, -1]) { const p: V3 = [s * 0.004, 0.012, 0.06], q: V3 = [s * 0.004, 0.012, -0.06], t: V3 = [0, 0.125, 0]; if (s > 0) m.quad(p, q, t, t); else m.quad(q, p, t, t) } plain(m, 0x3a5fb0); for (let i = 0; i < 4; i++) m.bar([0.02 + i * 0.006, 0.026 + i * 0.008, -0.05], [0.02 + i * 0.006, 0.026 + i * 0.008, 0.05], 0.0008, 0.0008, 4) } },
  robot: { lift: 0, build: m => { m.look({ col: 0xe7e9ea, rough: 0.35, age: 0 }); m.box(0, 0.06, 0, 0.1, 0.1, 0.075, '').box(0, 0.172, 0, 0.085, 0.062, 0.07, ''); m.look({ col: 0x2ad0ff, rough: 0.2, glow: 0.8, age: 0 }).box(-0.02, 0.196, -0.0355, 0.016, 0.016, 0.001, '').box(0.02, 0.196, -0.0355, 0.016, 0.016, 0.001, ''); m.look({ col: 0xff8a1f, rough: 0.4, age: 0 }).box(0, 0.09, -0.038, 0.04, 0.03, 0.001, '').lathe(0, 0.262, 0, [[0, 0], [0.009, 0.004], [0.009, 0.014], [0, 0.018]], 8); plain(m, 0x3a3f44, 0.5).bar([0, 0.234, 0], [0, 0.264, 0], 0.003).box(-0.028, 0, 0, 0.034, 0.06, 0.05, '').box(0.028, 0, 0, 0.034, 0.06, 0.05, '').bar([-0.055, 0.145, 0], [-0.075, 0.075, -0.01], 0.01, 0.01, 8, true).bar([0.055, 0.145, 0], [0.1, 0.215, -0.01], 0.01, 0.01, 8, true) } },
  feather: { lift: 0.02, build: m => { m.push().turn(35); for (let i = 0; i < 12; i++) { const z = -0.12 + i * 0.02, w = 0.024 * Math.sin((i + 1) / 13 * Math.PI) ** 0.6; plain(m, i < 4 ? 0x1b3fa8 : i < 8 ? 0x2f9fd8 : 0x1d5fc4, 0.45); m.quad([-w, 0.012, z + 0.022], [0, 0.004, z + 0.022], [0, 0.004, z], [-w, 0.012, z]).quad([0, 0.004, z + 0.022], [w, 0.012, z + 0.022], [w, 0.012, z], [0, 0.004, z]) } plain(m, 0xefe9da).bar([0, 0.006, -0.12], [0, 0.004, 0.19], 0.0022, 0.0014, 5); m.pop() } },
  diya: { lift: 0, build: m => { plain(m, 0xa4522b, 0.9).lathe(0, 0, 0, [[0.03, 0], [0.055, 0.02], [0.068, 0.042], [0.06, 0.044], [0.045, 0.03], [0, 0.028]], 18); plain(m, 0xd9a72b, 0.15).lathe(0, 0.034, 0, [[0.05, 0], [0, 0.0006]], 14); m.look({ col: 0xffb84a, rough: 0.5, glow: 1, age: 0 }).lathe(0.05, 0.044, 0, [[0, 0], [0.009, 0.012], [0.007, 0.028], [0, 0.052]], 8) } },
  chappal: { lift: 0, build: m => { const P: [number, number][] = []; for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2, z = -Math.cos(a) * 0.14, x = Math.sin(a) * (0.042 + 0.012 * Math.cos(a) - 0.008 * Math.cos(2 * a)); P.push([x, z]) } m.push().turn(-28); plain(m, 0x2455a4).prism(P, 0, 0.012); plain(m, 0xf2efe6).prism(P, 0.012, 0.02); plain(m, 0x2455a4, 0.5); const t: V3 = [0.004, 0.022, -0.085]; m.bar(t, [0.004, 0.045, -0.055], 0.005).bar([0.004, 0.045, -0.055], [-0.04, 0.02, 0.03], 0.006, 0.005).bar([0.004, 0.045, -0.055], [0.042, 0.02, 0.03], 0.006, 0.005); m.pop() } },
}
export class Find {
  readonly group = new Group(); id = ''; private meshes: Mesh[] = []; private ctx: Ctx
  constructor(ctx: Ctx) { this.ctx = ctx; this.group.name = 'game-find'; this.group.visible = false; ctx.scene.add(this.group) }
  /** Things face the rider who comes along the road, a little to one side. */
  show(id: string, x: number, y: number, z: number, heading: number) {
    if (id !== this.id) { for (const k of this.meshes) { this.group.remove(k); letGo(k) } const m = new Mesher(); FINDS[id].build(m); this.meshes = this.ctx.mats.meshes(m.out(), 'game-find'); for (const k of this.meshes) this.group.add(k); this.id = id }
    const g = this.group; g.visible = true; g.position.set(x, y + FINDS[id].lift, z); g.rotation.y = -heading + (id === 'kite' ? 0 : Math.PI - 0.55); g.scale.setScalar(1); g.updateMatrix(); g.matrixAutoUpdate = false; g.updateMatrixWorld(true)
  }
  /** 1 = there, 0 = gone */
  shrink(k: number) { const g = this.group; if (k <= 0) { g.visible = false; return } g.scale.setScalar(Math.max(0.01, k)); g.updateMatrix(); g.updateMatrixWorld(true) }
  hide() { this.group.visible = false }
}

/** A rider made of light. Rough on purpose: it is a memory, not a person. */
function figure(motor: boolean) {
  const m = new Mesher(), R = motor ? 0.27 : 0.34, a = motor ? 0.64 : 0.52; m.look({ col: 0xffffff })
  for (const z of [-a, a]) hoop(m, [0, R, z], R - 0.03, motor ? 0.05 : 0.022, 'x', 0, 360, 20)
  if (motor) m.bar([0, 0.42, 0.62], [0, 0.4, -0.12], 0.17, 0.14, 10, true).bar([0, 0.36, -0.1], [0, 0.34, -0.42], 0.05, 0.05, 8).bar([0, 0.34, -0.46], [0, 0.95, -0.42], 0.11, 0.07, 10, true).bar([-0.32, 1.02, -0.36], [0.32, 1.02, -0.36], 0.022, 0.022, 8, true)
  else m.bar([0, R, a], [0, 0.78, 0.18], 0.018).bar([0, 0.78, 0.18], [0, 0.8, -0.3], 0.02).bar([0, 0.28, 0.02], [0, 0.78, -0.32], 0.022).bar([0, 0.28, 0.02], [0, 0.92, 0.22], 0.02).bar([0, R, -a], [0, 0.95, -0.34], 0.018).bar([-0.27, 1.0, -0.36], [0.27, 1.0, -0.36], 0.018, 0.018, 8, true).bar([0, 0.93, 0.34], [0, 0.95, 0.1], 0.06, 0.03, 8, true)
  const hip = motor ? 0.72 : 0.98, hz = motor ? 0.2 : 0.2, sh = motor ? 1.24 : 1.42, sz = motor ? 0.1 : -0.04
  m.bar([0, hip, hz], [0, sh, sz], 0.15, 0.19, 12, true).lathe(0, sh + 0.12, sz - 0.05, [[0, 0], [0.09, 0.03], [0.125, 0.13], [0.1, 0.24], [0, 0.28]], 14)
  for (const s of [-1, 1]) { m.bar([s * 0.19, sh - 0.05, sz], [s * 0.25, sh - 0.27, sz - 0.18], 0.05, 0.04, 8, true).bar([s * 0.25, sh - 0.27, sz - 0.18], [s * 0.25, 1.03, -0.35], 0.04, 0.035, 8, true); const ky = motor ? 0.62 : s > 0 ? 0.76 : 0.58, kz = motor ? -0.16 : -0.14, fy = motor ? 0.32 : s > 0 ? 0.4 : 0.16; m.bar([s * 0.09, hip, hz], [s * 0.12, ky, kz], 0.075, 0.06, 8, true).bar([s * 0.12, ky, kz], [s * 0.11, fy, kz + 0.14], 0.055, 0.04, 8, true) }
  const b = m.out()[0], g = new BufferGeometry(), n = new Float32Array(b.nv * 3); for (let i = 0; i < b.nv; i++) for (let k = 0; k < 3; k++) n[i * 3 + k] = b.att[i * 16 + k] / 127
  g.setAttribute('position', new BufferAttribute(b.pos, 3)); g.setAttribute('normal', new BufferAttribute(n, 3)); g.setIndex(new BufferAttribute(b.index, 1)); return g
}
export class GhostRider {
  readonly mesh: Mesh; private g: Partial<Record<'cycle' | 'motor', BufferGeometry>> = {}; private fade = uniform(0); private e = new Euler(0, 0, 0, 'YXZ')
  constructor(ctx: Ctx) {
    const m = new MeshBasicNodeMaterial(), U = ctx.env.u as any, rim = abs(dot(normalize(normalWorld as any), normalize((cameraPosition as any).sub(positionWorld)))).oneMinus() as any
    m.name = 'game-ghost'; m.transparent = true; m.depthWrite = false; m.fog = false; m.colorNode = vec4(vec3(0.55, 0.88, 1).mul((U.night as any).mul(-0.3).add(1.1)).div(U.exposure), rim.pow(1.6).mul(0.62).add(0.1).mul(this.fade)) as any
    this.mesh = new Mesh(new BufferGeometry(), m); this.mesh.name = 'game-ghost'; this.mesh.visible = false; this.mesh.matrixAutoUpdate = false; this.mesh.renderOrder = 1490; this.mesh.frustumCulled = false; ctx.scene.add(this.mesh)
  }
  show(veh: Vehicle, x: number, y: number, z: number, heading: number, lean: number, alpha: number) {
    const k = veh === 'cycle' ? 'cycle' : 'motor', o = this.mesh; o.geometry = this.g[k] ??= figure(k === 'motor'); o.visible = alpha > 0.02; this.fade.value = alpha
    o.position.set(x, y, z); this.e.set(0, -heading * Math.PI / 180, -lean, 'YXZ'); o.quaternion.setFromEuler(this.e); o.updateMatrix(); o.matrixWorld.copy(o.matrix)
  }
  hide() { this.mesh.visible = false }
}

/** The lost auto: the same model the traffic uses (public/assets/vehicles/auto.glb), fetched when somebody first asks for help, merged into one draw. */
export class Auto {
  readonly group = new Group(); ready = false; private asked = false; private ctx: Ctx
  constructor(ctx: Ctx) { this.ctx = ctx; this.group.name = 'game-auto'; this.group.visible = false; this.group.matrixAutoUpdate = false; ctx.scene.add(this.group) }
  async load() {
    if (this.asked) return; this.asked = true
    try {
      const [{ GLTFLoader }, { MeshoptDecoder }, bytes] = await Promise.all([import('three/addons/loaders/GLTFLoader.js'), import('three/addons/libs/meshopt_decoder.module.js'), this.ctx.assets.bin('assets/vehicles/auto.glb')])
      const l = new GLTFLoader(); l.setMeshoptDecoder(MeshoptDecoder as any); const gltf = await l.parseAsync(bytes, ''), root = gltf.scene.getObjectByName('lod1') ?? gltf.scene; root.updateMatrixWorld(true)
      const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [], v = new Vector3(), q = new Quaternion(), c = new Color(), paint = new Color(0xe9a80f), dark = new Color(0x0c1114); root.getWorldQuaternion(q)
      root.traverse(o => { const M = o as Mesh; if (!M.isMesh) return; const g = M.geometry, p = g.getAttribute('position'), n = g.getAttribute('normal'), k = g.getAttribute('color'), mat = M.material as Material & { color?: Color }, name = mat.name, at = pos.length / 3, base = name === 'paint' ? paint : name === 'glass' ? dark : mat.color ?? c.set(0xffffff), rough = name === 'glass' ? 0.12 : name === 'paint' ? 0.4 : 0.7
        for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(M.matrixWorld); pos.push(v.x, v.y, v.z); v.fromBufferAttribute(n, i).transformDirection(M.matrixWorld); nor.push(v.x, v.y, v.z); col.push(base.r * (k ? k.getX(i) : 1), base.g * (k ? k.getY(i) : 1), base.b * (k ? k.getZ(i) : 1), rough) }
        const I = g.index; if (I) for (let i = 0; i < I.count; i++) idx.push(at + I.getX(i)); else for (let i = 0; i < p.count; i++) idx.push(at + i) })
      const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setAttribute('look4', new BufferAttribute(new Float32Array(col), 4)); g.setIndex(pos.length / 3 < 65536 ? new BufferAttribute(new Uint16Array(idx), 1) : new BufferAttribute(new Uint32Array(idx), 1))
      const m = new MeshStandardNodeMaterial(), a = attribute<'vec4'>('look4', 'vec4') as any; m.name = 'game-auto'; m.colorNode = vec4(a.xyz, 1) as any; m.roughnessNode = a.w; m.metalness = 0
      const mesh = new Mesh(g, m); mesh.castShadow = mesh.receiveShadow = true; mesh.layers.enable(1); mesh.matrixAutoUpdate = false; this.group.add(mesh); this.ready = true
    } catch (e) { console.warn('[game] no auto model', e) }
  }
  place(x: number, y: number, z: number, heading: number, slope: number) { const g = this.group; g.visible = this.ready; g.position.set(x, y, z); g.rotation.set(slope, -heading, 0, 'YXZ'); g.updateMatrix(); g.updateMatrixWorld(true) }
  hide() { this.group.visible = false }
}
