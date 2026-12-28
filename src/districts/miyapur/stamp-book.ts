import type { Stamps } from './stamps.ts'
import { h } from '../../ui/dom.ts'
import { designs, seal, paper } from './postmarks.ts'
import { albums } from './views.ts'
import './stamp-book.css'

const count=albums.length
const titles=albums.map(a=>a.id)

export function book(stamps:Stamps, locate:(id:string)=>void) {
  const all=stamps.total===count
  const sheet=h('div.stamp-sheet')
  const intro=h('p',all?'You found all ten views. Take the whole collection home.':
    'Pick a stop to see it on the map. Stop there and open Views to collect its stamp.')
  const headline=h('div', h('h2','Miyapur stamp book'), h('b',stamps.total+' / '+count))
  const header=h('div.stamp-title',headline,intro)
  if(all)header.append(h('button.main',{type:'button',onclick:printBook},'Save the collection'))
  for (let i=0;i<count;i++) {
    const id=titles[i], design=designs[id], earned=stamps.found(id)
    const badge=h<HTMLCanvasElement>('canvas',{width:208,height:208,'aria-hidden':'true'})
    const g=badge.getContext('2d')
    if(g)seal(g,id,104,104,96,earned ? design.ink : '#a09c8c',((i*13%7)-3)*.048)
    const b=h<HTMLButtonElement>('button',{
      type:'button', 'data-stamp':id, 'data-earned':String(earned),
      'aria-label':design.name+(earned?', collected':', missing')+'. Find on map',
      onclick:()=>locate(id),
    },badge,h('span',h('strong',design.name),h('small',design.subject)))
    if(earned) {
      b.style.setProperty('--ink',design.ink)
      b.append(h('i',{'aria-hidden':'true'},'✓'))
    }
    sheet.append(b)
  }
  return [header,sheet]
}

// Render on demand. The book stores ten IDs, never image data.
function printBook() {
  const c=h<HTMLCanvasElement>('canvas',{width:1540,height:1970})
  const g=c.getContext('2d',{alpha:false})
  if(!g) return
  g.fillStyle=paper
  g.fillRect(0,0,c.width,c.height)
  g.lineWidth=4
  const blue='#1c3d44', red='#b24632'
  g.strokeStyle=blue
  g.strokeRect(39,39,1462,1892)
  g.strokeRect(51,51,1438,1868)
  g.fillStyle=blue
  g.font='700 131px Anek, system-ui, sans-serif'
  g.fillText('Miyapur',106,214)
  g.font='600 52px "Anek Te", system-ui, sans-serif'
  g.fillText('మియాపూర్',109,289)
  g.fillStyle=red
  g.textAlign='right'
  g.font='700 39px Anek, system-ui, sans-serif'
  g.fillText('RIDE HYDERABAD',1429,136)
  g.fillText('10 / 10',1429,195)
  g.textAlign='left'
  g.strokeStyle='#b8a88b'
  g.lineWidth=2
  for(let i=0;i<count;i++) {
    const id=titles[i], design=designs[id]
    const col=i%2, row=Math.floor(i/2), x=106+col*674, y=339+row*281
    g.beginPath();g.moveTo(x,y);g.lineTo(x+648,y);g.stroke()
    seal(g,id,x+125,y+139,113,design.ink,((i*13%7)-3)*.048)
    g.font='700 40px Anek, system-ui, sans-serif'
    g.fillStyle=blue
    g.fillText(design.name,x+272,y+140,373)
    g.fillStyle=design.ink
    g.font='600 31px Anek, system-ui, sans-serif'
    g.fillText(design.subject,x+272,y+189,371)
    g.font='600 26px Anek, system-ui, sans-serif'
    g.fillText(String(i+1).padStart(2,'0'),x+272,y+77)
  }
  g.strokeStyle=blue
  g.strokeRect(107,1753,1323,2)
  g.fillStyle=blue
  g.font='600 39px Anek, system-ui, sans-serif'
  g.fillText('Hyderabad    /    Telangana',106,1850)
  g.fillStyle=red
  g.textAlign='right'
  g.fillText('17.495° N    78.362° E',1430,1850)
  c.toBlob(blob=>{
    c.width=c.height=1
    if(!blob)return
    const url=URL.createObjectURL(blob)
    h<HTMLAnchorElement>('a',{href:url,download:'miyapur-stamp-book.png'}).click()
    setTimeout(()=>URL.revokeObjectURL(url),20000)
  })
}
