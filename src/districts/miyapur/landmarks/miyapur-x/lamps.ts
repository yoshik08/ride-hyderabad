import type { Ground } from '../../../../core/ground.ts'
import type { Lamp } from '../../../../props/lightgrid.ts'
import { BOOTH, ISLAND } from './site.ts'

export function lamps(g:Ground):Lamp[]{
  const light=(x:number,z:number,h:number,p:number):Lamp=>({x,z,y:g.base(x,z)+h,h,p,long:1.46,along:0,rgb:[1,.854,.639]})
  return [
    light(BOOTH[0],BOOTH[1]-2.33,3.41,.59),
    ...[-6.514,0,6.514].map(u=>light(ISLAND[0]+u,ISLAND[1]-1.18,2.16,.686)),
    light(-86.44,-124.62,3.04,.63),
  ]
}
