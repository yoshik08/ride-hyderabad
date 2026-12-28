import { frame, type Point } from '../../geometry.ts'
import layout from './sites.json' with { type: 'json' }

export const sites=layout.map(s=>({
  ...s,at:s.at as Point,...frame(s.at as Point,s.angle),patel:s.id==='patel'
}))
export type Site=typeof sites[number]

export const RAIL=-3.481
export const SIGN=-2.346
export const SEAT=-1.474
export const LIGHT=-2.953
export const SCOPE=-2.24
export const piers:Point[]=[[-2.58,-3.121],[2.58,-3.121],[-2.58,-.883],[2.58,-.883]]
export const dry=(s:Site)=>s.grade+s.rise
