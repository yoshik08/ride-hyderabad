import site from './site.json' with { type:'json' }
import { frame, type Point } from '../../geometry.ts'
import { TEX } from '../../../../core/texindex.ts'
import type { Look } from '../../../../core/mesh.ts'

export const AT=site.at as Point
export const {world,align}=frame(AT,site.angle)
export const hall=site.hall as Point[]
export const garden=site.garden as Point[]
export const wall=site.rail as Point[]
export const WEST:Point=[451.96,944.81]
export const west=(site.west as Point[]).map(([x,z]):Point=>[x-WEST[0],z-WEST[1]])
export const porcelain:Look={tex:TEX.plaster_clean,col:0xfff7ee,age:.174,rough:.691,bump:.173}
export const cornice:Look={...porcelain,col:0xf4e7dd,age:.295}
export const rose:Look={...porcelain,col:0xaa2532,age:.184}
export const red:Look={col:0xcb2c36,bump:.336,rough:.426,metal:.264,age:.146}
export const copper:Look={...red,col:0xca7848}
export const roof:Look={tex:TEX.acp_panel,col:0xc4b9b2,bump:.27,rough:.51,metal:.17,age:.39}
export const shade:Look={col:0x18273e,rough:.32,glow:.178,age:.132,metal:.411}
export const pane:Look={...shade,col:0x163e61}
export const light:Look={col:0xfff9ee,glow:.814,age:.04}
