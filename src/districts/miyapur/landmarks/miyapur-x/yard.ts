import type { Part } from '../../../../landmarks/index.ts'
import type { Mesher } from '../../../../core/mesh.ts'
import { TEX } from '../../../../core/texindex.ts'
import { label } from '../../lettering.ts'
import { caps, ink, gold, chalk } from '../../ornaments.ts'
import { edge, ring } from '../../geometry.ts'
import { at, YARD, BOOTH } from './site.ts'
import { cage, dumper, excavator } from './equipment.ts'

const sheet={tex:TEX.corrugated,col:0x357497,bump:.722,rough:.511,age:.439}
const steel={col:0x676970,metal:.39,rough:.567,age:.637}
const yellow={col:0xffb621,rough:.54,age:.292,glow:.119}
const sand={tex:TEX.dust_gravel,col:0xb48960,bump:.86,rough:.939,age:.184}

// On the south side of NH 65. The work area is a fictional roadside
// compound for the Allwyn–Miyapur project. No live lanes are narrowed.
export function fence(far=false):Part {
  return (m,ctx,y)=>{
    m.push().move(-BOOTH[0],-y,-BOOTH[1])
    ring(YARD,(a,b,k)=>edge(m,a,b,w=>{
      const n=Math.ceil(w/(far?9:2.821)),dx=w/n
      for(let i=0;i<n;i++) {
        const t=(i+.5)/n,x=w*(t-.5)
        const h=ctx.ground.base(a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]))
        const height=k<2?1.816:2.566
        m.look(sheet).box(x,h-.254,0,dx+.026,height+.24,.11)
        if(far)continue
        m.look(steel).box(x-dx/2,h-.232,0,.108,height+.311,.175)
        m.look(chalk).box(x,h+height-.281,0,dx,.119,.133)
        m.look(yellow).box(x,h+.283,0,dx,.274,.157)
        for(let j=-1;j<=1;j++){
          m.push().move(x+dx*.263*j,h+.421,0).roll(-26)
          m.look(ink).box(0,-.158,0,.199,.328,.181)
          m.pop()
        }
      }
    }))
    m.pop()
  }
}

function siteSign(m:Mesher) {
  for(const x of [-2.459,2.459])m.look(steel).box(x,-.251,0,.163,4.295,.143)
  m.look(ink).box(0,1.94,0,6.082,2.717,.157,'')
  m.look(yellow).box(0,2.011,.085,5.94,2.572,.049)
  m.look(ink)
  caps(m,'ALLWYN   MIYAPUR',0,4.073,.123,5.697,.396,.276)
  caps(m,'FLYOVER WORK',0,3.496,.123,5.224,.393,.321)
  m.look(ink).box(0,2.142,.119,5.657,1,.027)
  m.look(chalk)
  label(m,'slow_te',-1.049,2.64,.147,3.239,.566)
  m.look(gold)
  caps(m,'SLOW',1.771,2.63,.153,1.7,.439,.211,.211)
}

function materials(m:Mesher) {
  // Aligned stacks of precast concrete drains. The visible open ends
  // have a second wall and a chipped lip around the bore.
  m.push().tilt(-90)
  for(let i=0;i<3;i++)for(let j=0;j<4-i;j++){
    m.look({tex:TEX.concrete,col:0x969898,bump:.59,rough:.872,age:.326})
    m.lathe((j-1.5+i/2)*1.336,0,.657+1.139*i,
      [[.536,0],[.645,0],[.664,.092],[.661,.193],[.639,.194],[.639,3.298],[.536,3.298],[.536,0]],13)
  }
  m.pop()
}

export const yard=(far:boolean)=>[
  fence(far),
  at([-93.5,-144.14],2,m=>excavator(m,far)),
  at([-84.37,-145.31],4,m=>dumper(m,far)),
  at([-114.4,-135.1],0,m=>{
    m.look(sand).lathe(0,-.617,0,[[6,0],[4.861,1.432],[1.83,3.546],[0,3.877]],9)
    m.lathe(4,-.529,-4,[[4.017,0],[2.769,1.347],[.617,2.431],[0,2.54]],7)
    m.look({tex:TEX.soil_red,col:0x954530,rough:.96,bump:.93}).lathe(8,-.5,2,[[5.27,0],[1.673,2.175],[0,2.647]],8)
  }),
  at([-87,-121],0,m=>{
    m.look(sheet).box(0,-.407,0,13.94,3.47,4.928)
    m.look(chalk).box(0,3.027,0,14.36,.31,5.213,'')
    if(!far)for(let i=-2;i<=2;i++) {
      m.look(ink).box(i*2.753,i===-1?.081:1.318,-2.496,1.569,i===-1?2.429:1.168,.113)
      m.look(yellow).box(i*2.753,2.504,-2.723,1.918,.131,.513)
    }
  }),
  ...far?[]:[
    at([-104.81,-151.96],166,siteSign),
    at([-62.827,-140.083],-90,siteSign),
    at([-73.94,-134.212],-23,materials),
    at([-109.9,-120.11],-.44,m=>cage(m,5.63)),
    at([-105.71,-120.11],-.44,m=>cage(m,6.17)),
    at([-101.57,-120.11],-.44,m=>cage(m,5.859)),
  ]
]
