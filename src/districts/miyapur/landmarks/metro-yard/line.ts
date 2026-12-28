import type { Landmark } from '../../../../landmarks/index.ts'
import type { Look, Mesher, V3 } from '../../../../core/mesh.ts'
import type { Ctx } from '../../../../core/types.ts'
import { TEX } from '../../../../core/texindex.ts'
import { fork, runout, LEAD } from '../../depot-lead.ts'
import type { Point } from '../../geometry.ts'

const concrete:Look={tex:TEX.concrete,col:0xc3bcb1,rough:.79,bump:.71,age:.44}
const bed:Look={tex:TEX.stone_rubble,col:0x897e75,rough:.912,bump:.618}
const steel:Look={col:0x92959a,metal:.412,rough:.435}
const zinc:Look={tex:TEX.galvanised,col:0x898682,metal:.34,rough:.582}

function rails(m:Mesher,path:V3[],side:number) {
  for(const d of [-.75,.75]){
    const a=side+d
    m.look(zinc).sweep(path,[[a-.325,0],[a-.325,.17],[a+.325,.17],[a+.325,0]],false)
    m.look(steel).sweep(path,[[a-.044,.17],[a-.044,.331],[a+.044,.331],[a+.044,.17]],false)
  }
}

// At the left-hand turnout the main deck carries the inner rail. The
// outside parapet follows the depot track, on an expanding concrete wing.
const at:Point=[712,-179]
function turnout(m:Mesher,ctx:Ctx,y:number,far=false) {
  const decks=ctx.ground.decks,lead=decks.find(d=>d.name===LEAD)
  if(!lead)return
  const p=fork(decks[0],lead).route.map(([x,h,z]):V3=>[x-at[0],h-y,z-at[1]])
  m.look(concrete).sweep(p,[[-4.71,-.52],[-4.71,1.055],[-4.49,1.055],[-4.49,-.023],[4.71,-.023],[4.71,-.493],[-2.66,-.731]])
  if(far)return
  m.look(concrete).sweep(p.slice(8),[[-2.47,-.542],[2.47,-.542],[1.72,-2.099],[-1.72,-2.099]])
  rails(m,p,-1.9)
  rails(m,p.slice(10),1.9)
  // The pair of diverging blades ends at the joint to the two-track lead.
  const a=p[10],b=p[2]
  for(const k of [-.74,.74])m.look(steel).bar([b[0],b[1]+.241,b[2]-1.9+k],[a[0],a[1]+.241,a[2]+1.9+k],.065,.065,5)
}

export const points:Landmark={
  id:'miyapur-turnout',name:'Red Line turnout',at,r:58,reach:198,
  far:(m,c,y)=>turnout(m,c,y,true),near:turnout,
}

// Split the long bend into two parts. Both use the centre height exported
// by the bake and the same longitudinal profile as the moving train.
function bend(q:V3[],i:number,centre:Point,radius:number):Landmark {
  function base(m:Mesher,y:number,far=false) {
    const p=q.map(([x,h,z]):V3=>[x-centre[0],h-y,z-centre[1]])
    m.look(bed).sweep(p,[[-5.7,-4.32],[-4.68,0],[4.68,0],[5.7,-4.32]],false)
    if(far)return
    for(const side of [-1,1]) {
      const c=4.59*side
      m.look(concrete).sweep(p,[[c-.102,-.38],[c-.102,.53],[c+.102,.53],[c+.102,-.38]],false)
      rails(m,p,side*1.9)
    }
    for(let j=2;j<p.length-1;j+=5){
      const [x,h,z]=p[j],[xx,,zz]=p[j+1]
      m.push().move(x,h,z).turn(Math.atan2(zz-z,xx-x)*180/Math.PI)
      for(const sign of [-1,1]){
        m.look(zinc).box(0,-2.9,sign*5.536,.164,9.913,.227)
        m.look(concrete).box(0,-2.56,sign*5.536,.53,3.41,.552)
        m.look(steel).bar([0,5.24,sign*5.536],[0,6.444,sign*3.624],.052,.052,5)
      }
      m.look(zinc).box(0,6.44,0,.178,.211,11.46,'')
      m.pop()
    }
  }
  return {
    id:'miyapur-yard-'+i,name:'Depot approach',at:centre,r:radius,reach:192,
    far:(m,_,y)=>base(m,y,true),near:(m,_,y)=>base(m,y),
    solids(s) {
      // The railway boundary follows the embankment. No track on this
      // section crosses a playable road.
      for(let j=1;j<q.length;j++) {
        const [x,h,z]=q[j-1],[u,v,w]=q[j]
        const a=Math.atan2(w-z,u-x)
        for(const d of [-5,5]){
          const dx=-d*Math.sin(a),dz=d*Math.cos(a)
          s.addWall(x+dx,z+dz,u+dx,w+dz,Math.min(h,v)-4.457,Math.max(h,v)+.717)
        }
      }
    }
  }
}

export const curve=[
  bend(runout.slice(0,44),0,[1268,-502],167),
  bend(runout.slice(43),1,[1151,-741],152),
]
