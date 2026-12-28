import type { Mesher, V3 } from '../../../../core/mesh.ts'
import type { Landmark, Part } from '../../../../landmarks/index.ts'
import { TEX } from '../../../../core/texindex.ts'
import { frame } from '../../geometry.ts'
import { dark, grey, tracks, world, angle } from './site.ts'
import { exit } from './works.ts'

// A compact fan of sidings rather than all of the pointwork. The lead
// has its own pair of lines running up to bays 14 and 15.
const centre=world([222,5]), align=frame(centre,angle).align
const path=(u:number,z:number,i:number)=>{
  const up=i<13, end=up ? 314-i*7.41 : 186+(i-15)*18
  // Curve of the paired runout tabulated in the shed frame. Let each
  // switch approach its nearer rail laterally and end tangent to the lead.
  const s=end-185
  const v=31.55+s*.146+.0028*Math.max(0,s-63)**2+(up?-1.93:1.93)
  const out:[number,number][]=[]
  for(let k=0;k<=14;k++){
    const t=k/14, x=u+(end-u)*t
    const endSlope=.146+.0056*Math.max(0,s-63)
    out.push([x,z+(v-z)*t*t*(3-2*t)-endSlope*(end-u)*(1-t)*t*t])
  }
  return out
}

function track(m:Mesher,p:V3[]){
  m.look({tex:TEX.concrete,col:0xb8b2a7,age:.67,bump:.52}).sweep(p,[[-1.47,-.729],[-1.24,.131],[1.24,.131],[1.47,-.729]],false)
  for(const x of [-.739,.739])
    m.look(dark).sweep(p,[[x-.051,.116],[x-.051,.277],[x+.051,.277],[x+.051,.116]],false)
}

function parallel(start:number,count:number):Part {
  return (m,ctx,y)=>align(mesh=>{
    for(let j=start;j<start+count;j++) {
      if (j===13 || j===14) continue
      const p:V3[]=path(exit(j),tracks[j],j).map(([u,v])=>
        [u-222,ctx.ground.base(...world([u,v]))-y+.0031*j,v-5])
      track(mesh,p)
    }
  })(m,ctx,y)
}

export const sidings:Landmark={
  id:'miyapur-sidings',name:'Depot sidings',at:centre,r:179,reach:297,
  far(m,ctx,y){
    align(g=>{
      for(let j=0;j<tracks.length;j+=2){
        if(j===14)continue
        const p=path(exit(j),tracks[j],j).filter((_,i)=>i%2===0)
        g.look(grey).sweep(p.map(([u,v]):V3=>[u-222,ctx.ground.base(...world([u,v]))-y+.131,v-5]),[[-1.23,0],[1.23,0]],false)
      }
    })(m,ctx,y)
  },
  near:parallel(0,7),parts:[parallel(7,6),parallel(15,4)],
}
