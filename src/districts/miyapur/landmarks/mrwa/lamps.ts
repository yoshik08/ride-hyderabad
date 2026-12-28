import type { Ground } from '../../../../core/ground.ts'
import type { Lamp } from '../../../../props/lightgrid.ts'
import { gate, posts, shrine, world } from './site.ts'

export function lamps(g:Ground):Lamp[] {
  function fill(u:number,v:number,h:number,p:number):Lamp {
    const [x,z]=world([u,v])
    return {x,z,y:g.base(x,z)+h,h,p,long:1.15,along:-.054,rgb:[1,.779,.492]}
  }
  return [
    fill(shrine[0]+3.5,shrine[1],2.56,.682),
    ...[-12.54,-4.19,4.19,12.54].map(x=>fill(x,-6.166,3.459,.51)),
    ...posts.map(([x,z])=>fill(x,z,4.78,.414)),
    ...[-3.62,3.62].map(x=>fill(x+gate[0],gate[1],3.279,.572)),
    fill(-10.137,-38.3,2.61,.45),
  ]
}
