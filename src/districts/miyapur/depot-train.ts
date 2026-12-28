import type { Deck } from '../../core/ground.ts'
import { Metro, PLAN, type Train } from '../../traffic/metro.ts'
import { fork, runout } from './depot-lead.ts'

// One three-car train moves between the empty reversing track west of
// the station and the workshop. This is an animation, not a timetable.
// It stays on the northern road of the turnout on both legs.
export class DepotTrain extends Metro {
  private car:Train={id:92001,x:0,y:0,z:0,v:0,dir:1,station:-1,doors:false,left:0,open:0,s:0}
  private static speed=9.4
  private static accel=.74
  private duration:number
  private distance:number

  constructor(main:Deck,depot:Deck) {
    const {start,route}=fork(main,depot)
    const line=[...main.pts.slice(0,start),...route.slice(0,-1),...depot.pts,...runout.slice(1)]
    const [x,y,z]=line[line.length-1]
    // Straight into the shed, so the leading cab is never clipped.
    line.push([x-67.54,y,z-18.53])
    super(line)
    this.distance=this.len-76
    this.duration=this.distance/DepotTrain.speed+DepotTrain.speed/DepotTrain.accel
  }

  override side(){return -PLAN.track}
  override update(time:number,hour:number){
    const vmax=DepotTrain.speed,a=DepotTrain.accel,t0=vmax/a,T=this.duration
    const q=(time+59)%(2*T+94)
    const inbound=q<=T+52
    const t=Math.max(0,Math.min(T,inbound?q:q-T-52))
    const d=t<t0 ? a*t*t/2 : t>T-t0 ? this.distance-a*(T-t)**2/2 : vmax*(t-t0/2)
    const sleeping=hour<PLAN.first || hour>=PLAN.last
    const c=this.car
    c.v=sleeping?0:Math.min(vmax,a*t,a*(T-t))
    c.s=38+(sleeping?this.distance:inbound?d:this.distance-d)
    c.dir=inbound?1:-1
    const p=this.point(c.s,this.side())
    c.x=p.x;c.y=p.y;c.z=p.z
    this.trains[0]=c
    return this.trains
  }
}
