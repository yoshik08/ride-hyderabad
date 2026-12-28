import { Group, type Matrix4 } from 'three/webgpu'
import type { VehicleId } from '../../../bike/params.ts'
import { Mesher } from '../../../core/mesh.ts'
import { LAYER, type Ctx } from '../../../core/types.ts'
import type { Goal } from '../../../game/store.ts'
import { parcel } from './goods.ts'

// Heights fitted to the rear saddle on the two GLBs and to the bicycle's
// carrier. Positive z is behind the rider in the machine frame.
const rack:Record<VehicleId,[number,number]>={
  bullet:[.877,.799], scooter:[.799,.723], cycle:[.756,.778],
}

export class Carrier {
  private seen: Goal|null=null
  private part=0
  private parcels=new Map<string,Group>()
  private frame=new Group()
  private load?: Group
  constructor(ctx:Ctx){
    this.frame.matrixAutoUpdate=false
    this.frame.name='Miyapur deliveries'
    this.frame.visible=false
    ctx.scene.add(this.frame)
  }
  private mount(ctx:Ctx,id:string,step:number) {
    const draw=parcel(id)
    if(!draw)return
    const key=id+'-'+step
    let g=this.parcels.get(key)
    if(g)return g
    const m=new Mesher()
    m.look({col:0x373b45,metal:.39,rough:.56})
    m.box(0,0,0,.389,.026,.287,'')
    for(const d of [-1,1]){
      m.box(d*.092,-.047,0,.023,.063,.232,'')
      m.bar([d*.102,-.079,-.153],[d*.185,.007,.089],.008,.009,5)
    }
    m.push().move(0,.026,0)
    draw(m,step)
    m.pop()
    g=new Group()
    g.name='parcel-'+key
    for(const p of ctx.mats.meshes(m.out(),g.name)){
      p.castShadow=true
      p.layers.enable(LAYER.SHADOW_NEAR)
      g.add(p)
    }
    this.parcels.set(key,g)
    this.frame.add(g)
    return g
  }
  pose(ctx:Ctx,goal:Goal|null,vehicle:VehicleId,frame:Matrix4){
    if(goal!==this.seen || (goal?.step ?? 0)!==this.part){
      this.seen=goal
      this.part=goal?.step??0
      if(this.load)this.load.visible=false
      this.load=goal?.kind==='job'?this.mount(ctx,goal.id,this.part):undefined
    }
    this.frame.visible=!!this.load
    if(!this.load)return
    const [y,z]=rack[vehicle]
    this.load.visible=true
    this.load.position.set(0,y,z)
    this.frame.matrix.copy(frame)
    this.frame.matrixWorldNeedsUpdate=true
  }
  hide(){this.frame.visible=false}
}
