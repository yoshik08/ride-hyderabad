// A stone with the name where one stops at each of the large grounds. guess: the grounds bear their names at the gates, but these stones, their place and their shape are ours, so that a rider knows where they are.
import { words, wordsWidth } from '../../../../build/letters'
import { landmark, type P } from '../kit'
/** x, z, the way it faces (degrees), colour of the stone, lines */
const STONES: [id: string, x: number, z: number, face: number, stone: number, ink: number, ...lines: string[]][] = [
  ['iiit', 18.8, -387.2, 30, 0x8f8a80, 0xf4f1e8, 'IIIT', 'Hyderabad'], ['stadium', -536.5, -413.8, 89, 0xb9785e, 0xfaf4e6, 'GMC Balayogi', 'Stadium'], ['gopichand', -166.5, 431.4, 293, 0x3a5f86, 0xffffff, 'Pullela Gopichand', 'Badminton Academy'],
  ['shanti', 254, 503.2, 17, 0xe9e4d8, 0x9a3324, 'Shanti Sarovar'], ['infosys', 9, 771.7, 119, 0x2b2f33, 0x9cc7e6, 'Infosys'], ['isb', -984.2, 827.9, 10, 0xc9b492, 0x23344f, 'Indian School', 'of Business'],
  ['microsoft', -623.9, 951.9, 5, 0xd2c4a8, 0x3a3d40, 'Microsoft'], ['synergy', 210.5, -788, 203, 0x4b5560, 0xffffff, 'TCS', 'Synergy Park'], ['svk', 1042, 742, 305, 0xa8452f, 0xfff3d8, 'Sundarayya', 'Vignana Kendram'], ['gpra', 698.5, 461.8, 224, 0xcdbb95, 0x3b3a36, 'GPRA Quarters'],
]
export const each = STONES.map(([id, x, z, face, stone, ink, ...lines]) => {
  const h = 0.52, w = Math.max(...lines.map(l => wordsWidth(l, h))) + 1, tall = lines.length * 0.86 + 0.7, a = face * Math.PI / 180, end = (s: number): P => [x + Math.cos(a) * s * w / 2, z + Math.sin(a) * s * w / 2]
  return landmark('corridor-stone-' + id, lines.join(' '), [x, z], Math.ceil(w), 200, [(m, ctx, near) => {
    m.push().move(x, ctx.ground.base(x, z), z).turn(face + 180); m.look({ col: 0x77726a, rough: 0.95, age: 0.6 }).box(0, -1, 0, w + 0.7, 1.35, 0.95); m.look({ col: stone, rough: 0.6, age: 0.3 }).box(0, 0.35, 0, w, tall, 0.4, '')
    if (near) { m.look({ col: ink, rough: 0.5, glow: 0.45 }); lines.forEach((l, i) => words(m, l, 0, 0.35 + tall - 0.42 - h - i * 0.86, 0.2, h, { mid: true, d: 0.04 })) } m.pop()
  }], (s, ctx) => { const g = ctx.ground.base(x, z), p = end(-1), q = end(1); s.addWall(p[0], p[1], q[0], q[1], g - 1, g + tall) })
})
export default each[0]
