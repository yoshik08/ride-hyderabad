import { TEX } from '../../../../core/texindex.ts'
import { BUCKET, PATTERN, type Mesher } from '../../../../core/mesh.ts'
import { align, iron, rail, white } from './campus.ts'

const clay = { tex:TEX.soil_red, col:0xd28a5d, rough:.95, age:.49, bump:.42 }
const track = { tex:TEX.dust_gravel, col:0xdcb382, rough:.92, age:.46 }
const chalk = { col:0xffe9c2, rough:.96, age:.38 }
const oxide = { col:0x9f5141, rough:.96, age:.3 }
const line = (m:Mesher,x:number,z:number,w:number,d:number,y=.096) => {
  m.quad([x-w/2,y,z+d/2],[x+w/2,y,z+d/2],[x+w/2,y,z-d/2],[x-w/2,y,z-d/2])
}
function rectangle(m: Mesher,x:number,z:number,w:number,d:number) {
  for(const s of [-1,1]) {
    line(m,x+s*w/2,z,.069,d-.065)
    line(m,x,z+s*d/2,w+.069,.069)
  }
}
export function courtyard(m: Mesher) {
  m.look(track).box(0,.008,-5,69.34,.054,38.6)
  m.look(clay).box(6,.049,-5.65,48.55,.034,33.62)
  m.look(chalk)
  for (let k=0;k<3;++k) {
    const x=30.3+k*1.236
    line(m,x,-4.94,.066,34.5)
  }
  // Long jump run-up and chalk badminton markings are creative details.
  rectangle(m,5.24,-4.56,6.1,13.4)
  line(m,5.24,-4.56,6.14,.049)
  for (const s of [-1,1]) {
    line(m,5.24,-4.56+1.98*s,6.08,.055)
    line(m,5.24,-4.56+(6.7-.76)*s,6.08,.055)
    line(m,5.24,-4.56+4.34*s,.055,4.72)
    line(m,5.24+2.59*s,-4.56,.059,13.36)
  }
  // Ground assembly lanes, separated from the parked vehicles.
  for (let k=0;k<6;++k) {
    m.look(chalk)
    line(m,21.47,-14.83+1.52*k,10.68,.039)
  }
  for (const s of [-1,1]) {
    const x=5.24+s*3.095
    m.look(iron).lathe(x,.078,-4.56,[[.174,0],[.171,.137],[.032,.16],[.032,1.55],[0,1.55]],8)
    m.look(white).box(x,1.55,-4.56,.069,.095,.064)
  }
  // Single thin cutout net, the tape dips very slightly in the middle.
  for (const s of [-1,1]) {
    m.push().move(5.24,0,-4.56).turn(s===1?0:180)
    m.look({ col:0x493e3b, tex:PATTERN.mesh, pitch:.08, fill:.083 },BUCKET.CUT)
    m.quad([-3.08,.807,0],[3.08,.807,0],[3.08,1.553,0],[-3.08,1.553,0])
    m.look(white).bar([-3.1,1.602,0],[0,1.566,0],.027,.029,4)
    m.pop()
  }
}
export const COURT_DETAILS = [align(m=>{
  for (const s of [-1,1]) {
    for(let j=0;j<4;++j) {
      const x=19.1+j*1.51
      m.look(oxide).lathe(x,.06,5.3+s*1.491,[[.183,0],[.181,.045],[.14,.057],[.061,.313],[.061,.333],[0,.333]],7)
      m.look(chalk).lathe(x,.201,5.3+s*1.491,[[.119,0],[.095,.06]],7)
    }
  }
  // A rack of balls. Muted so it is a detail when looking into the court.
  m.look(rail).box(30.54,.12,9.75,1.09,.064,.566)
  for (const x of [30.04,31.04]) m.box(x,.07,9.75,.043,.85,.53)
  for (const z of [9.507,9.993]) for (const y of [.32,.69,.92]) m.box(30.54,y,z,1.03,.036,.036,'')
  for (let i=0;i<3;++i) m.look({col:[0xe69130,0xf7ebbb,0xc66638][i]}).lathe(30.227+i*.316,.195,9.957,[[.08,0],[.142,.06],[.144,.156],[.118,.224],[.044,.27],[0,.28]],8)
})]
