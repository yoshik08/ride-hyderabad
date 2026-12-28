import { DynamicDrawUsage, type Mesh, type Object3D } from 'three/webgpu'
/**
 * three.js r188 sends every buffer marked DynamicDrawUsage again in every pass, changed or not, and from the second pass on whole: the first one uses up the range that was named. Props, grass, plants and
 * their shadow lists made 2.4 MB in every frame that way (25 December). Here a buffer goes up only when its version has risen, so **whoever writes into one sets `needsUpdate`**. `attributes` is three.js' own
 * table of buffers. False if this version of three.js has none that can be asked.
 */
export function sendOnce(attributes: any): boolean {
  if (!attributes?.update || !attributes.has) return false; const up = attributes.update.bind(attributes)
  attributes.update = (b: any, type: number) => { if (b.usage === DynamicDrawUsage && attributes.has(b) && attributes.get(b).version === b.version) return; up(b, type) }; return true
}

/**
 * Takes a mesh, or everything in a group, out of memory for good. `geometry.dispose()` alone is not enough: three.js r188 keeps a record of every mesh it has drawn, and the mesh's material holds on to that record.
 * Our materials are shared and live for ever, so with them stayed every tile, house and landmark that was ever near: 80 MB for 1.2 km there and back (28 December 2026). The record goes when the mesh itself says that it is gone.
 */
export const letGo = (o: Object3D) => { o.traverse(k => { (k as Mesh).geometry?.dispose?.(); (k as any).dispatchEvent({ type: 'dispose' }) }) }
/** With the last mesh of a kind three.js would throw away its shaders too, and make them again when the next one comes: a stop in the ride. There are a few hundred, so they stay. False if this version of three.js has other parts. */
export function keepShaders(renderer: any): boolean {
  const P = renderer._pipelines, N = renderer._nodes; if (!P?._releasePipeline || !P._releaseProgram || !N?.delete || !N.get) return false; P._releasePipeline = P._releaseProgram = () => {}
  const gone = N.delete.bind(N); N.delete = (o: any) => { const s = o?.isRenderObject ? N.get(o).nodeBuilderState : undefined; if (s) s.usedTimes++; return gone(o) }; return true
}

/** Every how many pictures a thing that stands still is looked at whole all the same: whatever this file overlooks is never older than that. */
const ROUND = 12
/**
 * three.js has a short way for things that do not change (`object.static`), but takes it only for materials without nodes, and all of ours have some: so every wall and every piece of road had its numbers worked out
 * and compared again in every pass, the largest share of the main thread. Here a mesh marked `static` takes it. The numbers that all share (camera, sun, time: `renderGroup`) are still brought up to date once for every
 * kind of material in every pass; those that sit on the object itself are looked at when it is new, when it has moved, and every ROUND pictures, each thing in its own turn. **Whoever adds a uniform to such a
 * material that changes from picture to picture puts it into `renderGroup`.** Materials that melt from one level into the next carry their share on the object and are left out. False if this three.js has other parts.
 */
export function restStill(renderer: any): boolean {
  const N = renderer._nodes; if (!N?.needsRefresh || !N.getNodeFrameForRender) return false
  const was = N.needsRefresh.bind(N), soft = new WeakMap<object, boolean>(), seen = new WeakMap<object, { g: unknown; v: number; x: number; y: number; z: number; f: number }>(), done = new WeakMap<object, number>(), SHARED = 1, FULL = 2
  const melts = (m: any) => { let q = soft.get(m); if (q === undefined) soft.set(m, q = /-(fade|far)$/.test(m.name ?? '')); return q }
  N.needsRefresh = (o: any) => {
    const m = o.object; if (m.static !== true || o.bundle || melts(m.material)) return was(o)
    const k = N.getNodeFrameForRender(o), e = m.matrixWorld.elements, s = seen.get(o), how = o.getMonitor()
    if (!s) { seen.set(o, { g: o.geometry, v: o.material.version, x: e[12], y: e[13], z: e[14], f: k.frameId }); return was(o) }
    if (s.g !== o.geometry || s.v !== o.material.version || s.x !== e[12] || s.y !== e[13] || s.z !== e[14] || (k.frameId + o.id) % ROUND === 0 && s.f !== k.frameId || k.frameId - s.f > ROUND) { s.g = o.geometry; s.v = o.material.version; s.x = e[12]; s.y = e[13]; s.z = e[14]; s.f = k.frameId; done.set(how, k.renderId); return FULL }
    if (done.get(how) !== k.renderId) { done.set(how, k.renderId); return SHARED } return 0
  }
  return true
}
