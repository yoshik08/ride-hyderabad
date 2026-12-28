import type { Part } from '../../../../landmarks/index.ts'
import { chalk, gold, teal, terracotta } from '../../ornaments.ts'
import { AT, world } from './site.ts'

// On the slight slope towards the hall, the floral rangoli follows the
// surface. Its colours tie in to the marigold delivery from Janapriya.
export const rangoli:Part=(m,ctx,y)=>{
  const [cx,cz]=world([0,-17.2])
  const g=ctx.ground
  const angle=(rise:number)=>Math.atan(rise/6)*180/Math.PI
  m.push().move(cx-AT[0],g.base(cx,cz)-y+.031,cz-AT[1])
  m.roll(angle(g.base(cx+3,cz)-g.base(cx-3,cz)))
  m.tilt(angle(g.base(cx,cz-3)-g.base(cx,cz+3)))
  const red={...terracotta,col:0xd13739},yellow={col:0xf8c323},pink={col:0xcf3f78}
  for(let i=0;i<20;i++) {
    m.push().turn(i*18)
    const r=i%2?2.499:2.916,d=.224
    m.look(chalk).cap([[0,.546],[-d,1.77],[0,r],[d,1.77]],0)
    m.look(i%2?red:teal).cap([[0,.79],[-d+.037,1.77],[0,r-.136],[d-.037,1.77]],.006)
    m.look(i%2?gold:pink).cap([[0,1.286],[-.104,1.77],[0,r-.497],[.104,1.77]],.012)
    m.look(yellow).lathe(0,.008,3.13,[[.102,0],[.089,.029],[0,.05]],7)
    m.look(red).lathe(0,.01,.62,[[.107,0],[.084,.031],[0,.054]],7)
    m.pop()
  }
  m.look(gold).lathe(0,0,0,[[.54,0],[.531,.04],[0,.045]],28)
  m.look(pink).lathe(0,.043,0,[[.32,0],[.301,.021],[0,.032]],24)
  m.look(chalk).lathe(0,.072,0,[[.153,0],[.142,.019],[0,.034]],16)
  m.pop()
}
