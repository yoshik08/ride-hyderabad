// The dark glass office tower on the north side of the main road, newer than every open map. Place and size worked out from one Street View panorama (November 2026): foot of the near corner 44 m from the camera
// at 54 degrees, far corner 76 m at 84 degrees, eleven storeys (+-4 m). Its name could not be read, so it bears none.
import { along, body, face, landmark, plan, walls, type Draw, type P, type Skin } from '../kit'
export const FOOT: P[] = [[500, -191], [536, -175], [543, -191], [507, -207]]
const GREY = { col: 0x3f4449, rough: 0.55, metal: 0.3, age: 0.2 }, SKIN: Skin = { fh: 3.9, bay: 1.7, pier: 0.07, band: 0.28, deep: 0.12, wall: GREY, glass: [0x3a7383, 0.6], lit: 0.8, seed: 29 }, OPEN: Skin = { fh: 5, bay: 6, pier: 0.9, band: 0.8, deep: 1.5, wall: { ...GREY, col: 0x2d3033 }, glass: [0x20282c, 0.4], seed: 3 }
const tower: Draw = (m, ctx, near) => {
  const g = Math.min(...FOOT.map(q => ctx.ground.base(q[0], q[1]))), p = plan(FOOT); body(m, FOOT, g + 7, g + 47, SKIN, near); p.forEach((a, i) => face(m, a, p[(i + 1) % 4], g - 0.5, g + 7, OPEN, near)); m.look(GREY).wall(p, g - 4, g - 0.4, true)
  // proud grey frames round blocks of glass, two to five storeys each, and one field of upright fins
  p.forEach((a, i) => along(m, a, p[(i + 1) % 4], L => { m.look(GREY); const n = Math.max(2, Math.round(L / 9)), w = L / n; for (let k = 0; k <= n; k++) m.box(Math.min(L - 0.45, Math.max(0.45, k * w)), g + 7, 0.3, 0.9, 41, 0.7); for (let k = 0; k < n; k++) { let y = g + 7, s = (i * 3 + k * 2) % 4; while (y < g + 47) { m.box(k * w + w / 2, y, 0.25, w, 0.75, 0.6, ''); y += [15.6, 7.8, 11.7, 19.5][s++ % 4] } if (near && k === (i + 2) % n) for (let x = k * w + 0.9; x < (k + 1) * w - 0.5; x += 0.8) m.box(x, g + 19, 0.2, 0.16, 27, 0.45) } }))
  m.look({ col: 0x55595c, rough: 0.8 }).box(520, g + 47, -191, 12, 4, 8)
}
export default landmark('office-tower', 'Offices on Gachibowli Road', [521, -191], 27, 380, [tower], (s, _c, y) => walls(s, FOOT, y - 4, y + 45))
