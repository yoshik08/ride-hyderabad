import { Group, Matrix4, Vector3 } from 'three/webgpu'
import type { Ctx } from '../../../core/types.ts'
import { rider } from '../../../bike/api.ts'
import { B, LEG, type Rig } from '../../../bike/rig.ts'
import { angle, field, world } from '../landmarks/matrusri-park/garden.ts'
import { CONTACT, PLANT, RELEASE, type Over } from './over.ts'
import { OFFSET, Stroke } from './pose.ts'
import * as kit from './equipment.ts'

const at=world([field[0],field[1]])
const deg=Math.PI/180

/** The pitch and the rest of the park are the riding scene. Only the
 * practice equipment is added. No extra copy of the city or rider. */
export class Field {
  readonly group=new Group()
  private bat:Group
  private ball:Group
  private pads:Group[]
  private trail:Group
  private foot=new Vector3()
  private knee=new Vector3()
  private shadow:Group
  private target:Group
  private pose=new Stroke()
  private standing=new Matrix4()
  private body=new Matrix4()
  private armX=new Vector3()
  private armY=new Vector3()
  private armZ=new Vector3()
  private basis=new Matrix4()
  private eye=new Vector3()
  private gaze=new Vector3()
  private move=!matchMedia('(prefers-reduced-motion: reduce)').matches

  constructor(ctx:Ctx) {
    this.bat=kit.prop(ctx,'bat',kit.willow)
    this.bat.matrixAutoUpdate=false
    this.ball=kit.prop(ctx,'ball',kit.ball)
    this.trail=kit.prop(ctx,'trail',kit.trail,false)
    this.pads=[0,1].map(i=>{
      const pad=kit.prop(ctx,'pad-'+i,kit.pads)
      pad.matrixAutoUpdate=false
      return pad
    })
    this.shadow=kit.prop(ctx,'ball-shadow',kit.mark,false)
    this.target=kit.prop(ctx,'aim',kit.target,false)
    this.group.add(this.bat,this.ball,this.shadow,this.target,this.trail,...this.pads,kit.prop(ctx,'feed',kit.machine))
    this.group.rotation.y=-angle*deg
    this.group.position.set(at[0],ctx.ground.base(...at)+.041,at[1])
    this.group.updateMatrix()
    this.standing.makeRotationY(Math.PI).setPosition(PLANT,0,OFFSET)
    this.body.multiplyMatrices(this.group.matrix,this.standing)
    this.group.visible=false
    ctx.scene.add(this.group)
  }

  private wear(g:Rig) {
    for (let i=0;i<this.pads.length;++i) {
      const pad=this.pads[i]
      this.knee.fromArray(g.P,(B.shin+LEG*i)*3)
      this.foot.fromArray(g.P,(B.foot+LEG*i)*3)
      this.armY.subVectors(this.knee,this.foot).normalize()
      this.armX.set(1,0,i?.13:-.42)
      this.armZ.crossVectors(this.armX,this.armY).normalize()
      this.armX.crossVectors(this.armY,this.armZ)
      this.basis.makeBasis(this.armX,this.armY,this.armZ).setPosition(this.foot)
      pad.matrix.multiplyMatrices(this.standing,this.basis)
      pad.matrixWorldNeedsUpdate=true
    }
  }

  draw(ctx:Ctx,o:Over) {
    this.group.visible=true
    const p=this.pose
    rider.showPose?.(this.body,g=>{p.pose(g,o);this.wear(g)})
    // Use a stable tangent on the blade instead of an arbitrary spin
    // round the long axis. Keep the bat in contact with both palms.
    this.armY.set(p.dx,p.dy,p.dz)
    this.armX.set(0,0,-1)
    this.armZ.crossVectors(this.armX,this.armY).normalize()
    this.armX.crossVectors(this.armY,this.armZ)
    this.basis.makeBasis(this.armX,this.armY,this.armZ).setPosition(p.x,p.y,p.z)
    this.bat.matrix.multiplyMatrices(this.standing,this.basis)
    this.bat.matrixWorldNeedsUpdate=true

    const b=o.ball, air=o.state==='delivery' || o.state==='follow'
    this.ball.visible=this.shadow.visible=air && o.time>=0
    this.ball.position.set(b.x,b.y,b.z)
    this.ball.rotation.set(.41,o.time*7.511,o.time*24)
    // Small optical lift on the far side of the pitch: the ball would
    // otherwise cover less than one CSS pixel on a narrow device.
    const size=1.05+Math.max(0,b.x-CONTACT)*.081
    this.ball.scale.setScalar(size)
    this.trail.visible=this.ball.visible && this.move && (o.state==='delivery' || !!o.shot?.value && o.after<1.29)
    if (this.trail.visible) {
      // Point the trail back along the actual direction of motion.
      const arc=o.shot?.arcs.find(a=>o.after>=a.at && o.after<a.at+a.duration)
      const d=o.delivery
      const dy=arc ? arc.vy-9.81*(o.after-arc.at) :
        o.time<d.bounce ? d.start-9.81*o.time : d.rise-9.81*(o.time-d.bounce)
      this.armY.set(arc ? -arc.vx*o.shot!.x : d.pace,-dy,arc ? -arc.vx*o.shot!.z : -d.line/d.duration)
      this.trail.quaternion.setFromUnitVectors(this.armX.set(0,0,1),this.armY.normalize())
      this.trail.position.copy(this.ball.position)
      this.trail.scale.setScalar(size)
    }
    this.shadow.scale.setScalar(size)
    this.shadow.position.set(b.x,Math.abs(b.z)>1.57 || b.x>11.74 ? -.022 : .013,b.z)
    this.target.visible=o.state==='delivery' && o.time<o.delivery.bounce
    this.target.position.set(RELEASE-o.delivery.pace*o.delivery.bounce,.018,o.delivery.line*o.delivery.bounce/o.delivery.duration)
    this.target.scale.setScalar(1.05+.16*Math.cos(o.time*7))

    // Hold the strike in frame. A small crane follows lofted shots.
    const c=ctx.camera, tall=c.aspect<1
    const chase=o.shot?.value && this.move ? Math.max(0, Math.min(1,o.after/.736,(o.shot.duration+.845-o.after)/.58)) : 0
    const w=chase*chase*(3-2*chase)
    const back=tall ? 14.61 : 14.4
    this.eye.set(-back+1.7*w,2.21+w*2.64,.93+.85*w).applyMatrix4(this.group.matrix)
    const aim=tall?.821:.148
    this.gaze.set(-5.22+(b.x+5.22)*w,aim+(b.y-aim+.137)*w,b.z*w-.032).applyMatrix4(this.group.matrix)
    c.position.copy(this.eye)
    c.up.set(0,1,0)
    c.lookAt(this.gaze)
    const fov=tall ? 55 : 41+Math.min(5,Math.max(0,c.aspect-1.9)*6)
    if(c.fov!==fov) {c.fov=fov;c.updateProjectionMatrix()}
    c.updateMatrixWorld()
    ctx.env.u.eye.value.copy(c.position)
  }
}
