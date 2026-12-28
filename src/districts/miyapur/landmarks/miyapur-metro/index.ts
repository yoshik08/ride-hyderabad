// See docs/research/landmarks/miyapur-metro.json. The station frame rises
// with the rail deck. +s points towards JNTU, its right (+v) towards MDAV.
import type { Mesher } from '../../../../core/mesh.ts'
import { boxSolid, even, tower, type Tower } from '../../../../landmarks/metro-stations/access.ts'
import { across, lit, onSide, sign } from '../../../../landmarks/metro-stations/boards.ts'
import { end } from '../../../../landmarks/metro-stations/ends.ts'
import { farArm } from '../../../../landmarks/metro-stations/far.ts'
import { bx, LOOK } from '../../../../landmarks/metro-stations/shape.ts'
import type { Spec } from '../../../../landmarks/metro-stations/spec.ts'
import { landmark, type Draw, type Station } from '../../../../landmarks/metro-stations/station.ts'
import { arm, armSolid, door, entrance, type Arm } from '../../../../landmarks/metro-stations/street.ts'
import { pierAt } from '../../../../landmarks/metro-stations/under.ts'
import { typical } from '../../../../landmarks/metro-stations/walls.ts'
import { prints } from './prints.ts'
import { letters } from '../../../../build/letters.ts'
import { PLATFORM } from '../../transit.ts'
import { label } from '../../lettering.ts'

const ivory = { ...LOOK.wall, col:0xd9d8d1, age:.44 }
const canopy = { ...LOOK.sheet, col:0xbfc5c6, rough:.5, metal:.23, age:.34 }
const navy = { col:0x173050, rough:.57, age:.14 }
const led = { col:0xfffff2, glow:.73, rough:.6, age:.04 }
const red = { col:0xc53037, glow:.08, rough:.55, age:.17 }
const hall: [number,number] = [-31,38.25]
const site = { id:'miyapur-metro', name:'Miyapur Metro',
  a:[PLATFORM[0],PLATFORM[1]] as [number,number], b:[PLATFORM[2],PLATFORM[3]] as [number,number],
  platform:55.46,
}
// Stair feet and concourse links from OSM ways 1410831810–12 and
// 1411063611–13. Widths, landings, covers and lift positions are estimates.
// Arms A and B are on the X Roads side, C and D on the JNTU side.
const A: Arm = { board:'MIYAPUR   A',wide:4.4,F:{k:1,v0:20.42,v1:24.34,way:even(36.5,74.96,4,3.42),roof:'barrel',sheet:canopy,solidFoot:true} }
const B: Arm = { board:'MIYAPUR   B',wide:4.5,F:{k:1,v0:20.22,v1:24.63,way:[[-25.8,0],[-45.4,.86],[-65.85,.86],[-69.1,1]],roof:'bent',sheet:canopy,esc:1.6,escTo:1,flat:true} }
const C: Arm = { board:'MIYAPUR   C',wide:4.35,F:{k:-1,v0:14.26,v1:18.32,way:even(-28.6,-77.02,4,4.9),roof:'barrel',sheet:canopy,solidFoot:true} }
const D: Arm = { board:'MIYAPUR   D',wide:4.65,F:{k:-1,v0:15.4,v1:19.84,way:[[36.6,0],[54.72,.84],[66.56,.84],[70.54,1]],roof:'bent',sheet:canopy,esc:1.62,escTo:1,flat:true} }
const ARMS = [A,B,C,D]
const LIFTS: Tower[] = [
  {k:1,s0:28.96,s1:32.18,v0:20.61,v1:24.28,door:'a',top:-3.36,cap:.21},
  {k:-1,s0:-24.32,s1:-21.08,v0:14.52,v1:18.26,door:'z',top:-3.36,cap:.21},
]

const face = (d:1|-1): Draw => S => end(S,{ dir:d,
  left:[[1.68,4.14,-5.29,-4.09,'dark'],[4.71,9.39,-5.29,-4.09,'open']],
  right:[[2.23,4.51,-6.75,-4.08,'open'],[4.96,6.82,-6.76,-4.08,'open'],[7.28,9.57,-6.76,-4.08,'open']],
})
const identity = (sides=false): Draw => S => m => {
  for (const d of [-1,1] as const) across(m,d*S.f.L/2,d,d*7.31,0,()=>{
    if (!sides) {
      lit(m,S)
      // Narrow red roundel with a white station initial, our own artwork.
      m.look(navy).bar([0,-.948,.042],[0,-.948,.134],.423,.423,20,true)
      m.look(led).bar([0,-.948,.132],[0,-.948,.145],.348,.348,20,true)
      m.look(red).bar([0,-.948,.142],[0,-.948,.16],.272,.272,20,true)
      m.look(led)
      letters(m,'M',0,-1.084,.168,.254,0,.196)
      m.look(navy).box(0,-2.814,.073,.065,1.278,.069)
    }
    m.look(navy)
    label(m,'station_te',-1.258,-1.853,.055,2.143,.6,.088,sides)
    label(m,'station_en',1.174,-1.853,.055,1.951,.55,.088,sides)
    label(m,'station_hi',-1.258,-2.491,.055,1.85,.524,.088,sides)
    label(m,'station_ur',1.174,-2.512,.055,1.791,.574,.088,sides)
  })
}

// Perforated side panels, platform nameplates and a clean red stripe
// distinguish the terminus when arriving from either side of the colony.
function boards(S: Spec) {
  return (m: Mesher) => {
    for (const k of [-1,1]) {
      onSide(m,k,2.5,10.17,-3.28,()=>{
        m.look(navy).box(0,0,0,9.8,1.31,.145,'')
        m.look(red).box(0,-.11,0,9.83,.165,.192,'')
        m.look(led).box(0,.247,.126,.035,.83,.022)
        label(m,'station_te',-2.263,.68,.089,3.95,.812)
        label(m,'station_en',2.282,.68,.089,3.67,.812)
      })
      for (const s of [-19,22]) onSide(m,-k,s,-8.9,1.06,()=>{
        m.look(navy).box(0,0,0,3.5,.597,.096,'')
        m.look(led)
        label(m,'station_en',0,.307,.067,2.28,.402)
      })
    }
  }
}
const signals: Draw = S => m => {
  for (const d of [-1,1] as const) {
    const s=d*(S.f.L/2+2.05), y=S.f.low(s,0)+5.42
    m.look(LOOK.steel).box(0,y,-s,28.19,.28,.36,'')
    for (const k of [-1,1]) {
      const x=k*13.89
      m.box(x,S.f.low(s,x)-.42,-s,.17,6.13,.168)
    }
    across(m,s,d,0,y,()=>{
      m.look(led).box(0,0,.154,27.7,.28,.082,'')
      m.look(red)
      for (let i=-16;i<=16;++i) m.box(i*.841,.016,.196,.229,.247,.025,'n')
      sign(m,-7.46,.236,.189,3.914,1.537,[[d<0?'JNTU':'MIYAPUR',.294],[d<0?'KUKATPALLY':'X ROADS',.261]],0x1c624c,0xfffaee,.169)
    })
  }
}
const stripes: Draw = S => m => {
  for (const k of [-1,1]) {
    m.look(red)
    bx(m,k,-S.f.L/2+.195,S.f.L/2-.195,10,10.065,.024,.197,'i')
  }
  for (const s of pierAt(S)) for (const d of [-1,1] as const) across(m,s+1.703*d,d,0,0,()=>{
    m.look(navy).box(0,-11.981,0,1.59,.629,.086,'')
    m.look(red).box(0,-12.018,.033,1.61,.097,.09,'')
    m.look(led).box(0,-11.688,.061,1.259,.043,.045)
  })
}

export const miyapur: Station = {
  site, ways:ARMS.map(a=>a.F),
  spec: f => ({f,bays:24,piers:10,wall:ivory,sheet:canopy,hall,
    sides:[typical(f.L/2,hall,[door(C),door(D)]),typical(f.L/2,hall,[door(B),door(A)])]}),
  drains:[[-58,-33.5,40.5,59],[-58.5,-37,43,59]],
  near:[face(-1),face(1),identity(),...ARMS.flatMap(arm),...LIFTS.map(t => (S:Spec)=>tower(S,t)),stripes,signals,boards],
  close:[identity(true),...ARMS.map(entrance),prints(1),prints(-1)],
  far:[S=>m=>{
    for (const a of ARMS) {
      farArm(S,a.F)(m)
      const [u,v]=door(a)
      m.look(ivory)
      bx(m,a.F.k,u,v,9.91,a.F.v1,-8.17,-5.86,'i')
    }
  }],
  solids(S,s) {
    for (const a of ARMS) armSolid(S,s,a)
    for (const t of LIFTS) boxSolid(S,s,t.k,t.s0,t.s1,t.v0,t.v1,S.f.y(t.s0,t.top!))
    for (const d of [-1,1]) for (const k of [-1,1]) {
      const t=d*(S.f.L/2+2.05), x=k*13.89, p=S.f.at(t,x), y=S.f.ground0(t,x)
      s.addCircle(...p,.113,y-.42,y+5.76)
    }
  },
}
export default landmark(miyapur)
