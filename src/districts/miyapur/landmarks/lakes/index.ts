import type { Landmark } from '../../../../landmarks/index.ts'
import type { Mesher } from '../../../../core/mesh.ts'
import { wall, lights, seats, board, shelter, viewer } from './walk.ts'
import { sites, RAIL, SIGN, SCOPE, SEAT, LIGHT, piers, dry, type Site } from './site.ts'
import { pool, kingfisher, waterline } from './pool.ts'

// Local +x follows the walk. Local -z is towards the water.
function bank(site:Site):Landmark {
  const {id,name,at,align,world,half,rise,scope}=site
  const draw=(f:(m:Mesher,s:Site,far?:boolean)=>void)=>align(m=>{
    m.push().move(0,rise,0)
    f(m,site)
    m.pop()
  })
  return {
    id,name,at,r:Math.ceil(Math.hypot(half+2,20)),reach:206,closeReach:68,
    far:draw((m,s)=>{wall(m,s,true);board(m,s,true);shelter(m,s,true);lights(m,s,true)}),
    near:draw(wall),parts:[draw(board),draw(lights),draw(seats),draw(shelter),draw(viewer)],
    close:draw((m,s)=>pool(m,s,waterline(s)-dry(s))),
    ...kingfisher(site),
    solids(s,_,y){
      s.addWall(...world([-half,RAIL]),...world([half,RAIL]),y-.7,y+rise+1.194)
      for(const u of site.lights)s.addCircle(...world([u,LIGHT]),.13,y-.22,y+4.113)
      for(const u of site.seats)s.addWall(...world([u-1.02,SEAT]),...world([u+1.02,SEAT]),y-.116,y+rise+.951)
      s.addWall(...world([site.board-2.591,SIGN]),...world([site.board+2.591,SIGN]),y-.12,y+rise+2.961)
      s.addCircle(...world([scope,SCOPE]),.194,y-.036,y+rise+1.489)
      if(site.patel)for(const p of piers)s.addCircle(...world(p),.17,y-.147,y+3.16)
    }
  }
}
export const each=sites.map(bank)
