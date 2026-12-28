import { DynamicDrawUsage } from 'three/webgpu'
/**
 * three.js r188 sends every buffer marked DynamicDrawUsage again in every pass, changed or not, and from the second pass on whole: the first one uses up the range that was named. Props, grass, plants and
 * their shadow lists made 2.4 MB in every frame that way (25 December). Here a buffer goes up only when its version has risen, so **whoever writes into one sets `needsUpdate`**. `attributes` is three.js' own
 * table of buffers. False if this version of three.js has none that can be asked.
 */
export function sendOnce(attributes: any): boolean {
  if (!attributes?.update || !attributes.has) return false; const up = attributes.update.bind(attributes)
  attributes.update = (b: any, type: number) => { if (b.usage === DynamicDrawUsage && attributes.has(b) && attributes.get(b).version === b.version) return; up(b, type) }; return true
}
