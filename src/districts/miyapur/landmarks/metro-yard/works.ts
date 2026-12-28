import type { Look, Mesher } from '../../../../core/mesh.ts'
import { caps } from '../../ornaments.ts'
import { panel } from '../../geometry.ts'
import { blue, dark, grey, light, roof, rust, sheds, teal, tracks } from './site.ts'

function name(m:Mesher,x:number,z:number,w:number,h:number) {
  m.look(teal).box(x,h,z,w,2.132,.314,'')
  m.look(light)
  caps(m,'MIYAPUR METRO DEPOT',x,h+1.124,z+.177,w-1.448,1.217)
}

export function shops(m:Mesher,far=false) {
  for(let j=0;j<sheds.length;j++){
    const [a,b,c,d]=sheds[j],w=b-a,x=(a+b)/2,z=(c+d)/2,h=j===0?10.58:j===1?7.686:9.627
    const n=Math.max(1,Math.round((d-c)/17)),pitch=(d-c)/n
    for(let i=0;i<n;i++){
      const centre=c+pitch*(i+.5)
      for(const k of [-1,1]) {
        m.push().move(x,h+.326,centre+k*pitch*.25).tilt(6.13*k)
        m.look(j===0?blue:roof).box(0,0,0,w+.986,.231,pitch*.5+.357,'')
        if(!far) {
          m.look(blue)
          for(let b=0;b<w/13-1;b++)m.box(b*13-w*.5+8,.229,0,1.11,.029,pitch*.5-.623)
        }
        m.pop()
        m.look(teal).box(x,h-.176,centre+k*pitch*.5,w+1,.351,.251,'')
      }
      if(far)continue
      m.look(roof).box(x,h+.866,centre,w,.476,1.159)
      for(let k=0;k<w/11-2;k++)
        m.look(grey).box(x-w/2+11.2+k*11,h+1.29,centre,2.794,.45,1.03)
    }
    for(const k of [-1,1]) {
      const outer=z+k*(d-c)/2
      m.look(grey).box(x,-.395,outer,w,2.809,.236)
      m.look(roof).box(x,2.414,outer,w,h-2.245,.205)
      m.look(teal).box(x,h-2.68,outer,w+.244,1.53,.345)
      m.look(grey).box(x,k===1?6.163:6.035,outer,w+.196,.287,.373)
      if(far)continue
      for(let i=0;i<w/7;i++){
        const u=a+Math.min(w,i*7)
        m.look(grey).box(u,-.281,outer,.378,h+.451,.691)
        if(j===2 && k===1 && i%5===1) {
          m.look(dark).box(u+3.414,.171,outer+.183,4.7,4.796,.319)
          m.look(rust).box(u+3.414,4.931,outer+.464,5.3,.392,.945,'')
        }
      }
    }
    if(j===2)name(m,x+10,d+.516,25.782,6.574)
    if(far)continue
    // Open-ended bays admit the three-car train. Pillars fall between roads.
    const bays=tracks.filter(v=>v>c && v<d)
    for(const end of [-1,1]){
      const u=end===1?b:a
      m.look(blue).box(u,h-2.491,z,.396,2.61,d-c,'')
      for(let k=0;k<=bays.length;k++){
        const p=k===0?c:k===bays.length?d:(bays[k]+bays[k-1])*.5
        m.look(grey).box(u,-.226,p,.425,h+.056,.486)
        for(let i=0;i<4;i++)m.look(i%2?dark:rust).box(u,.31+i*.297,p,.462,.306,.513)
      }
      for(const v of bays) {
        m.look(light).box(u+.27*end,h-1.86,v,.096,.172,1.353)
        m.look(teal).box(u,h-2.622,v,.486,.154,3.345)
      }
    }
    for(let x=a+5;x<b;x+=10) {
      m.look(dark).box(x,h-.538,z,.391,.216,d-c,'')
      for(const v of bays)m.look(light).box(x,h-.685,v,.107,.153,2.321,'')
    }
  }
}

export const exit=(j:number)=>j<8 ? 142-(j%4)*7 : j<13 ? 103 : 75

export function rails(m:Mesher) {
  for(const [j,z] of tracks.entries()) {
    const right=exit(j)
    const left=j<13?-85.76:-124.61, w=right-left
    m.look(grey).box((right+left)/2,-.467,z,w,.571,2.583)
    for(const d of [-1,1]){
      m.look(dark).box((right+left)/2,.094,z+.749*d,w,.231,.116)
    }
    if(j!==13 && j!==14){
      m.look(rust).box(left,.339,z,.432,.734,2.4)
      m.look(light).box(left+.231,.85,z,.041,.129,2.11)
    }
  }
  for(let k=-3;k<=4;k++){
    const x=24.227*k
    for(const z of [-72.3,-35.207]){
      m.look(grey).box(x,0,z,.218,7.984,.218)
      m.look(teal).box(x,7.982,z,.508,.127,.419)
    }
    m.look(dark).box(x,7.224,-53.693,.204,.196,37.628,'')
    m.look(light).box(x,7.05,-53.693,.145,.132,1.91,'')
  }
}

const white:Look={col:0xdce1e3,metal:.287,rough:.374,age:.196}
const band:Look={col:0x315daa,metal:.267,rough:.35}
const glass:Look={col:0x192536,metal:.529,rough:.239,glow:.094}

// Static sets on storage roads. The moving set is the full traffic model.
export function sets(m:Mesher,far=false) {
  for(const [x,z] of [[-48,-67.9],[26,-63.7],[-27,-55.3],[-33,-49.6],[41,-45.5],[-46,43.6]]) {
    for(let k=-1;k<=1;k++){
      const u=x+22.05*k
      m.look(white).box(u,1.171,z,21.533,2.674,2.901)
      m.look(band).box(u,3.281,z,21.542,.486,2.94)
      m.look(glass).box(u,2.174,z,21.562,1.116,2.928)
      m.look(dark).box(u,.451,z,20.114,.739,2.264)
      if(far)continue
      for(const d of [-1,1]){
        m.look(grey).box(u+5.12*d,3.833,z,4.391,.401,2.131)
        for(const offset of [-7.313,-2.37,2.37,7.313]) {
          const v=z+1.475*d
          m.look(white).box(u+offset,1.182,v,1.637,2.102,.058)
          m.look(dark).box(u+offset,1.176,v,.046,2.149,.066)
          for(const side of [-1,1])
            m.look(glass).box(u+offset+side*.386,2.245,v,.546,.891,.092)
        }
        if(k!==0 && d===1)m.look(glass).box(u+k*10.77,1.86,z,.19,1.768,2.762)
      }
      if(k){
        m.push().move(u+k*10.89,0,z).turn(-90*k)
        m.look(rust)
        panel(m,0,1.598,.01,2.201,.161)
        for(const d of [-1,1])m.look(light).box(d*.885,1.399,0,.458,.123,.016)
        m.pop()
      }
    }
  }
}
