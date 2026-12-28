// Walls and fences round the large grounds. Lines: walls.json, made by pipeline/gachibowli/campus.py. Cut into squares of 256 m, so that only what is near stands in detail.
import type { Look, Mesher } from '../../../../core/mesh'
import { PATTERN } from '../../../../core/mesh'
import type { Ctx } from '../../../../core/types'
import type { Landmark } from '../../../../landmarks'
import { along, landmark, type P } from '../kit'
import data from './walls.json' with { type: 'json' }
type Kind = 'brick' | 'slabs' | 'plaster' | 'rail' | 'painted'
interface Bit { a: P; b: P; kind: Kind }
const H: Record<Kind, number> = { brick: 2.2, slabs: 2.3, plaster: 2.2, rail: 2.1, painted: 1.9 }, WALL: Record<Kind, Look> = { brick: { col: 0x9b5c46, rough: 0.9, age: 0.5 }, slabs: { col: 0xb7b2a4, rough: 0.95, age: 0.7 }, plaster: { col: 0xcdbfa4, rough: 0.9, age: 0.65 }, rail: { col: 0xb9b2a3, rough: 0.9, age: 0.5 }, painted: { col: 0xd9b45a, rough: 0.85, age: 0.4 } }
const PAINT = [0x3f8f8a, 0xe0a63a, 0xc4553d, 0x5f8d3e, 0x3d6fa8] // guess: the wall of the bank school bears a long painting of a village; only its colours are kept
const SQ = 256, squares = new Map<string, Bit[]>()
for (const w of data as { id: string; kind: Kind; lines: number[][][] }[]) for (const l of w.lines) for (let i = 1; i < l.length; i++) { const [ax, az] = l[i - 1], [bx, bz] = l[i], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 12)); for (let k = 0; k < n; k++) { const at = (t: number): P => [ax + (bx - ax) * t, az + (bz - az) * t], a = at(k / n), b = at((k + 1) / n), key = Math.floor((a[0] + b[0]) / 2 / SQ) + ',' + Math.floor((a[1] + b[1]) / 2 / SQ), q = squares.get(key) ?? []; q.push({ a, b, kind: w.kind }); squares.set(key, q) } }
function piece(m: Mesher, ctx: Ctx, s: Bit, near: boolean) {
  const ga = ctx.ground.base(s.a[0], s.a[1]), gb = ctx.ground.base(s.b[0], s.b[1]), h = H[s.kind], y = Math.max(ga, gb), lo = Math.min(ga, gb) - 0.6, solid = s.kind === 'rail' ? 0.55 : h // steps down a slope, one per piece
  along(m, s.a, s.b, L => {
    m.look(WALL[s.kind]).quad([0, lo, 0.1], [L, lo, 0.1], [L, y + solid, 0.1], [0, y + solid, 0.1]).quad([L, lo, -0.1], [0, lo, -0.1], [0, y + solid, -0.1], [L, y + solid, -0.1]).quad([0, y + solid, 0.1], [L, y + solid, 0.1], [L, y + solid, -0.1], [0, y + solid, -0.1])
    m.quad([L, lo, 0.1], [L, lo, -0.1], [L, y + solid, -0.1], [L, y + solid, 0.1]).quad([0, lo, -0.1], [0, lo, 0.1], [0, y + solid, 0.1], [0, y + solid, -0.1]); if (s.kind === 'rail') { m.look({ tex: PATTERN.bars, pitch: 0.14, fill: 0.16, col: 0x3a3f42 }, 2).quad([0, y + solid, 0], [L, y + solid, 0], [L, y + h, 0], [0, y + h, 0]); m.look({ col: 0x3a3f42, rough: 0.5, metal: 0.5 }).box(L / 2, y + h - 0.05, 0, L, 0.06, 0.06, '') }
    if (!near) return
    m.look({ ...WALL[s.kind], col: s.kind === 'brick' ? 0xcfc6b4 : WALL[s.kind].col }); const n = Math.max(1, Math.round(L / 3)); for (let i = 0; i < n; i++) m.box(i * L / n, lo, 0, 0.32, y + h + 0.12 - lo, 0.32); if (s.kind !== 'rail') m.box(L / 2, y + h, 0, L, 0.08, 0.34, '')
    if (s.kind === 'slabs') { m.look({ col: 0x8d897d, rough: 1 }); for (let k = 1; k < 7; k++) for (const z of [0.105, -0.105]) m.box(L / 2, y + k * 0.31, z, L, 0.02, 0.012, 'b') }
    if (s.kind === 'painted') for (let i = 0; i < n; i++) { const t = L / n, c = Math.abs(Math.round(s.a[0] * 3 + i * 7)) % 5; m.look({ col: PAINT[c], rough: 0.85, age: 0.4 }).quad([i * t + 0.2, y + 0.3, 0.115], [(i + 1) * t - 0.2, y + 0.3, 0.115], [(i + 1) * t - 0.2, y + 0.75 + c * 0.15, 0.115], [i * t + 0.2, y + 0.9 + (c % 3) * 0.2, 0.115]) }
  })
}
const place = (key: string, bits: Bit[]): Landmark => {
  const x = bits.map(b => b.a[0]), z = bits.map(b => b.a[1]), at: [number, number] = [Math.round((Math.min(...x) + Math.max(...x)) / 2), Math.round((Math.min(...z) + Math.max(...z)) / 2)], r = Math.ceil(Math.max(...bits.flatMap(b => [Math.hypot(b.a[0] - at[0], b.a[1] - at[1]), Math.hypot(b.b[0] - at[0], b.b[1] - at[1])]))) + 1
  return landmark('corridor-walls-' + key.replace(',', '_'), 'Compound walls', at, r, 130, [(m, ctx, near) => { for (const b of bits) piece(m, ctx, b, near) }], (s, ctx) => { for (const b of bits) { const g = ctx.ground.base(b.a[0], b.a[1]); s.addWall(b.a[0], b.a[1], b.b[0], b.b[1], g - 1, g + H[b.kind]) } })
}
export const each = [...squares].map(([k, b]) => place(k, b))
export default each[0]
