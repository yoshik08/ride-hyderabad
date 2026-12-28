import type { Marks } from '../../../../people/marks.ts'
import { world } from './site.ts'

function mark(u:number,v:number) {
  const [x,z]=world([u,v])
  return {x,z,h:254,n:3,hours:[11,23] as [number,number]}
}

export const PEOPLE:Marks={
  queue:[{...mark(17.651,12.161),gap:.838,row:74,note:'Tickets'}],
  wait:[{...mark(2,13.902),gap:1.02,row:345,note:'Under the film posters'}],
}
