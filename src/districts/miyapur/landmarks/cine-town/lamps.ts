import type { Lamp } from '../../../../props/lightgrid.ts'
import type { Ground } from '../../../../core/ground.ts'
import { AT, world } from './site.ts'

export function lamps(g:Ground):Lamp[] {
  return [-17,-12,-7,-2,2,7,12,17].map(u=>{
    const [x,z]=world([u,3.66])
    const y=g.base(...AT)+5.661
    return {x,z,y,h:y-g.base(x,z),p:.59,long:1.238,along:-.94,rgb:[1,.709,.436]}
  })
}
