import type { Ground } from '../../../../core/ground.ts'
import type { Lamp } from '../../../../props/lightgrid.ts'
import { EAST, NORTH, gazebo, lights, field, world } from './garden.ts'

export function lamps(g:Ground):Lamp[]{
  const out:Lamp[]=[[gazebo[0],gazebo[1],2.9,.71],[EAST[0],EAST[1],3.1,.44],[NORTH[0],NORTH[1],3.08,.43]].map(([u,v,h,p])=>{
    const [x,z]=world([u,v])
    return {x,z,y:g.base(x,z)+h,h,p,long:1,along:0,rgb:[1,.813,.55]}
  })
  // The pitch lights are tilted inward. Centre the pools where the beams
  // land on the strip, not directly under the masts.
  for (const [u,v] of lights) {
    const [x,z]=world([field[0]+(u-field[0])*.357,v*.28])
    out.push({x,z,y:g.base(x,z)+7.52,h:7.52,p:.59,long:1.77,along:1.17*Math.sign(u*v),rgb:[.88,.97,1]})
  }
  return out
}
