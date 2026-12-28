// NH 65 spans. Estimated boards point down the actual carriageways. The
// support footings clear both the 3-lane roads and the turn pockets.
import type { Landmark } from '../../../../landmarks/index.ts'
import type { Mesher, Look } from '../../../../core/mesh.ts'
import { TEX } from '../../../../core/texindex.ts'
import { frame, panel, type Point } from '../../geometry.ts'
import { caps, arrow } from '../../ornaments.ts'
import { label } from '../../lettering.ts'

const metal:Look={col:0x878590,metal:.37,rough:.49,age:.53}
const dark:Look={...metal,col:0x475466}
const stone:Look={tex:TEX.concrete,col:0xa09a91,rough:.92,bump:.6,age:.59}
const road:Look={col:0x006453,rough:.65,age:.18,glow:.052}
const ink:Look={col:0x172529,age:.12}
const white:Look={col:0xfafff4,glow:.261,age:.095}
const yellow:Look={col:0xffc136,rough:.57,glow:.188,age:.11}
type Name='bollaram_te'|'allwyn_te'|'metro_te'|'roads_te'|'kukatpally_te'
type Destination=[string,Name,number]
interface Span {
  id:string
  at:Point
  angle:number
  half:number
  // Which end of the carriageway the rider approaches from.
  west:boolean
  left:Destination
  right:Destination
}
const points:Span[]=[
  {id:'nh65-allwyn',at:[-158,-160.42],angle:-14.22,half:15.8,west:true,
    left:['BOLLARAM','bollaram_te',180], right:['MIYAPUR METRO','metro_te',90]},
  {id:'nh65-metro',at:[102,-181.78],angle:1.64,half:16.82,west:false,
    left:['ALLWYN X ROADS','allwyn_te',90], right:['BOLLARAM','bollaram_te',0]},
]

function frameWork(m:Mesher,span:Span,far=false) {
  const r=span.half
  for(const k of [-1,1]) {
    const x=r*k
    m.look(stone).box(x,-.81,0,1.032,1.685,1.383)
    for(const d of [-1,1])m.look(metal).bar([x,.78,d*.39],[x,7.422,d*.39],.148,.134,7)
    if(far)continue
    m.look(dark).box(x,.862,0,.603,.113,1.225)
    for(let i=0;i<7;i++) {
      const s=i%2?1:-1,y=.957+i*.832
      m.look(metal).bar([x,y,s*.39],[x,y+.832,-s*.39],.058,.058,5)
    }
    for(let i=0;i<4;i++)m.look(i%2?yellow:ink).box(x,.066+i*.179,0,1.049,.178,1.395)
  }
  if(far)m.look(metal).box(0,6.135,0,r*2,.461,.642)
  else {
    for(const d of [-1,1]) {
      for(const y of [6.065,7.341])m.look(dark).box(0,y,.396*d,r*2+.274,.112,.166,'')
      const n=Math.ceil(2*r/1.55)
      for(let i=0;i<n;i++) {
        const a=r*(2*i/n-1),b=r*(2*(i+1)/n-1)
        m.look(metal).bar([a,i%2?6.113:7.39,.396*d],[b,i%2?7.39:6.113,.396*d],.069,.069,5)
        if(d===1)m.look(dark).box(a,6.065,0,.128,.125,.79,'')
      }
    }
  }
  for(const x of [-6.274,6.274]) {
    m.look(road).box(x,5.696,.588,12.006,3.073,.174,'')
    m.look(metal).box(x,5.69,.474,12.012,3.08,.112,'')
    if(!far)for(let i=-4;i<=4;i++)m.look(dark).box(x+i*1.29,5.792,.409,.084,2.919,.163)
  }
}

function destination(m:Mesher,x:number,[s,t,angle]:Destination) {
  m.push().move(x,5.696,.688)
  for(const k of [-1,1]){
    m.look(white)
    panel(m,5.868*k,.099,0,.047,2.873)
    panel(m,0,1.52+1.416*k,.002,11.78,.045)
  }
  const left=angle===180
  m.look(white)
  arrow(m,left?-4.581:4.555,1.558,.036,1.511,angle)
  const shift=left?.89:-.951
  label(m,t,shift,2.158,.018,7.884,.94)
  caps(m,s,shift,.906,.018,8.349,.665,.283,.159)
  m.pop()
}

function sign(span:Span):Landmark {
  const {at,id,half,west}=span
  const {align,world}=frame(at,span.angle+(west?90:-90))
  return {
    id,name:'NH 65 · Miyapur X Roads',at,r:half+2,reach:280,closeReach:85,
    far:align(m=>frameWork(m,span,true)),near:align(m=>frameWork(m,span)),
    parts:[
      align(m=>destination(m,-6.274,span.left)),align(m=>destination(m,6.274,span.right)),
      align(m=>{
        m.look(yellow).box(0,7.43,.791,1.814,1.936,.148,'')
        m.look(ink)
        caps(m,'NH',0,8.913,.88,1.283,.39)
        caps(m,'65',0,8.054,.881,1.327,.694)
        // Readable from the reverse side, over the return traffic.
        m.push().turn(180)
        m.look(road).box(-5.54,6.013,.562,10.629,1.689,.169,'')
        m.look(white)
        label(m,'roads_te',-5.54,7.233,.663,8.418,.593)
        caps(m,'MIYAPUR X ROADS',-5.54,6.476,.663,9.181,.467)
        m.pop()
      })
    ],
    close:align(m=>{
      m.look(metal)
      for(const x of [-half,half]){
        for(let i=0;i<14;i++)m.box(x,1.202+i*.357,.014,.065,.036,.836)
        for(const s of [-1,1])for(const d of [-1,1])m.bar([x+.193*s,.969,d*.397],[x+.193*s,1.055,d*.397],.044,.039,6,true)
      }
    }),
    solids(s,_,y){
      for(const k of [-1,1])s.addWall(...world([k*half,-.68]),...world([k*half,.68]),y-1,y+7.55)
    }
  }
}

export const each=points.map(sign)
