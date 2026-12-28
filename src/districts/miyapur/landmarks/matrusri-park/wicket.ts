import { letters } from '../../../../build/letters.ts'
import type { Mesher } from '../../../../core/mesh.ts'
import { TEX } from '../../../../core/texindex.ts'
import { edge, type Point } from '../../geometry.ts'
import { chalk, dark, field, green, lights, mango, milk, radius } from './garden.ts'
import { WICKET } from '../../cricket/over.ts'

// Batting crease at the west end. This is a short local boundary, with
// the same wicket-to-wicket distance as a full-size pitch.
export const STUMP=WICKET
const cane={tex:TEX.plywood,col:0xdbb36e,rough:.74,age:.3}
const dry={tex:TEX.dust_gravel,col:0xe3bc86,rough:.93,age:.43,bump:.48}
const red={col:0xb6382e,rough:.68,age:.29}

export function strip(m:Mesher){
  m.push().move(field[0],.018,field[1])
  m.look(dry).box(0,-.021,0,23.52,.041,3.14)
  for(const k of [-1,1]){
    m.look(chalk).box(k*STUMP,.022,0,.062,.009,2.64,'bnew')
    m.box(k*(STUMP-1.219),.022,0,.064,.009,3.06,'bnew')
    for(const j of [-1,1]) m.box(k*10.1,.022,j*1.319,2.56,.009,.061,'bnew')
    for(const z of [-.098,0,.098]){
      m.look(cane).bar([k*STUMP,.022,z],[k*STUMP,.744,z],.018,.018,8,true)
      m.look(red).bar([k*STUMP,.518,z],[k*STUMP,.632,z],.021,.021,8)
    }
    for(const j of [-1,1])
      m.look(cane).bar([k*STUMP,.743,j*.008],[k*STUMP,.743,j*.107],.014,.014,8,true)
  }
  const p=(i:number):Point=>[radius[0]*Math.cos(Math.PI/44*i),radius[1]*Math.sin(Math.PI/44*i)]
  for(let i=0;i<88;i++)edge(m,p(i),p(i+1),w=>{
    m.look(i%4<2?chalk:mango).box(0,-.025,0,w+.006,.047,.094,'bwe')
  })
  m.pop()
}

export function kit(m:Mesher){
  m.push().move(29.1,0,11.4).turn(-27)
  // An old folding scoreboard beside a canvas kit bag.
  for (const k of [-1,1]) {
    m.look(cane).box(.976*k,-.061,.02,.072,1.89,.07)
    m.bar([.976*k,0,-.683],[.976*k,1.593,0],.036,.036,5)
  }
  m.look(green).box(0,.62,0,2.427,1.34,.155,'')
  m.look(dark).box(0,.671,.082,2.342,1.225,.027)
  m.look(chalk)
  letters(m,'GULLY CRICKET',0,1.551,.104,.13,0,.15,.414)
  m.box(0,1.434,.106,1.986,.016,.004)
  m.look(mango)
  letters(m,'PLAY',0,.919,.111,.313,0,.152,.416)
  m.push().turn(180)
  m.look(chalk)
  letters(m,'ONE OVER',0,1.392,.093,.173,0,.146,.39)
  m.look(mango)
  letters(m,'6 BALLS',0,.889,.093,.216,0,.158,.41)
  m.pop()
  m.look({tex:TEX.fabric,col:0x245787,rough:.95,age:.3}).box(.28,.032,.317,1.24,.307,.43,'')
  m.look(chalk).box(.28,.169,.522,1.254,.054,.034)
  for(const k of [-1,1]){
    m.look(dark).box(.29+k*.27,.033,.537,.069,.323,.031)
    m.bar([.29+k*.27,.344,.537],[.312,.406,.336],.02,.02)
  }
  m.push().move(-.772,.018,.419).roll(14)
  m.look(cane).box(0,0,0,.125,.585,.048,'')
  m.look(red).bar([0,.56,0],[0,.874,0],.017,.017,7,true)
  m.box(0,.293,.025,.099,.204,.007)
  m.pop()
  m.pop()
}

export function floodlights(m:Mesher) {
  for(const [x,z] of lights){
    m.push().move(x,0,z).turn(Math.atan2(x-field[0],-z)*180/Math.PI)
    m.look(dark).lathe(0,-.12,0,[[.253,0],[.253,.655],[.117,.755],[.056,7.86]],9)
    m.box(0,7.263,0,1.422,.106,.11,'')
    for(const k of [-1,1]){
      m.push().move(k*.364,7.52,.051).turn(k*12).tilt(31)
      m.look(dark).box(0,-.216,0,.649,.44,.15,'')
      m.look(milk)
      for(const y of [-.15,-.038,.074])m.box(0,y,.082,.552,.089,.027,'nbew')
      m.pop()
    }
    m.pop()
  }
}
