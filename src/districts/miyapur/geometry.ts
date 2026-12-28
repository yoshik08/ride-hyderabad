import type { Mesher } from '../../core/mesh.ts'
import type { Part } from '../../landmarks/index.ts'

export type Point = [number, number]

/** Move dressings, light sources and solids together to the same map frame. */
export function frame(at:Point,angle:number) {
  const a=angle*Math.PI/180, c=Math.cos(a), s=Math.sin(a)
  const world=([x,z]:Point):Point=>[at[0]+c*x-s*z,at[1]+s*x+c*z]
  const align=(f:(m:Mesher)=>void):Part=>m=>{
    m.push().turn(angle)
    f(m)
    m.pop()
  }
  return { world,align }
}

// An upright single-sided surface looking towards local +z. Recess fills,
// panes and painted details use this to avoid hidden faces.
export function panel(m: Mesher, x: number, y: number, z: number, w: number, h: number) {
  const l = x - w / 2, r = x + w / 2
  m.quad([l,y,z],[r,y,z],[r,y+h,z],[l,y+h,z])
}

export function ring(points: Point[], visit: (p: Point, q: Point, i: number) => void) {
  points.forEach((p, i) => visit(p, points[(i + 1) % points.length], i))
}

/** Put a piece along an edge. Local x follows the edge, +z is to its right. */
export function edge(m: Mesher, p: Point, q: Point, draw: (width: number) => void) {
  m.push().move((p[0]+q[0])/2, 0, (p[1]+q[1])/2).turn(Math.atan2(q[1]-p[1], q[0]-p[0]) * 180/Math.PI)
  draw(Math.hypot(q[0]-p[0], q[1]-p[1]))
  m.pop()
}
