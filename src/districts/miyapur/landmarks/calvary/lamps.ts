import type { Ground } from '../../../../core/ground.ts'
import type { Lamp } from '../../../../props/lightgrid.ts'
import { world } from './site.ts'

export function lamps(g:Ground):Lamp[]{
  function light(u:number,v:number,h:number,p:number):Lamp{
    const [x,z]=world([u,v])
    return {x,z,y:g.base(x,z)+h,h,p,long:1.91,along:.396,rgb:[1,.797,.555]}
  }
  return [-10,-5,0,5,10].map(x=>light(x,9.61,3.71,.523)).concat([
    light(-39.5,4.63,5.64,.549),light(39.5,4.63,5.64,.549),
    light(0,23.62,3.41,.41),light(75,-61.84,3.55,.739)
  ])
}
