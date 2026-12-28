import type { Ground } from '../../../../core/ground.ts'
import type { Lamp } from '../../../../props/lightgrid.ts'
import { AT, world } from './site.ts'

export function lamps(g:Ground):Lamp[] {
  const floor=g.base(...AT)
  return [-20.38,-13.62,-6.86,-.1,6.66,13.42,20.18].map(u=>{
    const [x,z]=world([u,10.3])
    return {x,z,y:floor+4.07,h:4.07,p:.633,long:1.316,along:-1.847,rgb:[1,.717,.347]}
  })
}
