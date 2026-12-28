import type { Mesher, Look } from '../../../../core/mesh.ts'
import { label } from '../../lettering.ts'
import { caps, chalk, teal, deep, cream, gold, bulb, stone, ink } from '../../ornaments.ts'
import { RAIL, SIGN, SEAT, LIGHT, SCOPE, piers, type Site } from './site.ts'

const navy:Look={...deep,col:0x323756}
const rust:Look={...teal,col:0xa24737}
const wood:Look={col:0x985e36,rough:.67,age:.46}
const honey:Look={...wood,col:0xe19d4d}
const chrome:Look={col:0xbbb7ac,metal:.7,rough:.36,age:.12}
const lens:Look={col:0x254056,metal:.681,rough:.161,age:.036}
const accent=(s:Site)=>s.patel?rust:teal
const rail=(s:Site)=>s.patel?navy:deep

export function wall(m:Mesher,s:Site,far=false) {
  const l=s.half
  m.look(stone).box(0,-.905,RAIL,2*l,.971,.398)
  m.look(cream).box(0,.064,RAIL,2*l+.06,.153,.471)
  m.look(rail(s)).box(0,1.047,RAIL,2*l,.088,.099)
  for(let i=0,n=Math.round(2*l/2.4);i<=n;i++){
    const x=i*2.4-l
    if(far && i%3)continue
    if(i%3===0 || i===n){
      m.look(stone).box(x,-.1,RAIL,.382,1.24,.431)
      m.look(cream).box(x,1.12,RAIL,.454,.122,.462)
      if(!far){
        m.look(gold).box(x,1.248,RAIL,.302,.042,.354)
        m.look(accent(s)).box(x,.343,RAIL+.21,.23,.539,.048)
      }
    }else m.look(rail(s)).box(x,.186,RAIL,.068,.9,.098)
  }
  if(!far){
    m.look(rail(s))
    for (const y of [.438,.732])m.box(0,y,RAIL,2*l,.054,.072)
    for(let i=0,n=Math.round(2*l/2.4);i<n;i++){
      // A brass line between each pair of small uprights catches the sun.
      m.look(accent(s))
      for (const d of [-1,1])m.box(i*2.4-l+1.2+d*.348,.204,RAIL,.038,.875,.037)
      m.look(gold).box(i*2.4-l+1.2,.643,RAIL+.017,.705,.038,.034)
    }
  }
}

function lamp(m:Mesher,s:Site,x:number,far=false) {
  m.look(rail(s)).box(x,-.06,LIGHT,.272,.494,.272)
  m.look(accent(s)).bar([x,.344,LIGHT],[x,3.495,LIGHT],.079,.048,far?4:7)
  m.look(bulb).lathe(x,3.484,LIGHT,[[0,0],[.147,.061],[.207,.433],[0,.447]],6)
  m.look(rail(s)).lathe(x,3.921,LIGHT,[[.34,0],[.343,.081],[.064,.28],[0,.31]],6)
  if(far)return
  for(const y of [.473,3.33])m.look(gold).lathe(x,y,LIGHT,[[.083,0],[.123,.038],[.121,.074],[.079,.107]],7)
  m.look(rail(s)).lathe(x,3.361,LIGHT,[[.067,0],[.181,.118],[.176,.157],[0,.157]],6)
  for(let i=0;i<6;i++){
    m.push().move(x,3.42,LIGHT).turn(i*60)
    m.bar([.139,.056,0],[.218,.543,0],.016,.018,4)
    m.pop()
  }
}

export function lights(m:Mesher,s:Site,far=false) {
  for(const x of s.lights)lamp(m,s,x,far)
}

export function seats(m:Mesher,s:Site) {
  for(const x of s.seats) {
    m.push().move(x,0,SEAT)
    for(const d of [-1,1]){
      const u=.792*d
      m.look(stone).box(u,-.217,0,.225,.602,.654)
      m.look(rail(s)).box(u,.361,0,.069,.074,.721)
      m.bar([u,.328,.215],[u,.939,.381],.033,.033,5)
      m.bar([u,.431,-.293],[u,.636,-.266],.032,.032,5)
      m.look(gold).box(u,.611,.021,.073,.067,.606)
    }
    for(let i=0;i<5;i++){
      m.look(i===1||i===3?wood:honey)
      m.box(0,.429,-.27+i*.131,2.1,.051,.115)
    }
    m.push().move(0,.549,.235).tilt(14)
    for(let i=0;i<3;i++)m.look(i===1?honey:wood).box(0,i*.137,0,2.085,.117,.049)
    m.pop().pop()
  }
}

// An ellipse of ripples and a spray of lotus leaves on the enamel nameboard.
function lotus(m:Mesher,x:number,y:number,z:number) {
  m.push().move(x,y,z)
  for(let i=-2;i<=2;i++){
    const h=i===0?.686:.624
    m.push().roll(i*32)
    m.look(i%2===0?gold:chalk).quad([0,0,0],[.118,h*.498,0],[0,h,0],[-.118,h*.498,0])
    m.pop()
  }
  m.look(chalk)
  for(let i=0;i<3;i++)m.box(0,-.086-i*.069,.01,1-i*.208,.024,.012,'')
  m.pop()
}

export function board(m:Mesher,s:Site,far=false){
  m.push().move(s.board,0,SIGN)
  for(const d of [-1,1]){
    const x=d*2.515
    m.look(stone).box(x,-.124,0,.393,.636,.386)
    m.look(rail(s)).box(x,.471,0,.195,2.452,.206)
    m.look(gold).box(x,2.897,0,.247,.077,.24)
  }
  m.look(accent(s)).box(0,1.051,0,5.045,1.652,.167)
  m.look(rail(s)).box(0,2.703,0,5.468,.136,.407)
  m.look(gold).box(0,1.008,0,5.234,.093,.234)
  if(!far){
    m.look(bulb).box(0,2.669,.15,4.851,.031,.064)
    m.look(chalk)
    label(m,s.patel?'patel_te':'lake_te',.59,2.177,.095,3.287,.478)
    caps(m,s.name.toUpperCase(),.614,1.504,.102,3.383,.309,.408)
    lotus(m,-1.836,1.642,.09)
    m.look(gold).box(-1.202,1.292,.09,.017,1.123,.017)
    m.push().turn(180)
    m.look(chalk)
    caps(m,'KEEP THE LAKE CLEAN',0,1.842,.097,4.49,.399)
    m.pop()
  }
  m.pop()
}

export function shelter(m:Mesher,s:Site,far=false){
  if(!s.patel)return
  for(const [x,z] of piers){
    m.look(stone).box(x,-.124,z,.325,.615,.34)
    m.look(rust).box(x,.424,z,.175,2.658,.175)
    m.look(cream).box(x,2.535,z,.214,.063,.219)
  }
  m.look(navy).box(0,2.939,-2,6.414,.249,3.787,'')
  for(const d of [-1,1]){
    m.push().move(0,3.133,-2).turn(d===1?0:180)
    m.look(rust).quad([-3.236,0,1.912],[3.236,0,1.912],[2.021,1.044,0],[-2.021,1.044,0])
    m.quad([3.236,0,1.912],[3.236,0,-1.912],[2.021,1.044,0],[2.021,1.044,0])
    m.look(cream).box(0,-.129,1.91,6.497,.131,.157)
    m.look(cream).box(3.213,-.129,0,.171,.131,3.822)
    if(!far) {
      for(let i=-7;i<=7;i++)m.look(wood).bar([i*.407,.001,1.912],[i*.27,1.053,0],.027,.027,4)
      for (const k of [-1,1]){
        m.look(navy).bar([k*2.585,2.389-3.133,1.118],[k*1.965,-.111,1.118],.059,.059,6)
        m.look(gold).bar([k*3.213,.028,1.928],[k*2.023,1.061,0],.047,.039,6)
      }
    }
    m.pop()
  }
  m.look(navy).box(0,4.16,-2,4.157,.113,.134)
  m.look(bulb).box(0,2.885,-2,2.358,.063,.086,'')
}

export function viewer(m:Mesher,s:Site) {
  m.push().move(s.scope,0,SCOPE)
  m.look(rail(s)).lathe(0,-.072,0,[[.244,0],[.237,.131],[.128,.193],[.099,.217],[.093,1.17],[.127,1.23],[.136,1.312],[0,1.312]],9)
  m.look(gold).lathe(0,1.076,0,[[.114,0],[.124,.051],[.121,.086]],9)
  m.look(chrome).box(0,1.222,0,.311,.071,.138)
  for(const d of [-1,1])m.look(chrome).box(d*.148,1.234,0,.049,.228,.094)
  m.push().move(0,1.433,0).tilt(4)
  for(const d of [-1,1]){
    const x=d*.058
    m.look(ink).bar([x,0,.128],[x,0,.212],.033,.029,10,true)
    m.look(lens).bar([x,0,.212],[x,0,.214],.017,.017,10,true)
    m.look(accent(s)).bar([x,0,.128],[x,0,-.162],.052,.067,10,true)
    m.look(chrome).bar([x,0,-.161],[x,0,-.204],.068,.066,10,true)
    m.look(lens).bar([x,0,-.204],[x,0,-.207],.047,.047,10,true)
    m.look(gold).bar([d*.11,0,0],[d*.208,0,0],.042,.038,8,true)
    m.look(ink).bar([d*.179,0,0],[d*.179,-.118,.089],.021,.019,8,true)
  }
  m.pop().pop()
}
