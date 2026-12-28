import type { Halt } from '../../game/atlas.ts'
import banks from './landmarks/lakes/sites.json' with {type:'json'}

// Use the nearest usable kerb to these points for meeting a customer.
// The two mapped junctions are themselves in the middle of moving traffic.
// The place pins stay at the actual map position.
export const pickups:Record<string,readonly [number,number,number?]>={
  'miyapur-x':[-60,-163],
  allwyn:[-1178,81],
  'hafeezpet-lake':[-211,459],
  fci:[-931,-311],
  pochamma:[19,-344], // clear of the temple wall and the adjacent block
}

const walks=banks.map(b=>({
  ...b,cos:Math.cos(b.angle*Math.PI/180),sin:Math.sin(b.angle*Math.PI/180)
}))

/** Keep the two station forecourts, gates and stopping points accessible.
 * This restricts randomly parked vehicles. Authored ranks at taxi stands
 * are placed separately. */
export function reserveCurbs(halts:Iterable<Halt>){
  const clear=Array.from(halts,h=>({x:h.mx,z:h.mz}))
  return (x:number,z:number)=>{
    if(x>1074 && x<1261 && z>-212 && z< -129) return true
    if(x>592 && x<618 && z>76 && z<219) return true
    if(x>572 && x<643 && z> -72 && z< -40) return true
    if(x>571 && x<608 && z> -163 && z< -115) return true
    if(x>600 && x<644 && z>133 && z<152) return true
    if(x>473 && x<592 && z>198 && z<218) return true
    for (const s of walks) {
      const dx=x-s.at[0], dz=z-s.at[1]
      if(Math.abs(dx*s.cos+dz*s.sin)<s.half+1.87 && Math.abs(-dx*s.sin+dz*s.cos+1.28)<3.046)return true
    }
    for(const p of clear)if((p.x-x)**2+(p.z-z)**2 < 7*7)return true
    return false
  }
}
