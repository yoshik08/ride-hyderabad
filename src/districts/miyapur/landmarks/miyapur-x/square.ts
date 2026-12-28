import type { Look, Mesher } from '../../../../core/mesh.ts'
import { TEX } from '../../../../core/texindex.ts'
import { caps, bulb, chalk, teal, gold, cream, ink, deep } from '../../ornaments.ts'
import { label } from '../../lettering.ts'
import { panel } from '../../geometry.ts'
import { letters, textWidth } from '../../../../build/letters.ts'

const navy:Look={col:0x233f6f,rough:.51,age:.21}
const gray:Look={tex:TEX.plaster_clean,col:0xebe6d9,bump:.56,rough:.85,age:.43}
const red:Look={col:0xae3732,rough:.58,age:.27}
const glazing:Look={col:0x354957,glow:.085,rough:.18,metal:.22,age:.09}
const stone:Look={tex:TEX.granite_clad,col:0x535454,bump:.33,rough:.63,age:.24}
const reflect:Look={col:0xfff3bf,glow:.395,age:.07}

// Single-storey traffic outpost on the small footprint at the junction.
export function booth(m:Mesher,far=false) {
  m.look(stone).box(0,-.26,0,4.608,.811,4.102)
  m.look(gray).box(0,.532,0,4.403,2.988,3.911)
  m.look(navy).box(0,.559,0,4.434,.591,3.943)
  m.look(red).box(0,1.124,0,4.47,.147,3.985)
  m.look(gray).box(0,3.394,0,5.405,.228,4.827,'')
  m.look(navy).box(0,3.606,0,5.311,.677,4.721)
  m.look(red).box(0,4.257,0,5.443,.161,4.784)
  if(far)return
  m.look(ink).bar([1.91,4.38,1.31],[1.91,7.35,1.31],.044,.024,6)
  m.look(gray).box(1.91,6.2,1.31,.216,.665,.142)
  for(const d of [0,90,180,270]){
    const side=d===90||d===270,w=side?3.91:4.4,z=side?2.201:1.956
    m.push().turn(d)
    if(d===90){
      m.look(navy).box(0,.547,z+.033,1.337,2.543,.111)
      m.look(glazing).box(0,1.684,z+.104,1.097,1.256,.091)
      m.look(chalk).box(.455,1.494,z+.186,.054,.323,.073)
      for(let i=0;i<3;i++)m.look(stone).box(0,.026,z+.786-i*.298,1.841,.218+i*.146,.317)
    } else {
      m.look(navy).box(0,1.47,z+.04,w-.769,1.603,.117)
      for(let i=-1;i<=1;i++){
        const pitch=(w-.826)/3,x=i*pitch
        m.look(glazing).box(x,1.568,z+.111,pitch-.041,1.397,.065)
        m.look(chalk).box(x,2.772,z+.15,pitch,.032,.029)
      }
      m.look(gray).box(0,1.323,z+.103,w-.561,.164,.374)
    }
    for(const s of [-1,1])m.look(navy).box(s*(w/2-.039),.569,z+.015,.202,2.991,.151)
    const front=side?2.677:2.383
    m.look(chalk)
    caps(m,d===180?'MIYAPUR TRAFFIC POLICE':'TRAFFIC POLICE',0,3.953,front,w+.371,.264,.241,.184)
    m.look(bulb).box(0,3.301,z+.217,1.168,.116,.094,'')
    m.pop()
  }
  for(const s of [-1,1]) {
    m.look(ink).bar([s,-.092,-3.145],[s,1.229,-3.145],.029,.029,7)
    m.look(ink).box(s,.071,-3.144,.532,.133,.576,'')
  }
  m.look(red).box(0,.477,-3.15,2.47,.662,.121,'')
  m.look(chalk).box(0,.497,-3.156,2.353,.543,.137,'')
  m.push().turn(180)
  m.look(red)
  caps(m,'GO SLOW',0,.751,3.241,2.06,.217)
  m.pop()
}

// Original art on a low planted island. The sloping lines are the two
// lakes, with an elevated red strip for the first stretch of the Metro.
export function island(m:Mesher,far=false) {
  m.look(stone).box(0,-.583,0,18.749,1.491,1.476)
  m.look(cream).box(0,.896,0,18.873,.151,1.548)
  m.look(deep).box(0,1.004,0,18.322,.582,1.073)
  if(far) {
    m.look(teal).box(0,1.534,0,17.169,1.294,.761)
    return
  }
  const s='MIYAPUR X ROADS',h=16.461/textWidth(s,1,.266)
  // The exposed side of each letter is teal. Set the cap slightly forward
  // so edges remain visible in daylight and under the warm night wash.
  m.look(teal)
  letters(m,s,0,1.577,-.188,h,.372,.181,.266)
  m.look(reflect)
  letters(m,s,0,1.577,.199,h,0,.181,.266)
  m.push().turn(180)
  m.look(cream)
  letters(m,s,0,1.577,.197,h,0,.181,.266)
  m.pop()
  for(const d of [0,180]){
    m.push().turn(d)
    m.look(chalk)
    label(m,'roads_te',0,1.284,.555,6.193,.426)
    for(const k of [-1,1]) {
      m.look(red)
      panel(m,5.971*k,1.418,.548,5.781,.082)
      for(let j=0;j<2;j++) {
        m.look(j?teal:{col:0x49a4b6,glow:.169})
        for(let i=0;i<16;i++){
          const a=5.818*i/16,b=5.818*(i+1)/16
          const f=(p:number)=>1.152+j*.123+.044*Math.sin(p*3.14)
          m.bar([k*(3.1+a),f(a),.549],[k*(3.1+b),f(b),.549],.035,.035,5)
        }
      }
      for(let i=0;i<4;i++) {
        const x=k*(1.1+i*2.18)
        m.look(ink).box(x,.313,.843,.524,.234,.264)
        m.look(bulb).box(x,.449,.878,.432,.112,.251,'')
      }
    }
    m.pop()
  }
  for(const k of [-1,1]){
    const x=k*9.1
    m.look(stone).lathe(x,-.46,0,[[.921,0],[.893,1.407],[.869,1.613],[0,1.694]],10)
    m.look(gold).lathe(x,1.16,0,[[.871,0],[.861,.184],[0,.23]],10)
  }
}
