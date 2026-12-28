import type { Mesher } from '../../../../core/mesh.ts'
import { gazebo, chalk, dark, green, lime, mango, milk, roof, stone, tile } from './garden.ts'

export const posts=Array.from({length:8},(_,i)=>{
  const a=(i+.5)*Math.PI/4
  return [gazebo[0]+Math.cos(a)*3.36,gazebo[1]+Math.sin(a)*3.36] as [number,number]
})

export function shelter(m:Mesher,far=false) {
  m.push().move(gazebo[0],0,gazebo[1]).turn(22.5)
  m.look(stone).lathe(0,-.31,0,[[4.11,0],[4.11,.443],[3.87,.443],[3.87,.595],[0,.595]],8)
  m.look(tile).lathe(0,.28,0,[[3.88,0],[3.88,.052],[0,.052]],8)
  m.look(dark).lathe(0,2.858,0,[[0,0],[4.41,0],[4.41,.168]],8)
  m.look(roof).lathe(0,3,0,[[4.55,0],[4.55,.145],[.61,1.89],[0,1.89]],8)
  for(let i=0;i<8;i++){
    m.push().turn(i*45)
    m.look(lime).box(0,.282,3.36,.26,2.643,.26,'')
    if(!far) {
      m.look(stone).box(0,.29,3.36,.381,.57,.38)
      m.look(green).box(0,.8,3.36,.402,.093,.4).box(0,2.58,3.36,.369,.28,.36)
      m.look(mango).box(0,2.566,3.36,.393,.077,.386)
      m.look(mango).bar([0,3.14,4.56],[0,4.907,.6],.057,.055,6)
      m.push().turn(-22.5)
      m.look(green).box(0,2.641,3.1,2.51,.151,.131,'')
      m.look(lime).box(0,3.054,4.19,3.511,.103,.07,'')
      for(const k of [-1,1]){
        m.look(green).bar([k*1.229,2.054,3.1],[k*.68,2.76,3.1],.056,.065,6)
        if(i%4===2) continue
        m.look(stone).box(k*.782,.307,2.79,.23,.437,.354)
      }
      if(i%4!==2) {
        m.look(lime).box(0,.724,2.79,2.142,.106,.488,'')
        m.look(green).box(0,1.21,3.077,2.528,.056,.058,'')
        for(let j=-3;j<=3;j++)m.box(j*.28,.354,3.077,.025,.859,.026)
      }
      m.pop()
    }
    m.pop()
  }
  if(!far) {
    m.look(mango).lathe(0,4.86,0,[[.67,0],[.67,.128],[.48,.18],[.15,.251],[.145,.42],[0,.613]],8)
    m.look(milk).lathe(0,2.748,0,[[0,0],[.429,0],[.429,.138]],16)
  }
  m.pop()
}

export function petals(m:Mesher) {
  // Rangoli on the tiled floor. Two concentric stars of differently
  // coloured petals are visible through the pavilion entrance.
  m.push().move(gazebo[0],.337,gazebo[1])
  for(let i=0;i<16;i++){
    m.push().turn(i*22.5)
    const r=i%2 ? 1.628 : 1.917
    m.look(chalk).cap([[0,.228],[-.177,1.07],[0,r],[.177,1.07]],.004)
    m.look(i%2 ? mango : green).cap([[0,.485],[-.125,1.07],[0,r-.141],[.125,1.07]],.009)
    m.pop()
  }
  m.look(mango).lathe(0,0,0,[[.34,0],[.34,.017],[0,.017]],24)
  m.pop()
}
