import type { Mesher } from '../../../core/mesh.ts'
import { caps, chalk, gold } from '../ornaments.ts'

type Planet=[number,number,number,number,number]
const planets:Planet[]=[
  // x, height, z, radius, paint. Each ball is mounted on a bamboo skewer.
  [-.209,.17,-.028,.064,0xffab16],  // sun
  [-.184,.095,.092,.012,0xab7151],
  [-.093,.113,.033,.024,0xf28b32],
  [-.097,.204,.088,.032,0x2396e7],
  [-.037,.169,-.053,.021,0xda3d25],
  [.017,.121,.067,.046,0xb95e36],
  [.089,.221,-.004,.052,0xffbf49],  // Saturn
  [.126,.113,.079,.029,0x3adcd5],
  [.216,.139,-.08,.026,0x365ac2],
  [.227,.127,.068,.014,0xbb8b72],
]
function sphere(m:Mesher,x:number,y:number,z:number,r:number,col:number) {
  const prof:[number,number][]=[]
  for(let i=0;i<=7;i++){
    const a=i*Math.PI/7
    prof.push([Math.sin(a)*r,-Math.cos(a)*r])
  }
  m.look({col,rough:.65,age:.125,glow:col===0xffab16?.481:.168}).lathe(x,y,z,prof,r>.03?16:7)
}

// The same cardboard project rides behind the player and then appears on
// the exhibition table. A stray ninth planet is part of Anjali's story.
export function solarSystem(m:Mesher) {
  const card={col:0x1e2c57,rough:.66,age:.16}
  m.look(card).box(0,0,0,.562,.047,.304,'')
  m.look(gold).box(0,.044,0,.564,.006,.306)
  m.look(card).box(0,.05,0,.558,.006,.3)
  for(let i=0;i<46;i++){
    m.look(i%3?chalk:gold).box(.26*Math.sin(56*i),.056,.136*Math.sin(i*33),.005,.001,.005)
  }
  for(const [x,y,z,r,col] of planets) {
    m.look({col:0xd5b378,rough:.83}).bar([x,.047,z],[x,y,z],.0032,.0034,5)
    sphere(m,x,y,z,r,col)
  }
  for(const [i,col] of [[5,0xffddb3],[6,0xf78a25]]){
    const [x,y,z,r]=planets[i]
    m.push().move(x,y,z).roll(i===6?17:-6)
    m.look({col,glow:.116}).lathe(0,0,0,[[r*.971,-r*.366],[r*1.028,-r*.096],[r*1.013,.131*r]],16)
    m.look(chalk).lathe(0,0,0,[[r*.978,.299*r],[r*.957,.405*r]],16)
    m.pop()
  }
  // Two paper rings with a slit between them.
  m.push().move(.089,.221,-.004).roll(17).tilt(-19)
  for(const r of [.082,.099]) {
    m.look(r>.09?chalk:gold).lathe(0,0,0,[[r-.013,0],[r,0],[r,.003],[r-.013,.003],[r-.013,0]],24)
  }
  m.pop()
  for(let j=0;j<3;j++) {
    const a=j*1.89+.41
    sphere(m,-.097+.026*Math.cos(a),.205+Math.sin(a*2)*.015,.088+.026*Math.sin(a),.012,0x55a84a)
  }
  m.look(chalk)
  caps(m,'SOLAR SYSTEM',0,.022,.154,.288,.023,.264)
  for (const x of [-.236,-.19,.19,.236])m.look(gold).bar([x,.023,.152],[x,.023,.154],.009,.009,5,true)
}
