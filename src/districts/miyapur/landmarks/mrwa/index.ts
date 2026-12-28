import type { Landmark } from '../../../../landmarks/index.ts'
import { ring, type Point } from '../../geometry.ts'
import { align, AT, gate, hall as outline, posts, shrine, walls, world } from './site.ts'
import { books, enclosure, flowers, ribbons, SHELF } from './square.ts'
import { hall, windows } from './hall.ts'
import { tower } from './shrine.ts'
import { rangoli } from './rangoli.ts'

const centre:Landmark={
  id:'mrwa',name:'MRWA Community Center',at:AT,r:51,reach:269,closeReach:69,
  far:align(m=>{hall(m,true);tower(m,true);enclosure(m,true)}),
  near:align(hall),parts:[align(tower),align(enclosure),align(ribbons),align(windows),rangoli],
  close:align(books),closeParts:[align(flowers)],
  solids(s,_,y) {
    const wall=(a:Point,b:Point,h:number)=>s.addWall(...world(a),...world(b),y-.61,y+h)
    ring(outline,(a,b)=>wall(a,b,6.71))
    wall([-3.9,-7.6],[3.9,-7.6],.66)
    for (const [a,b] of walls) wall(a,b,1.959)
    for (const d of [-1,1])s.addCircle(...world([gate[0]+d*3.62,gate[1]]),.54,y-.2,y+3.82)
    for(const p of posts) s.addCircle(...world(p),.084,y-.16,y+5.48)
    wall([SHELF[0]-.594,SHELF[1]-.828],[SHELF[0]-.594,SHELF[1]+.828],3.12)
    const [x,z]=shrine
    ring([[x-2.99,z-2.879],[x+2.99,z-2.879],[x+2.99,z+2.879],[x-2.99,z+2.879]],(a,b)=>wall(a,b,4.21))
    wall([x+3.8,z-1.42],[x+3.8,z+1.42],.851)
  },
}
export default centre
