// Painted tubular equipment in the open gym.
import type { Mesher } from '../../../../core/mesh.ts'
import { dark, green, gym, mango, stone } from './garden.ts'

const blue={col:0x237c9e,metal:.23,rough:.44,age:.27}
const rubber={col:0x303c44,rough:.89,age:.34}
function upright(m:Mesher,x:number,z:number,h:number,r=.06){
  m.look(stone).box(x,-.071,z,.39,.154,.39)
  m.look(blue).lathe(x,.069,z,[[r*1.86,0],[r*1.86,.053],[r,.066],[r,h],[0,h]],8)
  m.look(mango).bar([x,h+.04,z],[x,h+.112,z],r+.019,r+.008,8,true)
}

function walker(m:Mesher) {
  for(const k of [-1,1]){
    upright(m,.1,k*.544,1.164)
    const s=k*.413
    m.look(mango).bar([.093,.941,s],[k*.291,.176,s],.038,.039)
    m.bar([.1,.942,k*.596],[.1,.942,k*.332],.072,.071,8,true)
    m.look(rubber).box(k*.291,.139,k*.313,.384,.063,.217,'')
    m.look(blue).bar([.1,1.079,k*.545],[.495,1.212,k*.412],.035,.032)
  }
  m.look(blue).bar([.495,1.212,-.412],[.495,1.212,.412],.034,.034)
  m.look(rubber).bar([.495,1.212,-.291],[.495,1.212,.291],.039,.039)
}

function trainer(m:Mesher) {
  upright(m,0,0,2.21,.087)
  for(const k of [-1,1]) {
    m.look(blue).bar([0,.407,0],[.871*k,.407,0],.052,.052,8,true)
    m.look(mango).box(.782*k,.453,0,.416,.093,.462,'').box(.532*k,.716,0,.073,.47,.391,'')
    m.look(blue).bar([0,1.177,0],[.51*k,.91,0],.041,.041)
    for(const s of [-1,1]){
      m.look(mango)
      m.bar([0,1.991,0],[k*.762,2.066,s*.428],.053,.053)
      m.bar([k*.762,2.066,s*.428],[k*1.053,1.74,s*.428],.04,.04)
      m.look(rubber).bar([k*1.24,1.74,s*.428],[k*.965,1.74,s*.428],.043,.044,8,true)
    }
  }
}

function climber(m:Mesher){
  for(const x of [-1.64,1.64])for(const k of [-1,1]) upright(m,x,k*.518,2.315)
  m.look(green)
  for(const k of [-1,1]) {
    m.bar([-1.699,2.311,k*.518],[1.699,2.311,k*.518],.052,.052,8,true)
    for(let i=1;i<=6;i++)m.bar([k*1.64,.321*i,-.518],[k*1.64,.321*i,.518],.024,.024)
  }
  m.look(mango)
  for(let i=-5;i<=5;i++)m.bar([i*.312,2.317,-.518],[i*.312,2.317,.518],.023,.023)
}

export const gymUnits=[
  {x:-3.35,z:1.6,h:0,r:.824,draw:walker},
  {x:-1.28,z:1.6,h:0,r:.824,draw:walker},
  {x:1.92,z:1.6,h:0,r:1.29,draw:trainer},
  {x:-2.07,z:-2.1,h:0,r:1.74,draw:climber},
  {x:2.44,z:-2.1,h:0,r:1.29,draw:trainer},
]
export function gymFrame(m:Mesher){
  for(const q of gymUnits) {
    m.push().move(gym[0]+q.x,0,gym[1]+q.z).turn(q.h)
    q.draw(m)
    m.pop()
  }
  for(let i=0;i<2;i++){
    const x=gym[0]+5.079, z=gym[1]+2.36-i*4.841
    m.look(dark).box(x,-.15,z,.077,1.335,.068)
    m.look(blue).box(x,1.048,z,.059,.326,1.456,'')
    m.look(mango).box(x,1.048,z,.064,.069,1.463)
  }
}
