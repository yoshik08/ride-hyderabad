// The flyover that is being built over DLF Road and the main road: as it stood in Google Street View in November 2026. It is on no open map yet and its name is not known to us.
// Piers and girders stand in the median, where the pictures have them (+-10 m); how far they are apart and all sizes are a guess from the pictures. The staging is narrower than the real one, so that the lanes stay open.
import type { Ctx } from '../../../../core/types'
import { PATTERN, type Mesher } from '../../../../core/mesh'
import { along, landmark, type Draw, type P } from '../kit'
/** middle of the median, compass direction of the road, width of the median */
export const MAIN: [number, number, number, number][] = [[484, -125.5, 126, 4.4], [507.2, -110, 119, 3.7], [551.8, -88.4, 114, 2.2], [594.8, -69.2, 114, 2.6]]
export const BEND: [number, number, number, number][] = [[376.1, -594.9, 39, 3], [399.6, -620.5, 45, 5.4], [425.5, -646.6, 50, 5], [451.7, -668.9, 72, 5.1]]
const CONCRETE = { col: 0xa39c8e, rough: 0.95, age: 0.55 }, STEEL = { col: 0x4b4138, rough: 0.8, metal: 0.4, age: 0.7 }, BLUE = { col: 0x2261a8, rough: 0.5, metal: 0.3, age: 0.5 }
const H = 7.6 // underside of the cap beam above the road
const at = (m: Mesher, ctx: Ctx, q: readonly [number, number, number, number], f: () => void) => { m.push().move(q[0], ctx.ground.base(q[0], q[1]), q[1]).turn(q[2]); f(); m.pop() } // -z runs along the road
/** T-shaped pier: a square column with rounded edges, a cap beam that grows thinner outwards, bars that wait for the next pour. */
function pier(m: Mesher, wide: number, near: boolean) {
  m.look(CONCRETE).box(0, -2, 0, 1.6, H + 2.4, 1.8); m.box(0, 0, 0, 1.9, 0.5, 2.1); const a = wide / 2
  for (const z of [-1, 1]) { const q = [[-a, H + 1.1, z], [-0.9, H, z], [0.9, H, z], [a, H + 1.1, z], [a, H + 1.9, z], [-a, H + 1.9, z]] as const; if (z > 0) m.quad(q[0], q[1], q[2], q[3]).quad(q[0], q[3], q[4], q[5]); else m.quad(q[3], q[2], q[1], q[0]).quad(q[3], q[0], q[5], q[4]) }
  m.quad([-a, H + 1.9, 1], [a, H + 1.9, 1], [a, H + 1.9, -1], [-a, H + 1.9, -1]).quad([-a, H + 1.1, -1], [-0.9, H, -1], [-0.9, H, 1], [-a, H + 1.1, 1]).quad([0.9, H, -1], [a, H + 1.1, -1], [a, H + 1.1, 1], [0.9, H, 1])
  m.quad([-a, H + 1.1, -1], [-a, H + 1.1, 1], [-a, H + 1.9, 1], [-a, H + 1.9, -1]).quad([a, H + 1.1, 1], [a, H + 1.1, -1], [a, H + 1.9, -1], [a, H + 1.9, 1])
  if (near) { m.look(STEEL); for (const x of [-a + 0.6, a - 0.6]) for (let i = 0; i < 4; i++) m.bar([x + (i % 2) * 0.25, H + 1.9, -0.6 + i * 0.4], [x + (i % 2) * 0.25, H + 3, -0.6 + i * 0.4], 0.025, 0.025, 4) }
}
/** Blue sheet fence round the foot; the sheets stand 0.15 m inside the kerbs. */
const fence = (m: Mesher, w: number, long: number, near: boolean) => { const x = w / 2 - 0.12, z = long / 2; m.look(BLUE); for (const [a, b] of [[[-x, -z], [x, -z]], [[x, -z], [x, z]], [[x, z], [-x, z]], [[-x, z], [-x, -z]]] as [P, P][]) along(m, a, b, L => { m.quad([0, 0, 0], [L, 0, 0], [L, 2.1, 0], [0, 2.1, 0]).quad([L, 0, -0.03], [0, 0, -0.03], [0, 2.1, -0.03], [L, 2.1, -0.03]); if (near) for (let u = 0.3; u < L; u += 0.6) m.box(u, 0, 0.02, 0.08, 2.1, 0.05) }) }
/** Girders and the first slab between two piers. */
function span(m: Mesher, ctx: Ctx, p: typeof MAIN[0], q: typeof MAIN[0], near: boolean) {
  const yp = ctx.ground.base(p[0], p[1]) + H + 1.9, yq = ctx.ground.base(q[0], q[1]) + H + 1.9, dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz), nx = -dz / L, nz = dx / L, prof = [[-0.35, 0], [0.35, 0], [0.35, 0.25], [0.12, 0.5], [0.12, 1.3], [0.45, 1.6], [-0.45, 1.6], [-0.12, 1.3], [-0.12, 0.5], [-0.35, 0.25]] as const
  m.look(CONCRETE); for (const o of [-4.5, -1.5, 1.5, 4.5]) m.sweep([[p[0] + nx * o, yp, p[1] + nz * o], [q[0] + nx * o, yq, q[1] + nz * o]], prof)
  m.sweep([[p[0], yp + 1.6, p[1]], [q[0], yq + 1.6, q[1]]], [[-6, 0], [6, 0], [6, 0.25], [-6, 0.25]])
  if (near) { m.look(STEEL); const n = Math.round(L / 1.1); for (let i = 1; i < n; i++) for (const o of [-5.9, 5.9]) { const t = i / n, x = p[0] + dx * t + nx * o, z = p[1] + dz * t + nz * o, y = yp + (yq - yp) * t + 1.8; m.bar([x, y, z], [x, y + 0.95, z], 0.025, 0.025, 4) } }
}
/** The part that is still being poured: a table of planks on lattice towers. */
const staging = (m: Mesher, near: boolean) => {
  m.look({ col: 0x8a6a45, rough: 0.95, age: 0.6 }).box(0, H + 1.5, -11, 11.5, 0.35, 19, ''); m.look(STEEL); for (let z = -4; z >= -20; z -= 4) m.box(0, H + 1.1, z, 12, 0.35, 0.3, '')
  for (let z = -4; z >= -19; z -= near ? 2.5 : 5) for (const x of [-0.8, 0.8]) m.box(x, 0, z, 0.09, H + 1.1, 0.09); if (near) m.look({ ...STEEL, tex: PATTERN.mesh, pitch: 0.9, fill: 0.08 }, 2).quad([-0.8, 0, -19], [-0.8, 0, -4], [-0.8, H + 1.1, -4], [-0.8, H + 1.1, -19]).quad([0.8, 0, -4], [0.8, 0, -19], [0.8, H + 1.1, -19], [0.8, H + 1.1, -4])
}
const main: Draw = (m, ctx, near) => { MAIN.forEach((q, i) => at(m, ctx, q, () => { pier(m, 12.5, near); fence(m, q[3], 9, near); if (!i) staging(m, near) })); span(m, ctx, MAIN[1], MAIN[2], near); span(m, ctx, MAIN[2], MAIN[3], near) }
const bend: Draw = (m, ctx, near) => BEND.forEach(q => at(m, ctx, q, () => pier(m, 13.5, near)))
const FENCED = (q: readonly [number, number, number, number], long: number): P[] => { const a = q[2] * Math.PI / 180, f: P = [Math.sin(a), -Math.cos(a)], r: P = [Math.cos(a), Math.sin(a)], w = q[3] / 2 - 0.12, l = long / 2; return ([[-w, -l], [w, -l], [w, l], [-w, l]] as P[]).map(([u, v]) => [q[0] + r[0] * u + f[0] * v, q[1] + r[1] * u + f[1] * v] as P) }
export const each = [
  landmark('flyover-works', 'New flyover, being built', [540, -97], 75, 400, [main], (s, ctx) => MAIN.forEach((q, i) => { const g = ctx.ground.base(q[0], q[1]), p = FENCED(q, 9); p.forEach((a, k) => { const b = p[(k + 1) % 4]; s.addWall(a[0], a[1], b[0], b[1], g - 1, g + 2.1) }); if (!i) { const a = q[2] * Math.PI / 180; for (let d = 6; d <= 19; d += 4) s.addCircle(q[0] + Math.sin(a) * d, q[1] - Math.cos(a) * d, 0.9, g - 1, g + H) } })),
  landmark('flyover-bend', 'New flyover at DLF, being built', [414, -632], 70, 400, [bend], (s, ctx) => BEND.forEach(q => { const g = ctx.ground.base(q[0], q[1]); s.addCircle(q[0], q[1], 1.15, g - 1, g + H) })),
]
export default each[0]
