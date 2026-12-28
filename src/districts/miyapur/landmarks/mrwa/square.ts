import type { Mesher } from '../../../../core/mesh.ts'
import { edge, type Point } from '../../geometry.ts'
import { label } from '../../lettering.ts'
import { cream, chalk, deep, gold, teal, ink, stone, bulb, terracotta, lantern, caps, rosette } from '../../ornaments.ts'
import { bunting, gate, posts, walls } from './site.ts'

const vermilion={col:0xb52c38,age:.25,rough:.76}
const cloth=[0xd33742,0xff9b25,0x75bc8d,0xef4d79,0x3ebdc6].map(col=>({col,rough:.93,glow:.071}))
const garland=[{col:0xf0b101},{col:0xf67511},{col:0xede7c3}]

// The four lanes have slightly different grades. Step down towards the
// south, using the same vertices as the collision and the garden.
function wall(m:Mesher,a:Point,b:Point,far:boolean) {
  edge(m,a,b,w=>{
    const n=Math.ceil(w/(far?12:3.316))
    const dx=w/n
    for(let i=0;i<n;i++) {
      const x=dx*(i+.5)-w/2
      const at=(i+.5)/n
      const y=-.017*(a[1]*(1-at)+b[1]*at)-.005*(a[0]*(1-at)+b[0]*at)
      m.look(cream).box(x,y-.461,0,dx+.053,1.554,.278)
      m.look(terracotta).box(x,y+1.092,0,dx+.047,.134,.361)
      if(far)continue
      m.look(teal).box(x,y+.34,0,dx,.119,.307)
      m.look(stone).box(x,y-.354,0,dx,.657,.31)
      m.look(terracotta).box(x-dx*.5,y-.408,0,.351,1.866,.365)
      m.look(cream).box(x-dx*.5,y+1.413,0,.426,.096,.44)
      m.look(deep).box(x-dx*.5,y+1.498,0,.321,.074,.314)
    }
  })
}

export function enclosure(m:Mesher,far=false) {
  for(const [a,b] of walls) wall(m,a,b,far)
  m.push().move(gate[0],.558,gate[1]).turn(180)
  for(const s of [-1,1]){
    const x=s*3.62
    m.look(stone).box(x,-.285,0,.974,1.053,.978)
    m.look(terracotta).box(x,.752,0,.84,2.233,.833)
    m.look(cream).box(x,2.967,0,1.013,.143,1.01)
    m.look(deep).box(x,3.093,0,1.073,.107,1.083)
    if(far)continue
    m.look(cream).box(x,.854,.431,.65,1.899,.055)
    m.look(teal).box(x,1.047,.47,.492,1.563,.041)
    rosette(m,x,1.75,.512,.214,cream,gold)
    m.look(bulb).lathe(x,3.191,0,[[.154,0],[.227,.137],[.161,.306],[0,.388]],10)
    m.look(gold).lathe(x,3.557,0,[[.094,0],[.08,.074],[0,.166]],8)
  }
  // Freestanding enamel plate beside the open entrance. It faces the
  // camera on the final eastbound leg as well as the approach from NH65.
  m.push().move(7.933,0,.163)
  m.look(cream).box(0,.644,0,7.837,1.792,.423)
  m.look(teal).box(0,.906,.221,7.56,1.352,.102,'')
  m.look(deep).box(0,2.437,0,8.023,.165,.619,'')
  if(!far) {
    m.look(chalk)
    caps(m,'MRWA',-2.461,1.573,.284,1.95,.539,.21)
    m.look(gold).box(-1.151,1.146,.279,.027,.829,.031)
    label(m,'hall_te',1.317,1.87,.292,3.941,.429)
    m.look(chalk)
    caps(m,'COMMUNITY CENTRE',1.302,1.305,.291,4.127,.323,.213)
    for(const s of [-1,1])lantern(m,3.501*s,2.61,.441)
  }
  m.pop()
  m.pop()
}

export function ribbons(m:Mesher) {
  for(const [x,z] of posts) {
    m.look(deep).bar([x,-.08,z],[x,5.48,z],.055,.035,7)
    m.look(gold).lathe(x,5.443,z,[[.068,0],[.079,.094],[0,.184]],7)
    m.look(bulb).lathe(x,4.636,z,[[.073,0],[.145,.171],[.083,.319]],7)
  }
  let colour=0
  for(const [a,b] of bunting) edge(m,a,b,w=>{
    const n=Math.ceil(w/.561),dx=w/n
    const y=(x:number)=>4.303+.962*(2*x/w)**2
    for(let i=0;i<n;i++) {
      const x=dx*i-w*.5,u=x+dx
      m.look(ink).bar([x,y(x),0],[u,y(u),0],.012,.012,4)
      m.look(cloth[colour++%5])
      const c=x+dx*.5,v=y(c),f=.107*Math.sin(i*4)
      const l=x+.032,r=u-.032
      m.quad([l,y(l),0],[c-.009,v-.519,f],[c+.009,v-.519,f],[r,y(r),0])
      m.quad([r,y(r),0],[c+.009,v-.519,f],[c-.009,v-.519,f],[l,y(l),0])
      if(i%2===1)m.look(bulb).bar([x,y(x),0],[x,y(x)-.109,0],.03,.062,6,true)
    }
  })
}

// Loops of real flower heads at the door, in alternating warm colours.
export function flowers(m:Mesher) {
  for(let i=-2;i<=2;i++){
    const cx=4.19*i
    for(let k=0;k<=36;k++) {
      const d=(k-18)/18
      const y=4.136+.629*d*d
      m.look(garland[Math.floor(k/4)%3]).bar([cx+d*2.035,y,-6.466],[cx+d*2.035,y,-6.599],.091,.074,5,true)
    }
  }
}

// A small swap shelf outside the MRWA fence, beside the book delivery.
export const SHELF:Point=[-17.927,-31.764]
export function books(m:Mesher) {
  m.push().move(SHELF[0],.532,SHELF[1]).turn(90)
  m.look(deep).box(0,.092,.217,1.628,2.214,.389)
  m.look(cream).box(0,.646,.437,1.466,1.313,.058)
  for (let k=0;k<3;k++) {
    const h=.634+k*.43
    m.look(terracotta).box(0,h,.547,1.491,.071,.361)
    let x=-.677
    for(let i=0;i<19;i++){
      const w=.045+.023*Math.cos(i*3.891+k)
      if(x+w>.68)break
      const y=h+.073,t=.273+.052*Math.cos(i*5.1)
      m.look([ink,teal,gold,vermilion,deep,terracotta][(i*5+k)%6]).box(x+w*.5,y,.596,w,t,.213)
      m.look(chalk).box(x+w*.5,y+t*.702,.705,w*.74,.022,.011)
      x+=w+.012
    }
  }
  m.look(chalk)
  caps(m,'BOOK EXCHANGE',0,2.081,.446,1.341,.151,.226)
  label(m,'library_te',0,.343,.447,1.089,.201)
  m.look(terracotta).box(0,2.296,.445,1.822,.112,.813,'')
  m.pop()
}
