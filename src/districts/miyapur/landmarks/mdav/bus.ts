// Parked school buses, modelled here rather than occupying traffic slots.
// The arrangement follows the western row in the school photograph.
// Wheelbase, paint, lettering and fleet size are illustrative.
import type { Mesher } from '../../../../core/mesh.ts'
import { letters } from '../../../../build/letters.ts'
import { align, iron, panel, rail, white, wine } from './campus.ts'

const tyre={col:0x22242a,rough:.9,age:.46}
const rubber={col:0x222b30,rough:.72,age:.32}
const black={col:0x263038,rough:.43,age:.12}
const pane={col:0x364958,metal:.4,rough:.17,age:.06}
const sunny={col:0xffb516,rough:.43,age:.18}
const ochre={...sunny,col:0xdd8210}
const top={...sunny,col:0xffcc40}
const chrome={col:0xb4b9ac,rough:.32,metal:.73,age:.21}
const red={col:0xb32e19,rough:.38,age:.11}
const amber={col:0xff7920,rough:.34,age:.09}
const reflector={col:0xffefad,rough:.28,metal:.24,age:.11}

const fleet = [
  // x, z, compass heading in the school frame
  [-25.66,-15.63,89],[-25.91,-12.01,91],[-26.4,-8.56,87],
  [-25.87,-4.92,89.6],[-26.34,-1.46,90.1],[-25.46,2.08,88],[-25.83,5.67,90],
  [-10.1,6.71,90],
]
function wheel(m: Mesher,s: number,z: number,fine: boolean) {
  m.push().move(s*1.161,.475,z).turn(-90*s)
  if (!fine) {
    m.look(tyre).bar([0,0,-.228],[0,0,.105],.477,.477,12,true)
    m.look(iron).bar([0,0,.101],[0,0,.137],.279,.279,10,true)
    m.look(chrome).bar([0,0,.136],[0,0,.168],.176,.164,8,true)
  } else {
    m.look(chrome)
    for (let i=0;i<6;++i) {
      m.push().roll(i*60)
      panel(m,0,.189,.145,.046,.056)
      m.pop()
    }
    m.look(tyre).box(0,-.397,.021,.18,.626,.049)
  }
  m.pop()
}

function body(m: Mesher) {
  m.look(black).box(0,.404,.03,2.237,.682,9.46,'')
  m.look(sunny).box(0,.968,0,2.424,.721,9.62,'b')
  for (const [z,d] of [[-4.156,1.28],[.028,4.89],[4.17,1.25]]) m.box(0,.471,z,2.412,.512,d,'b')
  m.look(black).box(0,1.686,0,2.381,1.073,9.55)
  // Stepped shoulder under a shallow curved yellow roof.
  m.look(top).box(0,2.74,0,2.443,.253,9.66,'')
  m.look(top).box(0,2.987,0,2.218,.095,9.44).box(0,3.079,0,1.72,.047,9.17)
  m.look(ochre).box(0,2.73,0,2.474,.064,9.68,'')
  m.look(rail).box(0,3.105,.07,.96,.117,1.071)
  for (const s of [-1,1]) {
    for (const z of [-2.962,2.983]) wheel(m,s,z,false)
    m.push().turn(-90*s)
    // Local x points south on the right side of the bus.
    m.look(black)
    panel(m,0,1.095,1.222,9.6,.097)
    m.look(ochre)
    panel(m,0,.573,1.216,4.89,.106)
    for (let i=0;i<9;++i) {
      const x=s*(i-4)*1.039
      if (s===-1 && i===1) {
        m.look(black)
        panel(m,x,.53,1.224,1.01,2.202)
        m.look(pane)
        for (const d of [-.224,.224]) panel(m,x+d,.736,1.236,.378,1.85)
        continue
      }
      m.look({...pane,col: i%3===1 ? 0x526572 : 0x394e5a})
      panel(m,x,1.753,1.205,.931,.908)
      m.look(sunny)
      panel(m,x+.516*s,1.708,1.213,.062,1.01)
    }
    m.look(black)
    for (const y of [1.853,2.056,2.447]) panel(m,s*1.033,y,1.217,7.268,.041)
    for (const k of [-1,1]) {
      m.look(sunny).box(k*4.721,1.689,1.16,.135,1.067,.115,'nbt')
      m.look(reflector)
      panel(m,k*4.211,.715,1.222,.213,.066)
    }
    m.pop()
  }

  // Windscreen, rubber edging, bumper and two pairs of lamps.
  m.push().turn(180)
  m.look(pane)
  panel(m,0,1.442,4.848,2.238,1.202)
  m.look(black)
  panel(m,0,1.4,4.866,.036,1.241)
  m.box(0,.406,4.82,2.415,.27,.175,'')
  m.look(iron)
  panel(m,0,.758,4.823,1.227,.549)
  m.look(dash)
  panel(m,0,2.693,4.848,1.88,.242)
  for (const s of [-1,1]) {
    m.look(black)
    panel(m,s*.926,.763,4.826,.514,.312)
    m.look(reflector)
    panel(m,s*.851,.821,4.839,.283,.192)
    m.look(amber)
    panel(m,s*1.096,.821,4.839,.129,.192)
    m.look(iron).bar([s*1.11,2.588,4.749],[s*1.456,2.586,4.949],.025,.025,4)
    m.look(black).box(s*1.456,2.228,4.95,.166,.387,.089,'')
  }
  m.pop()

  m.look(pane)
  panel(m,0,1.819,4.789,2.085,.77)
  m.look(black).box(0,.43,4.823,2.417,.257,.133,'')
  for (const s of [-1,1]) {
    m.look(red)
    panel(m,s*1.032,.799,4.83,.187,.381)
    m.look(amber)
    panel(m,s*1.032,1.20,4.83,.187,.129)
  }
}

const dash={col:0xffc123,rough:.51,age:.17}
function fleetDetails(m: Mesher, i: number) {
  for (const s of [-1,1]) {
    for (const z of [-2.962,2.983]) wheel(m,s,z,true)
    m.push().turn(-90*s)
    m.look(wine)
    letters(m,'MATRUSRI DAV',s*.378,1.284,1.239,.235,0,.159,.37)
    m.look(black)
    for (const u of [.22,.69]) panel(m,s*(u-3.594),1.731,1.243,.058,.906)
    m.look(white)
    panel(m,s*4.214,1.259,1.236,.454,.289)
    m.look(black)
    letters(m,String(i+1),s*4.214,1.327,1.244,.139,0,.18,.33)
    m.pop()
  }
  m.push().turn(180)
  m.look(black)
  letters(m,'SCHOOL BUS',0,2.738,4.858,.149,0,.19,.33)
  for (const s of [-1,1]) {
    m.bar([s*.74,1.416,4.899],[s*.36,1.779,4.912],.018,.018,4)
    m.push().move(s*.493,1.721,4.941).roll(-6)
    panel(m,0,0,0,.734,.037)
    m.pop()
  }
  m.look(chrome)
  for (let j=0;j<4;++j) panel(m,0,.827+j*.119,4.837,1.126,.035)
  m.look(dash)
  panel(m,0,.46,4.921,.54,.188)
  m.pop()
}

function parked(i: number,fine: boolean) {
  return align(m=>{
    const [x,z,h]=fleet[i]
    m.push().move(x,.065,z).turn(h)
    if (fine) fleetDetails(m,i)
    else body(m)
    m.pop()
  })
}
export const BUSES = fleet.map((_,i)=>parked(i,false))
export const BUS_DETAILS = fleet.map((_,i)=>parked(i,true))
export function parkedMasses(m: Mesher) {
  for (const [x,z] of fleet) {
    m.look(sunny).box(x,.47,z,9.62,2.61,2.43)
    m.look(pane).box(x,1.685,z,9.654,1.06,2.47)
  }
}
