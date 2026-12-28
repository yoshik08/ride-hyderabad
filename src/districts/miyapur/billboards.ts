// Original local film bills. Everything is printed geometry, from the
// Telugu titles to the holes in the ticket. No licensed film stills.
import type { Mesher, V3 } from '../../core/mesh.ts'
import { label } from './lettering.ts'
import { caps, ink } from './ornaments.ts'
import type { Point } from './geometry.ts'

const films=[
  {te:'kite_te',en:'KITE SEASON',sky:0x173d6c,light:0xffdb74,mid:0xee6d47,shade:0x331c42},
  {te:'rail_te',en:'FIRST TRAIN',sky:0x074543,light:0xffe79b,mid:0xff633f,shade:0x06242f},
  {te:'over_te',en:'LAST BALL',sky:0x472565,light:0xffbe3f,mid:0xc74459,shade:0x241439},
] as const
const paper=0xfff5d0
export function poster(m:Mesher,n:number,px:number,py:number,pz:number,w:number,h:number) {
  const {te,en,sky,light,mid,shade}=films[n]
  m.push().move(px,py,pz)
  m.look(ink).box(0,-.076,-.083,w+.145,h+.141,.159,'')
  const p=([x,y]:Point,z:number):V3=>[(x-.5)*w,y*h,z*.004]
  const look=(col:number)=>m.look({col,rough:.71,age:.03,glow:col===shade?.04:.276})
  const poly=(col:number,z:number,...pts:Point[])=>{
    look(col)
    const a=p(pts[0],z)
    for(let i=1;i<pts.length-1;i++){
      const b=p(pts[i],z),c=p(pts[i+1],z)
      const u=m.v(...a,0,0,1,0,0),v=m.v(...b,0,0,1,0,0),q=m.v(...c,0,0,1,0,0)
      if((b[0]-a[0])*(c[1]-a[1])>(c[0]-a[0])*(b[1]-a[1]))m.tri(u,v,q)
      else m.tri(u,q,v)
    }
  }
  const rect=(col:number,z:number,x:number,y:number,dx:number,dy:number)=>{
    look(col).quad(p([x,y],z),p([x+dx,y],z),p([x+dx,y+dy],z),p([x,y+dy],z))
  }
  const disc=(col:number,z:number,x:number,y:number,r:number,k=26)=>{
    const pts:Point[]=[]
    for(let i=0;i<k;i++) {
      const a=i*2*Math.PI/k
      pts.push([x+Math.cos(a)*r*h/w,y+Math.sin(a)*r])
    }
    poly(col,z,...pts)
  }
  const line=(col:number,z:number,x:number,y:number,u:number,v:number,t:number)=>{
    const a=Math.atan2((v-y)*h,(u-x)*w),dx=Math.sin(a)*t*h/w,dy=Math.cos(a)*t
    poly(col,z,[x-dx,y+dy],[u-dx,v+dy],[u+dx,v-dy],[x+dx,y-dy])
  }
  rect(sky,1,0,0,1,1)
  disc(light,2,.5,.603,Math.min(.314,.426*w/h),36)
  // Stepped rooftops, parapets, tanks and a sliver of sunset.
  rect(mid,3,.003,.236,.994,.142)
  for(let i=0;i<19;i++){
    const base=.273+(i*7%11)*.016
    rect(shade,4,i/19,.23,1/19,base-.214)
    if(i%3===1)rect(shade,4,i/19+.013,base+.014,.022,.024)
    if(i%4===0)rect(paper,5,i/19+.023,base-.013,.017,.011)
  }
  if(n===0) {
    for(let i=0;i<3;i++){
      const x=[.223,.77,.509][i],y=[.681,.519,.62][i],r=[.082,.103,.189][i]
      const d=r*h/w*.731,k=i===2?mid:paper
      line(shade,6,x-d*.193,y-r,x-d*.723,.302,.004)
      poly(k,7,[x-d,y+r*.233],[x+d*.306,y+r],[x+d,y-r*.062],[x-d*.19,y-r])
      poly(shade,8,[x-d,y+r*.233],[x+d*.305,y+r],[x,y+.008])
      poly(k,8,[x-d*.18,y-r*.756],[x-d*.601,y-r*1.22],[x+d*.081,y-r*1.271])
      line(paper,9,x-d,y+r*.233,x+d,y-r*.062,.004)
      line(paper,9,x+d*.306,y+r,x-d*.19,y-r,.004)
    }
  } else if(n===1) {
    // The red train, in silhouette past the morning sun.
    line(shade,6,.018,.379,.988,.586,.024)
    line(paper,7,.011,.412,.982,.621,.009)
    for(let i=0;i<3;i++){
      const a=.058+i*.286,b=a+.278,c=.444+a*.214,d=.444+b*.214
      poly(paper,8,[a,c],[b,d],[b-.034,d+.142],[a,c+.143])
      poly(mid,9,[a,c+.011],[b,d+.011],[b-.014,d+.049],[a,c+.049])
      for(let j=0;j<4;j++){
        const x=a+.017+j*.057,y=c+.077+j*.012
        poly(shade,10,[x,y],[x+.041,y+.009],[x+.041,y+.052],[x,y+.044])
      }
      rect(shade,6,a+.074,.318,.036,c-.318)
    }
    disc(mid,10,.822,.601,.019,8)
  } else {
    // Stumps flying, with the seam of a red ball picked out in gold.
    for(let i=0;i<3;i++)line(shade,6,.353+i*.075,.343,.333+i*.058,.779-i*.029,.019)
    line(paper,7,.314,.849,.399,.893,.023)
    line(paper,7,.487,.783,.571,.847,.024)
    disc(mid,8,.607,.597,Math.min(.163,.228*w/h))
    for(let i=0;i<12;i++){
      const a=i*.024-.131
      line(light,9,.607+(a*.664-.028)*h/w,.597+a,.607+(a*.664-.017)*h/w,.61+a,.006)
    }
  }
  rect(shade,11,0,0,1,.267)
  look(paper)
  label(m,te,0,.184*h,.051,w*.894,h*.124)
  look(light)
  caps(m,en,0,.064*h,.052,w*.854,h*.058,.418,.172)
  for(let i=0;i<12;i++)rect(paper,4,.04+i*.078,.965,.044,.017)
  m.pop()
}
