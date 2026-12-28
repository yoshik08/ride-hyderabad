// The over is independent of the riding clock. Origins are the centre
// of the pitch and the surface of the mat. All units are metres, seconds.
import plan from '../landmarks/matrusri-park/site.json' with { type:'json' }

export const WICKET=10.0584
export const PLANT=-9.27
export const CONTACT=PLANT+.402
export const RELEASE=9.54
export const HEIGHT=1.52
export const BALL=.038
export const LEAD=.155
export const EARLY=.194
export const LATE=.143
const G=9.81
const clamp=(x:number,a=0,b=1)=>Math.max(a,Math.min(b,x))

// Flight time, point of the first bounce as a fraction of the pitch,
// line at the batter and height at the bat. A slower last ball is the
// change of pace. The bounce keeps the horizontal component of velocity.
const schedule=[
  [1.46,.795,.025,.44],
  [1.34,.804,-.053,.38],
  [1.165,.756,.11,.461],
  [1.264,.817,-.073,.352],
  [1.092,.766,.043,.466],
  [1.529,.812,-.022,.4],
]
export const BALLS=schedule.length
export type Vec={x:number,y:number,z:number}
export type Score=0|1|2|4|6
export type State='ready'|'delivery'|'follow'|'result'|'end'

export function serve(index:number) {
  const [duration,fraction,line,y]=schedule[index]
  const bounce=duration*fraction, left=duration-bounce
  const start=(BALL-HEIGHT)/bounce+G*bounce/2
  const rise=(y-BALL)/left+G*left/2
  const pace=(RELEASE-CONTACT)/duration
  return {duration,bounce,line,y,start,rise,pace,ideal:duration-LEAD}
}
export type Delivery=ReturnType<typeof serve>

export function incoming(v:Vec,d:Delivery,at:number){
  const t=Math.max(0,at), u=t-d.bounce
  v.x=RELEASE-d.pace*t
  v.z=d.line*t/d.duration
  v.y=u<0 ? HEIGHT+t*(d.start-G*t*.5) : BALL+u*(d.rise-G*u*.5)
  return v
}

type Arc={at:number,start:number,h:number,vx:number,vy:number,duration:number}
export interface Drive {
  value:Score
  arcs:Arc[]
  x:number
  z:number
  stop:number
  edge:number
  duration:number
  delay:number
}

/** Ray from contact to the elliptical boundary. */
function distance(dx:number,dz:number,line:number){
  const [a,b]=plan.radius
  const A=dx*dx/(a*a)+dz*dz/(b*b), B=CONTACT*dx/(a*a)+line*dz/(b*b)
  const C=(CONTACT/a)**2+(line/b)**2-1
  return (Math.sqrt(B*B-A*C)-B)/A
}

export function drive(d:Delivery,delay:number):Drive {
  if (!Number.isFinite(delay) || delay < -EARLY || delay > LATE)
    return {value:0,arcs:[],x:0,z:0,stop:0,edge:0,duration:.475,delay}
  const error=Math.abs(delay)/(delay<0?EARLY:LATE)
  const sweet=Math.cos(error*Math.PI/2)**1.46
  // Early swings pull to leg. Later ones glance behind square.
  const azimuth=.104+d.line-.97*Math.sign(delay)*error
  const dx=Math.cos(azimuth), dz=Math.sin(azimuth)
  const edge=distance(dx,dz,d.line)
  const speed=6.5+13.25*sweet, loft=.172+.512*sweet
  let vx=speed*Math.cos(loft), vy=speed*Math.sin(loft)
  let h=d.y, at=0, start=0
  const arcs:Arc[]=[]
  // Model a softened tennis ball on grass. Limit the simulation to
  // the rope, including during bounces, so every replay has an end.
  for(let n=0;n<5;n++){
    const air=(vy+Math.sqrt(vy*vy+2*G*(h-BALL)))/G
    const duration=Math.min(air,(edge-start)/vx)
    arcs.push({at,start,h,vx,vy,duration})
    start+=vx*duration
    at+=duration
    if(duration<air || start>=edge-.00001) break
    vy=(G*duration-vy)*.568
    vx*=.756
    h=BALL
  }
  const boundary=start>=edge-.0001
  const value:Score=boundary ? (arcs.length===1?6:4) : start>=13?2:1
  return {value,arcs,x:dx,z:dz,edge,stop:start,duration:at,delay}
}

export function outgoing(v:Vec,d:Delivery,shot:Drive,seconds:number) {
  if(shot.value===0) {
    // Into the stumps, then tumbling back down beside them.
    const strike=(WICKET+CONTACT-BALL)/d.pace
    if(seconds<strike) return incoming(v,d,d.duration+seconds)
    const t=Math.min(.4,seconds-strike)
    v.x=BALL-WICKET+.9*t
    v.z=d.line+.61*t
    v.y=Math.max(BALL,d.y-.3*strike-t*(.15+G*t*.5))
    return v
  }
  const t=clamp(seconds,0,shot.duration)
  let a=shot.arcs[0]
  for (const next of shot.arcs) if(t>=next.at) a=next
  const u=t-a.at, s=a.start+a.vx*u
  v.x=CONTACT+s*shot.x
  v.z=d.line+s*shot.z
  v.y=Math.max(BALL,a.h+u*(a.vy-G*u*.5))
  return v
}

export class Over {
  state:State='ready'
  scores:Score[]=[]
  index=0
  time=0
  shot:Drive|null=null
  delivery=serve(0)
  tapped=Infinity
  ball:Vec={x:RELEASE,y:HEIGHT,z:0}

  get runs(){return this.scores.reduce<number>((a,b)=>a+b,0)}
  get after(){return this.time-this.delivery.duration}
  get hasSwung(){return Number.isFinite(this.tapped)}
  get waiting(){return this.state==='ready' || this.state==='end'}

  private next(){
    this.index=this.scores.length
    this.delivery=serve(this.index)
    this.shot=null
    this.tapped=Infinity
    this.state='delivery'
    this.time=-.72
    incoming(this.ball,this.delivery,this.time)
  }

  start(){
    if(!this.waiting)return
    this.scores=[]
    this.next()
  }

  swing(){
    if(this.state!=='delivery' || this.hasSwung || this.time<0)return false
    this.tapped=this.time
    return true
  }

  tick(dt:number){
    if(this.waiting)return
    this.time+=Math.max(0,dt)
    if(this.after<0){incoming(this.ball,this.delivery,this.time);return}
    if(this.state==='delivery'){
      this.shot=drive(this.delivery,this.tapped-this.delivery.ideal)
      this.state='follow'
    }
    const shot=this.shot!
    outgoing(this.ball,this.delivery,shot,this.after)
    if(this.after<shot.duration)return
    if(this.state==='follow'){
      this.scores.push(shot.value)
      this.state=this.scores.length===BALLS?'end':'result'
    }
    if(this.state==='result' && this.after>shot.duration+1.31)this.next()
  }
}
