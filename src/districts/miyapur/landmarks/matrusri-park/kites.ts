import { Group, Vector3 } from 'three/webgpu'
import type { Ctx } from '../../../../core/types.ts'
import { Mesher, type V3 } from '../../../../core/mesh.ts'
import { game } from '../../../../game/store.ts'
import { AT } from './garden.ts'

// A fictional afternoon on the colony rooftops. The first patang is
// the paper one found in the west lane. The other two are always out.
// Coordinates in metres. Each line starts on a nearby apartment roof.
const flights = [
  { from:[520.2,19.3,53.4], to:[535.8,28.4,98.9], base:0x00696b, tip:0xf05732, scale:1.2 },
  { from:[553.1,10.2,55.3], to:[579.3,34.7,111.7], base:0x683258, tip:0xfab520, scale:1.47 },
  { from:[475.9,18.5,89.2], to:[529.7,23.9,115.5], base:0x255282, tip:0xf73464, scale:1.02 },
]
const gold=0xffbb28, paper=0xffefd1, cane=0x88411a
type Paint = (m:Mesher)=>void
type Pair = readonly [number,number]
const zero:Pair=[0,0], peak:Pair=[0,.735], low:Pair=[0,-.625]
const up=new Vector3(0,1,0)

function sail(m:Mesher,base:number,tip:number) {
  // A ridge along the spine. The bamboo crosspiece bows towards the
  // peak. A coloured face is visible from either side of the sheet.
  const fold=([x,y]:Pair,d=0):V3=>[x,y,Math.abs(x)*.163+d]
  function panel(a:Pair,b:Pair,c:Pair,col:number,offset=0) {
    m.look({col,rough:.91,age:0,glow:.062})
    for(const s of [-1,1]) {
      const v=(q:Pair)=>m.v(...fold(q,s*offset),-Math.sign(a[0]+b[0]+c[0])*.163*s,0,s,0,0)
      const i=v(a),j=v(b),k=v(c)
      const z=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
      if(s*z>0)m.tri(i,j,k)
      else m.tri(i,k,j)
    }
  }
  for (const sign of [-1,1]) {
    const corner:Pair=[.65*sign,.03]
    panel(peak,corner,zero,base)
    panel(zero,corner,low,tip)
    panel([0,.735],[.184*sign,.535],[0,.401],tip,.005)
    panel([0,.401],[.184*sign,.535],[.215*sign,.502],paper,.007)
    panel([0,.401],[.215*sign,.502],[0,.335],paper,.007)
    panel(corner,[.42*sign,.279],[.373*sign,.02],gold,.005)
    panel(corner,[.373*sign,.02],[.42*sign,-.202],base,.005)
    panel([0,-.272],[.34*sign,-.283],low,base,.006)
    panel([0,-.378],[.239*sign,-.384],low,gold,.009)
    // Small sunburst cut from contrasting paper around the bridle.
    const arc=(i:number,r:number):Pair=>[Math.sin(i*Math.PI/16)*r*sign,Math.cos(i*Math.PI/16)*r+.04]
    for(let i=0;i<16;i++) {
      panel(zero,arc(i,.174),arc(i+1,.174),paper,.011)
      panel(zero,arc(i,.137),arc(i+1,.137),gold,.015)
      if(i%2===0)panel(arc(i,.191),arc(i+1,.263),arc(i+2,.191),paper,.009)
    }
    const bow=(a:number):V3=>fold([sign*.65*a,.301-.271*a*a],.014)
    for(let i=0;i<9;i++) m.look({col:cane}).bar(bow(i/9),bow((i+1)/9),.006,.006,4)
    m.look({col:tip}).bar(fold(peak),fold(corner),.007,.007,4)
    m.look({col:paper}).bar(fold(corner),fold(low),.006,.006,4)
    m.look({col:tip}).bar([0,-.614,0],[.153*sign,-.784,.03],.013,.05,4,true)
  }
  m.look({col:cane}).bar(fold(peak,.013),fold(low,.013),.009,.007,5,true)
  for (const y of [.27,-.32]) m.look({col:paper}).bar([0,y,0],[0,0,-.182],.003,.003,4)
}

function ribbon(m:Mesher) {
  // Pleated paper bows tied onto two fine streamers.
  for(const sign of [-1,1]) {
    const point=(u:number):V3=>[sign*(.046*u+.055*Math.sin(6.25*u)),-u,.062*u+.146*u*u]
    for(let i=0;i<15;i++) m.look({col:sign<0?gold:paper}).bar(point(i/10),point((i+1)/10),.011,.011,4)
    for(const y of [.27,.67,1.07,1.46]) {
      const [x,h,z]=point(y)
      m.look({col:sign<0?0xf05732:paper})
      for(const d of [-1,1]) m.bar([x,h,z],[x+d*.082,h+d*.039,z],.014,.051,4,true)
    }
  }
}

function build(ctx:Ctx,name:string,paint:Paint) {
  const group=new Group(),m=new Mesher()
  paint(m)
  for (const mesh of ctx.mats.meshes(m.out(),name)) group.add(mesh)
  return group
}

/** A fixed length of string constrains the gusts to a spherical arc.
 * The tail lags behind the roll and flutters faster than the frame. */
export function kites() {
  let move:((t:number,gust:number,enabled:boolean)=>void)[]=[]
  function extra(ctx:Ctx,y:number) {
    const root=new Group()
    root.name='Matrusri rooftop kites'
    move=flights.map(({from,to,base,tip,scale},i)=>{
      const sheet=build(ctx,'patang',m=>sail(m,base,tip))
      const thread=build(ctx,'cotton',m=>m.look({col:0xa27752}).bar([0,0,0],[0,1,0],.0052,.0052,4))
      const tail=i===0?build(ctx,'paper bows',ribbon):undefined
      if(tail){tail.position.y=-.61;sheet.add(tail)}
      root.add(sheet,thread)
      sheet.scale.setScalar(scale)
      thread.position.set(from[0]-AT[0],ctx.ground.base(from[0],from[2])-y+from[1],from[2]-AT[1])
      const step=new Vector3(to[0]-AT[0],to[1],to[2]-AT[1]).sub(thread.position)
      const length=step.length()
      const yaw=Math.atan2(step.x,step.z), rise=Math.asin(step.y/length)
      const wind=new Vector3(), line=new Vector3()
      return (t:number,gust:number,enabled:boolean)=>{
        sheet.visible=thread.visible=i>0 || enabled
        if(!sheet.visible)return
        const u=t*.84+2.26*i, bank=Math.sin(u)+.36*Math.sin(u*2.34)
        const sweep=(i===0?.009:.06)*gust
        const a=yaw+sweep*bank,b=rise+.64*sweep*Math.sin(1.51*u+.7)
        wind.set(Math.sin(a)*Math.cos(b),Math.sin(b),Math.cos(a)*Math.cos(b))
        sheet.position.copy(thread.position).addScaledVector(wind,length)
        sheet.rotation.set(-.3+.068*Math.sin(u*1.87),a+.105*Math.sin(u*1.25),-.21*bank,'YXZ')
        if(tail)tail.rotation.set(-.23+.16*Math.cos(u*4.7),.32*Math.sin(2.1*u),.37*Math.sin(u-.86))
        sheet.updateMatrixWorld(true)
        line.set(0,0,-.182*scale).applyQuaternion(sheet.quaternion).add(sheet.position).sub(thread.position)
        thread.scale.y=line.length()
        thread.quaternion.setFromUnitVectors(up,line.normalize())
        thread.updateMatrixWorld(true)
      }
    })
    update(0,ctx)
    return root
  }
  function update(_dt:number,ctx:Ctx) {
    const gust=Math.min(1.2,.68+.17*ctx.env.wind.length())
    const enabled=game.secrets.some(s=>s.id==='kite'&&s.found)
    for(const fly of move) fly(ctx.time,gust,enabled)
  }
  return {extra,update}
}
