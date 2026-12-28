import { letters } from '../../../../build/letters.ts'
import { BUCKET, PATTERN, type Mesher } from '../../../../core/mesh.ts'
import { edge, panel } from '../../geometry.ts'
import { label } from '../../lettering.ts'
import { EAST, NORTH, align, railings, brick, chalk, dark, green, lime, mango, milk, stone } from './garden.ts'

export function fence(m:Mesher,far=false) {
  for (const [p,q] of railings) edge(m,p,q,w=>{
    m.look(stone).box(0,-.3,0,w,.68,.225)
    m.look(lime).box(0,.363,0,w,.078,.28)
    const n=Math.ceil(w/3.36)
    for(let i=0;i<=n;++i) {
      const x=w*(i/n-.5)
      m.look(brick).box(x,-.11,0,.31,1.54,.29)
      if(far) continue
      m.look(lime).box(x,1.416,0,.395,.084,.38,'')
      m.look(green).box(x,1.49,0,.307,.047,.301)
    }
    if(far) return
    m.look(dark)
    for(const h of [.47,1.13,1.289])m.box(0,h,0,w,.045,.056)
    m.look({ ...green,tex:PATTERN.bars,pitch:.146,fill:.19 },BUCKET.CUT)
    for(let i=0;i<n;i++) {
      const x=(i+.5)*w/n-w/2, dx=w/n-.27
      panel(m,x,.48,.003,dx,.876)
      m.push().turn(180)
      panel(m,-x,.48,.003,dx,.876)
      m.pop()
    }
  })
}

export function gate(m:Mesher,far=false) {
  for(const [p,d,w] of [[EAST,-90,2.34],[NORTH,180,1.88]] as const) {
    m.push().move(p[0],0,p[1]).turn(d)
    for(const s of [-1,1]) {
      const x=s*w
      m.look(stone).box(x,-.21,0,.796,.96,.792)
      m.look(brick).box(x,.73,0,.586,2.28,.583)
      m.look(lime).box(x,.709,0,.743,.13,.739).box(x,2.813,0,.758,.246,.74)
      m.look(dark).box(x,3,0,.669,.325,.64)
      if(far) continue
      m.look(green).box(x,.98,.299,.396,1.668,.032,'n')
      m.look(mango).box(x,1.05,.317,.062,1.51,.021)
      m.look(milk).box(x,2.309,.427,.245,.347,.197,'')
      m.look(dark).box(x,2.651,.427,.324,.056,.266,'')
      m.look(dark).bar([x-s*.24,2.35,0],[x-s*.933,3.01,0],.071,.071,6)
      // Folded-open gate leaf, just inside the pillar.
      if(d===-90) {
        m.look(green)
        for (const y of [.2,1.57]) m.box(x-s*.174,y,-1.347,.093,.084,2.01,'')
        for (let i=0;i<12;i++) m.box(x-s*.174,.228,-.38-i*.175,.038,1.513,.035)
        m.look(mango).box(x-s*.174,1.19,-1.347,.056,.059,2.01)
      }
    }
    const end=w+.32
    // The painted arch is shallow at the top. The central nameplate
    // remains flat so both scripts can be read from the street.
    m.look(green).box(0,2.89,0,end*2,.934,.31,'')
    m.look(lime).box(0,2.905,0,end*2+.082,.081,.373,'')
    m.look(dark).box(0,3.78,0,end*2+.08,.106,.424,'')
    if(!far) {
      m.look(milk)
      label(m,'colony_te',0,3.558,.168,w*1.18,.335)
      letters(m,'COLONY PARK',0,3.082,.17,.269,0,.171,.46)
      m.push().turn(180)
      m.look(milk)
      label(m,'colony_te',0,3.54,.175,w*1.19,.335)
      letters(m,'MATRUSRI NAGAR',0,3.081,.172,.224,0,.158,.4)
      m.pop()
      const top=(x:number)=>3.877+.664*(1-(x/end)**2)
      for(let i=-10;i<10;i++){
        const x=i*end/10, x1=(i+1)*end/10
        m.look(green).bar([x,top(x),0],[x1,top(x1),0],.062,.062,7)
        if(i!==-10) m.look(dark).box(x,3.827,0,.029,top(x)-3.827,.033)
      }
      // Leaf pairs and a tiny seed, in relief.
      for (const s of [-1,1]) {
        m.push().move(s*(end-.4),3.296,.18)
        for(const k of [-1,1]) {
          m.push().roll(k*31)
          m.look(mango).bar([k*.065,-.069,0],[k*.065,.138,0],.067,.013,6,true)
          m.pop()
        }
        m.look(chalk).bar([0,-.143,-.004],[0,-.143,.044],.057,.057,8,true)
        m.pop()
      }
    }
    m.pop()
  }
}

// Black stone footings and cast finials on the park side of the pillars.
export const details=railings.map(([p,q])=>align(m=>edge(m,p,q,w=>{
  const n=Math.ceil(w/3.36)
  for(let i=0;i<n;++i){
    const x=w*(i/n-.5)
    m.look(stone).box(x,.042,0,.393,.44,.364)
    m.look(lime).box(x,.492,0,.364,.064,.354)
    m.look(mango).lathe(x,1.532,0,[[.079,0],[.085,.055],[.035,.13],[0,.165]],6)
    for(const k of [-1,1]){
      m.push().move(x+w/(2*n),1.205,.05*k).roll(45)
      m.box(0,-.061,0,.122,.122,.018,'')
      m.pop()
    }
  }
})))
