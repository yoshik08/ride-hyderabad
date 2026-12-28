import { BUCKET, PATTERN, type Look, type Mesher } from '../../../../core/mesh.ts'
import { TEX } from '../../../../core/texindex.ts'
import { letters, textWidth } from '../../../../build/letters.ts'
import type { Landmark } from '../../../../landmarks/index.ts'
import { panel, ring } from '../../geometry.ts'
import { label } from '../../lettering.ts'
import { caps, chalk, gold, ink, bulb } from '../../ornaments.ts'
import { poster } from '../../billboards.ts'
import { A, B, AT, align, world, fence, footprint } from './site.ts'

const stucco:Look={tex:TEX.plaster_clean,col:0xeedec7,bump:.427,age:.34,rough:.799}
const lintel:Look={...stucco,col:0xb59378,age:.421}
const cream:Look={...stucco,col:0xfaf0d9,age:.18}
const accent:Look={col:0x955e50,age:.22,rough:.6}
const iron:Look={col:0x334351,age:.37,metal:.312,rough:.48}
const stone:Look={tex:TEX.granite_clad,col:0x765b4d,bump:.43,age:.374,rough:.51}
const pane:Look={col:0x473b36,rough:.228,metal:.355,glow:.16}
const rose:Look={col:0xc33945,glow:.354,rough:.481,age:.13}
const green:Look={col:0x288068,glow:.164,age:.22}

function block(m:Mesher,far=false) {
  m.look(stone).box(0,-.667,0,2*A,1.337,2*B)
  m.look(stucco).box(0,.628,-1.492,2*A,15.284,2*B-2.984)
  m.look(cream).box(0,15.812,-1.492,2*A+.242,.67,2*B-2.701)
  m.look(accent).box(0,16.449,-1.492,2*A+.415,.121,2*B-2.517)
  m.look(stucco).box(0,10.54,9.18,2*A,5.423,1.98)
  m.look(cream).box(0,15.845,9.241,2*A+.202,.645,2.233)
  m.look(accent).box(0,16.439,9.213,2*A+.358,.128,2.469)
  m.look(stucco).box(-4.167,3.933,9.672,39.285,7.838,2.895,'')
  m.look(cream).box(0,4.239,9.838,2*A+.246,.682,3.422,'')
  m.look(accent).box(0,4.884,9.769,2*A+.405,.146,3.654)
  m.look(cream).box(0,11.348,9.716,2*A+.263,.627,3.497,'')
  m.look(accent).box(0,11.919,9.709,2*A+.404,.16,3.674)
  // The projecting booking-hall canopy at the north end.
  m.look(stucco).box(19.641,4.834,9.798,8.419,6.659,2.917)
  for(const x of [-22.756,-16.322,-7.618,1.415,13.23,23.238]) {
    m.look(stucco).box(x,.541,10.501,1.023,3.952,1.407)
    m.look(stone).box(x,.469,10.52,1.071,.857,1.486)
  }
  if(far) {
    m.look(iron).box(-3.191,5.5,11.093,34.353,2.278,.173)
    m.look(chalk).box(1.439,14.479,11,10.292,2.497,.458)
    m.look(rose).box(1.439,15.053,11.21,9.317,1.22,.106)
    return
  }
  for(let i=-3;i<=3;i++)m.look(lintel).box(i*6.79,11.966,10.237,.297,4.031,.225)
  for(let i=0;i<31;i++) {
    const x=-22.644+i*1.227
    m.look(iron).box(x,5.284,11.13,1.249,2.44,.124)
    m.look(pane).box(x,5.346,11.199,1.164,2.288,.092)
    m.look(lintel).box(x,6.859,11.254,1.182,.031,.037)
  }
  for(let i=0;i<9;i++)m.look(cream).box(-23.191+i*4.77,5.037,11.215,.137,2.981,.308)
  m.look(cream).box(-4.394,7.749,11.129,39.028,.34,.875)
  m.look(lintel).box(-3.439,10.674,11.12,40.07,.156,.516)
  // Long rear and side walls. Air vents on the projection room.
  for(const [x,z,d,w] of [[0,-B,180,A*2],[-A,-1.461,90,19.453],[A,-1.461,-90,19.453]]) {
    m.push().move(x,0,z).turn(d)
    m.look(lintel).box(0,.581,.032,w,.774,.172)
    for(const y of [4.667,11.521])m.look(cream).box(0,y,.017,w+.146,.437,.467)
    const n=Math.floor(w/5.1)
    for(let i=0;i<n;i++){
      const u=w*((i+.5)/n-.5)
      m.look(lintel).box(u,11.917,.051,.242,4.012,.198)
      if(i%3===0)m.look(iron).box(u,7.829,.164,1.651,.878,.37)
    }
    m.pop()
  }
}

function signs(m:Mesher){
  m.push().move(1.504,14.038,11.292)
  for(const x of [-4.321,-1.433,1.433,4.321]){
    m.look(iron).bar([x,-2.079,0],[x,1.433,0],.072,.072,6)
    m.bar([x,-2.058,0],[x,.403,-1.17],.04,.04,5)
  }
  m.look(green).box(0,-.114,0,11.978,2.945,.308,'').box(0,2.611,0,4.006,1.64,.303)
  m.look(chalk).box(0,.059,.156,11.71,2.626,.08).box(0,2.7,.154,3.748,1.427,.066)
  m.look(rose)
  for(const [s,h,y] of [['SAI',.921,2.968],['RANGA',1.714,.548]] as const) {
    const gap=s==='SAI'?.31:.42
    const size=Math.min(h,(s==='SAI'?3.25:10.992)/textWidth(s,1,gap))
    letters(m,s,0,y,.251,size,.114,.196,gap)
  }
  m.pop()
  m.look(chalk).box(9.301,14.23,11.327,3.257,1.375,.239,'')
  m.look({...iron,col:0x3c7caa,glow:.247})
  caps(m,'70 MM',9.298,14.908,11.459,2.763,.669,.247)
  m.look(chalk).box(19.512,6.124,11.293,6.687,1.69,.183,'')
  m.look(rose)
  label(m,'ranga_te',19.528,6.982,11.404,5.741,1.13)
  // Cropped marquee and poster cases along the upper walkway.
  for(const s of [-1,1]) {
    const x=s<0?-10.269:14.496
    m.look(iron).box(x,8.201,11.237,7.144,2.237,.303,'')
    m.look(rose).box(x,8.282,11.432,6.939,2.059,.111)
    m.look(chalk)
    caps(m,s<0?'MATINEE':'FIRST SHOW',x,9.373,11.501,5.952,.571)
    caps(m,s<0?'2 PM':'6 PM',x,8.677,11.502,3.642,.323)
  }
}

function lobby(m:Mesher) {
  m.look(lintel).box(0,.594,9.673,47.68,.101,3.341)
  for(let i=0;i<3;i++)m.look(cream).box(0,-.177,11.966-i*.289,47.252,.581+i*.139,.37)
  m.look(ink).box(0,.643,8.292,47.238,3.777,.153)
  for(let i=0;i<25;i++){
    const x=(i-12)*1.845
    m.look({col:i%4===0?0x9f7151:0x583a2f,glow:.326,rough:.26,metal:.242})
    m.box(x,.76,8.389,1.707,3.001,.173)
    m.look(iron).box(x,1.93,8.515,1.736,.144,.129)
    if(i%2===0)m.look(gold).box(x+.698,1.536,8.574,.073,.726,.085)
  }
  for(let i=0;i<7;i++)m.look(bulb).box(-20.38+6.76*i,4.169,9.718,3.67,.111,.162,'')
  m.look(ink).box(18.293,3.376,11.426,6.448,.998,.172,'')
  m.look(chalk)
  caps(m,'TICKETS',18.293,3.91,11.52,3.361,.361)
  for(const x of [16.729,19.832]){
    m.look(stone).box(x,.591,10.312,2.978,1.316,.717)
    m.look(glass).box(x,1.841,10.484,2.893,1.634,.242)
    m.look(gold).box(x,1.78,10.411,3.034,.09,1.044)
    m.look(ink).bar([x,2.157,10.479],[x,2.157,10.651],.229,.231,12,true)
  }
}
const glass={col:0x413947,metal:.21,rough:.31,glow:.121}

const screenings=[[-1.418,7.971,7.92,5.344],[6.522,7.941,7.466,5.279],[-18.371,7.991,6.913,4.632]]
const bills=screenings.map(([x,y,w,h],i)=>align(m=>poster(m,i,x,y,11.719,w,h)))
function gates(m:Mesher) {
  for(const [a,b] of fence) {
    const w=b-a,n=Math.ceil(w/4.131)
    m.look(stone).box((a+b)*.5,-.409,15.617,w,1.026,.26)
    for(let i=0;i<=n;i++){
      const u=a+i*w/n
      m.look(lintel).box(u,-.32,15.616,.47,2.61,.462)
      m.look(stone).box(u,2.137,15.613,.59,.221,.635)
    }
    m.look(iron).box((a+b)*.5,1.882,15.62,w,.113,.102)
    m.look({...iron,tex:PATTERN.bars,pitch:.137,fill:.229},BUCKET.CUT)
    panel(m,(a+b)*.5,.618,15.69,w,1.31)
    m.push().turn(180)
    panel(m,-(a+b)*.5,.618,-15.677,w,1.31)
    m.pop()
  }
}

function details(m:Mesher){
  for(const x of [-17.67,6.13,18.899]){
    m.look(ink).bar([x,4.121,11.73],[x,4.662,11.526],.047,.047,5)
    m.look(rose).box(x,3.118,11.76,2.859,1.181,.141,'')
    m.look(chalk)
    caps(m,x<0?'EXIT':x>15?'TICKETS':'ENTRY',x,3.681,11.845,2.464,.347)
  }
  // Rows of blue-grey rails at the two box-office counters.
  for(let i=0;i<5;i++){
    const x=16.081+i*1.147
    for(const z of [11.344,14.923])m.look(iron).bar([x,.187,z],[x,1.311,z],.048)
    for(const y of [.714,1.244])m.look(iron).bar([x,y,11.288],[x,y,14.968],.037)
  }
  for(const x of [-16.331,-5.885,6.348,16.319]) {
    m.look(iron).bar([x,12.023,11.373],[x,12.679,12.323],.038)
    m.look(ink).box(x,12.481,12.272,.688,.217,.383)
    m.look(bulb).box(x,12.393,12.269,.58,.123,.241,'')
  }
}

const landmark:Landmark={
  id:'sai-ranga',name:'Sai Ranga',at:AT,r:31,reach:288,closeReach:68,
  far:align(m=>block(m,true)),near:align(block),
  parts:[align(signs),align(lobby),...bills,align(gates)],close:align(details),
  solids(s,_,y) {
    ring(footprint,(p,q)=>s.addWall(...world(p),...world(q),y-1,y+16.52))
    for(const [a,b] of fence)s.addWall(...world([a,15.616]),...world([b,15.616]),y-.526,y+2.362)
    for(const x of [16.081,20.669])s.addWall(...world([x,11.28]),...world([x,14.98]),y,y+1.298)
  }
}
export default landmark
