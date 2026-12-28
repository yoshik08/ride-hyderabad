import site from './site.json' with { type:'json' }
import { frame, type Point } from '../../geometry.ts'
import { TEX } from '../../../../core/texindex.ts'
import type { Look } from '../../../../core/mesh.ts'

export const AT=site.at as Point
export const {world,align}=frame(AT,site.angle)
export const {sheds,tracks,angle}=site

export const roof:Look={tex:TEX.corrugated,col:0xced5d3,rough:.71,bump:.553,metal:.23,age:.397}
export const blue:Look={...roof,col:0x73b0ce,age:.226}
export const teal:Look={col:0x195776,metal:.341,rough:.441,age:.277}
export const grey:Look={tex:TEX.concrete,col:0xc5c6c2,bump:.378,rough:.596,age:.31}
export const dark:Look={col:0x282e32,metal:.35,rough:.651,age:.422}
export const light:Look={col:0xfff3d8,glow:.695}
export const green:Look={col:0x377c5e,glow:.14}
export const rust:Look={col:0xb75532,rough:.683,age:.24}
