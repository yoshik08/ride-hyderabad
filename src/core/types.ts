import type { Camera, PerspectiveCamera, Scene, Vector3, Color, Texture } from 'three/webgpu'
import type { WebGPURenderer } from 'three/webgpu'
import type { Bus } from './bus'
import type { Rng } from './rng'
import type { Ground } from './ground'
import type { Solids } from './solids'
import type { Input } from './input'
import type { Quality } from './quality'
import type { Env } from './env'
import type { Assets } from './assets'
import type { RoadGraph } from './roads'
import type { Movers } from './movers'
import type { Mats } from './mats'

export interface TileKey { i: number; j: number; key: string; /** 0 near and full detail, 1 middle, 2 far */ lod: 0 | 1 | 2 }
export interface Player {
  x: number; y: number; z: number
  /** compass degrees */ heading: number
  /** m/s along the heading */ speed: number
  /** radians, positive to the right */ lean: number
  vehicle: 'cycle' | 'scooter' | 'bullet'
  mode: 'ride' | 'walk' | 'crash' | 'free'
  vx: number; vy: number; vz: number
}
export interface Ctx {
  renderer: WebGPURenderer; scene: Scene; camera: PerspectiveCamera
  quality: Quality; bus: Bus; input: Input; assets: Assets; env: Env
  ground: Ground; solids: Solids; roads: RoadGraph; movers: Movers; mats: Mats; player: Player
  /** seeded generator for a purpose; the same seed gives the same sequence */ rng(seed: number): Rng
  /** seconds of simulated time and frame number */ time: number; frame: number
  /** interpolation factor between the last two fixed steps */ alpha: number
  /** Requested pixel ratio while inspecting a paused, stationary view. */ still?: number
  /** Set while a screen of the interface is open: the picture is drawn only `every` ms (Infinity: not at all), and at full pace until `till` (performance.now()), when something in it changes. */ rest?: { every: number; till: number }
  params: URLSearchParams
}
export interface System {
  name: string
  /** systems it needs initialised first, by name */ after?: string[]
  /** true if the player must wait for it before riding */ first?: boolean
  init(ctx: Ctx): Promise<void> | void
  fixed?(dt: number, ctx: Ctx): void
  update?(dt: number, ctx: Ctx): void
  tile?(t: TileKey, on: boolean, ctx: Ctx): Promise<void> | void
  /** Once, behind the loading screen, after one mesh of every kind was drawn: draw passes of your own here (a mirror, a map), so that their shaders exist before the ride */ warm?(ctx: Ctx): Promise<void> | void
  stats?(): Record<string, number>
}
export type { Camera, Vector3, Color, Texture }
/** Render layers. Main camera sees 0. Shadow cameras see only their own layer. An object can sit in several. */
export const LAYER = { MAIN: 0, SHADOW_NEAR: 1, SHADOW_FAR: 2 } as const
