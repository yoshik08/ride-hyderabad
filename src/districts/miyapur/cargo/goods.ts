import type { Mesher } from '../../../core/mesh.ts'
import { panel } from '../geometry.ts'
import { chalk, deep, gold, ink, teal, terracotta } from '../ornaments.ts'
import { solarSystem } from './planets.ts'

const tin={col:0x9faeb3,metal:.68,rough:.32}
const chrome={col:0xecf2ea,metal:.5,rough:.18}
const blue={col:0x2260a2,rough:.67}
const paper={col:0xd49b59,rough:.81}
const red={col:0xd02832,rough:.49,glow:.127}
const strap={col:0x363d47,rough:.73}

function books(m:Mesher,step:number) {
  const titles=[red,teal,gold,deep,blue]
  for(let i=0;i<(step===1?9:5);i++) {
    m.push().move(0,.028*i,0).turn(i*37%8-3.5)
    m.look(titles[i%5]).box(0,0,0,.298,.027,.227,'')
    m.look(chalk).box(.004,.003,0,.297,.021,.229)
    m.look(titles[i%5]);panel(m,0,.002,.117,.301,.023)
    m.look(chalk);panel(m,-.018,.009,.119,.117,.008)
    m.look(gold);panel(m,.116,.009,.119,.024,.008)
    if(i%3===1) m.look(red).box(-.14,.012,.012,.061,.002,.043)
    m.pop()
  }
  for(const d of [-1,1]){
    const h=(step===1?9:5)*.028
    m.look(paper).box(d*.092,-.004,0,.008,h+.007,.264,'')
    m.look(deep).box(d*.092,.001,0,.013,h-.012,.246)
  }
}

function flowers(m:Mesher) {
  m.look(paper).lathe(0,0,0,[[.116,0],[.179,.137],[0,.137]],14)
  for(let i=0;i<6;i++){
    const r=.119+i*.01
    m.look(i%2?terracotta:gold).lathe(0,.005+i*.022,0,[[r,0],[r+.011,.009],[r+.011,.014]],14)
  }
  for(let i=0;i<46;i++){
    const d=Math.sqrt(i/46)*.155,a=i*2.4
    const x=d*Math.cos(a),z=d*Math.sin(a),h=.233-d*.65
    m.look({col:[0xffad10,0xff6d0f,0xffd520,0xbb361a,0xfab322][i%5],glow:.136})
    m.lathe(x,h-.011,z,[[.019,0],[.037,.017],[.029,.043],[0,.054]],6)
  }
  for(let i=0;i<10;i++) {
    m.push().turn(i*36)
    m.look({col:i%2?0x5a8c39:0x257044})
    m.quad([0,.15,.089],[-.05,.156,.162],[0,.112,.219],[.05,.169,.171])
    m.pop()
  }
}

function tiffin(m:Mesher,step:number) {
  for(const d of step===1?[-1,1]:[0]){
    const x=d*.097,h=d===1?.14:.205
    m.look(tin).lathe(x,0,0,[[.081,0],[.09,.011],[.09,h],[0,h]],12)
    for(let i=.059;i<h;i+=.067)m.look(chrome).lathe(x,i,0,[[.09,0],[.094,.005],[.092,.01],[.09,.011]],12)
    m.look(d===1?teal:red).lathe(x,h,0,[[.093,0],[.093,.014],[.052,.023],[0,.024]],12)
    for(const e of [-1,1]) {
      m.look(chrome).box(x+e*.091,.029,0,.008,h+.043,.026)
      m.look(ink).box(x+e*.091,.085,0,.013,.031,.029)
    }
    m.look(ink).bar([x-.093,h+.071,0],[x+.093,h+.071,0],.01,.01,6,true)
  }
}

function chai(m:Mesher) {
  for(const x of [-.102,.102]){
    m.look(tin).lathe(x,0,0,[[.048,0],[.079,.12],[.085,.13],[.077,.133],[.067,.116],[0,.116]],10)
    m.look({col:0xbb7038,rough:.3}).lathe(x,.119,0,[[.073,0],[0,0]],10)
  }
  m.look(teal).box(0,0,0,.406,.041,.18)
  for(const d of [-1,1]){
    m.look(gold).box(0,.075,d*.086,.406,.027,.016,'')
    for(const x of [-.199,0,.199])m.look(teal).box(x,0,d*.083,.014,.102,.015)
    m.look(chrome).bar([0,.021,d*.081],[0,.241,d*.081],.008)
  }
  m.look(ink).bar([0,.236,-.084],[0,.236,.084],.02,.02,9,true)
}

function medicine(m:Mesher) {
  m.look(blue).box(0,0,0,.33,.213,.188,'')
  m.look(teal).box(0,.144,0,.343,.061,.198)
  for(const d of [-1,1]){
    m.look(chalk).box(0,.032,d*.097,.111,.034,.011)
    m.box(0,.004,d*.098,.034,.111,.011)
    m.look(ink).box(d*.069,.201,0,.017,.068,.014)
  }
  m.look(ink).box(0,.259,0,.151,.022,.024,'')
  m.look(gold).box(0,.132,0,.056,.047,.227)
}

function paperBag(m:Mesher) {
  m.look(paper).box(0,0,0,.347,.233,.194,'')
  m.look(terracotta).box(0,.184,0,.353,.048,.197)
  m.look(paper).box(0,.227,0,.314,.048,.141)
  for(const d of [-1,1]){
    m.look(gold).box(d*.12,.002,0,.014,.273,.204)
    m.look(red);panel(m,0,.041,d*.098,.114,.087)
  }
}

function bells(m:Mesher,step:number) {
  m.look(deep).box(0,0,0,.338,.077,.282,'')
  m.look(teal).box(0,.069,0,.341,.017,.285)
  for(const x of [-.082,.082])for(const z of step>1?[0]:[-.069,.069]){
    m.look(ink).lathe(x,.08,z,[[.054,0],[.056,.017],[.046,.027]],8)
    m.look(gold).lathe(x,.101,z,[[.055,0],[.052,.018],[.039,.034],[0,.042]],10)
    m.look(chrome).bar([x,.105,z],[x+.065,.106,z],.006,.006,6,true)
  }
}

function film(m:Mesher,step:number) {
  m.look(paper).box(0,0,0,.535,.101,.243,'')
  for(let i=0;i<(step===1?5:3);i++){
    const k=i<3?0:1,y=.121+k*.073,z=(i%3-1)*.08+.04*k
    m.look([red,blue,gold,teal,terracotta][i]).bar([-.263,y,z],[.26,y,z],.041,.041,9,true)
    for(const d of [-1,1]){
      m.look(chalk).bar([d*.259,y,z],[d*.271,y,z],.039,.039,9,true)
      m.look(ink).bar([d*.271,y,z],[d*.274,y,z],.015,.015,8,true)
    }
  }
  for(const d of [-1,1])m.look(strap).box(d*.154,-.003,0,.018,step===1?.232:.163,.245,'')
}

type Load=(m:Mesher,step:number)=>void
const goods:Record<string,Load>={
  'science-fair':solarSystem,'paper-route':books,'courtyard-colours':flowers,
  'extra-chutney':tiffin,'idli-morning':tiffin,flask:chai,'lights-up':chai,
  'dos-box':medicine,'lake-loop':bells,'rain-on-tin':paperBag,'after-school':paperBag,
  'two-screens':film,
}
export const parcel=(id:string):Load|undefined=>goods[id]
