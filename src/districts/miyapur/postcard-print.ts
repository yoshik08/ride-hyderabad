import { running } from '../../core/engine.ts'
import type { Ctx } from '../../core/types.ts'
import { clock } from '../../ui/dom.ts'

import { designs, paper, seal } from './postmarks.ts'

const ink='#1c3d44', coral='#bc4233'

function postmark(g:CanvasRenderingContext2D,id:string,x:number,y:number,r:number) {
  seal(g,id,x,y,r)
  g.save()
  g.translate(x,y)
  g.rotate(-.13)
  g.scale(r,r)
  g.strokeStyle=designs[id].ink
  g.lineWidth=.044
  g.beginPath()
  for(const dy of [.026,.309,.592]){
    g.moveTo(-.986,dy)
    g.bezierCurveTo(-1.76,dy+.3,-1.94,dy-.32,-2.78,dy)
  }
  g.stroke()
  g.restore()
}

/** Copy the fresh frame synchronously, then release the larger GPU targets
 * before the PNG is encoded. Never retain a picture in a save or request. */
export function printView(ctx:Ctx,id:string,title:string,position:string) {
  const e=running.engine
  if (!e) throw new Error('Renderer unavailable')
  const print=document.createElement('canvas'), g=print.getContext('2d',{alpha:false})
  if (!g) throw new Error('2D canvas unavailable')
  const q=ctx.quality
  const longSide=Math.max(innerWidth,innerHeight)
  const ratio=Math.min(3,(q.lean ? 1170 : q.device ? 1620 : 2304)/longSide)
  try {
    e.resize(ratio)
    e.render(ctx)
    const w=e.canvas.width, h=e.canvas.height
    const unit=Math.min(w,h)/1000
    const rim=Math.round(unit*25), label=Math.round(unit*(w<h?164:126))
    print.width=w+rim*2
    print.height=h+rim+label
    g.fillStyle=paper
    g.fillRect(0,0,print.width,print.height)
    g.drawImage(e.canvas,rim,rim,w,h)
    g.translate(rim,h+rim)
    g.scale(unit,unit)
    const right=w/unit, mid=label/(2*unit)
    g.fillStyle=ink
    g.font='bold '+(w<h?63:57)+'px Anek, system-ui, sans-serif'
    g.fillText(title,7,mid+1,right-221)
    g.fillStyle=coral
    g.font='600 '+(w<h?32:28)+'px Anek, system-ui, sans-serif'
    g.fillText('Miyapur    /    Hyderabad    /    '+clock(ctx.env.hour)+'    /    '+position,9,mid+42,right-214)
    postmark(g,id,right-65,mid,w<h?64:51)
  } finally {
    e.resize(ctx.still ?? q.p.pixelRatio*q.scale)
  }
  return new Promise<Blob>((resolve,reject) => print.toBlob(blob=>{
    print.width=print.height=1
    if(blob) resolve(blob)
    else reject(new Error('PNG export failed'))
  },'image/png'))
}
