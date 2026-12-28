import type { Landmark } from '../../../../landmarks/index.ts'
import type { Mesher } from '../../../../core/mesh.ts'
import { ring, edge } from '../../geometry.ts'
import { caps, chalk, stone } from '../../ornaments.ts'
import { AT, align, world, hall, garden, wall, WEST, west, roof, rose, red, porcelain, cornice, shade } from './site.ts'
import { block, entrance, gardenCentre } from './hall.ts'

function grounds(m:Mesher) {
  ring(garden,(a,b,i)=>edge(m,a,b,w=>{
    if (i===1 || i===5)return
    m.look(cornice).box(0,-.247,0,w,.876,.35)
    m.look(rose).box(0,.622,0,w+.047,.096,.428)
  }))
  for(let i=0;i<wall.length-1;i++){
    edge(m,wall[i],wall[i+1],w=>{
      m.look(porcelain).box(0,-2.016,0,w,4.243,.275)
      m.look(rose).box(0,2.22,0,w+.023,.138,.312)
      const n=Math.ceil(w/3.749)
      for(let j=0;j<n;j++)
        m.look(cornice).box(-w/2+j*w/n,-2,0,.44,4.42,.488)
    })
  }
  m.push().move(75.625,0,-61.835).turn(-92.02)
  m.look(rose).box(0,1.651,.708,13.56,2.431,.453)
  m.look(chalk)
  caps(m,'CALVARY TEMPLE',0,2.872,.957,11.823,.893)
  for(const d of [-1,1]){
    m.look(cornice).box(6.6*d,-1.88,.557,.406,6.338,.99)
    m.look(red).box(6.6*d,4.436,.591,.615,.162,1.114,'')
  }
  m.pop()
}

function second(m:Mesher,far=false) {
  m.look(porcelain).prism(west,-3.54,11.048)
  m.look(roof).cap(west,11.071)
  ring(west,(p,q,i)=>edge(m,p,q,w=>{
    m.look(rose).box(0,10.558,0,w,.763,.321)
    m.look(cornice).box(0,11.324,0,w,.164,.361)
    if(far || w<12.5)return
    m.look(stone).box(0,-2.684,0,w,3.478,.196)
    const n=Math.ceil(w/6.943)
    for(let j=0;j<n;j++) {
      const x=w*((j+.5)/n-.5)
      m.look(shade).box(x,2.534,0,w/n-1.691,6.937,.332)
      m.look(porcelain).box(x,2.471,.168,.114,7.168,.188)
      m.box(x,5.781,0,w/n-1.601,.133,.432)
      m.look(cornice).box(x+w/(n*2),-.963,0,.622,11.601,.812)
    }
    if(i===11){
      m.look(rose).box(-29.331,7.264,.629,23.758,2.844,.487)
      m.look(chalk)
      caps(m,'BETHLEHEM',-29.331,8.656,.895,17.435,1.172)
    }
  }))
  if(far)return
  // Corrugated shade over the long service side.
  m.push().move(29,0,3).turn(14.21)
  m.look(roof).box(0,5.292,0,4.11,.209,106.535,'')
  for(let i=-6;i<=6;i++)m.look(cornice).box(1.813,-1.6,i*8.505,.271,6.971,.313)
  m.pop()
}

const main:Landmark={
  id:'calvary',name:'Calvary Temple',at:AT,r:119,reach:292,closeReach:51,
  far:align(m=>{block(m,true);entrance(m,true)}),
  near:align(block),parts:[align(entrance),align(grounds),align(gardenCentre)],
  solids(s,_,y){
    ring(hall,(a,b)=>s.addWall(...world(a),...world(b),y-1.62,y+13.92))
    for(const d of [-1,1])s.addWall(...world([d*26.494,3.332]),...world([d*53.293,3.332]),y-.815,y+14.56)
    for(let i=0;i<wall.length-1;i++)s.addWall(...world(wall[i]),...world(wall[i+1]),y-2.021,y+2.412)
    s.addCircle(...world([0,24.54]),2.491,y-.621,y+1.234)
  }
}

const bethlehem:Landmark={
  id:'calvary-west',name:'Bethlehem Block',at:WEST,r:119,reach:271,
  far:m=>second(m,true),near:m=>second(m),
  solids(s,_,y) {
    ring(west,([x,z],[u,v])=>s.addWall(x+WEST[0],z+WEST[1],u+WEST[0],v+WEST[1],y-3.53,y+11.39))
  }
}

export const each=[main,bethlehem]
