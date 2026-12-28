// OSM way 883215530 is an unnamed park adjoining the school. Boundaries
// are measured. The garden, fitness court and cricket pitch are original.
import type { Landmark } from '../../../../landmarks/index.ts'
import { AT, EAST, NORTH, align, world, railings, gym, field, lights } from './garden.ts'
import { fence, gate, details } from './fence.ts'
import { posts, shelter, petals } from './shelter.ts'
import { gymFrame, gymUnits } from './fitness.ts'
import { kites } from './kites.ts'
import { STUMP, strip, kit, floodlights } from './wicket.ts'

const park:Landmark={
  id:'matrusri-park', name:'Matrusri Nagar park', at:AT, r:78,
  ...kites(),
  reach:262, closeReach:89,
  far:align(m=>{ fence(m,true);gate(m,true);shelter(m,true) }),
  near:align(fence), parts:[align(gate),align(shelter),align(strip),align(gymFrame),align(floodlights)],
  close:align(kit), closeParts:[align(petals),...details],
  solids(s,_,y) {
    for(const [a,b] of railings) s.addWall(...world(a),...world(b),y-.31,y+1.43)
    for(const k of [-1,1]){
      const z=EAST[1]+k*2.34
      s.addCircle(...world([EAST[0],z]),.381,y-.12,y+3.68)
      s.addCircle(...world([NORTH[0]+k*1.88,NORTH[1]]),.382,y-.12,y+3.68)
      s.addWall(...world([EAST[0],z]),...world([EAST[0]-2.4,z-.17*k]),y,y+1.71)
      s.addCircle(...world([field[0]+k*STUMP,field[1]]),.13,y,y+.76)
    }
    for(const p of posts) s.addCircle(...world(p),.195,y+.29,y+3.27)
    for(const p of lights) s.addCircle(...world(p),.19,y,y+7.53)
    for(const q of gymUnits) s.addCircle(...world([gym[0]+q.x,gym[1]+q.z]),q.r,y,y+2.32)
    s.addWall(...world([28,12.04]),...world([30.21,10.84]),y,y+1.94)
  },
}
export default park
