// Dimensions are metres in a frame fitted to the main block of OSM way
// 355685771. (0, 0) is in the courtyard. +z goes towards its back wall.
// See docs/research/landmarks/mdav.json for the source and uncertainties.
import { TEX } from '../../../../core/texindex.ts'
import type { Look } from '../../../../core/mesh.ts'
import { frame, type Point } from '../../geometry.ts'
export { panel, ring, edge, type Point } from '../../geometry.ts'

export const CENTRE: Point = [553, 176]
export const AZIMUTH = -Math.atan(.0674) * 180 / Math.PI
export const { world, align } = frame(CENTRE,AZIMUTH)

export const OUTLINE: Point[] = [
  [-34.79,-19.59],[-34.76,14.5],[-14.77,14.51],[-14.77,10.15],[-6.74,10.15],[-6.73,14.77],
  [6.32,14.77],[6.33,10.45],[14.72,10.46],[14.73,15.25],[34.54,15.26],[34.53,-24.65],
  [37.19,-24.65],[37.19,-22.19],[44.92,-22.19],[44.94,4.73],[37.18,4.73],[37.18,8.91],
  [45.1,8.91],[45.11,23.76],[-45.17,23.73],[-45.18,-19.95],
]
// The covered galleries count towards the outline. Set the rooms behind them.
export const ROOMS: Point[] = [
  [-36.91,-16.55],[-36.91,16.66],[-14.77,16.66],[-14.77,10.15],[-6.74,10.15],[-6.74,16.87],
  [6.32,16.87],[6.32,10.45],[14.72,10.45],[14.72,17.36],[36.69,17.36],[36.69,-19.15],
  [40.67,-19.15],[40.67,-22.19],...OUTLINE.slice(14,21),[-45.18,-19.95],[-41.25,-19.95],[-41.25,-16.55],
]
// Derived from way 883215528. The lane-facing threshold is an artistic
// estimate. The continuous boundary makes the entire campus non-driveable.
export const COMPOUND: Point[] = [[-51.58,-32.34],[49.48,-32.05],[48.21,32.91],[-54.21,32.18]]
export const GATE: Point = [49.38,-27.12]
// Use the documented building height at the terrace slab. The parapet
// and the individual stair heads above that line are estimates.
export const BASE = .25, ROOF = 11, LEVEL = (ROOF - BASE) / 3, PARAPET = ROOF + .91
export const ivory: Look = { tex: TEX.plaster_clean, col: 0xffead9, rough: .79, age: .2 }
export const pink: Look = { ...ivory, col: 0xedc8b8, age: .32 }
export const trim: Look = { ...ivory, col: 0x9f3d32, age: .18 }
export const wine: Look = { col: 0x782e2a, rough: .47, age: .11 }
export const sill: Look = { col: 0xfff2dd, rough: .6, age: .13 }
export const shade: Look = { col: 0x703833, rough: .8, age: .42 }
export const iron: Look = { col: 0x434c54, rough: .48, metal: .38, age: .22 }
export const rail: Look = { col: 0xb7b8ad, rough: .48, metal: .4, age: .1 }
export const granite: Look = { tex: TEX.granite_clad, col: 0x766a66, bump: .5, rough: .63, age: .4 }
export const white: Look = { col: 0xfffced, rough: .6, age: .1 }
export const glass: Look = { col: 0x384952, rough: .25, metal: .38, age: .09 }
export const brass: Look = { col: 0xe4ad5b, metal: .39, rough: .45, age: .14 }
export const bulb: Look = { col: 0xffe7b9, glow: .79, rough: .55, age: 0 }
