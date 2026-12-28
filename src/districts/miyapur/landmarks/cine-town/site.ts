import { frame, type Point } from '../../geometry.ts'
import type { Part } from '../../../../landmarks/index.ts'
import type { Mesher } from '../../../../core/mesh.ts'
import site from './site.json' with {type:'json'}

// Fitted to the large height-raster cluster on the headland at Patel
// Cheruvu. The front is the oblique edge overlooking Cine Town Lane.
export const AT:Point=[-912,-43]
export const face:Point=[-894.5,-33.5]
export const angle=-53.8807
export const outline=site.building as Point[]
export const world=frame(face,angle).world
export const local=outline.map(([x,z]):Point=>[x-AT[0],z-AT[1]])
export const W=22.902
export const front=(draw:(m:Mesher)=>void):Part=>m=>{
  m.push().move(face[0]-AT[0],0,face[1]-AT[1]).turn(angle)
  draw(m)
  m.pop()
}
