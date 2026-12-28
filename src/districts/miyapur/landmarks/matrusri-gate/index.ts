import type { Landmark } from '../../../../landmarks/index.ts'
import type { Mesher } from '../../../../core/mesh.ts'
import { label } from '../../lettering.ts'
import { panel } from '../../geometry.ts'
import { teal, deep, stone, gold, cream, terracotta, chalk, bulb, caps, lantern, rosette, arrow } from '../../ornaments.ts'
import { AT, PIER, align, world } from './site.ts'

function gate(m:Mesher,far=false) {
  for(const s of [-1,1]){
    const x=PIER*s
    m.look(stone).box(x,-.24,0,1.35,1.54,1.48)
    m.look(cream).box(x,1.22,0,1.096,5.61,1.14)
    m.look(terracotta).box(x,1.17,0,1.31,.25,1.34)
    m.box(x,4.89,0,1.32,.34,1.34)
    m.look(cream).box(x,6.71,0,1.39,.247,1.43)
    m.look(deep).box(x,6.926,0,1.584,.176,1.614)
    m.look(terracotta).box(x,7.094,0,1.212,.289,1.217)
    m.look(gold).lathe(x,7.38,0,[[.354,0],[.28,.118],[.26,.31],[0,.73]],8)
    if(far) continue
    // The folded panels leave a little more than 7.5 m of clear road.
    for (const h of [.28,1.277,1.953]) {
      m.look(deep).box(x,.08+h,2.554,.081,.086,3.77,'')
    }
    for(let i=0;i<20;i++){
      const z=.72+.19*i
      m.look(teal).box(x,.352,z,.044,1.807,.052)
      m.look(gold).lathe(x,2.154,z,[[.042,0],[.06,.08],[0,.22]],5)
    }
    for(const d of [0,180]) {
      m.push().turn(d)
      m.look(terracotta).box(x,1.465,.581,.877,3.39,.052,'n')
      m.look(deep).box(x,1.611,.616,.707,3.12,.031,'n')
      for (const k of [-1,1]) m.look(gold).box(x+k*.283,1.744,.637,.024,2.84,.013)
      rosette(m,x,2.444,.645,.343,cream,gold)
      lantern(m,x,3.939,.864)
      m.look(teal).bar([x,5.942,.522],[x,5.942,.62],.465,.443,24,true)
      rosette(m,x,5.942,.635,.367,cream,gold)
      m.pop()
    }
  }
  m.look(cream).box(0,5.198,0,8.184,1.65,.768,'')
  m.look(terracotta).box(0,5.125,0,8.112,.166,1.01,'')
  m.look(deep).box(0,6.8,0,8.221,.188,1.049,'')
  m.look(teal).box(0,5.369,0,7.695,1.321,.88,'')
  m.look(gold).box(0,5.336,0,7.773,.069,.932,'').box(0,6.656,0,7.773,.066,.932,'')
  m.look(teal).box(0,6.98,0,5.93,.238,.62)
  m.look(cream).box(0,7.2,0,4.287,.232,.699)
  if(far) return
  m.look(terracotta).box(0,7.399,0,4.534,.111,.783)
  // The top of the opening follows a shallow curve between the pier caps.
  for(const d of [0,180]) {
    m.push().turn(d)
    const top=(x:number)=>5.135-.57*Math.pow(x/3.95,6)
    for(let i=-14;i<14;i++) {
      const x=3.95*i/14,u=3.95*(i+1)/14
      m.look(terracotta).quad([x,top(x),.37],[u,top(u),.37],[u,5.159,.37],[x,5.159,.37])
      m.look(cream).bar([x,top(x),.369],[u,top(u),.369],.046,.046,6)
    }
    for(const s of [-1,1]) {
      m.look(bulb).box(s*2.72,5.021,0,.723,.12,.227,'')
      m.look(gold).box(s*3.747,5.404,.449,.035,1.26,.024)
      m.box(s*2.752,6.032,.445,1.06,.032,.015)
    }
    m.look(chalk)
    if(d===180){
      label(m,'colony_te',0,6.269,.457,5.46,.534)
      caps(m,'MATRUSRI NAGAR',0,5.693,.461,6.57,.369,.43,.19)
    } else {
      // Facing north from the colony, left is the X Roads.
      caps(m,'MIYAPUR X ROADS',-1.57,5.776,.458,2.612,.228,.28)
      caps(m,'METRO',1.732,5.789,.458,1.957,.264)
      arrow(m,-3.184,5.794,.474,.585,180)
      arrow(m,3.184,5.794,.474,.585)
      label(m,'roads_te',-1.592,6.25,.458,2.754,.356)
      label(m,'metro_te',1.712,6.25,.458,2.74,.363)
      m.look(gold)
      panel(m,.073,5.568,.462,.022,.879)
    }
    m.pop()
  }
}

// Inset letterbox slots, a fretwork crown and contrasting reflective bands
// at headlight height. Only these small pieces disappear when riding away.
function brass(m:Mesher){
  for (const d of [0,180]){
    m.push().turn(d)
    for(const s of [-1,1]){
      const x=s*PIER
      for(let i=0;i<3;i++){
        m.look(i%2?chalk:gold).box(x,.444+i*.151,.748,.543,.078,.035)
        m.look(teal).box(x+s*(.62+i*.212),5.813,0,.142,.477,.227)
      }
      m.look(deep).box(x+s*.888,5.814,0,.581,.068,.197)
      m.look(gold).box(x,4.918,.68,1.122,.065,.043)
      m.look(stone).box(x,1.846,.648,.343,.11,.034)
      m.look(cream).box(x,1.908,.688,.374,.064,.109)
    }
    for(let i=-7;i<=7;++i) {
      m.look(gold).push().move(i*.255,7.29,.36).roll(45).box(0,-.062,0,.124,.124,.023,'').pop()
    }
    m.pop()
  }
}

const landmark:Landmark={
  id:'matrusri-gate',name:'Matrusri Nagar gate',at:AT,r:8,reach:230,closeReach:49,
  far:align(m=>gate(m,true)),near:align(gate),close:align(brass),
  solids(s,_,y) {
    for(const k of [-1,1]){
      s.addCircle(...world([k*PIER,0]),.749,y-.28,y+6.9)
      s.addWall(...world([k*PIER,0]),...world([k*PIER,4.4]),y,y+2.29)
    }
  },
}
export default landmark
