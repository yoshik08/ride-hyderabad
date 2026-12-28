// DLF Cyber City Hyderabad. Outline: OpenStreetMap w413274269. Heights: Google Open Buildings 2.5D raster, 2023. Faces: Google Street View, DLF Road, October and November 2026; roofs: Google satellite view.
// The parts of the plan and their storeys are read from those pictures (+-3 m); what the trees hide (the two lowest floors) is a guess.
import type { Mesher } from '../../../../core/mesh'
import { letters, words } from '../../../../build/letters'
import { along, body, face, landmark, plan, rect, ring, solar, walls, type Draw, type P, type Skin } from '../kit'
const WHITE = { col: 0xdedfdb, rough: 0.75, age: 0.35 }, GLASS = [0x4f7886, 0.55] as const, DARK = [0x274455, 0.6] as const
/** white panels with square windows */ const PUNCH: Skin = { fh: 4, bay: 4.4, pier: 1.7, band: 1.7, deep: 0.35, wall: WHITE, glass: GLASS, lit: 0.75, seed: 11 }
/** bands of glass round the west end */ const BANDS: Skin = { fh: 4, bay: 3.2, pier: 0.12, band: 0.75, deep: 0.2, wall: WHITE, glass: GLASS, seed: 23 }
/** the wall of glass at the corners */ const GLAZED: Skin = { fh: 4, bay: 1.8, pier: 0.08, band: 0.3, deep: 0.1, wall: { col: 0x9fb0b4, rough: 0.4, metal: 0.4 }, glass: DARK, lit: 0.7, seed: 31 }
/** tall columns at the foot of the round front */ const COLUMNS: Skin = { fh: 9, bay: 5.2, pier: 1.1, band: 0.9, deep: 1.1, wall: WHITE, glass: GLASS, seed: 5 }
export const WEST: P[] = [[534, -629], [523, -636], [489, -634], [477, -628], [461, -621], [451, -600], [432, -590], [423, -580], [420, -565], [424, -556], [432, -548], [452, -539], [473, -533], [496, -528], [521, -527], [534, -520]]
const WUP: P[] = [[455, -600], [475, -612], [527, -618], [527, -545], [472, -545], [455, -566]], CORE: P[] = [[480, -592], [518, -592], [522, -552], [482, -550]]
export const SPINE = rect(534, -629, 560, -513), ATRIUM = rect(534, -647, 560, -629), NORTH: P[] = [[560, -627], [656, -629], [658, -590], [690, -585], [690, -545], [560, -545]], NUP = rect(572, -620, 646, -562)
export const LOW = rect(560, -545, 688, -533), ROUND = ring(695, -551, 15, 28), SOUTH: P[] = [[556, -533], [688, -533], [687, -472], [614, -472], [614, -499], [586, -506], [556, -513]], SA: P[] = [[562, -530], [612, -530], [612, -506], [586, -510], [562, -516]], SB = rect(620, -500, 686, -476)
const G = 34 // height of the ground at the north front, metres above the game's zero
const west: Draw = (m, _c, near) => {
  body(m, WEST, G + 9, G + 30, (a, b) => a[0] < 525 || b[0] < 525 ? BANDS : null, near); const p = plan(WEST); p.forEach((a, i) => { const b = p[(i + 1) % p.length]; if (a[0] < 533 || b[0] < 533) face(m, a, b, G - 1, G + 9, COLUMNS, near) }); m.look({ col: 0x9c7763, rough: 0.9 }).wall(p, G - 8, G - 1, true)
}
const westUp: Draw = (m, _c, near) => { body(m, WUP, G + 30, G + 46, (a, b) => Math.min(a[1], b[1]) < -600 ? PUNCH : BANDS, near); body(m, CORE, G + 46, G + 58, GLAZED, near); if (near) solar(m, 486, -586, 514, -558, G + 58) }
const spine: Draw = (m, _c, near) => { body(m, SPINE, G - 6, G + 28, GLAZED, near); m.look({ col: 0xd6d3ca, rough: 0.8 }).lathe(556, G + 28, -540, [[12, 0], [12, 3], [6, 6], [0, 6]], 20) }
/** The open steel and glass hall in the middle of the north front: ten level white blades on a white frame. */
const atrium: Draw = (m, _c, near) => {
  const p = plan(ATRIUM); m.glass(0x9db4b6, 0.35, 0.4, 3, { rooms: 3 }).wall(p, G - 6, G + 40, true, 0.5, 0.25); m.look(WHITE)
  for (let y = G + 3; y <= G + 41; y += 3.8) m.box(547, y, -638.6, 28.4, 0.55, 20.4, '') // blades stand out 1.2 m
  for (const x of [533.4, 542.4, 551.6, 560.6]) for (const z of [-648.4, -638]) m.box(x, G - 6, z, 0.6, 48, 0.6); if (near) for (let x = 536; x < 560; x += 3) m.bar([x, G - 2, -648.2], [x + 1.5, G + 40, -648.2], 0.09, 0.09, 5)
}
/** Upright white blades and the long beams across them, west of the hall. */
const frames: Draw = m => { m.look(WHITE); for (let i = 0; i < 5; i++) { const x = 484 + i * 9.4, h = 29 + i * 2.4; m.box(x, G + 12, -639.4, 0.9, h - 12, 3.4, ''); m.quad([x - 0.45, G + h, -641.1], [x + 0.45, G + h, -641.1], [x + 0.45, G + h + 2.6, -637.7], [x - 0.45, G + h + 2.6, -637.7]) } m.box(503, G + 27, -641.6, 52, 0.9, 1.4, ''); m.box(505, G + 20, -641.6, 44, 0.8, 1.2, '') }
const northBody: Draw = (m, _c, near) => { body(m, NORTH, G - 6, G + 30, (a, b) => a[0] > 640 && b[0] > 640 && Math.max(a[1], b[1]) < -584 ? GLAZED : PUNCH, near); face(m, [628, -629.6], [656.2, -630.2], G + 4, G + 29, GLAZED, near) }
const northUp: Draw = (m, _c, near) => {
  body(m, NUP, G + 30, G + 41, PUNCH, near); m.look(WHITE); m.box(652, G + 41, -613, 22, 0.9, 16, ''); for (const x of [644, 662]) for (const z of [-619.5, -606.5]) m.box(x, G + 30, z, 0.9, 11, 0.9)
  for (let i = 0; i < 3; i++) m.box(604 + i * 5, G + 30, -619.4, 1.6, 14.5 + (i % 2) * 1.5, 3, '') // the pair of shafts in the middle
  if (near) { solar(m, 574, -616, 600, -566, G + 41); solar(m, 616, -604, 642, -566, G + 41) }
}
const eastLow: Draw = (m, _c, near) => { body(m, LOW, G - 7, G + 23, BANDS, near); body(m, ROUND, G - 7, G + 23, BANDS, near, { roof: 0xe6dfd0, parapet: 0.8 }) }
const south: Draw = (m, _c, near) => { body(m, SOUTH, G - 7, G + 43, PUNCH, near); if (near) solar(m, 566, -528, 608, -512, G + 55.2) }
const southUp: Draw = (m, _c, near) => { body(m, SA, G + 43, G + 55, GLAZED, near); body(m, SB, G + 43, G + 55, PUNCH, near); m.look({ col: 0x8d968f, rough: 0.8 }); for (let i = 0; i < 4; i++) m.box(632 + i * 14, G + 55, -488, 9, 3.4, 9) }
/** The stone wall with the name at the bend of DLF Road (Street View, November 2026). */
const SIGN: [P, P] = [[419, -622], [404, -603]]
const sign: Draw = (m: Mesher, ctx) => {
  const g = Math.min(...SIGN.map(q => ctx.ground.base(q[0], q[1])), 60)
  along(m, SIGN[0], SIGN[1], L => { m.look({ col: 0x9a7f6a, rough: 0.95, age: 0.5 }).box(L / 2, g - 1, -0.5, L, 5, 1); m.look({ col: 0x1e2226, rough: 0.5, glow: 0.35 }); letters(m, 'DLF', L / 2 - 2.6, g + 1.9, 0, 1.5, 0.12, 0.24); m.tri(m.v(L / 2 + 2, g + 1.9, 0.1, 0, 0, 1, 0, 0), m.v(L / 2 + 5, g + 1.9, 0.1, 0, 0, 1, 1, 0), m.v(L / 2 + 3.5, g + 3.5, 0.1, 0, 0, 1, 0, 1)); words(m, 'CYBERCITY HYDERABAD', L / 2, g + 0.85, 0, 0.55, { mid: true, d: 0.06 }) })
}
export default landmark('dlf', 'DLF Cyber City', [560, -565], 165, 430, [west, westUp, spine, atrium, frames, northBody, northUp, eastLow, south, southUp, sign], (s, ctx, y) => {
  for (const p of [WEST, ATRIUM, SPINE, NORTH, LOW, ROUND, SOUTH]) walls(s, p, y - 12, G + 30); walls(s, SIGN, y - 12, y + 6, false)
})
