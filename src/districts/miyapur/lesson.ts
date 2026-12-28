import type { BikeInput } from '../../bike/physics.ts'
import type { Lesson } from '../../game/first.ts'

// Distances come from the centre lines of the two junctions. With a
// thumb resting on glass the engine is already at 62% throttle. Give
// someone reading the next instruction time to act before a wall.
export const schoolLessons: Lesson[] = [
  { teach:'go', text:'Ride towards MDAV', sub:'The school gate is straight ahead.', long:Infinity },
  { teach:'brake', text:'Brake gently', sub:'Slow down before the school crossing.', long:Infinity },
  { teach:'go', text:'Roll up to the crossing', sub:'Get ready for a right turn.', long:Infinity },
  { teach:'steer', text:'Turn right at MDAV', sub:'Keep moving as you steer right.', long:Infinity },
  { teach:'ride', text:'Keep the park on your left', sub:'Go straight past the next two streets.', long:Infinity },
  { teach:'brake', text:'Slow for the next right', sub:'Look for the community centre on your right.', long:Infinity },
  { teach:'steer', text:'Take the right turn', sub:'Turn onto the street beside the hall.', long:Infinity },
  { teach:'brake', text:'Stop by the book sign', sub:'Anjali has a delivery for you.', long:Infinity },
]
export const thumbTip = [
  'Hold a thumb on the road. Turn assist is on.',
  'Slide down a little to slow down.',
  'Hold steady. You’ll turn right ahead.',
  'Slide right and hold. Centre to go straight.',
  'Centre your thumb. Pass two side streets.',
  'Slide down a little to slow down.',
  'Slide right. Centre as you pass the hall.',
  'Lift your thumb or slide down to stop.',
]

const unit = (n:number) => Math.max(0,Math.min(1,n))
export function schoolProgress(i:number, x:number, z:number, speed:number, braking:number, far:number) {
  switch (i) {
    case 0: return unit((632.27-x)/10)
    case 1: return Math.max(unit((622.27-x)/7), unit(braking/.22))
    case 2: return unit((615.27-x)/5.3)
    case 3: return unit((143.2-z)/5.2)
    case 4: return unit((138-z)/167)
    case 5: return unit((-29-z)/22)
    case 6: return unit((x-594.27)/5)
    default: return far<9 && speed<.56 ? 1 : unit((28-far)/21)*.95
  }
}

// Only in the introductory ride. Never supply drive, add steering,
// change the pose, or reduce the rider's own braking. Rolling in a
// straight line pauses before either turn. Steering releases the brake.
export function paceLesson(I: BikeInput, x:number, z:number, heading:number, speed:number) {
  if (I.reverse || speed<0 || !I.throttle) return
  let target=Infinity
  if (x>601 && x<637 && z>137 && z<148 && Math.sin(heading)<-.25) {
    target=corner(x-605.75, -Math.sin(heading), I.steer)
  } else if (x>589 && x<612 && z> -60 && z<=137 && Math.cos(heading)>.25) {
    target=z> -18 ? 7.4 : corner(z+55.2, Math.cos(heading), I.steer)
  } else if (x>595 && x<633 && z> -61 && z< -51 && Math.sin(heading)>.25) {
    target=Math.min(4,Math.max(0,(620-x)*.42))
  }
  if (target===Infinity) return
  const diff=target-speed
  I.throttle*=unit(diff*1.7)
  if(diff<0) I.brake=Math.max(I.brake, Math.min(.46,-diff*.46))
}
function corner(distance:number, straight:number, steer:number) {
  if (straight>.91 && Math.abs(steer)<.14 && distance<6) {
    return Math.max(0,Math.min(2.85,(distance-2.5)*1.18))
  }
  return Math.min(5.3,2.85+Math.max(0,distance-6)*.28)
}

// In the two turns of the lesson a sustained right input should line up
// with the side street. Ease it out as the machine comes round. A rider
// who lets go, brakes or turns back always keeps control.
export function easeTurn(I:BikeInput, x:number, z:number, heading:number, yaw:number) {
  if (I.reverse) return
  // A light centring force between the two turns keeps a released stick
  // from drifting into a kerb over the long, gently sloping straight.
  if (z<135 && z> -50.8 && Math.abs(I.steer)<.07 && I.throttle>0) {
    const offset=x-(605.75+.05787*(z-143.18)-.94)
    const err=Math.atan2(Math.sin(-.0578-heading),Math.cos(-.0578-heading))
    if(Math.abs(offset)<3.98 && Math.abs(err)<.28) {
      const trim=(err-Math.atan(offset/12)-yaw*.36)*1.4
      I.steer+=Math.min(.201,Math.max(-.201,trim))*(1-Math.abs(I.steer)/.07)
    }
    return
  }
  if (I.steer<.155) return
  const first=x>600 && x<611.1 && z>130 && z<146.3
  const second=x>589.5 && x<606 && z< -49 && z> -61.5
  if (!first && !second) return
  const aim=first ? -.057 : 1.521
  const delta=Math.atan2(Math.sin(aim-heading),Math.cos(aim-heading))
  if(delta<-.25 || delta>1.93)return
  const wish=unit((delta-Math.max(0,yaw)*.34)*2.3)
  const gain=unit((I.steer-.155)/.26)
  I.steer=I.steer+(wish-I.steer)*gain
}
