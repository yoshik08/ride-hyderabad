import type { Mesher } from '../../../../core/mesh.ts'
import { panel } from '../../geometry.ts'
import { teal, stone, gold, cream, terracotta, ink, lantern, rosette } from '../../ornaments.ts'
import { shrine } from './site.ts'

const rose={...terracotta,col:0xc66258}
const saffron={...cream,col:0xffc755}
const sky={...cream,col:0x70c8c0}
const vermilion={col:0x9e3630,age:.32,rough:.74}
const brass={col:0xe1a83f,rough:.31,metal:.57}
const flame={col:0xffc16a,glow:.86}

// A small freestanding shrine with a stepped vimana and a hanging bell.
// No deity or dedication is inferred from the map.
export function tower(m:Mesher,far=false) {
  m.push().move(shrine[0],.2,shrine[1]).turn(-90)
  m.look(stone).box(0,-.459,0,5.713,1.049,5.86)
  m.look(cream).box(0,.52,0,4.952,3.086,5.156)
  m.look(vermilion).box(0,.559,0,5.024,.467,5.28)
  m.look(teal).box(0,3.41,0,5.53,.256,5.666)
  m.look(rose).box(0,3.651,0,5.791,.236,5.809)
  m.look(saffron).box(0,3.859,0,5.55,.19,5.671)
  for(let i=0;i<3;i++){
    const y=4.03+1.032*i,w=4.111-.899*i
    m.look(rose).box(0,y,0,w,.788,w)
    m.look(cream).box(0,y+.773,0,w+.294,.148,w+.294)
    m.look(teal).box(0,y+.901,0,w+.369,.157,w+.369)
    if(far) continue
    for(const d of [0,90,180,270]) {
      m.push().turn(d).move(0,y,w/2)
      m.look(sky).box(0,.034,.056,w*.514,.766,.273)
      m.look(vermilion).bar([0,.267,.179],[0,.267,.207],.419,.419,14,true)
      m.look(gold).bar([0,.353,.198],[0,.353,.253],.262,.262,12,true)
      rosette(m,0,.348,.257,.194,rose,cream)
      for(const s of [-1,1]){
        m.look(cream).box(s*w*.298,.003,.057,.182,.807,.18)
        m.look(saffron).box(s*w*.46,.001,.055,.214,.78,.191)
      }
      m.pop()
    }
  }
  m.look(vermilionRoof).lathe(0,7.121,0,[[1.13,0],[1.18,.113],[.998,.374],[.831,.742],[.341,.965]],8)
  m.look(brass).lathe(0,8.079,0,[[.367,0],[.34,.143],[.147,.236],[.238,.413],[.205,.562],[.089,.637],[0,.983]],10)
  if(!far) {
    for(const d of [0,90,180,270]){
      m.push().turn(d)
      for(const s of [-1,1]){
        const x=s*2.342
        m.look(terracotta).box(x,.61,2.464,.504,2.903,.584)
        m.look(saffron).box(x,1.006,2.454,.587,.193,.695)
        m.look(teal).box(x,3.081,2.483,.598,.333,.692)
        m.look(cream).box(x,1.35,2.764,.136,1.614,.021)
        m.look(sky).box(x,3.849,2.381,.459,.416,.447)
        m.look(rose).lathe(x,4.252,2.381,[[.319,0],[.307,.125],[.185,.353],[0,.462]],6)
      }
      // Red and ivory stripes on the three closed walls.
      if(d) for(let i=-6;i<=6;i++) {
        m.look(rose)
        panel(m,i*.317,1.007,d===180?2.593:2.492,.143,2.397)
      }
      m.pop()
    }
    m.look(vermilionRoof).box(0,.579,2.619,2.408,2.657,.202)
    m.look(gold).box(0,.579,2.729,2.212,2.543,.072)
    m.look(ink).box(0,.57,2.769,1.887,2.404,.059)
    for(const s of [-1,1]){
      lantern(m,s*1.649,2.53,2.891)
      m.look(brass).lathe(s*.602,.56,2.944,[[.183,0],[.109,.121],[.066,.561],[.104,.61],[.198,.684],[.205,.707]],8)
      m.look(flame).lathe(s*.602,1.262,2.944,[[0,0],[.045,.061],[0,.172]],6)
    }
    for(let i=0;i<3;i++)m.look(stone).box(0,-.291,3.785-i*.332,2.906,.557+i*.155,.345)
    m.look(ink).bar([0,3.311,2.856],[0,2.716,2.856],.01)
    m.look(brass).lathe(0,2.502,2.856,[[.14,0],[.144,.036],[.096,.081],[.071,.161],[0,.193]],9)
    m.look(brass).bar([0,2.707,2.856],[0,2.472,2.856],.017,.032,7,true)
  }
  m.pop()
}

const vermilionRoof={col:0xa13729,rough:.55,age:.12}
