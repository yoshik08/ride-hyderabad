/** An off-centre window on the original camera frustum. Coordinates are
 * fractions of the full composition, so changing the drawing resolution
 * to make a print doesn't move the picture. */
type Point = { x:number; y:number }
const middle = { x:.5, y:.5 }
const bound = (v:number, hi:number) => Math.max(0, Math.min(hi, v))

export class Lens {
  scale = 1
  left = 0
  top = 0

  // Keep the point under the old finger position under the new one.
  focus(scale:number, from:Point = middle, to:Point = from) {
    const next = Math.max(1, Math.min(4, scale))
    const limit = 1 - 1/next
    this.left = bound(this.left + from.x/this.scale - to.x/next, limit)
    this.top = bound(this.top + from.y/this.scale - to.y/next, limit)
    this.scale = next
  }
}

/** One finger turns pages until a view is enlarged. Two fingers always
 * zoom, including when one finger is lifted before the other. */
export class ViewFinder {
  lens = new Lens()
  private points = new Map<number,Point>()
  private start?:Point
  private last?:{ time:number; point:Point }
  private changed:()=>void

  reset() {
    this.start = this.last = undefined
    this.points.clear()
    this.lens.focus(1)
    this.changed()
  }

  magnify(scale:number) {
    this.lens.focus(scale)
    this.changed()
  }

  constructor(root:HTMLDialogElement, turn:(n:number)=>void, changed:()=>void) {
    this.changed = changed
    const point = (e:MouseEvent) => ({x:e.clientX/innerWidth, y:e.clientY/innerHeight})
    const span = (a:Point,b:Point) => Math.hypot((a.x-b.x)*innerWidth,(a.y-b.y)*innerHeight)
    const mid = (a:Point,b:Point) => ({x:(a.x+b.x)/2, y:(a.y+b.y)/2})
    const blocked = (e:Event) => e.target instanceof Element && !!e.target.closest('button')
    const {points, lens} = this
    root.addEventListener('wheel', e=>{
      if (blocked(e) || e.metaKey) return
      e.preventDefault()
      const amount = e.deltaY * (e.deltaMode===0 ? 1 : 18)
      lens.focus(lens.scale*Math.exp(-amount*.003), point(e))
      changed()
    }, {passive:false})
    root.onpointerdown = e=>{
      if (e.button!==0 || blocked(e) || points.size>=2) return
      root.setPointerCapture(e.pointerId)
      this.start = !points.size ? point(e) : undefined
      if (!this.start) this.last = undefined
      points.set(e.pointerId,point(e))
    }
    root.onpointermove = e=>{
      const prev = points.get(e.pointerId)
      if (!prev) return
      const next = point(e)
      points.set(e.pointerId,next)
      if (points.size===2) {
        const [a,b] = points.values()
        const pivot = a===next ? b : a
        const stretch = Math.max(8,span(next,pivot))/Math.max(8,span(prev,pivot))
        lens.focus(lens.scale*stretch,mid(prev,pivot),mid(next,pivot))
      } else if (lens.scale>1) {
        lens.focus(lens.scale,prev,next)
      } else return
      changed()
    }
    root.onpointerup = e=>{
      if (!points.delete(e.pointerId) || !this.start) return
      const begin = this.start, end = point(e)
      this.start = undefined
      const dx = (end.x-begin.x)*innerWidth, dy = (end.y-begin.y)*innerHeight
      if (lens.scale===1 && Math.abs(dx)>Math.max(50,Math.abs(dy))) {
        turn(dx>0 ? -1 : 1)
        return
      }
      if (span(end,begin)>12) { this.last=undefined; return }
      if (this.last && e.timeStamp-this.last.time<360 && span(end,this.last.point)<36) {
        this.last = undefined
        lens.focus(lens.scale>1 ? 1 : 2.5,end,middle)
        changed()
      } else this.last = {time:e.timeStamp,point:end}
    }
    root.onlostpointercapture = root.onpointercancel = (e:PointerEvent)=>{
      if (points.delete(e.pointerId)) this.start = this.last = undefined
    }
  }
}
