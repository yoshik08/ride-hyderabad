import type { Landmark } from '../../../../landmarks/index.ts'
import { ring } from '../../geometry.ts'
import { at, BOOTH, ISLAND, YARD } from './site.ts'
import { booth, island } from './square.ts'
import { yard } from './yard.ts'

const mass=[at(BOOTH,0,m=>booth(m,true)),at(ISLAND,180,m=>island(m,true)),...yard(true)]
const xroads:Landmark={
  id:'miyapur-x', name:'Miyapur X Roads',at:BOOTH,r:91,reach:309,
  far(m,ctx,y){for(const f of mass)f(m,ctx,y)},
  near:at(BOOTH,0,booth),parts:[at(ISLAND,180,island),...yard(false)],
  solids(s,_,y){
    const [u,v]=BOOTH
    ring([[u-2.29,v-2.05],[u+2.29,v-2.05],[u+2.29,v+2.05],[u-2.29,v+2.05]],
      (a,b)=>s.addWall(...a,...b,y-.32,y+4.46))
    s.addWall(u-1.24,v-3.19,u+1.24,v-3.19,y,y+1.284)
    s.addWall(u-3.154,v-.911,u-3.154,v+.911,y-.201,y+.573)
    for(const d of [-1,1])s.addWall(ISLAND[0]-9.131,ISLAND[1]+d*.74,ISLAND[0]+9.131,ISLAND[1]+d*.74,y-1.21,y+2.675)
    for(const d of [-1,1])s.addCircle(ISLAND[0]+d*9.15,ISLAND[1],.848,y-1.21,y+1.217)
    ring(YARD,(a,b)=>s.addWall(...a,...b,y-3.1,y+2.474))
  }
}
export default xroads
