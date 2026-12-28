import type { Landmark } from '../../../../landmarks/index.ts'
import { AT, align, sheds, world } from './site.ts'
import { shops, sets, rails } from './works.ts'
import { sidings } from './sidings.ts'
import { points, curve } from './line.ts'

const yard:Landmark={
  id:'metro-yard',name:'Miyapur Metro Rail Depot',at:AT,r:164,reach:273,
  far:align(m=>{shops(m,true);sets(m,true)}),
  near:align(shops),parts:[align(rails),align(sets)],
  solids(s,_,y){
    for(const [a,b,c,d] of sheds){
      s.addWall(...world([a,c]),...world([a,d]),y-.679,y+9.9)
      s.addWall(...world([b,c]),...world([b,d]),y-.679,y+9.9)
      for(const v of [c,d])s.addWall(...world([a,v]),...world([b,v]),y-.679,y+9.9)
    }
  }
}
export const each=[yard,points,sidings,...curve]
