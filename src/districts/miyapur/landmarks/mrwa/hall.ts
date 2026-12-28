import { BUCKET, PATTERN, type Mesher } from '../../../../core/mesh.ts'
import { TEX } from '../../../../core/texindex.ts'
import { panel } from '../../geometry.ts'
import { label } from '../../lettering.ts'
import { teal, deep, stone, gold, cream, terracotta, chalk, ink, bulb, caps, lantern, rosette } from '../../ornaments.ts'

const brick={tex:TEX.brick,col:0x9b4c2e,rough:.86,bump:.8,age:.27}
const glass={col:0x2b4649,metal:.28,rough:.24,glow:.102}
const wood={col:0x673831,rough:.66,age:.26}

// Long east-west community hall. A deep veranda shades the seven bays.
export function hall(m:Mesher,far=false) {
  m.look(stone).box(0,-.6,0,30.21,1.18,13.06)
  m.look(cream).box(0,.563,1.15,30.137,5.2,10.72)
  m.look(terracotta).box(0,5.66,0,30.41,.501,13.3)
  m.look(cream).box(0,6.14,0,30.172,.405,13.061)
  m.look(teal).box(0,6.517,0,30.421,.177,13.245)
  m.look(brick).box(0,5.62,-5.043,12.841,2.234,3.011)
  m.look(cream).box(0,7.836,-5.043,13.151,.231,3.271)
  m.look(deep).box(0,8.062,-5.043,13.314,.134,3.37)
  // Work facing the square from here, mirroring the local x axis.
  m.push().turn(180)
  for(let i=-3.5;i<4;i++) {
    const x=i*4.19
    m.look(terracotta).box(x,.413,6.086,.59,5.313,.662)
    m.look(cream).box(x,.561,6.101,.739,.817,.788)
    if(far) continue
    m.look(deep).box(x,.546,6.117,.769,.149,.82)
    m.look(teal).box(x,1.345,6.116,.79,.191,.837)
    m.look(cream).box(x,4.08,6.108,.712,.273,.792)
    m.look(deep).box(x,4.344,6.108,.984,.154,.939)
    m.look(gold).box(x,4.496,6.116,.93,.054,.901)
    m.look(chalk).box(x,1.661,6.419,.111,2.267,.023)
  }
  for(const s of [-1,1]) m.look(teal).box(10.494*s,5.597,6.373,8.144,.243,.66)
  m.look(teal).box(0,5.756,6.552,11.997,1.798,.273,'')
  for(let i=0;i<3;i++)m.look(cream).box(0,-.185,7.559-.4*i,7.848-i*.178,.463+i*.16,.421)
  if(!far) {
    for(let i=-3;i<=3;i++) {
      const x=i*4.19
      // Arch soffits in relief above the arcade.
      for(let k=-8;k<8;k++) {
        const x1=k*1.849/8,x2=(k+1)*1.849/8
        const base=(t:number)=>4.409+1.018*Math.sqrt(Math.max(0,1-(t/1.849)**2))
        const y1=base(x1),y2=base(x2)
        m.look(cream)
        for(const z of [5.868,6.363])m.quad([x+x1,y1,z],[x+x2,y2,z],[x+x2,5.719,z],[x+x1,5.719,z])
        m.quad([x+x1,y1,5.868],[x+x2,y2,5.868],[x+x2,y2,6.363],[x+x1,y1,6.363])
        m.look(terracotta).bar([x+x1,y1,6.364],[x+x2,y2,6.364],.076,.076,6)
      }
      if(Math.abs(i)%2===0) {
        m.look(wood).box(x,.579,4.276,2.78,3.37,.256)
        m.look(deep).box(x,.599,4.42,2.453,3.21,.1)
        for(const s of [-1,1]){
          m.look(glass).box(x+s*.595,1.031,4.481,1.039,2.67,.022)
          m.look(cream).box(x+s*.585,2.248,4.502,1.135,.041,.043)
          m.look(gold).bar([x+s*.144,1.549,4.578],[x+s*.144,2.079,4.578],.032,.032,7,true)
        }
      } else {
        m.look(deep).box(x,1.717,4.299,2.717,2.25,.238)
        m.look(glass).box(x,1.891,4.431,2.441,1.86,.062)
        m.look({ ...ink,tex:PATTERN.mesh,pitch:.296,fill:.115 },BUCKET.CUT)
        panel(m,x,1.91,4.476,2.434,1.882)
        m.look(terracotta).box(x,1.626,4.378,2.914,.153,.496)
      }
      m.look(bulb).box(x,5.511,5.072,1.695,.174,.163,'')
      if(Math.abs(i)===1 || Math.abs(i)===3) lantern(m,x,3.582,6.16)
    }
    // Paired wall lamps at the outer bays, hung from the arch.
    for(let i=-3;i<4;i+=2)m.look(ink).bar([i*4.19,5.393,6.034],[i*4.19,3.669,6.034],.022)
    m.look(gold)
    for(const y of [5.824,7.438])m.box(0,y,6.707,11.795,.05,.049)
    label(m,'hall_te',0,7.101,6.722,6.42,.519)
    m.look(chalk)
    caps(m,'MRWA COMMUNITY CENTRE',0,6.294,6.726,10.181,.469,.314,.172)
    for(const s of [-1,1])rosette(m,5.345*s,6.69,6.731,.377,cream,gold)
  }
  m.pop()
}

export function windows(m:Mesher) {
  for(const [u,v,d,n,dx] of [[0,6.535,0,8,3.686],[-15.1,1.15,90,3,3.42],[15.1,1.15,-90,3,3.42]]) {
    m.push().move(u,0,v).turn(d)
    for(let i=0;i<n;++i) {
      const x=dx*(i-(n-1)/2)
      m.look(deep).box(x,1.76,.057,2.574,2.38,.153)
      m.look(glass).box(x,1.916,.141,2.277,2.039,.052)
      m.look(terracotta).box(x,4.111,.192,2.915,.161,.911)
      m.look(cream).box(x,1.723,.092,2.674,.176,.378)
      m.look({ ...ink,tex:PATTERN.mesh,pitch:.317,fill:.136 },BUCKET.CUT)
      panel(m,x,1.862,.182,2.306,2.196)
    }
    m.look(terracotta).box(0,.56,.043,n*dx+.29,.568,.076)
    m.pop()
  }
  // Rooftop water tanks on masonry plinths.
  for (const x of [-12,12]) {
    m.look(stone).box(x,6.671,3,2.75,.469,2.792)
    m.look(ink).lathe(x,7.114,3,[[1.16,0],[1.16,1.564],[.987,1.709],[.361,1.8],[.36,1.927],[0,1.94]],14)
    for(const y of [7.467,8.323])m.look(deep).lathe(x,y,3,[[1.161,0],[1.185,.041],[1.161,.084]],14)
  }
}
