// Right handed. In this skeleton +x is the batter's right and +z
// is behind them. The left shoulder points towards the incoming ball.
import type { Rig } from '../../../bike/rig.ts'
import { EARLY, LATE, type Over } from './over.ts'

export const OFFSET=-.407
const ease=(s:number)=>{
  const v=Math.min(1,Math.max(0,s))
  return v*v*(3-2*v)
}

// The bat is a rigid body. The wrist follows the handle and the fingers
// are posed around it by the same two-arm solver used for handlebars.
export class Stroke {
  x=0; y=0; z=0; dx=0; dy=0; dz=0

  pose(g:Rig,o:Over) {
    const t=o.time, d=o.delivery, delay=o.tapped-d.ideal
    const settle=ease((t+.55)/.6)
    const load=ease((t-.04)/Math.max(.44,d.ideal-.24))
    const contact=d.duration + (delay < -EARLY ? delay+.057 : delay > LATE ? Math.min(delay,.125) : 0)
    const age=t-contact
    const before=Math.max(.07,contact-o.tapped)
    const swing=o.hasSwung ? ease((age+before)/before) : 0
    const through=o.hasSwung ? ease(age/.318) : 0
    const recover=o.hasSwung ? ease((age-.5)/.58) : ease((o.after-.08)/.59)
    const rest=o.waiting ? 0 : 1-recover
    const set=settle*rest, lift=load*rest, hit=swing*rest, finish=through*rest
    const step=ease((t-d.ideal+.202)/.233)*rest
    const weight=step*.061+hit*.026
    const breath=.006*Math.sin(Math.max(0,t)*5.4)
    g.trunk(-weight,.863-.035*step+.037*finish+breath,.045,
      -.09-.066*step,-.15+.151*lift-.24*hit-.32*finish,.04-.08*step,
      -.228-.162*step+.298*finish,-.238+.275*lift-.421*hit-.9*finish,-.037-.115*step+.094*finish)
    const look=o.shot?.value ? ease(Math.max(0,o.after-.042)/.425) : 0
    g.head(-.106-.271*step+.62*look,-1.37+.29*step-.25*look,-.051)
    g.leg(0,-.232-.148*step,.008+.038*step*(1-step),-.102-.054*step,.006,.46,.132)
    g.leg(1,.241,.008,-.097,-.111*finish,.119,.141)

    // At contact the sweet spot (48 cm from the lower hand) is exactly
    // over the line of the selected delivery.
    const cross=hit-finish
    const angle=.266+.487*set+1.337*lift-2.362*hit-2.296*finish
    const yaw=.037+.179*lift-.216*hit+.226*finish
    this.dx=Math.sin(angle)*Math.cos(yaw)
    this.dy=-Math.cos(angle)*Math.cos(yaw)
    this.dz=Math.sin(yaw)
    this.x=.047+.061*set+.164*lift-.545*hit-.173*finish
    this.y=.839+.082*set+.25*lift+(d.y+.462-1.171)*hit+(1.388-d.y-.462)*finish
    this.z=OFFSET+.059-.043*set-.037*lift+.021*hit-d.line*cross+.105*finish
    for(let i=0;i<2;i++){
      const a=i===0 ? -.111 : 0
      g.arm(i,this.x+this.dx*a,this.y+this.dy*a,this.z+this.dz*a,-this.dx,-this.dy,-this.dz,0)
    }
  }
}
