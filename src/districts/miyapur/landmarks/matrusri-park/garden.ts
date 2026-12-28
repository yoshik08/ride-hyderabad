import { TEX } from '../../../../core/texindex.ts'
import type { Look } from '../../../../core/mesh.ts'
import { frame, type Point } from '../../geometry.ts'
import site from './site.json' with {type:'json'}

export const AT=site.origin as Point
export const {world,align}=frame(AT,site.angle)
export const {gazebo,gym,field,radius,angle}=site
export const lights:Point[]=[[-21,-11],[-21,11],[27,-11],[27,11]]

// A low wall on three sides. The school's wall closes the south side.
// Leave actual gaps in both the railing and its collision segments.
const [a,b]=site.half, [u]=site.north, [,v]=site.east
export const EAST:Point=[a,v]
export const NORTH:Point=[u,-b]
export const railings:[Point,Point][]=[
  [[-a,b],[-a,-b]],
  [[-a,-b],[u-1.88,-b]],
  [[u+1.88,-b],[a,-b]],
  [[a,-b],[a,v-2.34]],
  [[a,v+2.34],[a,b]],
]

export const dark:Look={col:0x163f38,rough:.53,metal:.16,age:.39}
export const green:Look={col:0x246b57,rough:.55,metal:.22,age:.23}
export const stone:Look={tex:TEX.stone_rubble,col:0x9b8671,rough:.91,bump:.9,age:.31}
export const lime:Look={tex:TEX.plaster_clean,col:0xf1dea8,rough:.71,age:.27}
export const brick:Look={tex:TEX.brick,col:0xa94f37,bump:.65,rough:.83,age:.26}
export const roof:Look={tex:TEX.corrugated,col:0xb3462e,bump:.71,rough:.62,age:.17}
export const mango:Look={col:0xf3ad3b,rough:.47,age:.25}
export const tile:Look={tex:TEX.ceramic_tile,col:0x9d493a,rough:.82,age:.31}
export const chalk:Look={col:0xfff3d5,rough:.78,age:.34}
export const milk:Look={...chalk,glow:.58,age:.04}
