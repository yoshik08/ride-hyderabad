import { BUCKET, PATTERN, type Mesher } from '../../../../core/mesh.ts'
import { TEX } from '../../../../core/texindex.ts'
import { letters } from '../../../../build/letters.ts'
import { BASE, LEVEL, OUTLINE, PARAPET, ROOF, ROOMS, align, brass, bulb, edge, glass, granite, iron, ivory, panel,
  pink, rail, ring, shade, sill, trim, white, wine } from './campus.ts'

/** Full silhouette including the cut-out on the east road. */
export function block(m: Mesher) {
  m.look(pink).prism(OUTLINE, -.45, PARAPET)
  for (let i = 1; i <= 3; ++i) m.look(trim).wall(OUTLINE, BASE + LEVEL * i - .32, BASE + LEVEL * i, true)
  for (const [x,z,h] of [[-24,20,6.34],[28,20,3.66]]) m.look(ivory).box(x,ROOF,z,7.6,h,4.8)
  m.look(iron).box(40.5,ROOF,-17.4,1.85,2.1,1.85)
  // Dark rails and the wings remain legible from the other end of the park.
  for (const [x,z,w,h] of [[-24.76,14.47,19.96,180],[-.2,14.71,13.0,180],[24.65,15.2,19.8,180],[-34.73,-2.56,34.1,-90],[34.5,-4.66,39.9,90]]) {
    m.push().move(x,0,z).turn(h)
    for (let j=0;j<3;++j) { m.look(shade); panel(m,0,BASE+LEVEL*j+.12,.09,w,2.65) }
    m.look(pink)
    const n = Math.max(1, Math.round(w / 6.6))
    for (let i=0;i<=n;++i) panel(m,-w/2+i*w/n,.03,.12,.45,ROOF-.05)
    m.pop()
  }
}

function plaster(m: Mesher) {
  m.look(ivory).prism(ROOMS, -.62, ROOF, false)
  m.look(granite).prism(OUTLINE, -.51, BASE)
  m.look({ tex: TEX.concrete, col: 0xcebeb0, age: .46 }).cap(OUTLINE, ROOF + .01)
  // The whole parapet is hollow, with a projecting drip edge on both sides.
  ring(OUTLINE, (p,q) => edge(m,p,q,w => {
    m.look(ivory).box(0,ROOF,-.025,w+.11,PARAPET-ROOF,.19)
    m.look(sill).box(0,PARAPET-.07,-.02,w+.15,.07,.26)
  }))
  for (const [x,z,w] of [[-10.75,10.15,8.03],[10.52,10.45,8.39]]) {
    m.look(pink).box(x,.22,z,w,PARAPET-.31,.13).box(x,PARAPET-.14,z-.04,w+.08,.26,.32)
    m.look(sill).box(x,PARAPET+.1,z-.05,w+.2,.11,.38)
    m.look(granite).box(x,0,z,w,.35,.19)
  }
}

// These counts and the two stair heads follow the public courtyard picture.
// Width, window treatment, trim relief and small fixtures are estimates.
type Run = [x: number, z: number, w: number, angle: number, bays: number]
const runs: Run[] = [
  [-24.77,14.51,20,180,3],[-.21,14.77,13.06,180,2],[24.63,15.25,19.82,180,3],
  [-34.77,-.8,34.6,-90,5],[34.54,-.89,36.48,90,6],
]
function gallery(m: Mesher, [x,z,w,h,n]: Run) {
  m.push().move(x,0,z).turn(h)
  const span = w / n
  // Recessed doors, their fanlights, two casements and a notice board per bay.
  for (let j=0;j<3;++j) {
    const y = BASE+LEVEL*j
    // Even in direct sunlight the covered corridors have dark reveals.
    // Bake the occlusion into the plaster so it survives low quality mode.
    m.look({ ...ivory, col: 0xb29485 })
    panel(m,0,y,-2.053,w,LEVEL-.24)
    m.look({ ...shade, col: 0x85665f })
    panel(m,0,y,-2.045,w,.55)
    panel(m,0,y+2.56,-2.045,w,LEVEL-2.79)
    m.look({ ...shade, col: 0x614541 })
    panel(m,0,y+LEVEL-.45,-2.039,w,.2)
    m.look(granite).box(0,y-.04,-.99,w,.078,2.23,'newb')
    m.look(pink).box(0,y+LEVEL-.27,-.99,w,.27,2.31,'ew')
    m.look({ ...trim,col:0x71342d }).box(0,y+LEVEL-.53,-.1,w,.28,.27,'newt')
    m.look(trim).box(0,y+LEVEL-.34,-.055,w,.26,.36,'new')
    m.look(sill).box(0,y+LEVEL-.09,.135,w+.05,.1,.09,'new')
    for (let i=0;i<n;++i) {
      const cx = (i+.5)*span-w/2, door = cx-span*.32
      m.look(shade)
      panel(m,door,y,-2.012,1.17,2.56)
      m.look({ ...glass, col: i%3 === 1 ? 0x45525c : 0x283a48 })
      panel(m,door,y+.05,-2.006,1.03,2.11)
      panel(m,door,y+2.28,-2.006,1.03,.19)
      const side = cx+span*.145
      m.look(wine)
      panel(m,side,y+.76,-2.02,2.53,1.77)
      m.look({ ...sill, col:0xbe9980 })
      panel(m,side,y+.81,-1.99,2.42,1.67)
      const lit = j===0 && (i+n)%4===1 || j===1 && i===1 && n%2===0
      for (const t of [-1,1]) {
        m.look({ ...glass, col: lit ? 0xb39f82 : (j*2+i)%5 ? 0x263c48 : 0x506063, glow:lit ? .46 : 0 })
        panel(m,side+t*.59,y+.89,-1.976,1.06,1.5)
      }
      m.look({ ...sill, col:0xbe9980 })
      panel(m,side,y+1.94,-1.94,2.42,.063)
      m.look({ col: [0x90b9ce,0xbd554f,0x517a9a,0x629572][(j*3+i)%4] })
      panel(m,door,y+2.65,-2,.76,.21)
      m.look(i%3===j ? { ...white, glow:.67 } : white).box(cx,y+2.64,-1.95,1.32,.068,.12,'')
    }
    // A continuous low parapet and fine steel balusters. One alpha-cut strip
    // replaces hundreds of tiny bars on each floor.
    if (j) {
      m.look(ivory).box(0,y,-.035,w,.74,.19,'newb')
      m.look(pink).box(0,y+.68,-.04,w,.09,.25)
      m.look({ tex: PATTERN.bars, col: 0x6c7779, pitch: .15, fill: .17 },BUCKET.CUT)
      panel(m,0,y+.76,.006,w,.37)
      m.look(rail).box(0,y+1.13,-.01,w,.069,.07,'ew')
    }
  }
  for (let i=0;i<=n;++i) {
    const col = i*span-w/2
    m.look(trim).box(col,BASE,-.056,.244,3*LEVEL,.34,'bt')
    m.look(shade).box(col,BASE,-2.011,.24,3*LEVEL,.16,'nbt')
    m.look(granite).box(col,0,-.056,.34,.59,.39)
    for (const y of [BASE+LEVEL,BASE+LEVEL*2]) m.look(sill).box(col,y-.12,.013,.37,.14,.29)
  }
  m.pop()
}

// Quiet variations in the shaded bays. Small paper notices, colour-coded
// signs and the occasional display, all drawn without legible personal data.
function classroom(m: Mesher, [x,z,w,h,n]:Run) {
  m.push().move(x,0,z).turn(h)
  const span=w/n
  for (let j=0;j<3;++j) for (let i=0;i<n;++i) {
    const y=BASE+j*LEVEL, cx=(i+.5)*span-w/2
    const door=cx-span*.32, side=cx+span*.145
    m.look({ col:0x29272d, tex:PATTERN.mesh,pitch:.182,fill:.082 },BUCKET.CUT)
    panel(m,side,y+.86,-1.917,2.33,1.56)
    m.look({ ...ivory,col:0xd2ac94 }).box(side,y+.79,-1.9,2.57,.088,.29,'nb')
    m.look(wine)
    for (const s of [-1,1]) panel(m,door+.501*s,y,-1.983,.055,2.38)
    m.look(brass).box(door+.31,y+.99,-1.962,.152,.036,.053,'n')
    if ((i+j)%3!==2) {
      m.look({col:0xf9e7b7})
      panel(m,door-.068,y+1.29,-1.973,.271,.39)
      m.look({col:0xad725d})
      for (let l=0;l<3;++l) panel(m,door-.08,y+1.49+.048*l,-1.951,.196-l*.032,.02)
    }
    // Pin boards alternate between the columns, below the ground-floor windows.
    if (j!==0 || (i+n)%3===1) continue
    const board=[0x457071,0x3a7189,0xa25542,0x526487][(i+n)%4]
    m.look({col:0x936645}).box(side,y+.1,-1.88,2.75,.64,.08,'nb')
    m.look({col:board})
    panel(m,side,y+.155,-1.832,2.63,.533)
    for(let k=0;k<7;++k) {
      const xf=side+(k-3)*.34,yf=y+.217+Math.sin(k*4+i)*.026
      m.look({col:[0xffd792,0xebe0c2,0xbde1d7,0xffbfad][(i+k)%4]})
      panel(m,xf,yf,-1.814,.252,.37)
      m.look({col:board})
      panel(m,xf,yf+.23,-1.803,.154,.062)
    }
  }
  m.pop()
}

// Street elevations are unrecorded in the source photograph. Model period
// plaster, shade slabs and grille windows to match the court-facing gallery.
const street: Run[] = [
  [-.03,23.77,90.25,0,15],[-45.19,1.9,43.7,90,7],[44.95,-8.74,26.91,-90,5],[45.14,16.34,14.85,-90,3],
  [37.22,6.82,4.19,-90,1],[42.8,-22.2,4.29,180,1],[-43.24,-19.95,3.87,180,1],
]
function windows(m: Mesher, [x,z,w,h,n]: Run, fine: boolean) {
  m.push().move(x,0,z).turn(h)
  const span=w/n
  if (!fine) {
    m.look(granite).box(0,-.12,0,w,.91,.13,'nb')
    for (let i=0;i<=n;++i) {
      const cx=-w/2+i*span
      m.look(pink).box(cx,0,.042,.31,ROOF+.04,.17,'nb')
      if (!(i%3)) m.look(trim).box(cx,0,.128,.155,ROOF+.45,.07,'nb')
    }
  }
  for (let j=0;j<3;++j) {
    const y=BASE+LEVEL*j
    if (!fine) {
      m.look(trim).box(0,y+LEVEL-.31,.026,w,.22,.22,'n')
      m.look(sill).box(0,y+LEVEL-.096,.035,w,.08,.264,'n')
    }
    for (let i=0;i<n;++i) {
      const cx = (i+.5)*span-w/2, width = Math.min(span-.74,3.06)
      if (!fine) {
        // Use physical projections for the reveal and chajjas, single faces
        // for the panes and frames that never show their back.
        m.look(wine)
        panel(m,cx,y+.81,.09,width+.22,1.84)
        m.look(sill)
        panel(m,cx,y+.88,.095,width+.08,1.69)
        const lit = j===0 && (i+2)%4===0
        m.look({ ...glass, col: lit ? 0xb09c80 : [0x405569,0x61747b,0x3e5057,0x42505c,0x36434d][(j*3+i)%5], glow:lit ? .39 : 0 })
        panel(m,cx,y+.94,.102,width-.07,1.56)
        m.look(sill)
        for (const s of [-1,1]) panel(m,cx+s*width/6,y+.94,.113,.078,1.56)
        panel(m,cx,y+2.1,.119,width,.057)
        m.look(pink).box(cx,y+2.61,.31,width+.53,.11,.68,'n')
        m.look(wine).box(cx,y+2.63,.639,width+.55,.08,.065,'n')
        m.look(ivory).box(cx,y+.8,.113,width+.3,.1,.27,'n')
      } else {
        m.look({ col: 0x41444c, tex: PATTERN.mesh, pitch: .173, fill: .082 }, BUCKET.CUT)
        panel(m,cx,y+.91,.155,width,1.62)
        for (const s of [-1,1]) {
          m.look(pink).box(cx+s*(width/2+.078),y+.88,.085,.075,1.73,.19,'nbt')
          m.look(trim).bar([cx+s*width*.475,y+2.29,.14],[cx+s*width*.475,y+2.62,.51],.037,.061,4)
        }
      }
    }
  }
  m.pop()
}

function steps(m: Mesher, x: number, z: number, flip: number, fine: boolean) {
  m.push().move(x,0,z).turn(180)
  if (!fine) {
    if (flip===1) {
      m.look(pink).box(1.698,ROOF-.26,1.084,2.67,.293,2.73,'')
      m.look(trim).box(2.88,0,2.307,.228,ROOF-.03,.228)
    }
    for (const s of [-1,1]) m.look(trim).box(2.99*s,0,-.16,.31,PARAPET-.08,.35)
    m.look(shade).box(0,0,-2.94,.2,ROOF+.01,.23)
    for (const y of [BASE,BASE+LEVEL,BASE+LEVEL*2,ROOF]) {
      m.look(ivory).box(-2.41*flip,y-.18,-1.44,1.61,.18,3.2,'')
      m.look(wine).box(-2.41*flip,y-.16,.15,1.63,.1,.05,'n')
      if (y<ROOF) m.look(pink).box(2.34*flip,y+LEVEL/2-.18,-1.44,1.64,.18,3.2,'')
    }
  }
  for (let f=0;f<6;++f) {
    const y=BASE+f*LEVEL/2, dir=f%2===0?flip:-flip, dz=f%2===0?-2.17:-.701
    const x0=-dir*1.62, x1=dir*1.62
    if (!fine) {
      m.look(trim).push().move(0,y+LEVEL/4-.18,dz).roll(dir*Math.atan2(LEVEL/2,3.24)*180/Math.PI)
      m.box(0,-.082,0,Math.hypot(3.24,LEVEL/2)+.15,.24,1.45,'').pop()
      m.look(iron).bar([x0,y+.89,dz+.71],[x1,y+.89+LEVEL/2,dz+.71],.041,.041,5)
      m.look(iron).bar([x1,y+.89+LEVEL/2,dz+.71],[dir*3,y+.89+LEVEL/2,dz+.71],.04,.04,5)
    } else {
      for (let j=0;j<10;++j) {
        const cx=x0+dir*.324*(j+.5), dy=y+LEVEL/20*(j+1)
        m.look({ ...pink, col: 0xcc9482 }).box(cx,dy-.217,dz,.329,.219,1.44,'b')
        if (!(j%2)) m.look(iron).box(cx,dy-.047,dz+.71,.037,.87,.037,'bt')
      }
    }
  }
  m.pop()
}

function roof(m: Mesher) {
  for (const [x,z,h] of [[-24,20,5.5],[28,20,2.82]]) {
    m.push().move(x,ROOF,z).turn(180)
    // Open terrace landings. The shaded rear wall is set back behind
    // the outer columns, with stairs disappearing behind a return wall.
    m.look(pink).box(0,0,-2.39,7.41,h+.7,.19)
    m.look({ ...ivory,col:0x8b6861 }).box(0,.03,-2.18,7.31,h+.57,.24,'ntb')
    for (const s of [-1,1]) {
      m.look(pink).box(s*3.62,0,-.31,.22,h+.7,4.24)
      m.look(trim).box(s*3.62,0,1.93,.22,h+.78,.29)
    }
    const floors = h>3 ? 2 : 1
    for (let i=0;i<floors;++i) {
      const base=i*3.07
      m.look(shade).box(0,base,1.92,.21,3.14,.24,'bt')
      m.look(ivory).box(0,base,2.11,7.44,.54,.14)
      m.look(sill).box(0,base+.55,2.11,7.51,.07,.21)
      m.look(iron).box(0,base+1.02,2.09,7.4,.05,.05,'ew')
      m.look({ tex:PATTERN.bars,col:0x6e5755,pitch:.22,fill:.15 },BUCKET.CUT)
      panel(m,0,base+.61,2.071,7.21,.4)
      m.look({ ...glass,col:0x282127 })
      panel(m,-1.76,base,-2.04,1.57,2.23)
      m.look({ ...pink,col:0xad8478 }).box(.81,base,-.73,.31,3.11,3.38,'bt')
      // Short section of the flight through the upper opening.
      m.look(trim).bar([1,base+2.29,-1.81],[3.41,base+.53,-1.81],.132,.132,4)
    }
    if (h>3) m.look(pink).box(0,3.01,0,7.72,.22,5.02,'')
    m.look(ivory).box(0,h+.63,0,7.88,.21,5.38,'')
    m.look(trim).box(0,h+.63,2.64,7.9,.088,.16)
    m.pop()
  }
  for (const [x,z] of [[41.25,-17.6],[41.25,-15.47],[-40.22,16.8],[-41.07,20.55]]) {
    m.look(granite).box(x,ROOF,z,1.82,.42,1.82)
    m.look({ ...iron, col: 0x272732 }).lathe(x,ROOF+.413,z,[[.77,0],[.89,.18],[.89,1.73],[.73,1.92],[.44,1.96],[.44,2.04],[0,2.04]],12)
    for (const y of [.42,.68,1.52]) m.look(iron).lathe(x,ROOF+.413+y,z,[[.915,0],[.915,.079]],12)
  }
}

function nameplate(m: Mesher) {
  m.push().move(10.52,0,10.347).turn(180)
  m.look(wine)
  letters(m,'MATRUSRI DAV PUBLIC SCHOOL',0,ROOF-.47,.022,.326,.022,.155,.416)
  m.look(iron)
  letters(m,'MATRUSRI NAGAR   MIYAPUR',0,ROOF-.962,.026,.19,0,.166,.39)
  m.look(brass)
  panel(m,0,ROOF-1.18,.027,3.18,.044)
  // The three small pennants in the reference, above the assembly plinth.
  for (const k of [-1,0,1]) {
    const dx=k*.39
    const x=dx*1.7
    m.look(wine).box(dx,3.31,.048,.136,.268,.093,'n')
    m.look(brass).bar([dx,3.42,.06],[x,5.54,.33],.023,.021,6)
    m.lathe(x,5.52,.33,[[.025,0],[.053,.057],[.049,.096],[0,.139]],7)
    // A gathered hem. Each strip twists further out towards the bottom.
    m.look({ tex:TEX.fabric,col:[0x247149,0xfff9e9,0xf1893c][k+1] })
    for (let j=0;j<8;++j) {
      const hem=(i:number,f:number):[number,number,number]=>{
        const u=i/8-.5, fold=Math.sin(17*u+.56*k+f*1.53)
        return [x+u*(.136+.259*f)+.051*f,5.52-f*(1.54+.068*u+.026*fold),.364+.126*f+.051*fold]
      }
      for (let t=0;t<3;++t) m.quad(hem(j,(t+1)/3),hem(j+1,(t+1)/3),hem(j+1,t/3),hem(j,t/3))
    }
  }
  m.look(granite).box(0,.03,.41,5.38,.17,.91).box(0,.2,.25,4.26,.12,.59)
  m.pop()
  for (const [x,z] of [[10.5,10.25],[-10.76,10.05]]) {
    m.look(wine).box(x,ROOF+.49,z-.23,.87,.11,.28)
    m.look(bulb).box(x,ROOF+.45,z-.26,.63,.057,.14,'')
  }
}
export const SCHOOL = [
  align(plaster), ...runs.map(r=>align(m=>gallery(m,r))), ...street.map(r=>align(m=>windows(m,r,false))),
  align(m=>steps(m,-38,-19.59,-1,false)), align(m=>steps(m,37.57,-22.2,1,false)), align(roof),
]
export const SCHOOL_DETAILS = [
  align(nameplate), ...runs.map(r=>align(m=>classroom(m,r))), align(m=>steps(m,-38,-19.59,-1,true)), align(m=>steps(m,37.57,-22.2,1,true)),
  ...street.map(r=>align(m=>windows(m,r,true))),
]
