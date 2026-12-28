// The massings of all places in one mesh per material: 40 places that stand far away are 3 draws instead of 80. A place that comes in detail has its triangles there folded to nothing.
import { letGo } from '../core/upload'
import { BufferAttribute, type Group, type InterleavedBufferAttribute, type Mesh } from 'three/webgpu'
import type { Built } from '../core/mesh'
import { LAYER, type Ctx } from '../core/types'
interface Share { bucket: number; from: number; n: number }
/** Joins buffers of the same layout. `at` is what to add to the positions of each: afterwards they are world metres. */
export function join(list: { b: Pick<Built, 'pos' | 'att' | 'index'>; at: readonly number[] }[]): Built & { from: number[] } {
  let nv = 0, ni = 0; for (const { b } of list) { nv += b.pos.length / 3; ni += b.index.length }
  const pos = new Float32Array(nv * 3), att = new Int8Array(nv * 16), index = new Uint32Array(ni), box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], from: number[] = []; let v = 0, i = 0
  for (const { b, at } of list) { from.push(i); for (let k = 0; k < b.pos.length; k++) { const a = k % 3, w = b.pos[k] + at[a]; pos[v * 3 + k] = w; if (w < box[a]) box[a] = w; if (w > box[a + 3]) box[a + 3] = w }
    att.set(b.att, v * 16); for (let k = 0; k < b.index.length; k++) index[i + k] = b.index[k] + v; v += b.pos.length / 3; i += b.index.length }
  return { pos, att, index, nv, ni, box, from }
}
export class Massings {
  private whole: (Uint32Array | null)[] = [null, null, null]; private index: (BufferAttribute | null)[] = [null, null, null]; private shares = new Map<Group, Share[]>()
  /** Takes the groups whose meshes have the shared far materials out of the scene; one with a material of its own (the painted cable bridge) is left in it. `show` works for both. */
  constructor(ctx: Ctx, groups: Group[]) {
    const M = ctx.mats, shared: unknown[] = [M.solidFar, M.glassFar, M.cut], lists: { g: Group; b: { pos: Float32Array; att: Int8Array; index: Uint16Array | Uint32Array }; at: number[] }[][] = [[], [], []]
    for (const g of groups) { const l = g.children as Mesh[]; if (!l.length || !l.every(k => k.material === shared[k.userData.bucket])) continue
      this.shares.set(g, []); for (const k of l) { const G = k.geometry; lists[k.userData.bucket].push({ g, b: { pos: G.attributes.position.array as Float32Array, att: (G.attributes.normal as InterleavedBufferAttribute).data.array as Int8Array, index: G.index!.array as Uint16Array }, at: k.matrixWorld.elements.slice(12, 15) }) } }
    const all = lists.map(l => join(l as Parameters<typeof join>[0]))
    for (const k of M.meshes(all, 'landmarks far', true)) { const b = k.userData.bucket as number, a = new BufferAttribute(all[b].index, 1); a.needsUpdate = true; k.geometry.setIndex(a); this.index[b] = a; this.whole[b] = all[b].index.slice() as Uint32Array // no longer version 0: the engine keeps its copy in memory (Engine.lean). Not DynamicDrawUsage: three.js would send all of it again in every pass
      k.layers.enable(LAYER.SHADOW_FAR); k.updateMatrixWorld(true); ctx.scene.add(k); lists[b].forEach((s, i) => this.shares.get(s.g)!.push({ bucket: b, from: all[b].from[i], n: s.b.index.length })) }
    for (const g of groups) { g.visible = true; if (this.shares.has(g)) { ctx.scene.remove(g); letGo(g) } }
  }
  show(g: Group, on: boolean) {
    if (g.visible === on) return; g.visible = on
    for (const s of this.shares.get(g) ?? []) { const a = this.index[s.bucket]!, to = a.array as Uint32Array; if (on) to.set(this.whole[s.bucket]!.subarray(s.from, s.from + s.n), s.from); else to.fill(0, s.from, s.from + s.n); a.addUpdateRange(s.from, s.n); a.needsUpdate = true }
  }
}
