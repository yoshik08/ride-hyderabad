import type { Mesher } from '../../../../core/mesh.ts'
import { caps } from '../../ornaments.ts'
import { panel } from '../../geometry.ts'

// An imaginary hand-painted mural over the two blank tank-facing elevations.
// The perforations are a strip of film with a sunset held between frames.
export function mural(m:Mesher,width:number,words:boolean) {
  const block=(col:number,z:number,x:number,y:number,w:number,h:number)=>{
    m.look({col,rough:.83,age:.18,glow:.085})
    panel(m,x,y,z,w,h)
  }
  const violet=0x3b2a51,red=0xe46954,cream=0xffe6a8,turq=0x169292,blue=0x245779
  const L=width-1.7, left=-L/2, gold=0xfab35e
  m.push().turn(180)
  block(violet,.047,0,2.347,L,9.231)
  for(let i=0;i<Math.floor(L/.916)-1;i++){
    const x=left+.863+i*.916
    for(const y of [2.545,11.186])block(cream,.061,x,y,.436,.201)
  }
  const w=words ? 17.65 : L-1.63, mid=left+.79+w/2
  block(red,.071,mid,3.061,w,7.699)
  const sun=mid+(words?-2:2)
  m.look({col:cream,glow:.233}).bar([sun,7.496,.078],[sun,7.496,.097],2.707,2.707,28,true)
  for(let i=0;i<7;i++){
    const x=mid-w*.46+((i*11)%7)*w*.145
    block(gold,.109,x,7.4+i*.428,1.4,.104)
  }
  // Three depths of skyline, with windows lit against the evening sky.
  for(let i=0;i<w-.9;i++){
    const x=mid-w/2+i+.53, h=.53+(i*17%7)*.338
    block(blue,.117,x,5.279,.998,h)
    if(i%3===0)block(blue,.117,x+.16,5.241+h,.324,.293)
    if(i%2===0)block(cream,.125,x,5.008+h,.276,.157)
  }
  block(turq,.129,mid,3.061,w,2.34)
  for(let i=0;i<7;i++)
    block(i%3?gold:cream,.151,sun+Math.sin(i*3.45)*.665,3.202+i*.322,1.838+i*.313,.171)
  for(let i=0;i<5;i++){
    const x=mid+2.1+(i*2.315)%5, y=7.122+i*.643
    for(const s of [-1,1]){
      m.push().move(x,y,0).roll(s*27)
      block(violet,.16,.368*s,0,.827,.151)
      m.pop()
    }
  }
  if(words){
    const centre=left+w+(L-w)/2
    m.look({col:cream,glow:.345,rough:.749})
    caps(m,'CINE TOWN',centre,7.838,.129,L-w-2.814,3.674,.332,.197)
    block(red,.109,centre,5.571,L-w-3.63,.162)
    m.look({col:gold,glow:.228,rough:.7})
    caps(m,'PATEL CHERUVU',centre,4.332,.129,L-w-4.632,1.232,.682)
  }
  m.pop()
}
