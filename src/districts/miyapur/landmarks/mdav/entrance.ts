import { BUCKET, PATTERN, type Mesher } from '../../../../core/mesh.ts'
import { label } from '../../lettering.ts'
import { TEX } from '../../../../core/texindex.ts'
import { letters, textWidth } from '../../../../build/letters.ts'
import { COMPOUND, GATE, align, brass, bulb, edge, granite, iron, ivory, panel, pink, rail, ring, sill, trim, white, wine, type Point } from './campus.ts'

const stone = { tex: TEX.concrete, col: 0xc6b8a7, age: .5, bump: .8 }
const masonry = { tex: TEX.brick, col: 0xbeb4a3, bump: .95, rough: .88, age: .51 }
const dark = { ...iron, col: 0x243a3f }
const apricot = { ...pink, col: 0xffdb90 }
const blush = { ...pink, col: 0xffead1, age: .17 }
const title = 'MATRUSRI DAV PUBLIC SCHOOL'

// Only the wall facing the park is clearly seen in the source. This street
// gate is an interpretation based on the colony's road alignment and school
// colours. It is scenery. There is no mission inside the compound.
function portal(m: Mesher) {
  m.push().move(GATE[0],0,GATE[1]).turn(-88.89)
}
export function boundary(m: Mesher, far = false) {
  ring(COMPOUND, (a,b,i) => {
    const p: Point = i===1 ? [49.3,-23.13] : a
    // Reversed edge so +z faces out to the street.
    edge(m,b,p,w => {
      const n = Math.round(w/3.63), pitch = w/n
      m.look(i===0 ? masonry : i===1 ? blush : stone).box(0,-.38,0,w+.14,2.66,.23)
      m.look(granite).box(0,-.16,0,w+.16,.61,.27)
      m.look(i===0?stone:trim).box(0,2.24,0,w+.18,.135,.33)
      if (far) return
      m.look(i===0?sill:pink).box(0,2.355,0,w+.21,.071,.39)
      for (let j=0;j<=n;++j) {
        const x=-w/2+j*pitch
        m.look(i===0?stone:(i===1?trim:pink)).box(x,-.19,0,.25,2.65,.34)
        m.look(i===0?stone:sill).box(x,2.435,0,.29,.071,.4)
        if (j===n || !i) continue
        const cx=x+pitch/2
        m.look(i===1?pink:ivory)
        panel(m,cx,.59,.121,pitch-.52,1.47)
        m.look(i===1?ivory:stone)
        panel(m,cx,.663,.132,pitch-.656,1.326)
        if (j%5===3) {
          m.look(iron).box(x,2.5,0,.225,.079,.24)
          m.look(bulb).box(x,2.568,0,.18,.237,.19)
          m.look(iron).box(x,2.79,0,.268,.054,.26,'')
        }
      }
    })
  })
}

function gate(m: Mesher) {
  portal(m)
  // Drive apron. The two closed leaves have a view through the bars.
  m.look({ tex: TEX.paver_zigzag, col: 0xc0a38e, age: .31 })
  m.quad([-4,.055,-4.2],[-4,.202,1.45],[4,.202,1.45],[4,.055,-4.2])
  for (const s of [-1,1]) {
    const x=s*3.99
    m.look(granite).box(x,-.45,0,1.22,1.17,1.18)
    m.look(wine).box(x,.71,0,1.11,.16,1.04)
    m.look(blush).box(x,.85,0,1.01,3.49,.95)
    m.look(trim).box(x,.88,.47,.77,3.29,.07,'n')
    m.look(pink).box(x,3.77,0,1.19,.22,1.14,'')
    m.look(wine).box(x,3.97,0,1.325,.1,1.232,'')
    m.look(ivory).box(x,4.05,0,1.45,.21,1.31,'')
    m.look(wine).box(x,5.41,0,.76,.56,.7,'')
    m.look(brass).box(x,5.952,0,.79,.069,.73)
    m.look(bulb).box(x,6.012,0,.35,.31,.33)
    m.look(wine).box(x,6.314,0,.49,.08,.47,'')
    // Each leaf has a heavy foot plate and two levels of rails.
    const mid = s*1.728
    m.look(dark).box(mid,.185,0,3.425,.66,.098,'')
    m.look({ tex: PATTERN.bars, pitch: .124, fill: .283, col: 0x284348, metal: .51 },BUCKET.CUT)
    panel(m,mid,.855,0,3.384,1.596)
    m.push().turn(180)
    panel(m,-mid,.855,0,3.384,1.596)
    m.pop()
    for (const h of [.786,1.041,2.18,2.431]) m.look(dark).box(mid,h,0,3.438,.078,.126,'')
    for (const u of [-1,0,1]) m.look(dark).box(mid+u*1.669,.206,0,.099,2.32,.129)
    m.look(brass).box(mid,.782,.058,3.368,.047,.044)
    m.look(iron).box(mid,.288,.056,3.123,.41,.024)
    m.look(brass).box(mid,.327,.068,3.068,.335,.024)
    m.look(dark).box(mid,.344,.09,3.023,.298,.018)
    // Bevelled shoulders on the underside of the lintel.
    m.push().move(s*3.13,3.73,0).roll(-s*39)
    m.look(blush).box(0,-.235,0,1.58,.435,.76,'')
    m.look(trim).box(0,-.205,.37,1.45,.052,.12,'')
    m.pop()
  }
  m.look(wine).box(0,4.162,0,9.72,1.52,1.41,'')
  m.look({ ...ivory, glow:.165 }).box(0,4.241,.61,9.54,1.362,.25,'')
  m.look(brass).box(0,4.27,.729,9.51,.055,.067)
  m.look(blush).box(0,5.612,0,10.06,.155,1.69,'')
  m.look(trim).box(0,5.742,0,10.29,.132,1.77,'')
  m.look(sill).box(0,5.865,0,10.4,.065,1.81,'')
  m.look({ ...wine, col:0x561913, rough:.81, glow: .04 })
  letters(m,title,0,4.96,.761,9.1/textWidth(title,1,.477),.031,.161,.477)
  m.look({ ...iron, col:0x21313a, metal:.04, rough:.71, glow: .06 })
  label(m,'school_te',0,4.602,.769,5.71,.37)
  for (const s of [-1,1]) m.look(brass).box(s*3.795,4.59,.756,1.42,.047,.055)
  m.pop()
}

function closer(m: Mesher) {
  portal(m)
  for (const s of [-1,1]) {
    const x=s*3.99
    m.look(brass).box(x,.94,.501,.62,2.779,.028,'n')
    m.look(wine).box(x,.978,.523,.557,2.709,.026,'n')
    m.look(dark).box(x,2.9,.598,.327,.387,.228,'')
    m.look(bulb).box(x,2.847,.694,.233,.301,.181,'')
    m.look(iron).box(x,3.139,.687,.388,.093,.347,'')
    // An open book on each jamb, drawn from scratch.
    for (const dir of [-1,1]) {
      m.push().move(x,1.919,.564).roll(14*dir)
      m.look(apricot)
      panel(m,dir*.104,0,0,.202,.214)
      m.look(brass)
      panel(m,dir*.119,-.05,0,.23,.03)
      m.pop()
    }
    for (const rad of [-55,-28,0,28,55]) {
      m.push().move(x,2.184,.57).roll(rad)
      m.look(apricot)
      panel(m,0,.091,0,.024,.143)
      m.pop()
    }
    const mid=s*1.728
    m.look(brass)
    for (const y of [.943,2.315]) {
      for (let i=-4;i<=4;++i) {
        m.push().move(mid+i*.371,y,.055).roll(45)
        panel(m,0,-.055,0,.11,.11)
        m.pop()
      }
    }
    for (const t of [-1,0,1]) {
      const pos=mid+t*1.669
      m.look(brass).lathe(pos,2.489,0,[[.069,0],[.068,.069],[.035,.13],[.07,.197],[0,.326]],7)
    }
    for (const y of [.61,2.21]) m.look(rail).box(s*3.372,y,.083,.27,.132,.06)
    m.look(rail).bar([s*.15,1.2,.111],[s*.15,1.48,.111],.026,.026,6,true)
    for (const d of [.16,.53]) {
      m.look(iron).box(s*3.52,4.132,d,.33,.06,.21,'')
      m.look(bulb).box(s*3.52,4.105,d,.265,.052,.171,'')
    }
  }
  // Hand-painted sign on the park-facing leaf of the gateway.
  m.push().turn(180)
  m.look({ ...white,glow:.06 })
  letters(m,'MATRUSRI DAV PUBLIC SCHOOL',0,4.725,.719,.342,0,.161,.389)
  m.pop().pop()
}

// Small original classroom-inspired wall paintings on the street side.
// Their repetition is separated by real piers rather than a billboard.
function paintings(m: Mesher) {
  const sun = { col: 0xf1a237 }, leaf = { col: 0x208477 }, blue = { col: 0x327580 }
  const [,,q,r] = COMPOUND
  const start: Point = [49.3,-23.13]
  for (const [a,b] of [[start,q],[q,r]]) edge(m,b,a,w => {
    const n=Math.round(w/3.63), pitch=w/n
    for (let j=0;j<n;++j) {
      m.push().move((j+.5)*pitch-w/2,1.28,.152)
      const t=j%5
      if (t===0) {
        // Open book with a rising half-sun.
        for (const s of [-1,1]) {
          m.push().roll(s*13)
          m.look(blue)
          panel(m,s*.472,-.43,0,.91,.38)
          m.look(leaf)
          panel(m,s*.52,-.51,0,1,.054)
          m.pop()
        }
        for (let k=-4;k<=4;++k) {
          m.push().roll(k*18).look(sun)
          panel(m,0,.176,0,.053,.25-(k%2===0?0:.08))
          m.pop()
        }
      } else if (t===1) {
        m.look(wine)
        letters(m,'LEARN',0,-.107,0,.273,0,.178,.45)
        m.look(sun)
        panel(m,0,-.222,0,1.274,.036)
      } else if (t===2) {
        // A diamond kite trailing two little bows.
        m.look(sun).quad([.14,-.16,0],[.57,.27,0],[.14,.61,0],[-.29,.27,0])
        m.look(leaf).quad([.14,-.16,.008],[.565,.269,.008],[.14,.26,.008],[-.282,.269,.008])
        for (let b=0;b<3;++b) {
          m.push().move(.06-b*.235,-.25-b*.12,.02).roll(-20)
          m.look(blue)
          panel(m,0,0,0,.26,.034)
          panel(m,.07,-.084,0,.062,.17)
          m.pop()
        }
      } else if (t===3) {
        m.look(blue)
        letters(m,'EXPLORE',0,-.107,0,.272,0,.176,.45)
        m.look(sun)
        panel(m,0,-.222,0,1.814,.036)
      } else {
        m.look(leaf)
        panel(m,0,-.4,0,.043,.762)
        for (const s of [-1,1]) for (let k=0;k<2;++k) {
          m.push().move(0,k*.262-.22,0).roll(s*27)
          m.look(s===1?leaf:blue)
          panel(m,s*.185,0,.016,.361,.11)
          m.pop()
        }
        m.look(sun)
        panel(m,0,-.428,.023,1.64,.057)
      }
      m.pop()
    }
  })
}
export const ENTRANCE = [align(m=>boundary(m)),align(gate)]
export const ENTRANCE_DETAILS = [align(closer),align(paintings)]
