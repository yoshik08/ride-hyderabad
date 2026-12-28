import type { Landmark } from '../../../../landmarks/index.ts'
import { ring, type Point } from '../../geometry.ts'
import { AT, align, bookshop, house, world } from './site.ts'
import { books, stock } from './books.ts'
import { balconies, garland, nivas } from './nivas.ts'

const lane:Landmark={
  id:'school-lane',name:'School lane',at:AT,r:29,reach:177,closeReach:47,
  far:align(m=>{books(m,true);nivas(m,true)}),
  near:align(nivas),parts:[align(books)],
  close:align(stock),closeParts:[align(balconies),align(garland)],
  solids(s,_,y) {
    const block=([x,z]:Point,w:number,d:number,h:number)=>ring([
      [x-w,z],[x+w,z],[x+w,z+d],[x-w,z+d],
    ],(p,q)=>s.addWall(...world(p),...world(q),y-.31,y+h))
    block([bookshop[0],bookshop[1]+.404],4.53,-6.18,3.916)
    block(house,5.397,21.797,15.123)
  },
}
export default lane
