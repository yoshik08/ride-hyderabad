// Original enamel prints for the inside of the platform parapet. Draw
// both faces as flat ink, with a simpler silhouette for the road below.
import { letters } from '../../../../build/letters.ts'
import type { Mesher } from '../../../../core/mesh.ts'
import { onSide } from '../../../../landmarks/metro-stations/boards.ts'
import { framesAt } from '../../../../landmarks/metro-stations/roof.ts'
import type { Draw } from '../../../../landmarks/metro-stations/station.ts'

const ink = 0x152f53, paper = 0xffedcd, vermilion = 0xe9393b, gold = 0xffb638
const enamel = (col:number) => ({ col, rough:.56, age:.05, glow:.24 })

// A painted train crossing the lake. The small offset per ink layer
// keeps overprinted colours legible at oblique angles.
function print(m:Mesher, moon:boolean, inside:boolean) {
  const sky=moon ? 0x265380 : 0xf49f65, sun=moon ? paper : 0xffda5e
  const band=(c:number, x:number, y:number, w:number, h:number, z:number)=>{
    const a=x-w*.5, b=x+w*.5
    m.look(enamel(c)).quad([a,y,z],[b,y,z],[b,y+h,z],[a,y+h,z])
  }
  band(sky,0,0,2.2,1.35,0)
  const x=moon ? -.638 : .642, y=moon ? .977 : .862
  m.look(enamel(sun))
  const dot=m.v(x,y,.008,0,0,1,.5,.5), n=inside ? 20 : 12
  let v=0
  for (let i=0;i<=n;i++) {
    const u=i*2*Math.PI/n, a=.252*Math.cos(u), b=.252*Math.sin(u)
    const p=m.v(x+a,y+b,.008,0,0,1,a,b)
    if (i) m.tri(dot,v,p)
    v=p
  }
  for (let i=0;i<11;i++) {
    const h=.25+((moon?11-i:i)*17%7)*.043
    band(moon?0x133663:0xbb5046,-1+i*.2,.278,.199,h,.016)
  }
  band(moon?0x096486:0x16858c,0,0,2.2,.28,.014)
  band(ink,0,.413,2.2,.071,.022)
  for(const i of [-.8,0,.8]) band(ink,i,.18,.114,.236,.022)
  for(const i of [-.58,0,.58]) {
    band(paper,i,.488,.568,.181,.025)
    band(vermilion,i,.503,.568,.026,.032)
    band(ink,i,.551,.521,.076,.032)
    if(inside) for(let j=-1;j<=1;j++) band(paper,i+j*.124,.55,.023,.081,.036)
  }
  // Short reflections below the bridge
  for(let j=0;j<4;++j) band(j%2?sun:paper,x+.062*Math.sin(j*2),.068+j*.057,.13+j*.037,.016,.026)
  m.look(enamel(moon?paper:ink))
  letters(m,moon?'RED LINE':'MIYAPUR',moon?.356:-.393,.962,.025,.151,0,.188,.39)
  if(inside) {
    band(moon?gold:ink,moon?.359:-.384,.907,1.124,.019,.026)
    m.look(enamel(moon?paper:ink))
    letters(m,'HYDERABAD',moon?.355:-.381,.791,.026,.081,0,.146,.53)
  }
}

export const prints=(k:number): Draw => S => m => {
  const at=framesAt(S)
  for(let i=1;i+1<at.length;i++){
    if ((i*7+(k>0?3:0))%5>=2) continue  // matches backRail in the station kit
    const s=(at[i]+at[i+1])/2
    onSide(m,-k,s,-9.641,.8,()=>print(m,i%2===0,true))
    onSide(m,k,s,9.764,.8,()=>print(m,i%2===0,false))
  }
}
