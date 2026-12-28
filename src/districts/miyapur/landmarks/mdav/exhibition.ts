import { Group } from 'three/webgpu'
import { Mesher } from '../../../../core/mesh.ts'
import { LAYER, type Ctx } from '../../../../core/types.ts'
import { game } from '../../../../game/store.ts'
import { solarSystem } from '../../cargo/planets.ts'
import { caps, chalk, gold, ink, rosette, teal, terracotta } from '../../ornaments.ts'
import { AZIMUTH, CENTRE, align, brass, panel, pink, sill, wine, world, type Point } from './campus.ts'

// A fictional science fair beside the painted sports lines. The middle
// project is delivered by the rider. It then stays in the district save.
const TABLE:Point=[24.14,-25.58]
const top=.891
const blue={col:0x234168,rough:.72,age:.098}
const paper={col:0xfff4da,rough:.85,age:.095}
const red={col:0xda432f,rough:.61}
const cord={col:0x694340,rough:.78}
function table(m:Mesher) {
  m.push().move(TABLE[0],0,TABLE[1]).turn(180)
  for(const x of [-2.14,0,2.14]){
    for(const d of [-1,1])for(const s of [-1,1])m.look(ink).box(x+s*.871,-.049,d*.251,.052,.906,.052)
    m.look(sill).box(x,.791,0,2.056,.082,.742,'')
    const fabric=x===0?wine:blue
    m.look(fabric).box(x,.87,0,2.062,top-.87,.772)
    m.box(x,.281,.384,2.061,.609,.017,'')
    for(let i=0;i<16;i++) m.box(x+(i-7.5)*.127,.282,.402,.036,.534,.019)
    m.look(gold);panel(m,x,.324,.416,2.056,.033)
    m.look(paper);panel(m,x,.523,.416,.757,.229)
    m.look(blue);caps(m,x<0?'ENERGY':x>0?'EARTH':'SPACE',x,.639,.428,.582,.114)
    // Folded project cards.
    m.look(chalk).box(x+.621,top,.17,.329,.164,.019)
    m.look(wine);caps(m,x<0?'14':x>0?'16':'15',x+.621,.992,.182,.118,.075)
    for(let i=0;i<4;i++)m.look(blue).box(x+.621,.912+i*.009,.181,.135+i*.027,.004,.003)
  }
  m.look(blue).box(0,top,-.258,1.387,.455,.057)
  m.look(chalk);caps(m,'OUR SOLAR SYSTEM',0,top+.375,-.218,.869,.066)
  m.look(gold);panel(m,0,top+.305,-.223,.723,.012)
  // The heading hangs between bamboo poles, clear of the view of the rooms.
  for(const x of [-3.264,3.264]) {
    m.look(cord).bar([x,-.04,-.516],[x,2.65,-.516],.042,.023,7,true)
    m.look(terracotta).lathe(x,.003,-.516,[[.187,0],[.269,.301],[.279,.369],[0,.369]],9)
    m.look(brass).lathe(x,2.622,-.516,[[.06,0],[.066,.054],[0,.131]],8)
  }
  m.look(cord).bar([-3.38,2.422,-.516],[3.38,2.422,-.516],.033,.033,6,true)
  m.look(wine).box(0,1.904,-.516,4.122,.545,.076,'')
  m.look(gold) // two narrow hems
  for(const h of [1.934,2.381])panel(m,0,h,-.471,4.089,.019)
  m.look(chalk);caps(m,'SCIENCE FAIR',0,2.169,-.454,2.974,.249)
  for(const x of [-1.731,1.731])rosette(m,x,2.159,-.451,.144,gold,chalk)
  for(const s of [-1,1])for(let i=0;i<4;i++){
    const x=(2.235+i*.267)*s
    m.look([gold,teal,red,pink][i])
    m.quad([x-.114,2.416,-.494],[x-.004,2.153,-.478],[x+.004,2.153,-.478],[x+.114,2.416,-.494])
  }
  m.pop()
}

function otherProjects(m:Mesher) {
  m.push().move(TABLE[0],top,TABLE[1]).turn(180)
  m.look({col:0x599956}).box(-2.14,0,0,1.117,.052,.555)
  for(const x of [-2.347,-1.94]){
    const h=x< -2?.853:.658
    m.look(sill).bar([x,.046,-.026],[x,h,-.026],.049,.024,9)
    m.look(ink).bar([x,h,-.076],[x,h,.081],.031,.031,9)
    m.push().move(x,h,.083)
    for(let i=0;i<3;i++){
      m.roll(120);m.look(chalk).quad([-.024,0,0],[.059,.034,0],[.009,.344,0],[-.023,.344,0])
      m.look(red);panel(m,-.004,.298,.006,.031,.043)
    }
    m.look(red).bar([0,0,-.003],[0,0,.052],.048,.047,8,true)
    m.pop()
  }
  // Papier mâché volcano and three orange lava streams.
  m.look({col:0x498f69}).box(2.134,0,0,1.052,.051,.604)
  m.look(terracotta).lathe(2.124,.046,0,[[.303,0],[.238,.19],[.102,.463],[.08,.468]],11)
  m.look(red).lathe(2.124,.046,0,[[.132,.415],[.104,.474],[.068,.459],[0,.431]],11)
  m.push().move(2.124,.046,0).turn(132)
  for(let i=0;i<3;i++){
    m.turn(92);m.look(gold).bar([0,.451,.103],[.063,.183,.232],.024,.021,6)
    m.look(red).bar([.063,.183,.232],[.037,.007,.308],.021,.013,6)
  }
  m.pop().pop()
}

export const exhibition=align(table)
export const exhibits=align(otherProjects)

let project: Group | undefined
export function display(ctx:Ctx) {
  const m=new Mesher()
  solarSystem(m)
  const g=new Group()
  g.name='Anjali’s science project'
  const [x,z]=world(TABLE)
  g.position.set(x-CENTRE[0],top,z-CENTRE[1])
  g.rotation.y=-(AZIMUTH+180)*Math.PI/180
  for (const k of ctx.mats.meshes(m.out(),'mdav-project')) {
    k.layers.enable(LAYER.SHADOW_NEAR)
    g.add(k)
  }
  project=g
  updateProject()
  return g
}
export function updateProject() {
  if(project)project.visible=game.finished.includes('science-fair')
}
