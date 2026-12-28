import type { Ground } from '../../../../core/ground.ts'
import type { Lamp } from '../../../../props/lightgrid.ts'
import { GATE, world } from './campus.ts'

// Low, warm pools from the entrance lamps, then the four path lights.
// Baked into the existing lamp grid so no extra light pass is needed.
export function lamps(g: Ground): Lamp[] {
  const light = (u:number,v:number,h:number,p:number,long=1): Lamp => {
    const [x,z] = world([u,v])
    return { x,z,y:g.base(x,z)+h,h,p,long,along:-.067,rgb:[1,.783,.497] }
  }
  return [
    ...[-1,1].map(s=>light(GATE[0]+.67,GATE[1]+s*3.98,3.12,.49,1.16)),
    light(GATE[0]+.43,GATE[1],4.12,.44,1.2),
    ...[-.74,17.02].map(z=>light(48.86,z,2.75,.37,1.2)),
    light(-25.2,14.08,2.93,.13,1.26), light(1.5,14.54,2.94,.14,1.26),
    light(21.32,14.39,2.92,.15,1.26),
    light(-10.76,9.68,10.54,.18), light(10.52,9.86,10.54,.18),
  ]
}
