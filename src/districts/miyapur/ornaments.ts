// Shared details for the colony's hand-painted wayfinding and civic buildings.
import { letters, textWidth } from '../../build/letters.ts'
import type { Look, Mesher } from '../../core/mesh.ts'
import { TEX } from '../../core/texindex.ts'

export const terracotta:Look={tex:TEX.plaster_clean,col:0xbc5230,rough:.82,bump:.32,age:.41}
export const cream:Look={...terracotta,col:0xffe6ac,age:.29}
export const chalk:Look={col:0xfff6d5,rough:.71,glow:.19}
export const gold:Look={col:0xffbd45,rough:.45,metal:.21,age:.12}
export const teal:Look={col:0x126968,rough:.54,metal:.08,age:.26}
export const deep:Look={col:0x0d4043,rough:.47,age:.28}
export const stone:Look={tex:TEX.granite_clad,col:0x645458,rough:.69,bump:.3,age:.34}
export const bulb:Look={col:0xffebba,glow:.78}
export const ink:Look={col:0x292d37,metal:.23,rough:.62,age:.38}

// The stroke alphabet's ink sits just outside the em. Leave room for it.
export function caps(m:Mesher,text:string,x:number,y:number,z:number,w:number,h:number,spacing=.35,weight=.164) {
  const height=Math.min(w/textWidth(text,1,spacing),h)
  letters(m,text,x,y-height/2,z,height,0,weight,spacing)
}

export function arrow(m:Mesher,x:number,y:number,z:number,length:number,angle=0) {
  m.push().move(x,y,z).roll(angle)
  const w=.125*length
  m.box(-.05*length,-w/2,0,.908*length,w,.02,'')
  for (const s of [-1,1]) {
    m.push().move(.467*length,0,0).roll(s*42)
    m.box(-.183*length,-w/2,0,.415*length,w,.019,'')
    m.pop()
  }
  m.pop()
}

/** Six pairs of hand-painted petals around a brass centre. */
export function rosette(m:Mesher,x:number,y:number,z:number,r:number,a:Look=terracotta,b:Look=gold) {
  m.push().move(x,y,z)
  for(let i=0;i<12;i++) {
    const l=(i%2?.86:1)*r
    m.push().roll(i*30)
    m.look(i%2?a:b).quad([0,l*.16,0],[l*.17,l*.56,0],[0,l,0],[-l*.17,l*.56,0])
    m.pop()
  }
  m.look(b).bar([0,0,-.009],[0,0,.014],r*.21,r*.177,10,true)
  m.pop()
}

/** Lanterns on brackets, with light positions supplied by each site. */
export function lantern(m:Mesher,x:number,y:number,z:number) {
  m.look(ink).box(x,y+.02,z-.132,.066,.085,.25)
  m.look(bulb).lathe(x,y-.197,z,[[0,0],[.114,.028],[.153,.345],[0,.345]],6)
  m.look(deep).lathe(x,y+.132,z,[[.215,0],[.216,.061],[.069,.133],[.052,.202],[0,.202]],6)
  m.look(gold).lathe(x,y-.231,z,[[0,0],[.15,.024],[.15,.073],[0,.073]],6)
}
