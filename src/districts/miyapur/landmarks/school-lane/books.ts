import type { Mesher } from '../../../../core/mesh.ts'
import { panel } from '../../geometry.ts'
import { label } from '../../lettering.ts'
import { bulb, caps, chalk, gold, ink, stone, teal } from '../../ornaments.ts'
import { colour, indigo, paint, paper, poppy, shop, sky, teak } from './site.ts'

// Seen along the lane first, then front-on. The two big pencils and a
// projecting sign read at a shallow angle even at low resolution.
export function books(m:Mesher,far=false) {
  shop(m)
  m.look(stone).box(0,-.39,-2.43,9.19,.68,6.79)
  m.look(sky).box(0,.266,-3.61,9.1,3.3,4.4)
  m.look(indigo).box(0,3.012,-2.79,9.34,.276,5.943,'')
  m.look(paint).box(0,3.281,-2.91,9.13,.53,5.85)
  m.look(poppy).box(0,3.776,-2.91,9.27,.136,5.99)
  m.look(indigo).box(0,2.881,.135,9.41,1.266,.371)
  m.look(gold).box(0,4.135,.154,9.45,.087,.43)
  for(const x of [-4.408,-.963,4.408]) {
    m.look(sky).box(x,.232,-.613,.306,2.9,1.541)
    m.look(indigo).box(x,.21,-.567,.351,.513,1.526)
  }
  m.look(teal).box(1.73,.256,.023,5.026,.895,.804)
  m.look(teak).box(-2.686,.26,.032,3.157,.842,.76)
  if(far){
    m.look(poppy).box(.04,2.513,1.14,9.29,.108,1.859,'')
    m.pop();return
  }
  m.look(stone).box(0,-.174,1.137,9.016,.317,.498)
  for(const x of [-2.675,1.72]){
    const w=x<0?3.291:5.186
    m.look(paper).box(x,1.09,.053,w,.088,.89,'')
    m.look(indigo).box(x,.608,.443,w-.2,.304,.025)
    m.look(gold).box(x,.975,.459,w-.084,.047,.035)
    m.look(ink).box(x,2.855,-.015,w,.131,.12,'')
    m.look(bulb).box(x,2.812,.063,w*.719,.065,.071,'')
    m.look(teak).box(x,.841,-1.344,w,1.909,.184)
    m.look(indigo);panel(m,x,.904,-1.243,w-.12,1.77)
    for(let j=0;j<5;j++) m.look(teak).box(x,.904+j*.433,-1.1,w-.077,.058,.353,'')
    for(let j=-1;j<=1;j++)m.look(teak).box(x+j*w/4,.919,-1.088,.056,1.75,.372)
  }
  // The teal fascia and scalloped cotton valance.
  m.look(gold).box(0,2.903,.348,9.392,.057,.067)
  m.look(chalk)
  caps(m,'NANDU BOOKS',1.53,3.686,.334,5.476,.519,.306,.191)
  m.look(gold);caps(m,'STATIONERY   PRINT   COPY',1.53,3.219,.336,5.65,.2)
  m.look(chalk);label(m,'books_te',-2.726,3.637,.34,3.05,.596)
  m.look(gold);label(m,'copies_te',-2.726,3.163,.339,1.977,.24)
  m.look(paper);caps(m,'PRINTS',-2.675,.758,.464,1.419,.163)
  caps(m,'SCHOOL  SUPPLIES',1.72,.758,.464,3.739,.163)
  for(let i=0;i<23;i++){
    const x=(i-11)*.404
    m.look(i%2?paper:poppy)
    m.quad([x-.202,2.696,.23],[x-.202,2.464,2.167],[x+.202,2.464,2.167],[x+.202,2.696,.23])
    m.quad([x-.202,2.696,.23],[x+.202,2.696,.23],[x+.202,2.464,2.167],[x-.202,2.464,2.167])
    panel(m,x,2.298,2.168,.404,.175)
    m.quad([x-.202,2.307,2.168],[x-.116,2.208,2.168],[x+.116,2.208,2.168],[x+.202,2.307,2.168])
    m.quad([x-.116,2.208,2.168],[x,2.173,2.168],[x+.116,2.208,2.168],[x+.116,2.26,2.168])
  }
  for(const x of [-4.421,-.963,4.421]){
    m.look(ink).bar([x,1.888,.23],[x,2.395,2.143],.031,.025,5)
    m.bar([x,2.562,.2],[x,2.414,2.164],.037,.029,5)
  }
  m.look(indigo).bar([-4.64,2.437,2.129],[4.64,2.437,2.129],.046,.046,6,true)
  for(const s of [-1,1]){
    const x=s*4.42
    m.look(s<0?poppy:gold).lathe(x,.257,.312,[[.142,0],[.142,1.445]],6)
    m.look(paper).lathe(x,1.694,.312,[[.142,0],[.042,.302]],6)
    m.look(indigo).lathe(x,1.994,.312,[[.044,0],[0,.096]],6)
  }
  blade(m)
  m.pop()
}

function blade(m:Mesher) {
  m.look(ink).bar([4.45,4.083,.29],[4.45,4.083,2.225],.047,.047,7,true)
  m.bar([4.45,4.075,1.917],[4.45,3.566,.271],.025,.025,6)
  for(const z of [.683,1.909])m.bar([4.45,3.843,z],[4.45,4.103,z],.019)
  m.push().move(4.45,3.282,1.29).turn(-90)
  m.look(gold).box(0,-.566,0,1.77,1.139,.109,'')
  for(let s=0;s<2;s++){
    m.look(indigo);panel(m,0,-.51,.057,1.662,1.021)
    m.look(chalk);caps(m,'BOOKS',0,-.28,.067,1.321,.254)
    // An open exercise book, its two leaves coming to a point.
    for(const sign of [-1,1]){
      const leaf=(w:number,b:number,t:number,z:number)=>{
        const l=sign<0?-w:0,r=sign<0?0:w,h=sign<0?.107:0,k=.107-h
        m.quad([l,b+h,z],[r,b+k,z],[r,t+k,z],[l,t+h,z])
      }
      m.look(poppy);leaf(.36,-.093,.206,.071)
      m.look(paper);leaf(.324,-.052,.275,.082)
      m.look(sky);leaf(.269,-.011,.24,.092)
    }
    m.turn(180)
  }
  m.pop()
}

export function stock(m:Mesher) {
  shop(m)
  // Subject dividers, brown paper covers and ruled exercise books.
  for(let k=0;k<2;k++)for(let j=0;j<4;j++)for(let bay=0;bay<4;bay++){
    const c=k?1.72:-2.675,w=(k?5.186:3.291)/4
    const x=c+(bay-1.5)*w,y=.962+.433*j
    for(let b=0;b<7;b++){
      const a=b+bay*7+j*28+k*112,u=x+(b-3)*(w-.119)/7,h=.225+(a*19%14)*.011
      m.look(colour((b*b+bay+3*j+2*k)%8)).box(u,y,-1.06,(w-.135)/7,h,.292)
      m.look(paper);panel(m,u,y+h*.69,-.909,(w-.136)/11,.028)
    }
  }
  for(let i=0;i<5;i++)for(let j=0;j<(i*7%5)+4;j++){
    m.push().move(i*.581+.133,1.187+j*.038,.119).turn(((i+1)*(j+3)*13%21)-10)
    m.look(colour(j+i*2)).box(0,0,0,.292,.037,.371)
    m.look(paper).box(.003,.003,.008,.285,.029,.364)
    m.pop()
  }
  // Cover of the photocopier ajar. Black output tray and numbered keypad.
  m.look(paper).box(-3.676,1.178,-.127,.86,.47,.61)
  m.look(ink).box(-3.676,1.269,.173,.643,.114,.069,'')
  m.look(stone).box(-3.299,1.529,.116,.137,.12,.206)
  m.look(teal).box(-3.299,1.643,.131,.11,.013,.082)
  m.look(ink).box(-3.676,1.648,-.146,.812,.024,.559)
  m.push().move(-3.676,1.654,-.432).tilt(-16)
  m.look(paper).box(0,0,.277,.865,.081,.588,'')
  m.pop()
  for(const x of [-1.49,3.477,3.788]){
    m.look(colour(x<0?1:6)).lathe(x,1.177,.114,[[.086,0],[.113,.157],[0,.157]],9)
    for(let i=0;i<8;i++) {
      const a=i*Math.PI/4,dx=Math.cos(a)*.071,dz=Math.sin(a)*.071
      m.look(colour(i)).bar([x+dx*.77,1.318,.114+dz*.77],[x+dx*1.6,1.517+dx*.42,.114+dz*1.6],.011,.011,5,true)
    }
  }
  m.pop()
}
