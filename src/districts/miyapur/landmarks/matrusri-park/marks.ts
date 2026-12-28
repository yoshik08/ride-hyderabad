import type { Mark, Marks } from '../../../../people/marks.ts'
import { angle, world } from './garden.ts'

function group(u:number,v:number,h:number,n:number,note:string):Mark{
  const [x,z]=world([u,v])
  return {x,z,h:h+angle,n,gap:1.01,hours:[5,21],note}
}
export const PEOPLE:Marks={
  view:[group(19.9,11,316,3,'By the boundary rope'),group(-17.6,-6.5,95,2,'Beside the oval')],
  way:[group(45,1.5,270,3,'Morning walk'),group(-23,-27,165,2,'The north gate')],
  wait:[group(-28,6,80,2,'In the shade'),group(-32,-6,35,2,'At the exercise area')],
}
