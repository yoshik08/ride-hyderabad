// Text for this district only. pipeline/miyapur/signs.py turns the fonts
// into contours once. No browser font fallback or texture at a distance.
import type { Mesher } from '../../core/mesh.ts'
import { word } from '../../landmarks/metro-stations/boards.ts'
import glyphs from './signs.json' with { type: 'json' }

type Script = keyof typeof glyphs
/** Raised or painted lettering centred on (x,y), facing +z. */
export function label(m:Mesher, text:Script, x:number, y:number, z:number, width:number, height:number, depth=0, sides=false) {
  const w=glyphs[text], em=Math.min(width/w.w,height/w.h)
  word(m,w,x-em*w.w*.5,y+em*(w.b-w.h*.5),z,em*1000,depth,sides?'sides':'front')
}
