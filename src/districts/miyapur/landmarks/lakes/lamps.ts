import type { Ground } from '../../../../core/ground.ts'
import type { Lamp } from '../../../../props/lightgrid.ts'
import { sites, LIGHT, SIGN } from './site.ts'

export function lamps(g:Ground):Lamp[]{
  return sites.flatMap(site=>{
    const light=(u:number,v:number,h:number,p:number):Lamp=>{
      const [x,z]=site.world([u,v])
      return {x,z,y:g.base(x,z)+site.rise+h,h,p,long:1.16,along:site.angle*Math.PI/180,rgb:site.patel?[1,.756,.463]:[1,.82,.643]}
    }
    const rows=site.lights.map(u=>light(u,LIGHT,3.71,.612))
    rows.push(light(site.board,SIGN+.2,2.68,.513))
    if(site.patel)rows.push(light(0,-1.477,3.111,.713))
    return rows
  })
}
