import type { Matrix4 } from 'three/webgpu'
import type { Rig } from './rig.ts'

/** Presentation while the ride is paused. Only the visible pose changes.
 * The bike and its physics keep their positions and the next riding frame
 * restores its normal skeleton, visibility and draw ranges. */
export const rider: { showPose?: (frame:Matrix4, pose:(rig:Rig)=>void)=>void } = {}

// What the rest of the game may know about the player off the bike. Written by src/bike/index.ts every frame, read by the display.
export const foot = { /** off the bike */ on: false, /** metres to the machine */ far: 0, /** near enough to get on */ near: false, /** the bat is in the hand */ bat: false, /** he may get off now */ can: false }
