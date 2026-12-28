import type { Ctx } from '../../core/types.ts'
import { rider } from '../../bike/api.ts'
import { running } from '../../core/engine.ts'
import type { Layer } from '../../ui/keys.ts'
import { clock, h, svg } from '../../ui/dom.ts'
import { game } from '../../game/store.ts'
import { collection, type Stamps } from './stamps.ts'
import { book } from './stamp-book.ts'
import { albums, atView, compose, earnedViews, type Album } from './views.ts'
import { ViewFinder } from './lens.ts'
import { printView } from './postcard-print.ts'
import './postcards.css'

const line=(d:string)=>svg('<svg viewBox="0 0 24 24">'+d+'</svg>')
const camera='<path d="M3 6.5h4L9.4 4h5.2L17 6.5h4A1.5 1.5 0 0122.5 8v10A1.5 1.5 0 0121 19.5H3A1.5 1.5 0 011.5 18V8A1.5 1.5 0 013 6.5Z"/><circle cx="12" cy="13" r="4"/><path d="M18.5 9h.5"/>'
const sequence=(i:number)=>String(i+1).padStart(2,'0')
const button=(name:string,d:string,action:()=>void)=>h<HTMLButtonElement>('button',{
  type:'button','aria-label':name,onclick:action,
},line(d))

/** A companion to free photo mode. Only appears close to a view. Works
 * with the same pause layer as the map so a job never loses time. */
export class Postcards implements Layer {
  play?:()=>void
  private cricket=h<HTMLButtonElement>('button.play-over',{type:'button',hidden:true,onclick:()=>{
    this.stop()
    this.play?.()
  }},'Play cricket')
  private ctx:Ctx
  private stamps:Stamps
  private marked=false
  private hold:(on:boolean,layer:Layer|null)=>void
  private caption=h('strong')
  private meta=h('span')
  private number=h('span')
  private status=h('p',{'role':'status'})
  private label=h('span')
  private finder:ViewFinder
  private scale=h('span','1×')
  private loupe=button('Zoom in','<circle cx="10" cy="10" r="6.55"/><path d="M15.1 15.1L21 21"/>',()=>{
    const z=this.finder.lens.scale
    this.finder.magnify(z<1.9?2:z<3.9?4:1)
  })
  private file=button('Save postcard','<path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/>',()=>void this.save())
  private trigger=h<HTMLButtonElement>('button.views',{
    type:'button','data-do':'views','aria-haspopup':'dialog',hidden:true,onclick:()=>this.open(),
  },line(camera),this.label)
  private dialog:HTMLDialogElement
  private album?:Album
  private near?:Album
  private index=0
  private was=60

  constructor(ctx:Ctx,bar:HTMLElement,hold:(on:boolean,layer:Layer|null)=>void) {
    this.ctx=ctx
    this.stamps=collection(!ctx.params.has('nosave'))
    this.hold=hold
    bar.prepend(this.trigger)
    this.loupe.append(this.scale)
    this.loupe.className='magnify'
    this.loupe.title='Zoom in or pinch. Drag to reframe.'
    this.file.append(h('span','Save postcard'))
    this.file.className='save-print'
    this.file.dataset.do='postcard'
    const close=button('Return to the ride','<path d="M6 6l12 12M6 18 18 6"/>',()=>this.stop())
    const prev=button('Previous view','<path d="M15 5l-7 7 7 7"/>',()=>this.move(-1))
    const next=button('Next view','<path d="M9 5l7 7-7 7"/>',()=>this.move(1))
    const heading=h('div',{'aria-live':'polite','aria-atomic':'true'},this.meta,this.caption)
    this.dialog=h<HTMLDialogElement>('dialog.postcards',{'aria-label':'Miyapur postcards'},
      h('header',heading,this.loupe,close),
      this.status,
      h('footer',h('div',prev,this.number,next),this.cricket,this.file))
    this.dialog.addEventListener('cancel',e=>{e.preventDefault();this.stop()})
    this.finder=new ViewFinder(this.dialog,n=>this.move(n),this.focus)
    document.getElementById('ui')!.append(this.dialog)
  }

  page(locate:(id:string)=>void) {
    return book(this.stamps,locate)
  }

  locate() {
    const p=this.ctx.player
    const near=Math.abs(p.speed)<1 && p.mode!=='crash' ? atView(p.x,p.z) : undefined
    if (this.near===near) return
    this.near=near
    this.trigger.hidden=!near
    if (!near) return
    const name=near.label+' views'
    this.label.textContent=name
    this.trigger.setAttribute('aria-label',name)
    this.trigger.dataset.tip='See postcards'
  }

  private open() {
    if (!this.near || this.album) return
    this.album=earnedViews(this.near,game.finished,game.secrets)
    this.marked=this.stamps.add(this.album.id)
    this.was=this.ctx.camera.fov
    this.index=this.album!==this.near && game.card?.id==='science-fair' ? 2 : 0
    if(this.album.id==='matrusri-park' && game.card?.id==='kite' && this.album!==this.near)
      this.index=this.album.views.length-1
    this.hold(true,this)
    this.detail()
    window.addEventListener('resize',this.detail)
    this.move(0)
    this.dialog.showModal()
  }

  // For a stopped view we can afford more pixels at a lower frame rate.
  // Limit memory on phones, and respect the browser's rescue setting.
  private detail=()=>{
    const q=this.ctx.quality, ride=q.p.pixelRatio*q.scale
    const cap=Math.sqrt((q.device?1300000:2400000)/(innerWidth*innerHeight))
    this.ctx.still=q.lean ? ride : Math.max(ride,Math.min(1.85,cap))
    running.engine?.resize(this.ctx.still)
    this.focus()
  }

  private focus=()=>{
    const {scale,left,top}=this.finder.lens, c=this.ctx.camera
    if(scale===1) {
      if(c.view?.enabled) c.clearViewOffset()
    } else {
      // Render with the narrower lens at native resolution. Enlarging
      // the canvas with CSS would also blur the lettering on the print.
      const w=innerWidth, h=innerHeight
      c.setViewOffset(w,h,left*w,top*h,w/scale,h/scale)
    }
    const label=String(Math.round(scale*10)/10)+'×'
    if(this.scale.textContent!==label) {
      this.scale.textContent=label
      this.loupe.setAttribute('aria-label',scale>=3.9?'Reset zoom':'Zoom in')
      this.dialog.classList.toggle('enlarged',scale>1)
    }
  }

  private move(by:number) {
    if (!this.album) return
    const v=this.album.views
    this.index=(this.index+by+v.length)%v.length
    this.meta.textContent='Miyapur  ·  '+clock(this.ctx.env.hour)
    if (this.marked && by===0) {
      this.meta.textContent+='  ·  '+(this.stamps.total===albums.length?'Stamp book complete':'Stamp '+this.stamps.total+'/'+albums.length)
    }
    this.caption.textContent=v[this.index].title
    this.cricket.hidden=!(v[this.index].cricket && rider.showPose)
    this.number.textContent=sequence(this.index)+' / '+sequence(v.length-1)
    this.status.textContent=''
    this.finder.reset()
    this.pose()
  }

  private pose() {
    const view=this.album!.views[this.index], c=this.ctx.camera
    const [x,z,heading,alt,pitch,fov]=compose(view,c.aspect)
    const y=(view.floor ?? this.ctx.ground.base(x,z))+alt
    const a=pitch*Math.PI/180, b=heading*Math.PI/180
    c.position.set(x,y,z)
    c.up.set(0,1,0)
    c.lookAt(x+Math.sin(b)*Math.cos(a),y+Math.sin(a),z-Math.cos(b)*Math.cos(a))
    if(Math.abs(c.fov-fov)>.01){c.fov=fov;c.updateProjectionMatrix()}
    c.updateMatrixWorld()
    this.ctx.env.u.eye.value.copy(c.position)
  }

  update() {
    if(!this.album) return false
    this.pose()
    return true
  }

  private async save() {
    const album=this.album, i=this.index
    if(!album || this.file.disabled) return
    this.file.disabled=true
    this.status.textContent='Preparing your postcard…'
    try {
      const picture=await printView(this.ctx,album.id,album.views[i].title,this.number.textContent!)
      const url=URL.createObjectURL(picture)
      const a=h<HTMLAnchorElement>('a',{href:url,download:'miyapur-'+album.id+'-'+sequence(i)+'.png'})
      a.click()
      setTimeout(()=>URL.revokeObjectURL(url),20000)
      if(this.album===album && i===this.index) this.status.textContent='Postcard ready'
    } catch (err) {
      console.warn('[postcards]',err)
      if(this.album===album && i===this.index) this.status.textContent='Couldn’t save. You can take a screenshot.'
    } finally {
      this.file.disabled=false
    }
  }

  private stop() {
    if(!this.album) return
    this.finder.reset()
    this.album=undefined
    this.dialog.close()
    window.removeEventListener('resize',this.detail)
    this.ctx.still=undefined
    const q=this.ctx.quality
    running.engine?.resize(q.p.pixelRatio*q.scale)
    const c=this.ctx.camera
    c.fov=this.was
    c.updateProjectionMatrix()
    this.hold(false,null)
  }

  key(code:string,e:KeyboardEvent) {
    if(code==='Escape') this.stop()
    else if(code==='ArrowLeft' || code==='KeyA') this.move(-1)
    else if(code==='ArrowRight' || code==='KeyD') this.move(1)
    else if(code==='Digit0' || code==='Numpad0') this.finder.reset()
    else if(code==='Equal' || code==='NumpadAdd') this.finder.magnify(this.finder.lens.scale*1.5)
    else if(code==='Minus' || code==='NumpadSubtract') this.finder.magnify(this.finder.lens.scale/1.5)
    else if(code==='Enter' && !(e.target instanceof HTMLButtonElement)) void this.save()
    else return false
    return true
  }

  pad(i:number) {
    if(i===1 || i===9) this.stop()
    else if(i===4 || i===14) this.move(-1)
    else if(i===5 || i===15) this.move(1)
    else if(i===0) void this.save()
  }
}
