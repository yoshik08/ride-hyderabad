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
