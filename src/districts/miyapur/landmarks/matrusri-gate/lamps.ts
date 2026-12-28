import type { Ground } from '../../../../core/ground.ts'
import type { Lamp } from '../../../../props/lightgrid.ts'
import { world } from './site.ts'

export function lamps(g:Ground):Lamp[]{
  const out:Lamp[]=[]
  for(const u of [-3.33,3.33]) {
    const [x,z]=world([u,0])
    out.push({x,z,y:g.base(x,z)+4.1,h:4.1,p:.72,long:1.26,along:0,rgb:[1,.823,.548]})
  }
  return out
}
