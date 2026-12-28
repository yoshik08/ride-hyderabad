// The turnout and the moving train share a single centre line. Between
// the viaducts the game uses a Hermite curve with the heading of each end.
import type { Deck } from '../../core/ground.ts'
import type { V3 } from '../../core/mesh.ts'
import curve from './landmarks/metro-yard/curve.json' with {type:'json'}

export const LEAD='Miyapur depot lead'
export const TURN=658
export const runout=curve as unknown as V3[]

export function fork(main:Deck,depot:Deck){
  const start=main.pts.findIndex(q=>q[0]>=TURN)
  const a=main.pts[start],a0=main.pts[start-1],b=depot.pts[0],b1=depot.pts[1]
  const l=b[0]-a[0]
  const route:V3[]=[]
  for(let i=0;i<=24;i++){
    const t=i/24, u=1-t, f=t*t*(3-2*t)
    const interp=(j:number)=>{
      const da=(a[j]-a0[j])/(a[0]-a0[0]),db=(b1[j]-b[j])/(b1[0]-b[0])
      return a[j]*(1-f)+b[j]*f+(u*u*t*da-t*t*u*db)*l
    }
    route.push([a[0]+t*l,interp(1),interp(2)])
  }
  return {start,route}
}
