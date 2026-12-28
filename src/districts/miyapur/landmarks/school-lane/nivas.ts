import type { Mesher } from '../../../../core/mesh.ts'
import { TEX } from '../../../../core/texindex.ts'
import { panel } from '../../geometry.ts'
import { label } from '../../lettering.ts'
import { bulb, caps, chalk, deep, gold, ink, rosette, stone, teal, terracotta } from '../../ornaments.ts'
import { bronze, colour, home, indigo, paint, paper, poppy, sky, teak } from './site.ts'

const mango={...paint,col:0xedaa50}
const cladding={tex:TEX.granite_clad,col:0xb27558,rough:.74,bump:.51,age:.2}
const screen={col:0x3b5159,rough:.21,metal:.38,glow:.098}
const white={col:0xf6ebd1,rough:.5,age:.16}
const shade={...paint,col:0x9b7a5c}

export function nivas(m:Mesher,far=false) {
  home(m)
  m.look(stone).box(0,-.42,-10.916,10.805,.616,21.879)
  m.look(paint).box(0,.194,-14.137,10.795,13.99,15.32)
  m.look(paint).box(0,2.776,-3.78,10.802,11.398,5.693)
  m.look(mango).box(0,2.764,-.41,2.031,11.993,.88)
  m.look(teal).box(0,14.076,-10.839,10.974,.273,21.899)
  m.look(white).wall([[-5.39,-.023],[5.39,-.023],[5.39,-21.775],[-5.39,-21.775]],14.32,15.11,true)
  m.look(mango).box(-3.07,14.345,-12.91,3.474,2.37,4.34)
  m.look(white).box(-3.07,16.714,-12.91,3.6,.181,4.472)
  for(let i=0;i<4;i++){
    const y=2.77+i*2.837
    m.look(paint).box(0,y,-.761,10.924,.163,1.825,'')
    m.look(teal).box(0,y+.139,-.297,10.93,.124,.951)
    for(const x of [-3.226,3.226]){
      m.look(white).box(x,y+.262,.02,4.236,.452,.225)
      m.look(mango).box(x,y+.496,.055,4.34,.086,.238)
    }
  }
  for(const x of [-5.214,-.026,5.211]) m.look(cladding).box(x,.118,-.217,.436,14.066,.417)
  if(far){m.pop();return}
  // Roof edge and two black ribbed water tanks. The tanks and stairhead
  // are above the measured main mass, kept out of the street silhouette.
  for (const x of [-5.363,5.363])m.look(white).box(x,14.34,-10.902,.139,.805,21.778)
  for(const z of [-21.736,-.056])m.look(white).box(0,14.34,z,10.784,.805,.144)
  for(const x of [1.879,3.604]) {
    const z=-15.526
    m.look(stone).box(x,14.339,z,1.663,.251,1.797)
    m.look(ink).lathe(x,14.568,z,[[.636,0],[.732,.128],[.732,1.258],[.616,1.41],[.194,1.53],[.226,1.613],[0,1.613]],12)
    for(let n=0;n<5;n++)m.lathe(x,14.805+n*.211,z,[[.732,0],[.759,.046],[.732,.068]],12)
    m.look(paper).bar([x,16.052,z],[x,16.263,z],.035)
    m.bar([x,16.259,z],[x,16.259,z+.953],.035)
    m.bar([x,14.333,z+.953],[x,16.259,z+.953],.035)
  }
  for(let i=0;i<4;i++){
    const y=3.028+i*2.837
    for(const d of [-1,1]){
      const a=d*3.193
      pane(m,a+d*.506,y+.725,-.922,1.632,1.27,(3*i+d+4)%5===0)
      pane(m,a-d*1.091,y,-.925,.962,2.157,i%3===1)
      for(let j=-4;j<=4;j++)m.look(deep).box(a+.434*j,y+.447,.047,.034,.551,.048)
      for(const h of [.667,.941])m.look(deep).box(a,y+h,.044,3.982,.046,.063)
      m.look(teal).box(a,y+.982,.055,4.216,.081,.117,'')
      m.look(bulb).box(a,y+2.528,-.522,.587,.034,.087,'')
      m.push().move(d*5.403,0,-10.886).turn(-90*d)
      for(const x of [-8.096,-4.686,-1.427,3.746,7.847]) {
        pane(m,x,y+.84,.004,1.478,1.019,(i+Math.round(x))%7===0)
        m.look(white).box(x,y+1.882,.167,1.79,.106,.492,'')
      }
      m.pop()
    }
  }
  m.push().move(0,0,-21.799).turn(180)
  for(let i=0;i<4;i++)for(const x of [-3.409,0,3.409])pane(m,x,3.824+i*2.837,.002,1.414,1.368,i%3===0)
  m.pop()
  stilt(m)
  m.pop()
}

function pane(m:Mesher,x:number,y:number,z:number,w:number,h:number,lit:boolean) {
  m.look(teak).box(x,y,z,w,.056+h,.056)
  m.look(lit?{col:0xbb9261,glow:.416}:screen);panel(m,x,y+.043,z+.036,w-.116,h-.047)
  m.look(white).box(x,y+.009,z+.044,.041,h,.054)
  m.look(white).box(x,y+h-.344,z+.047,w-.049,.041,.054)
  m.look(white).box(x,y-.036,z+.048,w+.072,.079,.189)
}

function stilt(m:Mesher) {
  m.look(shade).box(0,.143,-6.271,10.603,2.635,.471)
  m.look(mango).box(-4.27,.183,-3.356,2.252,2.58,5.693)
  m.look(white).box(4.9,.178,-3.36,.96,2.629,5.634)
  m.look(paint).box(3.058,.187,-5.81,4.121,2.585,.717)
  m.look(teak).box(2.63,.178,-5.377,1.45,2.141,.17)
  m.look(indigo);panel(m,2.63,.321,-5.287,1.25,1.915)
  for (const x of [-2.1,2.82]) m.look(bulb).box(x,2.682,-2.14,.094,.057,1.141,'')
  for (const x of [-3.147,.818,3.22,4.99]) {
    m.look(cladding).box(x,-.14,-.242,.373,2.919,.431)
    m.look(white).box(x,2.324,-.255,.431,.141,.487,'')
    m.look(teal).box(x,.157,-.232,.421,.261,.464)
    m.look(ink).box(x,1.871,.037,.226,.377,.151,'')
    m.look(bulb).box(x,1.934,.082,.247,.219,.157,'')
    for(const h of [1.98,2.061]) m.look(ink).box(x,h,.129,.266,.024,.082)
  }
  m.look(white).box(0,2.613,-2.994,10.776,.19,5.893,'')
  m.look(white).box(2.942,.187,-.937,4.35,.107,1.768)
  m.look(cladding).box(-4.168,.15,-.325,1.966,2.591,.462)
  m.look(deep).box(-4.164,1.008,-.059,1.678,1.132,.127)
  for (const h of [1.061,2.065])m.look(bronze).box(-4.167,h,.016,1.599,.03,.021)
  m.look(chalk);caps(m,'MALLI NIVAS',-4.163,1.79,.025,1.43,.267,.264)
  m.look(gold);label(m,'nivas_te',-4.169,1.421,.024,1.228,.246)
  m.look(teal).box(-4.175,.215,-.117,1.645,.308,.226)
  m.look(mango).box(-4.161,.83,-.055,1.818,.073,.373,'')
  m.look(teal).box(-4.162,2.124,-.009,1.797,.154,.411,'')
  m.look(bulb).box(-4.162,2.089,.122,.846,.037,.051,'')
  for(const x of [-2.041,-.269,1.473,2.564]){
    const w=x<0?1.744:1.059
    m.look(deep).box(x,.201,-.017,w,.183,.128)
    m.look(deep).box(x,1.861,-.017,w,.094,.128,'')
    m.look(bronze).box(x,1.631,.01,w,.055,.121,'')
    for (let i=0;i<9;i++){
      const a=x+(i-4)*(w-.113)/8
      m.look(ink).box(a,.306,-.01,.04,1.567,.061)
      if (i>0&&i<8)m.look((i&1)?teak:{...teak,col:0xb96843}).box(a,.362,-.016,w*.103,.889,.073)
    }
    m.look(teal).box(x,1.228,-.016,w,.108,.108)
    rosette(m,x,1.464,.083,.126,bronze,gold)
  }
  m.look(paint).box(4.047,.181,-.174,1.464,1.377,.246)
  m.look(teal).box(4.047,1.539,-.167,1.535,.099,.348,'')
  // Letter slot and doorbell below the jasmine plaque.
  m.look(poppy).box(-3.669,.52,.026,.428,.354,.17,'')
  m.look(ink);panel(m,-3.668,.782,.115,.323,.032)
  m.look(paper);panel(m,-3.667,.63,.117,.227,.058)
  m.look(bronze).box(-3.134,1.245,-.026,.111,.193,.088)
  m.look(chalk).bar([-3.135,1.316,.015],[-3.135,1.316,.046],.033,.033,8,true)
}

export function balconies(m:Mesher) {
  home(m)
  for(let i=0;i<4;i++)for(const s of [-1,1]){
    const x=s*3.194,y=3.029+i*2.837
    if((i+s)%3===0){
      m.look(ink).bar([x-1.89,y+1.905,-.297],[x+1.89,y+1.905,-.297],.012)
      for(let k=0;k<3;k++){
        const a=x+(k-1)*.973,b=y+1.911-(k===1?1.029:.87)
        m.look(colour(4*i+k*2));panel(m,a,b,-.291,.849,y+1.91-b)
        m.look(gold);panel(m,a,b+.066,-.284,.849,.038)
        m.look(white);panel(m,a,b+.152,-.287,.849,.013)
        for (const d of [-1,1])m.look(teak).box(a+d*.347,y+1.871,-.298,.034,.087,.036)
      }
    }else{
      for(let j=0;j<3;j++)pot(m,x+.358*(j-1),y+1.059,.046,i*7+j*3+s)
    }
  }
  for(const x of [3.677,4.137,4.567])pot(m,x,1.626,-.156,x*23)
  m.pop()
}
function pot(m:Mesher,x:number,y:number,z:number,seed:number) {
  m.look(terracotta).lathe(x,y,z,[[.087,0],[.128,.147],[.134,.187],[0,.187]],8)
  for(let i=0;i<8;i++) {
    m.push().move(x,y+.186,z).turn(i*137.5+seed)
    const h=.21+.09*Math.sin(i*3+seed),r=.137+.063*Math.sin(i)
    m.look({col:i%2?0x478048:0x798e3f,rough:.9})
    m.quad([0,0,0],[r*.59,h*.74,-.043],[r,h,0],[r*.64,h*.652,.045])
    m.quad([0,0,0],[r*.64,h*.652,.045],[r,h,0],[r*.59,h*.74,-.043])
    if(i%3===0)m.look(i%2?gold:poppy).bar([r,h,0],[r,h+.064,0],.028,.023,5,true)
    m.pop()
  }
}

// The welcome string over the gate casts a broken shadow on the slats.
export function garland(m:Mesher) {
  home(m)
  for(const [a,b,n] of [[-3.126,.82,20],[.828,3.221,12]]){
    for(let i=0;i<=n;i++) {
      const t=i/n,x=a+(b-a)*t,y=2.476-.224*Math.sin(Math.PI*t)
      if(i) {
        const u=(i-1)/n
        m.look(teak).bar([a+(b-a)*u,2.476-.224*Math.sin(Math.PI*u),.066],[x,y,.066],.009,.009,4)
      }
      m.push().move(x,y,.077).roll(13*Math.sin(i*1.56))
      m.look({col:i%2?0x456e38:0x438848})
      m.quad([0,-.223,.038],[.043,-.101,.034],[0,0,0],[-.043,-.101,.034])
      m.look(i%3?gold:poppy).lathe(0,-.076,.023,[[0,0],[.046,.014],[.058,.052],[.044,.095],[0,.113]],6)
      m.pop()
    }
  }
  for (const d of [-1,1]){
    for(let j=0;j<4;j++){
      const x=d*3.024+Math.sin(j*2.3)*.344,y=3.148+2.84*j
      if(j===1 && d===1) continue
      for(let i=0;i<18;i++){
        const a=x+Math.sin(i*3.53)*.553,b=y+Math.abs(Math.cos(i*1.97))*.491
        m.push().move(a,b,.234+.05*Math.sin(i)).roll(i*73)
        m.look({col:i%3?0x387547:0x7f952d})
        m.quad([0,-.136,0],[.073,.009,.02],[.006,.116,0],[-.073,-.016,.02])
        m.look({col:i%3?0xd43564:0xfb6d86})
        m.quad([0,.037,.039],[.101,.076,.02],[.034,.144,.05],[-.063,.096,.026])
        m.quad([0,.037,.039],[-.021,.119,.033],[-.078,.076,.054],[-.054,.031,.023])
        m.pop()
      }
    }
  }
  m.pop()
}
