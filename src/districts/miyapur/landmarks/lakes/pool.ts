import { Group } from 'three/webgpu'
import { Mesher, type Look, type V3 } from '../../../../core/mesh.ts'
import { TEX } from '../../../../core/texindex.ts'
import type { Ctx } from '../../../../core/types.ts'
import type { Site } from './site.ts'

const stalk:Look={col:0x73944a,rough:.69}
const trunk:Look={tex:TEX.bark_neem,col:0x9f755a,rough:.91,bump:.758,age:.44}
const petal:Look={col:0xffacbc,rough:.56,glow:.13}
const inner:Look={col:0xffe7da,rough:.47,glow:.17}
const pollen:Look={col:0xffb02d,rough:.52,glow:.12}
const leaves=[0x758934,0x59923f,0x388056,0x8d9c53,0x669947]

/** Small lotus clumps. Float at each tank's own waterline. */
function lotus(m:Mesher,x:number,z:number,h:number){
  m.look(stalk).bar([x,-.064,z],[x,h,z],.009,.007,5)
  m.push().move(x,h,z)
  for(let j=0;j<12;j++) {
    m.push().turn(30*j).tilt(j%2?19:46)
    m.look(j%2?inner:petal)
    const a:V3=[0,0,0],b:V3=[.034,.059,-.023],c:V3=[0,.119,.011],d:V3=[-.034,.059,-.023]
    m.quad(a,b,c,d).quad(a,d,c,b).pop()
  }
  m.look(pollen).lathe(0,.005,0,[[.01,0],[.03,.053],[0,.068]],7)
  m.pop()
}

function pad(m:Mesher,x:number,z:number,r:number,i:number) {
  m.look({col:leaves[i%leaves.length],rough:.52})
  m.push().move(x,.032+.014*(i%3),z).turn(i*129)
  const centre=m.v(0,0,0,0,1,0,0,0)
  for(let j=0;j<10;j++){
    const a=-j*.627
    const k=m.v(r*Math.cos(a),.012+.009*Math.cos(3*a),r*Math.sin(a),0,1,0,0,0)
    if(j>0)m.tri(centre,k-1,k)
  }
  m.pop()
}

function perch(m:Mesher,s:Site){
  const a=s.scope+.76
  m.look(trunk).bar([a-.61,-1.38,-11.965],[a-.277,.713,-11.671],.172,.1,7,true)
  m.bar([a-.286,.67,-11.679],[a+.052,1.146,-11.463],.107,.063,7,true)
  m.bar([a-.096,1.132,-11.5],[a+.474,1.238,-11.081],.064,.041,7,true)
  m.look({col:0xbba06d,rough:.913}).bar([a+.474,1.238,-11.081],[a+.476,1.239,-11.079],.037,.033,8,true)
  m.look(trunk).bar([a-.26,.684,-11.681],[a-1.046,.881,-11.079],.072,.046,6,true)
  m.bar([a-.651,.787,-11.374],[a-.82,1.168,-11.199],.042,.014,5,true)
  m.bar([a-.462,.226,-11.797],[a+.69,.119,-11.838],.097,.037,6,true)
}

export function pool(m:Mesher,s:Site,y:number){
  m.push().move(0,y,0)
  perch(m,s)
  for(let j=0;j<7;j++){
    const u=(2*j/6-1)*(s.half-1.2)
    const v=-11.62-1.47*(j*7%4)
    for(let i=0;i<31;i++){
      const a=2.399*i+j, r=.515*Math.sqrt(i)
      const x=u+Math.cos(a)*r,z=v+Math.sin(a)*r*.645
      pad(m,x,z,.161+.034*(i*9%5),i+j)
      if((i+j)%7===1)lotus(m,x+.174,z+.12,.154+.031*((i+j*7)%6))
    }
  }
  m.pop()
}

const russet={col:0x8f4431,rough:.77}
const blue={col:0x0787b5,rough:.55,glow:.08}
const white={col:0xf8f3dc,rough:.69,glow:.06}
const black={col:0x192537,rough:.54}
const red={col:0xe04724,rough:.44}

// Bill, white bib, chestnut head and a blue wing with a dark shoulder.
// Size at the perch is about 30 cm from tail to beak.
function bird(m:Mesher) {
  for(const d of [-1,1]){
    const z=d*.019
    m.look(red).bar([-.013,.011,z],[0,.051,z],.004,.004,5)
    m.bar([-.021,.001,z],[.029,.009,z],.004,.002,5)
  }
  m.look(russet).push().move(0,.083,0).roll(-44)
  m.lathe(0,-.087,0,[[.015,0],[.038,.023],[.047,.066],[.046,.097],[.028,.131],[0,.135]],12)
  m.look(white).lathe(.027,-.038,0,[[0,0],[.018,.036],[.018,.064],[.014,.087],[0,.095]],10)
  for(const d of [-1,1]){
    m.look(blue).bar([-.018,-.092,.033*d],[-.014,.021,.035*d],.012,.024,7,true)
    m.look(black).bar([-.014,.012,.035*d],[-.006,.042,.035*d],.024,.016,7,true)
    // Long narrow primaries overlap the shoulder. The last one has a white tip.
    for(let i=0;i<5;i++){
      const v=i*.006
      m.look({col:[0x08b6bc,0x007d98,0x14457c,0x254061,0x183650][i],rough:.55})
      m.bar([-.021-v*.47,-.107+i*.009,d*(.035+i*.001)],[-.025+v,.013,d*(.055+i*.0003)],.0038,.0052,6,true)
    }
    m.look(white).bar([.002,.012,d*.053],[.005,.002,d*.054],.0046,.0038,6,true)
    m.look(blue).bar([-.032,-.141,.006*d],[-.017,-.039,.006*d],.009,.015,6,true)
  }
  m.pop()
}

function head(m:Mesher) {
  m.look(russet).lathe(0,-.013,0,[[.023,0],[.041,.018],[.04,.053],[.027,.073],[0,.079]],12)
  m.look(white).bar([.012,.004,0],[.035,.028,0],.029,.016,9,true)
  m.look(red).bar([.022,.034,0],[.114,.023,0],.016,.001,10)
  m.look({col:0x6c251c}).bar([.029,.036,0],[.109,.025,0],.008,.002,7)
  m.look(white).bar([.031,-.003,0],[.049,.018,0],.018,.012,8,true)
  for(const d of [-1,1]) {
    m.look(black).bar([.017,.044,d*.03],[.019,.044,d*.039],.009,.007,7,true)
    m.look(white).bar([.022,.047,d*.038],[.023,.047,d*.041],.002,.001,5,true)
  }
}

export function kingfisher(s:Site){
  let pose:Group|undefined
  function extra(ctx:Ctx,y:number) {
    const root=new Group(), body=new Group(), skull=pose=new Group()
    const a=s.scope+.76
    const [x,z]=s.world([a+.033,-11.462])
    body.position.set(x-s.at[0],waterline(s)-y+1.203,z-s.at[1])
    body.rotation.y=-(s.angle+(s.patel?161:21))*Math.PI/180
    root.add(body)
    skull.position.set(.019,.106,0)
    body.add(skull)
    for(const [group,draw] of [[body,bird],[skull,head]] as const) {
      const m=new Mesher()
      draw(m)
      for (const part of ctx.mats.meshes(m.out(),s.id+':kingfisher'))group.add(part)
    }
    return root
  }
  function update(_dt:number,ctx:Ctx){
    if(!pose)return
    const t=ctx.time
    // Pause between quick turns. Head dips towards the water.
    pose.rotation.y=.54*Math.tanh(5*Math.sin(t*1.366))-.09
    pose.rotation.z=-.344-.23*Math.tanh(6*Math.sin(t*1.611+.87))
    pose.updateMatrixWorld(true)
  }
  return {extra,update}
}

export const waterline=(s:Site)=>s.patel?6.87:16.1
