import type { Landmark } from '../../../../landmarks/index.ts'
import { ring } from '../../geometry.ts'
import { AT, front, outline, world } from './site.ts'
import { mass, facade, foyer, bulbs, bills } from './exterior.ts'

const cinema:Landmark={
  id:'cine-town',name:'Cine Town & Miraj Cinemas',at:AT,r:47,reach:332,closeReach:76,
  far(m,ctx,y) { mass(m,true);front(g=>facade(g,true))(m,ctx,y) },
  near:m=>mass(m),parts:[front(facade),front(foyer),...bills],
  close:front(bulbs),
  solids(s,_,y) {
    ring(outline,(a,b)=>s.addWall(...a,...b,y-3.42,y+12.657))
    s.addWall(...world([-21.817,.998]),...world([21.817,.998]),y-1,y+5.923)
    s.addWall(...world([-11.122,4.624]),...world([11.122,4.624]),y-.15,y+2.163)
    for(const d of [-1,1])s.addWall(...world([d*10.913,4.46]),...world([d*17.833,4.46]),y-1,y+2.737)
  }
}
export default cinema
