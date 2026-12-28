import { Group } from 'three/webgpu'
import { Mesher, type Look } from '../../../core/mesh.ts'
import { LAYER, type Ctx } from '../../../core/types.ts'
import { TEX } from '../../../core/texindex.ts'
import { letters } from '../../../build/letters.ts'
import { BALL, HEIGHT, RELEASE } from './over.ts'

const dark:Look={col:0x1e343c,rough:.56,metal:.23}
const blue:Look={col:0x0f6881,rough:.51,metal:.14}
const sun:Look={col:0xffb126,rough:.54,glow:.13}
const timber:Look={col:0xeabc73,tex:TEX.plywood,rough:.63}
const tape:Look={col:0xa82c1d,rough:.86,age:.31}
const india:Look={col:0x144987,rough:.63}
const rubber:Look={col:0x242730,rough:.76}
const green:Look={col:0xe2ff35,rough:.74,glow:.57}
const paper:Look={col:0xfff9e8,rough:.6,glow:.32}

export function prop(ctx:Ctx,name:string,draw:(m:Mesher)=>void,cast=true){
  const m=new Mesher(), g=new Group()
  draw(m)
  for(const part of ctx.mats.meshes(m.out(),'park-'+name)){
    part.castShadow=cast
    if(cast)part.layers.enable(LAYER.SHADOW_NEAR)
    g.add(part)
  }
  return g
}

// A broad willow face, spine on the back, bevelled toe and tape grip.
// The handle points down local Y. Zero is the lower hand.
export function willow(m:Mesher){
  m.look(rubber).lathe(0,-.204,0,[[0,0],[.019,0],[.02,.015],[.016,.021],[.016,.295],[.021,.321]],11)
  for(let i=0;i<20;++i){
    m.look(i%3===0?rubber:tape)
    const y=-.179+i*.013
    m.bar([0,y,0],[0,y+.011,0],.017,.017,10)
  }
  m.look(timber)
  m.box(0,.114,0,.064,.083,.037,'')
  m.box(0,.153,0,.111,.518,.038,'')
  m.box(0,.667,0,.103,.019,.03,'')
  for(const x of [-.053,.053]) m.bar([x,.169,0],[x,.655,0],.006,.006,6,true)
  const ridge=.041
  m.quad([-.055,.18,-.019],[0,.173,-ridge],[0,.659,-ridge],[-.055,.664,-.019])
  m.quad([0,.173,-ridge],[.055,.18,-.019],[.055,.664,-.019],[0,.659,-ridge])
  for(const k of [-1,1]){
    m.push().turn(k<0?180:0)
    m.look(india).box(0,.168,.03,.106,.181,.038,'')
    m.look(tape).box(0,.351,.022,.106,.031,.017)
    for(let i=0;i<3;i++)m.look(sun).box(0,.242+i*.027,.05,.075-i*.016,.011,.004)
    m.look(paper)
    letters(m,'HYD',0,.192,.052,.024,0,.151)
    m.pop()
  }
}

export function ball(m:Mesher) {
  m.look(green)
  m.lathe(0,0,0,Array.from({length:13},(_,i):[number,number]=>{
    const a=i*Math.PI/12
    return [BALL*Math.sin(a),-BALL*Math.cos(a)]
  }),16)
  m.look(paper).bar([0,-.002,0],[0,.002,0],BALL+.001,BALL+.001,16)
  m.look(dark).bar([0,.002,0],[0,.0038,0],BALL+.0009,BALL+.0009,16)
}

/** An open hopper and rubber feed wheels on a folding stand. */
export function machine(m:Mesher) {
  m.push().move(RELEASE+.28,0,0).turn(90)
  for(const x of [-.361,.361]) {
    m.look(dark).bar([x,-.042,.245],[x*.52,1.308,0],.028,.027)
    m.bar([x,-.042,-.298],[x*.52,1.308,0],.028,.027)
    m.bar([x*.88,.242,.204],[x*.88,.242,-.249],.016,.016)
    m.look(rubber).bar([x-.044,.105,-.249],[x+.044,.105,-.249],.11,.11,10,true)
    m.look(paper).bar([x-.049,.105,-.249],[x+.049,.105,-.249],.054,.054,8,true)
  }
  m.look(dark).box(0,1.078,0,.572,.206,.452,'')
  m.look(blue).box(0,1.243,0,.658,.576,.445,'')
  m.look(dark).bar([0,HEIGHT,.215],[0,HEIGHT,.248],.125,.125,14,true)
  for(const k of [-1,1]){
    m.look(rubber).bar([k*.159,HEIGHT-.078,.219],[k*.159,HEIGHT+.078,.219],.099,.099,12,true)
    m.look(sun).box(k*.29,1.209,.228,.058,.553,.049)
  }
  m.look(blue).box(0,1.799,0,.521,.141,.342)
  m.look(sun).lathe(0,1.919,0,[[.124,0],[.28,.227],[.28,.396],[.263,.396],[.263,.151]],10)
  for(const k of [-1,0,1]){
    m.push().move(k*.122,2.307,.056)
    ball(m)
    m.pop()
  }
  m.look(paper)
  letters(m,'MYP',0,1.133,.239,.092,0,.158,.46)
  m.pop()
}

export function mark(m:Mesher){
  m.look({col:0x624120,rough:.98}).lathe(0,0,0,[[.066,0],[0,.001]],16)
}

// Padded cane channels over the shin, with two woven straps.
export function pads(m:Mesher){
  const cotton={col:0xeee9da,rough:.88,age:.19}
  for(const y of [.13,.314]){
    m.look(india).bar([0,y,0],[0,y+.03,0],.083,.085,11,true)
  }
  m.look(cotton)
  for(const i of [-3,-2,-1,0,1,2,3]){
    const x=i*.024, z=-.086+i*i*.004
    m.bar([x,.042,z],[x,.37,z],.014,.015,7,true)
  }
  for(const y of [.11,.27,.373,.416])m.bar([-.085,y,-.063],[.085,y,-.063],.032,.032,8,true)
  m.look(timber).box(0,.391,-.087,.137,.02,.012)
  m.look(india).box(0,.326,-.106,.093,.025,.015)
}

export function trail(m:Mesher){
  m.look({col:0xf6ffad,glow:.64})
  for(const i of [1,2,3]) {
    const z=i*.115, r=BALL*(.58-i*.127)
    m.bar([0,0,z-r],[0,0,z+r],r,r,6,true)
  }
}
export function target(m:Mesher){
  m.look({col:0xffd04b,glow:.38,rough:.76})
  m.lathe(0,0,0,[[.264,0],[.216,0]],28)
  m.look({col:0x7c3f21,rough:.73}).lathe(0,-.001,0,[[.295,0],[.255,0]],28)
}
