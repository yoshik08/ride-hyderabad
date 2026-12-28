import type { Marks } from '../../../../people/marks.ts'
import { world } from './site.ts'

export const PEOPLE:Marks={
  wait: [-17,-9,4,17].map((u,i)=>{
    const [x,z]=world([u,6.168])
    return {x,z,n:i%2?4:3,h:307+i*12,hours:[11,23],note:'Waiting by the canopy'}
  })
}
