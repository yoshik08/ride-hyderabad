import { frame, type Point } from '../../geometry.ts'
import site from './site.json' with {type:'json'}

// MRWA block w883665247 within w554820535. Heights and courtyard features
// are an interpretation. The shrine is centred at OSM node 5367387455.
export const AT=site.origin as Point
export const {align,world}=frame(AT,site.angle)
export const {gate,shrine}=site
export const hall:Point[]=[[-15.07,-6.511],[15.07,-6.511],[15.07,6.511],[-15.07,6.511]]
export const walls: [Point,Point][]=[
  [[-17.97,6.418],[-17.97,-37.7]],
  [[-17.97,-37.7],[gate[0]-3.62,-37.7]],
  [[gate[0]+3.62,-37.7],[32.56,-37.7]],
  [[32.56,-37.7],[32.56,6.48]],
  [[-17.97,6.418],[-15.07,6.418]],[[15.07,6.418],[22.62,6.418]],
  [[25.23,6.418],[32.56,6.418]],
]
export const posts:Point[]=[[-6.1,-32.1],[6.12,-32.1],[-6.1,-10.36],[6.12,-10.36]]
export const bunting: [Point,Point][]=[
  [posts[0],posts[2]],[posts[1],posts[3]],[posts[2],posts[3]],
]
