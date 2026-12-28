import type { Landmark } from '../../../../landmarks/index.ts'
import { CENTRE, COMPOUND, OUTLINE, align, ring, world } from './campus.ts'
import { SCHOOL, SCHOOL_DETAILS, block } from './school.ts'
import { ENTRANCE, ENTRANCE_DETAILS, boundary } from './entrance.ts'
import { BUSES, BUS_DETAILS, parkedMasses } from './bus.ts'
import { courtyard, COURT_DETAILS } from './court.ts'

import { display, exhibition, exhibits, updateProject } from './exhibition.ts'

const near = [exhibition, ...SCHOOL, ...ENTRANCE, align(courtyard), ...BUSES]
const close = [exhibits, ...SCHOOL_DETAILS, ...ENTRANCE_DETAILS, ...COURT_DETAILS, ...BUS_DETAILS]
const mdav: Landmark = {
  id: 'mdav', name: 'Matrusri DAV Public School', at: CENTRE, r: 65,
  far: align(m => {
    block(m)
    boundary(m,true)
    parkedMasses(m)
  }),
  near: near[0], parts: near.slice(1),
  close: close[0], closeParts: close.slice(1),
  extra:display, update:updateProject,
  solids(s,_,y) {
    ring(COMPOUND, (p,q) => s.addWall(...world(p), ...world(q), y-1, y+2.42))
    ring(OUTLINE, (p,q) => s.addWall(...world(p), ...world(q), y-1, y+11))
  },
}
export default mdav
