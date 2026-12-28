import type { Look, Mesher } from '../../../../core/mesh.ts'
import { TEX } from '../../../../core/texindex.ts'
import { frame, type Point } from '../../geometry.ts'

// Overture outlines v746ae49200 and v3c6806565e. The businesses and
// residents, and what appears behind their gates, are fictional.
export const AT:Point=[622,142.37]
export const {align,world}=frame(AT,-3.15)
export const bookshop:Point=[.556,-7.41]
export const house:Point=[5.64,3.26]
export function shop(m:Mesher){m.push().move(bookshop[0],0,bookshop[1])}
export function home(m:Mesher){m.push().move(house[0],0,house[1]).turn(180)}

export const paint:Look={tex:TEX.plaster_clean,col:0xfff0d1,rough:.74,age:.35,bump:.35}
export const sky:Look={...paint,col:0x69c8c8,age:.18}
export const poppy:Look={col:0xce3b39,rough:.54,glow:.044}
export const indigo:Look={col:0x24335c,rough:.51,age:.18}
export const paper:Look={col:0xfff3de,rough:.76,glow:.095,age:.14}
export const teak:Look={col:0x955137,rough:.61,age:.31}
export const bronze:Look={col:0xaf7847,metal:.54,rough:.52,age:.15}
export const colours=[0xfab62d,0xd13d44,0x4ca7ae,0x3d5582,0xe97743,0xf3e8b8,0x1e7467,0xc54167]
export const colour=(i:number):Look=>({col:colours[i%colours.length],rough:.59,glow:.056})
