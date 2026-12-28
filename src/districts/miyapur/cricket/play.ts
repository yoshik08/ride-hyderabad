import type { Ctx } from '../../../core/types.ts'
import { rider } from '../../../bike/api.ts'
import { audio } from '../../../audio/api.ts'
import { OLD } from '../../../game/save.ts'
import { h, svg, Txt } from '../../../ui/dom.ts'
import type { Layer } from '../../../ui/keys.ts'
import { nearPark } from '../views.ts'
import { BALLS, Over } from './over.ts'
import { Field } from './scene.ts'
import './play.css'

const storageKey=OLD.miyapur+'.cricket'
const button=(name:string,action:()=>void)=>h<HTMLButtonElement>('button',{type:'button','aria-label':name,onclick:action})
const stitch='<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.35"/><path d="M5 18c6-8 6-9 14-12M7 20c4-6 8-10 14-12"/></svg>'
const close='<svg viewBox="0 0 24 24"><path d="M6 6l12 12M6 18 18 6"/></svg>'
const result=['Miss','One run','Two runs','','Four!','','Six!']
const cue=(touch:boolean)=>touch?'Tap as the dot reaches the gold line.':'Press Space as the dot reaches the gold line.'

export class Cricket implements Layer {
  private ctx:Ctx
  private hold:(on:boolean,layer:Layer|null)=>void
  private field?:Field
  private over=new Over()
  private was=60
  private best=0
  private panel:HTMLDialogElement
  private entry=button('Play cricket',()=>this.open())
  private action=button('Play one over',()=>this.press())
  private leave=button('Return to the ride',()=>this.exit())
  private board=new Txt(h('strong'))
  private stat=new Txt(h('span'))
  private dots=Array.from({length:BALLS},()=>h('li'))
  private row=h('ol',{'aria-label':'Runs each ball'},...this.dots)
  private mark=h('i')
  private line=h('div.wicket-time',{'aria-hidden':'true'},h('span'),this.mark)
  private title=new Txt(h('strong'))
  private note=new Txt(h('p'))
  private hint=h('div.signal',{'aria-live':'polite'},this.title.el,this.note.el,this.line)
  private touch=matchMedia('(pointer:coarse)').matches
  private last=0
  private available=false

  constructor(ctx:Ctx,bar:HTMLElement,hold:(on:boolean,layer:Layer|null)=>void){
    this.ctx=ctx
    this.hold=hold
    this.entry.append(svg(stitch),h('span','Cricket'))
    this.entry.dataset.do='cricket'
    this.entry.dataset.tip='Bat for six balls'
    this.entry.hidden=true
    bar.prepend(this.entry)
    this.leave.append(svg(close))
    this.leave.dataset.over='exit'
    this.action.dataset.over='swing'
    // Trigger swings on the downstroke instead of waiting until release.
    this.panel=h<HTMLDialogElement>('dialog.park-game',{'aria-label':'Cricket in Matrusri Nagar'},
      h('header',h('div.score',h('div',this.board.el,this.stat.el),this.row),this.leave),
      h('footer',this.hint,this.action))
    this.panel.addEventListener('cancel',e=>{e.preventDefault();this.exit()})
    this.panel.onpointerdown=e=>{
      if(!e.isPrimary || e.button!==0 || this.over.waiting || (e.target as Element).closest('[data-over=exit]'))return
      e.preventDefault()
      this.press()
    }
    this.panel.onclick=e=>{
      if(this.over.waiting && e.target===this.panel)this.action.focus()
    }
    document.getElementById('ui')!.append(this.panel)
    if(!ctx.params.has('nosave'))try {
      const n=Number(localStorage.getItem(storageKey))
      if(Number.isInteger(n) && n>=0 && n<=BALLS*6)this.best=n
    } catch { /* playing with storage disabled is fine */ }
    this.available=!!rider.showPose
  }

  locate(){
    const p=this.ctx.player
    const visible=this.available && p.mode!=='crash' && p.mode!=='free' &&
      Math.abs(p.speed)<.92 && nearPark(p.x,p.z)
    if(this.entry.hidden===visible) this.entry.hidden=!visible
  }

  open(){
    if(!this.available || this.panel.open)return
    this.field ??= new Field(this.ctx)
    this.over=new Over()
    this.was=this.ctx.camera.fov
    this.last=performance.now()
    this.hold(true,this)
    this.field.draw(this.ctx,this.over)
    this.display()
    this.panel.showModal()
    this.action.focus({preventScroll:true})
  }

  private press(){
    const o=this.over
    if(o.waiting){
      o.start()
      audio.play('ui_count',.32,1.13)
      this.last=performance.now()
      this.display()
    }else if(o.swing()) {
      audio.play('whoosh',.34,1.4)
      this.display()
    }
  }

  private exit(){
    if(!this.panel.open)return
    this.panel.close()
    this.field!.group.visible=false
    this.ctx.camera.fov=this.was
    this.ctx.camera.updateProjectionMatrix()
    this.hold(false,null)
  }

  key(code:string,e:KeyboardEvent) {
    if(code==='Escape') this.exit()
    else if(code==='Space' || code==='Enter' || code==='KeyG'){
      if(e.target===this.leave && code!=='KeyG')return false
      if(!e.repeat)this.press()
    }else return false
    return true
  }

  pad(i:number){
    if(i===1 || i===9)this.exit()
    else if(i===0)this.press()
  }

  private record(){
    if(this.over.runs<=this.best)return
    this.best=this.over.runs
    if(!this.ctx.params.has('nosave'))try{
      localStorage.setItem(storageKey,String(this.best))
    }catch{ /* keep this visit's record */ }
  }

  private display(){
    const o=this.over, s=o.state
    this.panel.dataset.state=s
    this.panel.dataset.ball=String(o.index+1)
    this.board.set(o.runs+(o.runs===1?' run':' runs'))
    this.stat.set(s==='ready'?'Matrusri Park':s==='end'?'Over complete':'Ball '+(o.index+1)+' of '+BALLS)
    this.dots.forEach((d,i)=>{
      const value=o.scores[i]
      d.textContent=value===undefined?'':value===0?'·':String(value)
      d.className=value===undefined?(s!=='ready' && i===o.index?'current':''):value>=4?'big':'played'
    })
    this.row.setAttribute('aria-label',o.scores.length ? 'Runs per ball '+o.scores.join(', ') : 'Six balls')
    const prompt=s==='ready'?'Play 6 balls':s==='end'?'Play again':'Swing'
    this.action.textContent=prompt
    this.action.setAttribute('aria-label',prompt)
    const live=s==='delivery' && !o.hasSwung
    this.action.disabled=!o.waiting && (!live || o.time<0)
    this.line.hidden=!live
    this.hint.hidden=s==='follow'
    if (s==='ready') {
      this.title.set('Gully cricket')
      this.note.set(cue(this.touch))
    } else if(s==='end'){
      this.title.set(o.runs===36?'Six sixes!':o.runs+' from six balls')
      this.note.set('Personal best  ·  '+this.best)
    } else if(s==='result'){
      const n=o.shot!.value
      this.title.set(result[n])
      this.note.set(n===6?'Right out of the middle':!o.hasSwung?'Swing before the ball passes you':
        o.tapped<o.delivery.ideal?'A little early':'A little late')
    } else if(live){
      this.title.set(o.time<0?'Ready?':this.touch?'Tap anywhere':'Space to swing')
      this.note.set('')
    } else {
      this.title.set(o.time<o.delivery.ideal-.2?'Too early':'')
      this.note.set('')
    }
  }

  update(){
    if(!this.panel.open)return false
    const now=performance.now(), dt=Math.min(.1,(now-this.last)/1000)
    this.last=now
    const o=this.over, prev=o.state, t=o.time, d=o.delivery
    if(!document.hidden)o.tick(dt)
    if(prev==='delivery' && t<d.bounce && o.time>=d.bounce)audio.play('bump_soft_2',.36,1.8)
    if(prev==='delivery' && o.state==='follow')audio.play(o.shot?.value?'bump_hard':'bump_soft_1',.46,1.88)
    if(o.state==='end' && prev!=='end'){
      this.record()
      audio.play('ui_done',.65)
    } else if(o.state==='result' && prev!=='result' && o.shot!.value>=4)audio.play('ui_ok',.41)
    if(o.state!==prev || (t<0 && o.time>=0))this.display()
    if(!this.line.hidden){
      const x=Math.min(.994,Math.max(.008,.8+(o.time-d.ideal)*.617))
      this.mark.style.left=(100*x).toFixed(2)+'%'
    }
    this.field!.draw(this.ctx,o)
    return true
  }
}
