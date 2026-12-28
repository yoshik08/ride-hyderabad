// Static yard machinery. Each pivot, cylinder and track is modelled in
// metres, so the silhouettes also read from the other side of the highway.
import type { Mesher, Look, V3 } from '../../../../core/mesh.ts'
import { TEX } from '../../../../core/texindex.ts'
import { caps, rosette, ink, teal, deep, gold, chalk } from '../../ornaments.ts'

const orange:Look={col:0xf0aa22,rough:.53,metal:.18,age:.42}
const black:Look={col:0x28272a,rough:.77,age:.49}
const frame:Look={col:0x555052,rough:.6,metal:.43,age:.58}
const glass:Look={col:0x2c4653,rough:.185,metal:.42,age:.143}
const silver:Look={col:0xb5b6b9,rough:.265,metal:.733,age:.246}
const amber:Look={col:0xff7619,glow:.45}
const red:Look={col:0xb33f27,rough:.63,age:.46}
const soil:Look={tex:TEX.soil_red,col:0x85533a,bump:.94,rough:.96,age:.326}

function piston(m:Mesher,a:V3,b:V3) {
  const p:V3=[a[0]*.42+b[0]*.58,a[1]*.42+b[1]*.58,a[2]*.42+b[2]*.58]
  m.look(black).bar(a,p,.132,.125,8,true)
  m.look(silver).bar(p,b,.061,.064,7)
}

export function excavator(m:Mesher,far=false) {
  // Tracks run along local x. The cab slews slightly towards the road.
  for(const s of [-1,1]) {
    const z=s*1.151
    m.look(black).box(0,.045,z,4.05,.819,.731,'')
    m.look(frame).box(0,.261,z,3.35,.42,.777,'')
    if(far) continue
    for(let i=0;i<15;i++){
      m.look(frame)
      for(const y of [.041,.815])m.box((i-7)*.303,y,z,.232,.121,.809)
    }
    for(let i=-3;i<=3;i++){
      const end=Math.abs(i)===3,x=i*.603,r=end?.394:.206,y=end?.475:.328
      m.look(black).bar([x,y,z-.362],[x,y,z+.36],r,r,9,true)
      m.look(end?orange:frame).bar([x,y,z],[x,y,z+.406*s],r*.813,r*.765,10,true)
      m.look(ink).bar([x,y,z+s*.403],[x,y,z+s*.442],.084,.072,7,true)
    }
  }
  m.look(frame).box(0,.458,0,2.89,.66,2.53)
  m.look(black).lathe(0,.901,0,[[1.15,0],[1.16,.428],[0,.428]],12)
  m.push().turn(-13)
  m.look(orange).box(-.391,1.304,0,3.99,1.221,2.797,'')
  m.look(ink).box(-.391,1.262,0,4.04,.211,2.822,'')
  m.look(glass).box(.938,1.961,-.861,1.49,1.577,1.186)
  m.look(orange).box(.937,3.477,-.869,1.714,.159,1.322,'')
  // The boom bends above the dumper and the bucket curls down.
  const a:V3=[.868,1.897,.146],b:V3=[2.71,5.84,.146],c:V3=[5.377,6.932,.146],d:V3=[7.931,4.33,.146]
  m.look(orange).bar(a,b,.534,.519,6,true).bar(b,c,.47,.316,6,true).bar(c,d,.386,.239,6,true)
  m.look(frame).push().move(d[0],d[1],.17).roll(-25)
  m.box(.33,-.81,0,.286,1.197,1.471,'')
  m.box(-.134,-.765,0,1.181,.173,1.47,'')
  for(const s of [-1,1])m.box(-.105,-.644,.679*s,1.125,.556,.156,'')
  if(!far) for(const z of [-.52,-.27,0,.27,.52])m.box(-.902,-.731,z,.427,.131,.113)
  m.pop()
  if(!far) {
    // Windshield pillars, service panel and the exhaust.
    for(const x of [.225,.858,1.646]) for(const z of [-1.465,-.277])m.look(black).box(x,2.226,z,.082,1.299,.082)
    m.look(black).box(.887,2.462,-1.457,1.584,.11,.098)
    m.look(orange).box(-.512,2.477,.578,1.099,.221,1.336)
    m.look(ink).bar([-1.447,2.438,.751],[-1.447,3.125,.751],.097).bar([-1.447,3.125,.751],[-1.592,3.232,.751],.106)
    m.look(amber).bar([.655,3.616,-.69],[.655,3.814,-.69],.115,.088,8,true)
    for(const s of [-1,1]){
      for(let i=0;i<8;i++)m.look(black).box(-1.884+.217*i,1.76,1.406*s,.082,.478,.032)
      for(const p of [a,b,c,d])m.look(frame).bar([p[0],p[1],p[2]],[p[0],p[1],p[2]+s*.526],.177,.177,8,true)
      const z=.146+s*.461
      piston(m,[1.155,1.569,z],[3.148,5.636,z])
      piston(m,[2.702,6.336,z],[5.722,7.308,z])
      piston(m,[5.852,6.893,z],[8.036,4.508,z])
    }
  }
  m.pop()
}

export function dumper(m:Mesher,far=false) {
  // A painted cab, the long double rear axle and the half-filled hopper.
  m.look(ink).box(0,.642,0,8.096,.553,2.373,'')
  m.look(teal).box(2.72,1.107,0,2.498,1.147,2.609)
  m.look(glass).box(2.781,2.127,0,2.201,1.163,2.526)
  m.look(chalk).box(2.688,3.277,0,2.527,.181,2.733,'')
  m.look(red).box(-1.485,1.251,0,5.286,1.841,2.806)
  m.look(orange).box(-1.469,2.976,0,5.419,.199,2.979)
  m.look(soil).lathe(-1.501,3.092,0,[[1.327,0],[.841,.409],[0,.516]],9)
  for(const s of [-1,1]){
    for(const x of [-3.087,-1.553,2.8]){
      const axle=(r:number,z0:number,z1:number)=>m.bar([x,.608,z0*s],[x,.608,z1*s],r,r,far?6:12,true)
      m.look(black)
      axle(.608,1.069,1.399)
      if(far)continue
      m.look(silver)
      axle(.329,1.391,1.428)
      m.look(red)
      axle(.219,1.415,1.45)
      m.look(chalk)
      axle(.107,1.438,1.476)
    }
  }
  if(far) return
  m.look(ink).box(3.937,.679,0,.364,.366,2.78)
  m.look(gold).box(4.141,.696,0,.036,.192,.661)
  for(let i=0;i<5;i++)m.look(deep).box(3.979,1.232+i*.129,0,.054,.073,1.27)
  m.look(gold).box(3.862,2.974,0,.495,.155,2.774,'')
  for(const s of [-1,1]){
    for(let i=0;i<7;i++){
      const x=.964-i*.806
      m.look(orange).box(x,1.454,s*1.417,.119,1.594,.111)
      m.look(chalk).box(x-.346,1.495,s*1.434,.55,.084,.076)
    }
    m.look(teal).box(3.87,1.859,1.217*s,.124,1.44,.14)
    m.look(chalk).box(2.413,2.22,1.269*s,.14,1.151,.103)
    m.look(gold).box(2.718,1.828,1.31*s,2.491,.104,.124)
    m.look(silver).box(3.965,1.245,s*.961,.079,.362,.412)
    m.look(ink).box(3.68,2.849,1.455*s,.086,.081,.491)
    m.look(black).box(3.65,2.446,1.665*s,.111,.459,.258)
    m.push().move(2.777,1.715,s*1.325).turn(s<0?180:0)
    rosette(m,0,.271,.061,.234,red,gold)
    m.pop()
  }
  m.push().move(-4.145,2.304,0).turn(90)
  m.look(chalk)
  caps(m,'KEEP DISTANCE',0,0,.016,2.481,.253,.183)
  for(let i=-2;i<=2;i++)rosette(m,i*.471,.401,.035,.176,chalk,gold)
  m.pop()
}

export function cage(m:Mesher,height:number) {
  const n=14
  for(let i=0;i<n;i++) {
    const x=1.027*Math.cos(i*2*Math.PI/n),z=1.027*Math.sin(i*2*Math.PI/n)
    m.look(frame).bar([x,-.179,z],[x,height,z],.037,.036,5)
  }
  m.look({col:0x774e36,rough:.617,metal:.33,age:.713})
  for(let i=0;i<13;i++){
    const y=i*(height-.24)/12
    m.lathe(0,y,0,[[1.047,0],[1.062,.038],[1.047,.078]],14)
  }
}
