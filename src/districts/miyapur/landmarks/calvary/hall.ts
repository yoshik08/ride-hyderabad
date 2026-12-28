import type { Mesher, V3 } from '../../../../core/mesh.ts'
import { edge, ring, type Point } from '../../geometry.ts'
import { caps, gold, ink, stone } from '../../ornaments.ts'
import { hall, porcelain, cornice, rose, red, copper, roof, shade, pane, light } from './site.ts'

const arch=13.27, deck=4.52
const balustrade=(a:number):Point => [Math.cos(a)*14.29,2.371+Math.sin(a)*9.673]
const arc=(i:number,r:number,z:number,n:number):V3=>[Math.cos(i*Math.PI/n)*r,deck+Math.sin(i*Math.PI/n)*r,z]
const portico:Point[]=Array.from({length:31},(_,i)=>balustrade(i*Math.PI/30))
const pitch=4.845

// The long ridge sits a little below the entrance arch. An enclosed roof
// at the eaves keeps the interior dark through the line of side openings.
export function block(m:Mesher,far=false) {
  m.look(porcelain).prism(hall,-1.619,13.437)
  m.look(roof).cap(hall,13.442)
  for(const d of [-1,1]){
    m.push().move(d*27.63,15.701,-33.515).roll(-d*pitch)
    m.look(roof).box(0,0,0,55.651,.194,67.281,'')
    if(!far)for(let j=0;j<21;j++)
      m.look(cornice).box(-26.273+j*2.642,.184,0,.061,.063,67.212)
    m.pop()
    m.push().move(0,17.937,0).roll(-d*pitch)
    m.look(red).box(27.535*d,.017,.14,55.793,.424,.64,'')
    m.look(cornice).box(27.615*d,-.241,.1,55.527,.291,.597,'')
    m.pop()
  }
  m.look(porcelain)
  m.quad([-54.68,13.284,0],[54.68,13.284,0],[.016,18.184,0],[-.016,18.184,0])
  m.quad([53.61,13.284,-67.003],[-56.934,13.284,-69.003],[-.016,18.171,-68],[.016,18.171,-68])
  m.look(stone).prism(hall,-.661,.587)
  ring(hall,(a,b,i)=>edge(m,a,b,w=>{
    if(i===3)return
    m.look(rose).box(0,12.811,0,w,.628,.488)
    m.look(cornice).box(0,13.364,0,w,.225,.581)
    if(far)return
    const n=Math.ceil(w/8.2)
    for(let k=0;k<n;k++){
      const x=(k+.5)*w/n-w/2
      m.look(shade).box(x,4.591,.117,w/n-2.178,6.581,.237)
      for(let j=0;j<=4;j++)m.look(cornice).box(x,4.596+j*1.622,.342,w/n-2.067,.183,.282)
      m.look(red).box(x,4.327,.287,w/n-2.01,.281,.429)
      m.look(porcelain).box(x+w/n/2-.144,-1.062,0,.786,14.214,.891)
      if(k%3!==0){
        m.look(shade).box(x,.317,.251,3.198,2.762,.296)
        m.look(rose).box(x,3.035,.732,4.352,.27,1.46,'')
        m.look(ink).box(x,.219,.428,.06,2.881,.044)
        m.look(light).box(x,3.346,.397,1.092,.095,.19)
      }
    }
  }))
}

function roundWindow(m:Mesher,x:number,y:number,r:number){
  m.look(cornice).bar([x,y,.037],[x,y,.292],r+.144,r+.112,22,true)
  m.look(pane).bar([x,y,.292],[x,y,.316],r,r,22,true)
  m.look(porcelain)
  m.box(x,y-r,.337,.067,r*2,.083)
  m.box(x,y,.345,r*2,.078,.099)
}

// Front glazing set inside two concentric ribs. The darker of the red
// surfaces is the inside edge of the projecting arch.
export function entrance(m:Mesher,far=false) {
  const n=far?18:40
  const origin:V3=[0,deck,.623]
  for(let i=0;i<n;i++){
    m.look(shade)
    const a=arc(i,arch,.623,n), b=arc(i+1,arch,.623,n)
    const k=m.v(...origin,0,0,1,0,0)
    m.tri(k,m.v(...a,0,0,1,i,1),m.v(...b,0,0,1,i+1,1))
    // White arch surrounds the recessed red opening.
    m.look(rose).quad(arc(i,arch,.431,n),arc(i,arch+1.204,1.701,n),
                       arc(i+1,arch+1.204,1.701,n),arc(i+1,arch,.431,n))
    m.look(red).quad(arc(i,arch+1.204,1.701,n),arc(i,arch+2.112,1.734,n),
                      arc(i+1,arch+2.112,1.734,n),arc(i+1,arch+1.204,1.701,n))
    m.look(porcelain).quad(arc(i,arch+2.112,1.734,n),arc(i,arch+2.112,-1.413,n),
                            arc(i+1,arch+2.112,-1.413,n),arc(i+1,arch+2.112,1.734,n))
  }
  m.look(cornice).box(0,.09,.218,32.74,4.439,.489)
  m.look(light).box(0,7.727,.988,.281,6.764,.21,'')
  m.box(0,11.683,.99,4.216,.274,.212,'')
  m.look(rose).prism(portico,3.911,4.553)
  m.look(porcelain).prism(portico,4.538,4.732)
  m.look(cornice).cap(portico,3.909,false)
  for(const d of [-1,1]){
    const x=d*39.85
    m.look(porcelain).box(x,-.822,1.38,26.511,15.151,3.153)
    m.look(red).box(x,14.326,1.384,26.903,.349,3.639,'')
    m.look(rose).box(x,2.116,2.939,13.544,10.78,.639)
    m.look(cornice).box(x,2.227,3.178,12.915,10.253,.459)
    m.look(shade).box(x,2.544,3.317,12.332,9.59,.398)
    for(const u of [-1,1])
      m.look(light).box(x+u*1.856,4.152,3.562,.203,6.149,.093)
    m.look(light).box(x,4.113,3.54,3.958,.193,.111)
    m.box(x,10.257,3.54,3.958,.193,.111)
    m.box(x,8.42,3.55,4.328,.203,.113)
    if(far)continue
    for(let i=0;i<6;i++)m.look(cornice).box(x+d*(7.61+i*.979),.017,3.269,.294,13.875,1.411)
    for(let i=-5;i<=5;i++)m.look(ink).box(x+i*1.114,2.484,3.511,.053,9.661,.051)
    for(let i=0;i<5;i++)m.look(ink).box(x,3.06+i*2.19,3.514,12.33,.046,.074)
    for(const [u,y,r] of [[18.41,5.66,1.921],[17.45,9.338,1.217],[15.8,12.414,1.053],[13.648,15.041,.795]])roundWindow(m,d*u,y,r)
    m.look(shade).box(d*23.61,.408,.068,5.232,7.954,.251)
    m.look(cornice).box(d*23.61,8.205,.197,5.799,.488,.524)
    for(let i=0;i<3;i++)m.look(ink).box(d*23.61,.38+i*2.51,.192,5.353,.128,.142)
  }
  if(far)return
  for(let k=-10;k<=10;k++){
    const x=k*1.241, h=Math.sqrt(arch*arch-x*x)
    m.look(Math.abs(k)===3 ? light : cornice)
    m.box(x,deck,.68,Math.abs(k)===3?.134:.076,h,.132)
  }
  for(let i=1;i<6;i++) {
    const h=2.264*i, w=Math.sqrt(arch*arch-h*h)
    m.look(i%2?pane:ink).box(0,deck+h,.667,w*2,.089,.078)
  }
  m.look(light).box(0,15.978,.772,7.603,.13,.142)
  m.look(porcelain).box(0,3.818,1.152,30.121,.611,2.561,'')
  m.look(pane).box(0,.421,.538,26.725,3.29,.471)
  for(let j=-9;j<=9;j++){
    m.look(cornice).box(j*1.44,.376,.814,.075,3.271,.122)
    if(j%2===0)m.look(copper).box(j*1.44+.093,1.25,.93,.047,.644,.118)
  }
  for(let i=0;i<4;i++)m.look(cornice).box(0,.14*i,2.366-i*.51,31.202,.142,1.533)
  const columns=[.131,.247,.37,.63,.753,.869]
  for(const f of columns){
    const [x,z]=balustrade(f*Math.PI)
    m.look(stone).lathe(x*.912,-.18,z-.94,[[.557,0],[.534,.758],[.465,.873]],9)
    m.look(porcelain).bar([x*.912,.522,z-.94],[x*.912,3.97,z-.94],.452,.412,10)
    m.look(gold).lathe(x*.912,3.562,z-.94,[[.43,0],[.56,.223],[.561,.329]],9)
  }
  for(let i=0;i<30;i++){
    const [x,z]=portico[i], [u,v]=portico[i+1]
    m.look(porcelain).bar([x,4.724,z],[x,5.616,z],.038,.041,5)
    m.bar([x,5.598,z],[u,5.598,v],.051,.051,5)
    m.look(rose).bar([x,5.068,z],[u,5.068,v],.031,.031,4)
    m.look(light).bar([x,4.178,z],[u,4.178,v],.048,.048,5)
  }
  m.look(porcelain)
  caps(m,'CALVARY TEMPLE',0,3.295,.801,9.306,.467)
}

export function gardenCentre(m:Mesher) {
  // Circular stone planter in the centre of the diamond walk.
  m.push().move(0,0,24.54)
  m.look(stone).lathe(0,-.273,0,[[2.517,0],[2.532,.481],[2.073,.72],[0,.72]],24)
  m.look(rose).lathe(0,.232,0,[[2.371,0],[2.496,.081],[2.496,.183],[1.923,.237]],24)
  for(let i=0;i<32;i++) {
    const a=i*Math.PI/16, x=1.815*Math.cos(a), z=1.815*Math.sin(a)
    m.look({col:0x56814b,rough:.66}).lathe(x,.452,z,[[.304,0],[.208,.288],[0,.405]],6)
    m.look(i%2?gold:porcelain).lathe(x,.761,z,[[.126,0],[.105,.143],[0,.178]],5)
  }
  m.look(cornice).lathe(0,.45,0,[[1.22,0],[1.262,.258],[.718,.728],[.526,1.873],[.85,2.11],[0,2.11]],12)
  m.look(gold).lathe(0,2.561,0,[[.14,0],[.425,.303],[.427,.618],[.169,.868],[0,.927]],12)
  m.pop()
}
