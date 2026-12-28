// Original single-colour engravings. The very same paths go on the
// corner of the souvenir, in the book and on the completed print.
export interface Mark {
  name:string
  subject:string
  ink:string
  block:string
  line:string
}
export const paper='#fff7e5'
export const designs:Record<string,Mark>={
  mdav:{
    name:'MDAV School', subject:'Morning assembly', ink:'#b24632',
    // The rising sun above an open book, as on the school gate.
    block:'M-12 -4A12 12 0 0 1 12 -4ZM-25 -3L-5 1L-1 5V21L-6 17L-25 13ZM25 -3L5 1L1 5V21L6 17L25 13Z',
    line:'M-29 2V17L-6 21L-1 25H1L6 21L29 17V2M0 -21V-28M-8 -19L-12 -26M8 -19L12 -26M-15 -14L-21 -19M15 -14L21 -19M-18 -8L-25 -10M18 -8L25 -10',
  },
  'matrusri-park':{
    name:'Colony Park',subject:'Six balls of cricket',ink:'#306948',
    block:'M-24 13L1 -12L11 -2L-14 23Q-19 24 -24 13ZM5 -13L17 -25L24 -18L12 -6ZM6 16A9 9 0 1 0 24 16A9 9 0 1 0 6 16M10 8Q13 17 22 19L21 22Q11 20 8 11Z',
    line:'M-24 3L-11 -10M-27 -4L-17 -14M-25 -15L-18 -22',
  },
  community:{
    name:'Community Centre',subject:'A marigold rangoli',ink:'#be5a17',
    block:'M0 -29Q-11 -17 0 -8Q11 -17 0 -29M0 29Q-11 17 0 8Q11 17 0 29M-29 0Q-17 -11 -8 0Q-17 11 -29 0M29 0Q17 -11 8 0Q17 11 29 0M-5 0A5 5 0 1 0 5 0A5 5 0 1 0 -5 0',
    line:'M-21 -21Q-5 -19 -7 -7Q-19 -5 -21 -21ZM21 -21Q5 -19 7 -7Q19 -5 21 -21ZM21 21Q5 19 7 7Q19 5 21 21ZM-21 21Q-5 19 -7 7Q-19 5 -21 21Z',
  },
  'miyapur-metro':{
    name:'Miyapur Metro',subject:'The Red Line',ink:'#b9363a',
    block:'M-19 -11Q-19 -22 0 -22Q19 -22 19 -11L17 9Q17 14 12 14H-12Q-17 14 -17 9ZM-14 -12L-13 -2H-2V-12ZM14 -12L13 -2H2V-12ZM-14 6A3 3 0 1 0 -8 6A3 3 0 1 0 -14 6M14 6A3 3 0 1 0 8 6A3 3 0 1 0 14 6',
    line:'M-9 -26H9M0 -26V-21M-10 12L-16 23M10 12L16 23M-10 18H10M-15 24H15M-25 -14V0M25 -14V0',
  },
  'miyapur-x':{
    name:'Miyapur X Roads',subject:'The crossroads',ink:'#9d4c1e',
    block:'M-2 -28H2V27H-2ZM-27 -22H15L24 -15L15 -8H-27ZM-24 4L-16 -3H26V11H-16Z',
    line:'M-9 27H9M-21 14V21M21 14V21M-20 -5H-9',
  },
  'sai-ranga':{
    name:'Sai Ranga',subject:'Kite Season',ink:'#a33e68',
    block:'M-21 -15L-17 9Q-4 -2 0 -23ZM-16 14L10 8Q9 -7 4 -20Q-1 -1 -16 14ZM-24 11L-15 18L-24 22ZM-12 17L-4 16L-7 26Z',
    line:'M-20 -15Q-5 -11 10 8M0 -24Q17 -17 22 -2M13 -21Q23 -14 26 -7M0 20Q16 20 17 11T27 5',
  },
  'cine-town':{
    name:'Cine Town',subject:'Last show',ink:'#744c88',
    block:'M-25 0A23 23 0 1 0 21 0A23 23 0 1 0 -25 0M-7 -13A5 5 0 1 0 3 -13A5 5 0 1 0 -7 -13M-19 -4A5 5 0 1 0 -9 -4A5 5 0 1 0 -19 -4M-15 10A5 5 0 1 0 -5 10A5 5 0 1 0 -15 10M5 0A5 5 0 1 0 15 0A5 5 0 1 0 5 0M1 11A5 5 0 1 0 11 11A5 5 0 1 0 1 11M-4 0A2 2 0 1 0 0 0A2 2 0 1 0 -4 0',
    line:'M-2 22Q11 22 15 16T28 7',
  },
  patel:{
    name:'Patel Cheruvu',subject:'A kingfisher',ink:'#255b89',
    block:'M26 -14L14 -19Q6 -28 -3 -19L-7 -11Q-18 -8 -24 8L-29 14L-12 8Q6 18 13 -4L13 -11ZM5 -16A2.2 2.2 0 1 0 9.4 -16A2.2 2.2 0 1 0 5 -16M-20 6Q-15 -4 -2 -6L4 -4Z',
    line:'M-4 9V15M1 9V15M-24 16Q-13 19 6 15L22 9M-10 24Q-4 21 2 24T16 23',
  },
  'miyapur-cheruvu':{
    name:'Miyapur Cheruvu',subject:'The lotus pond',ink:'#176961',
    block:'M0 -27Q-15 -9 0 6Q15 -9 0 -27M-20 -18Q-9 -13 -4 7Q-19 1 -20 -18ZM20 -18Q9 -13 4 7Q19 1 20 -18ZM-28 -7Q-13 3 -4 12Q-23 14 -28 -7M28 -7Q13 3 4 12Q23 14 28 -7',
    line:'M-25 17Q-19 14 -13 17T0 17T13 17T25 17M-14 24Q-7 21 0 24T14 24',
  },
  calvary:{
    name:'Calvary Temple',subject:'The red arch',ink:'#9d3a35',
    block:'M-25 17V-7L0 -21L25 -7V17H15V4A15 15 0 0 0 -15 4V17ZM-27 19H-13V23H-24ZM27 19H13V23H24Z',
    line:'M-26 -12L0 -27L26 -12M0 18V-3M-6 3H6',
  },
}

// Stamp radius in destination pixels. The two rings are left unfilled so
// that print and album both let paper show through.
export function seal(g:CanvasRenderingContext2D, id:string, x:number, y:number, r:number, ink=designs[id].ink, angle=-.105) {
  const art=designs[id]
  g.save()
  g.translate(x,y)
  g.rotate(angle)
  g.scale(r/38,r/38)
  g.strokeStyle=ink
  g.fillStyle=ink
  g.lineWidth=2.6
  g.lineCap='round'
  g.lineJoin='round'
  for(const radius of [37.6,33.6]) {
    g.beginPath()
    g.arc(0,0,radius,0,Math.PI*2)
    g.stroke()
    g.lineWidth=1.1
  }
  g.lineWidth=2.48
  g.fill(new Path2D(art.block),'evenodd')
  g.stroke(new Path2D(art.line))
  g.restore()
}
