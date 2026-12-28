import type { Ground } from '../../../../core/ground.ts'
import type { Lamp } from '../../../../props/lightgrid.ts'
import { world } from './site.ts'

export function lamps(g:Ground):Lamp[] {
  return [[-2.119,-6.36,2.546,.548],[2.277,-6.36,2.546,.643],
    [9.837,3.21,2.107,.387],[5,3.134,1.999,.451],[2.412,3.124,2.034,.264]]
    .map(([a,b,h,p])=>{
      const [x,z]=world([a,b])
      return {x,z,y:g.base(x,z)+h,h,p,long:1.37,along:-.055,rgb:[1,.794,.574]}
    })
}
