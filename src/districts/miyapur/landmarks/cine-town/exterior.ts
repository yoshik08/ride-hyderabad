import type { Look, Mesher } from '../../../../core/mesh.ts'
import { TEX } from '../../../../core/texindex.ts'
import { edge, ring } from '../../geometry.ts'
import { caps, teal, deep, cream, gold, chalk, ink, bulb } from '../../ornaments.ts'
import { label } from '../../lettering.ts'
import { poster } from '../../billboards.ts'
import { mural } from './mural.ts'
import { front, local, W } from './site.ts'

const shell:Look={tex:TEX.plaster_clean,col:0xdfc7af,rough:.76,bump:.483,age:.383}
const base:Look={tex:TEX.granite_clad,col:0x634854,bump:.531,age:.322,rough:.53}
const wine:Look={col:0x781e37,rough:.472,age:.187,metal:.181}
const glass:Look={col:0x3f3852,metal:.54,rough:.191,glow:.127}
const wall:Look={tex:TEX.acp_panel,col:0x36243b,metal:.254,bump:.716,rough:.539,age:.17}
const pink:Look={col:0xd23e62,glow:.48,rough:.371,age:.11}
const neon:Look={col:0xffce67,glow:.695,age:.05}
const sea:Look={col:0x49d2bb,glow:.4,age:.106}

export function mass(m:Mesher,far=false) {
  m.look(base).prism(local,-3.392,2.291)
  m.look(shell).prism(local,2.257,12.522)
  ring(local,(a,b,i)=>edge(m,a,b,w=>{
    m.look(wine).box(0,11.701,0,w+.2,.901,.332)
    m.look(cream).box(0,12.576,0,w+.236,.211,.363)
    if (i===4 || i===0) {
      if (!far) mural(m,w,i===4)
      return
    }
    if(far || i===2)return
    m.look(base).box(0,3.431,0,w+.023,.352,.16)
    const n=Math.floor(w/5.19)
    for(let j=0;j<n;j++){
      const x=w*((j+.5)/n-.5)
      m.look(shell).box(x,2.291,0,.611,9.381,.464)
      m.look(teal).box(x,8.729,0,.696,2.973,.509)
      m.look(cream).box(x,8.591,0,.737,.249,.586)
    }
  }))
  if(far)return
  for(const x of [-12,11]){
    m.look(wall).box(x,12.491,-12.358,13.21,.78,6.691)
    for(const z of [-14.961,-12.2,-9.548]){
      m.look(cream).box(x,13.21,z,11.73,.606,1.912)
      for(const dx of [-4.236,-1.412,1.412,4.236]){
        m.look(ink).lathe(x+dx,13.801,z,[[.824,0],[.815,.132],[0,.132]],11)
      }
    }
  }
}

export function facade(m:Mesher,far=false) {
  // Cinema strip. The central tower and both marquees are an original
  // interpretation, with a deep awning shading the sloping east forecourt.
  m.look(wall).box(0,1.356,.137,W*2,11.161,.482)
  for (const s of [-1,1]){
    m.look(wine).box(s*11.94,5.818,.384,20.918,6.711,.482)
    m.look(base).box(s*(W-.675),.213,.717,1.356,12.821,1.749)
  }
  m.look(wall).box(0,5.208,.892,16.668,8.633,1.163)
  m.look(teal).box(0,9.783,1.428,15.448,3.877,.548)
  m.look(wine).box(0,5.821,2.048,22.471,1.894,4.308,'')
  m.look(cream).box(0,7.684,2.127,22.812,.27,4.547,'')
  m.look(deep).box(0,13.733,.883,16.808,.36,1.832,'')
  if(far)return
  for(const s of [-1,1]){
    for(let i=0;i<6;i++){
      const x=(18.633+i*.502)*s
      m.look(wall).box(x,1.866,.722,.374,10.651,.574)
      m.look(i%2?gold:pink).box(x,2.109,1.039,.111,10.033,.081)
    }
    for(let i=0;i<3;i++){
      const x=s*(7.836+i*.471)
      m.look(teal).box(x,7.325,1.359,.43,6.899-i*.502,1.097,'')
      m.look(sea).box(x,7.417,1.927,.071,6.714-i*.483,.091)
    }
    for(let i=0;i<4;i++){
      m.look(wine).box(s*11.928,8.414+i*1.173,.927,5.311,.143,.268)
    }
    m.look(gold).box(s*10.938,6.007,4.236,.111,1.559,.102)
    for(const h of [1.969,4.719,7.915,10.895]) {
      m.look(neon).box(s*22.187,h,1.611,.778,.115,.126)
    }
  }
  m.look(neon).box(0,5.781,4.194,22.371,.13,.167,'')
  m.look(pink).box(0,7.61,4.326,22.486,.123,.164)
  m.look(bulb)
  caps(m,'CINE TOWN',0,11.463,1.714,14.034,1.611,.321,.194)
  m.look(neon)
  label(m,'cinema_te',0,12.899,1.726,6.722,.822)
  m.look(chalk)
  caps(m,'MIRAJ CINEMAS',0,6.791,4.224,14.43,.849,.389,.18)
  m.look(sea)
  caps(m,'MIYAPUR',0,8.859,1.49,8.288,.487,.913)
  for(const i of [-1,1]) for(const y of [10.391,12.876]) m.look(neon).box(i*5.545,y,1.71,3.048,.065,.08)
}

export const bills=[-1,1].map(s=>front(m=>{
  const x=13.884*s
  m.look(wall).box(x,5.762,1.137,8.833,7.181,.623,'')
  m.look(neon).box(x,5.937,1.461,8.471,6.84,.101,'')
  poster(m,s<0?2:1,x,6.073,1.626,8.193,6.526)
}))

export function foyer(m:Mesher) {
  for(const side of [-1,1]){
    for(let i=0;i<10;i++){
      const x=side*(i+.5)*2.104
      m.look(ink).box(x,1.693,.621,2.109,4.278,.527)
      m.look(i%3?glass:{...glass,col:0x684244,glow:.291}).box(x,2.398,.937,1.941,3.347,.148)
      m.look(gold).box(x,4.915,1.027,2.008,.037,.034)
      m.look(cream).box(x+side*1.041,1.625,1.055,.127,4.619,.198)
      if(i>4)continue
      m.look(bulb).box(x,5.658,2.364,1.471,.161,.188,'')
      m.look(gold).bar([x+.817,3.052,1.124],[x+.817,4.074,1.124],.043,.043,6,true)
    }
    // The separate queues follow the raking forecourt down towards the lake.
    const x=side*14.341
    m.look(wall).box(x,1.613,1.418,6.962,3.708,1.004)
    m.look(wine).box(x,4.433,1.583,7.088,1.251,1.455,'')
    m.look(chalk)
    caps(m,side===-1?'BOX OFFICE':'INTERVAL',x,5.039,2.323,5.576,.503)
    for(const dx of [-2.184,0,2.184]) {
      m.look(glass).box(x+dx,2.645,1.929,1.889,1.698,.19)
      m.look(ink).bar([x+dx,3.286,2.011],[x+dx,3.286,2.099],.214,.214,12,true)
      m.look(gold).box(x+dx,2.716,2.098,2.068,.113,.451)
    }
    for(const u of [2.933,9.144]){
      m.look(base).lathe(u*side,.731,3.518,[[.58,0],[.58,2.49],[.492,2.597],[.492,5.165]],12)
      m.look(teal).lathe(u*side,2.647,3.518,[[.598,0],[.598,2.423],[.748,2.991],[.746,3.243]],12)
      for(const y of [2.836,5.397])m.look(neon).lathe(u*side,y,3.518,[[.737,0],[.751,.088],[.733,.183]],12)
    }
  }
  m.look(base).box(0,.041,2.127,21.808,2.114,3.681)
  for(let i=0;i<7;i++) m.look(shell).box(0,.143,4.026+(6-i)*.284,21.888,.961+i*.176,.324)
}

export function bulbs(m:Mesher){
  for(let i=-26;i<=26;i++){
    const x=i*.402
    for(const y of [6.077,7.495])m.look(neon).bar([x,y,4.191],[x,y,4.264],.069,.065,6,true)
  }
  for(const s of [-1,1]){
    for(let i=0;i<8;i++){
      const x=s*(11.1+i*.911)
      m.look(ink).bar([x,.963,4.693],[x,2.671,4.693],.044,.044,7)
      for(const y of [2.116,2.671])m.look(gold).bar([x,y,4.704],[x,y,2.36],.041)
    }
  }
}
