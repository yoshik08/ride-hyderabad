import type { Marks } from '../../../../people/marks.ts'
import { world } from './site.ts'

const column=(u:number,v:number,n:number)=>{
  const [x,z]=world([u,v])
  return {x,z,h:22.7,n,row:112.7,gap:1.14,hours:[8,20] as [number,number],note:'Forecourt'}
}

export const PEOPLE:Marks={
  wait:[column(-13.64,8.9,5),column(22.49,7.3,6),column(-25.89,6.62,4),column(5.29,10.96,4)],
  view:[column(-4.06,27.41,3),column(3.56,27.05,2)],
}
