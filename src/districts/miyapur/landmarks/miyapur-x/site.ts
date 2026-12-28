import type { Mesher } from '../../../../core/mesh.ts'
import type { Part } from '../../../../landmarks/index.ts'
import type { Point } from '../../geometry.ts'
import site from './site.json' with { type:'json' }

export const BOOTH=site.booth as Point
export const ISLAND=site.island as Point
export const YARD=site.yard as Point[]

// About two metres of fall across this stretch of highway.
export function at([x,z]:Point,angle:number,draw:(m:Mesher)=>void):Part {
  return (m,ctx,y)=>{
    m.push().move(x-BOOTH[0],ctx.ground.base(x,z)-y,z-BOOTH[1]).turn(angle)
    draw(m)
    m.pop()
  }
}
