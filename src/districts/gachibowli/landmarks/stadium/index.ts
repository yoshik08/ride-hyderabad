// The sports village: GMC Balayogi Athletic Stadium (OSM w665330878, stands w116087827), the indoor stadium (w211070668) and the two roofs beside the pools (w116087831).
// Heights: Google Open Buildings 2.5D raster, 2023: the roof of the stands lies level at 17 to 20 m, 25 m wide, all round but for the gate in the east. Colours and ribs: Google satellite view. The columns and the seats under the roof are a guess.
import { body, landmark, plan, rect, walls, type Draw, type P, type Skin } from '../kit'
export const OUT: P[] = [[-532, -422], [-531, -353], [-536, -334], [-544, -321], [-553, -310], [-565, -300], [-577, -292], [-591, -286], [-606, -282], [-621, -281], [-636, -281], [-650, -284], [-667, -291], [-683, -302], [-700, -318], [-711, -338], [-714, -408], [-716, -474], [-711, -493], [-703, -506], [-694, -517], [-683, -527], [-670, -534], [-651, -542], [-634, -546], [-615, -545], [-596, -542], [-582, -536], [-565, -526], [-553, -514], [-543, -503], [-536, -489]]
/** Nearer to the line down the middle by d metres. */
const inset = (d: number) => OUT.map(([x, z]) => { const sz = Math.max(-452, Math.min(-374, z)), sx = -624, L = Math.hypot(x - sx, z - sz); return [sx + (x - sx) * (1 - d / L), sz + (z - sz) * (1 - d / L)] as P })
const IN = inset(29), EDGE = inset(26), N = OUT.length, G = 45, GATE = 0 // the stand between points 31 and 0 is open for 19 m
const ROOF = { col: 0xc58a70, rough: 0.7, metal: 0.1, age: 0.5 }, CONC = { col: 0xbdb5a6, rough: 0.95, age: 0.6 }
/** Pieces of the ring between two points, without the gate at the east. */
const spans = (() => { const l: [number, number, number, number][] = []; for (let i = 0; i < N; i++) l.push([i, (i + 1) % N, 0, 1]); return l.flatMap(([a, b, s, t]) => a === N - 1 && b === 0 ? [[a, b, s, t] as [number, number, number, number]] : a === GATE ? [[a, b, 0.27, t] as [number, number, number, number]] : [[a, b, s, t] as [number, number, number, number]]) })()
const mix = (p: readonly P[], a: number, b: number, t: number): P => [p[a][0] + (p[b][0] - p[a][0]) * t, p[a][1] + (p[b][1] - p[a][1]) * t]
const bowl: Draw = (m, ctx, near) => {
  const steps = near ? 9 : 2
  for (const [a, b, s, t] of spans) { const o0 = mix(OUT, a, b, t), o1 = mix(OUT, a, b, s), i0 = mix(IN, a, b, t), i1 = mix(IN, a, b, s), e0 = mix(EDGE, a, b, t), e1 = mix(EDGE, a, b, s) /* outside to the right */, lo = (p: P, q: P, k: number): P => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]
    // seats: rows of steps from 2.4 m at the track to 12 m at the back
    for (let k = 0; k < steps; k++) { const u = k / steps, v = (k + 1) / steps, y = G + 2.4 + 9.6 * v, y0 = G + 2.4 + 9.6 * u, p = lo(i0, o0, u * 0.86), q = lo(i1, o1, u * 0.86), p2 = lo(i0, o0, v * 0.86), q2 = lo(i1, o1, v * 0.86); m.look({ ...CONC, col: k % 3 === 1 ? 0x4d7fb0 : k % 3 ? 0xc9c1b2 : 0xb4553f }); m.quad([q[0], y0, q[1]], [p[0], y0, p[1]], [p[0], y, p[1]], [q[0], y, q[1]]); m.quad([p[0], y, p[1]], [p2[0], y, p2[1]], [q2[0], y, q2[1]], [q[0], y, q[1]]) }
    m.look(CONC).quad([i1[0], G - 4, i1[1]], [i0[0], G - 4, i0[1]], [i0[0], G + 2.4, i0[1]], [i1[0], G + 2.4, i1[1]])
    // back wall, lattice of the galleries above it
    const b0 = lo(i0, o0, 0.86), b1 = lo(i1, o1, 0.86); m.look({ col: 0xcfc3ae, rough: 0.9, age: 0.6 }).quad([b0[0], G - 5, b0[1]], [b1[0], G - 5, b1[1]], [b1[0], G + 13, b1[1]], [b0[0], G + 13, b0[1]])
    // roof: sheet on top, light underside, fascia at both edges
    m.look(ROOF).quad([o0[0], G + 17, o0[1]], [o1[0], G + 17, o1[1]], [e1[0], G + 19.2, e1[1]], [e0[0], G + 19.2, e0[1]]); m.look({ col: 0xa89c8c, rough: 0.9 }).quad([e0[0], G + 18.7, e0[1]], [e1[0], G + 18.7, e1[1]], [o1[0], G + 16.5, o1[1]], [o0[0], G + 16.5, o0[1]])
    m.look(ROOF).quad([o0[0], G + 16.2, o0[1]], [o1[0], G + 16.2, o1[1]], [o1[0], G + 17, o1[1]], [o0[0], G + 17, o0[1]]).quad([e1[0], G + 18.4, e1[1]], [e0[0], G + 18.4, e0[1]], [e0[0], G + 19.2, e0[1]], [e1[0], G + 19.2, e1[1]])
    const n = Math.max(1, Math.round(Math.hypot(o1[0] - o0[0], o1[1] - o0[1]) / 9)); m.look(CONC); for (let k = 0; k < n; k++) { const p = mix([o0, o1], 0, 1, k / n), q = mix([b0, b1], 0, 1, k / n), e = mix([e0, e1], 0, 1, k / n), g = ctx.ground.base(p[0], p[1]); m.bar([p[0], g - 1, p[1]], [p[0], G + 16.6, p[1]], 0.45, 0.35, near ? 8 : 4); if (near) m.bar([q[0], G + 12.6, q[1]], [e[0], G + 18.6, e[1]], 0.2, 0.12, 6) }
  }
}
/** The running track, eight lanes, and the lines of the pitch, laid on the ground (Google satellite view: middle at -615, -415; the grass is 74 m wide). */
const track: Draw = (m, ctx, near) => {
  const C: P = [-615, -415], n = near ? 120 : 48, pt = (i: number, r: number): P => { const a = i / n * 2 * Math.PI, s = Math.sin(a), k = 42 * Math.sign(s) * Math.min(1, Math.abs(s) * 6); return [C[0] + Math.cos(a) * r, C[1] + s * r + k] }, up = (p: P, h: number) => [p[0], ctx.ground.base(p[0], p[1]) + h, p[1]] as const
  const band = (r0: number, r1: number, h: number) => { for (let i = 0; i < n; i++) m.quad(up(pt(i, r1), h), up(pt(i, r0), h), up(pt(i + 1, r0), h), up(pt(i + 1, r1), h)) }
  m.look({ col: 0x9c4a38, rough: 0.95, age: 0.5 }); for (let k = 0; k < 4; k++) band(37 + k * 4, 41 + k * 4, 0.07); if (!near) return
  m.look({ col: 0xe8e4da, rough: 0.8 }); for (let k = 0; k <= 8; k++) band(37.6 + k * 1.22, 37.68 + k * 1.22, 0.09)
  const line = (a: P, b: P) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.ceil(L / 3), nx = -(b[1] - a[1]) / L * 0.06, nz = (b[0] - a[0]) / L * 0.06; for (let i = 0; i < k; i++) { const p = (t: number, o: number): P => [a[0] + (b[0] - a[0]) * t + nx * o, a[1] + (b[1] - a[1]) * t + nz * o]; m.quad(up(p(i / k, 1), 0.06), up(p((i + 1) / k, 1), 0.06), up(p((i + 1) / k, -1), 0.06), up(p(i / k, -1), 0.06)) } }
  const X = 32, Z = 50, q = (x: number, z: number): P => [C[0] + x, C[1] + z]; for (const s of [-1, 1]) { line(q(-X, s * Z), q(X, s * Z)); line(q(s * X, -Z), q(s * X, Z)); line(q(-20, s * (Z - 16)), q(20, s * (Z - 16))); line(q(-20, s * Z), q(-20, s * (Z - 16))); line(q(20, s * Z), q(20, s * (Z - 16))); m.look({ col: 0xf2f2ee, rough: 0.5 }); const g = ctx.ground.base(...q(0, s * Z)); for (const x of [-3.66, 3.66]) m.bar([C[0] + x, g, C[1] + s * Z], [C[0] + x, g + 2.44, C[1] + s * Z], 0.06, 0.06, 6); m.bar([C[0] - 3.66, g + 2.44, C[1] + s * Z], [C[0] + 3.66, g + 2.44, C[1] + s * Z], 0.06, 0.06, 6) } line(q(-X, 0), q(X, 0))
}
/** Hall: eight-cornered outline, round ribbed roof of light sheet that rises from 17 m to 28 m. */
const HALL: P[] = [[-527, -583], [-546, -593], [-555, -602], [-561, -611], [-562, -642], [-547, -655], [-535, -668], [-504, -668], [-485, -656], [-470, -644], [-470, -607], [-484, -594], [-496, -581]], C: P = [-516, -625]
const LATTICE: Skin = { fh: 4.6, bay: 2.3, pier: 0.7, band: 1.5, deep: 0.3, wall: { col: 0xd9cfb9, rough: 0.9, age: 0.5 }, glass: [0x55636a, 0.35], lit: 0.3, seed: 9 }
const hall: Draw = (m, _c, near) => {
  body(m, HALL, 41, G + 13.5, LATTICE, near, { roof: 0xcfc4ac, parapet: 0.6, foot: 5 }); const n = near ? 40 : 20
  for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI, b = (i + 1) / n * 2 * Math.PI; m.look({ col: i % 2 ? 0xe2d8c3 : 0xd4c8b0, rough: 0.55, metal: 0.15, age: 0.4 }); let r0 = 46, y0 = G + 14; for (const [r, y] of [[34, G + 19.5], [20, G + 24], [7, G + 27.4]] as const) { m.quad([C[0] + Math.cos(b) * r0, y0, C[1] + Math.sin(b) * r0], [C[0] + Math.cos(a) * r0, y0, C[1] + Math.sin(a) * r0], [C[0] + Math.cos(a) * r, y, C[1] + Math.sin(a) * r], [C[0] + Math.cos(b) * r, y, C[1] + Math.sin(b) * r]); r0 = r; y0 = y }
    if (near) m.look({ col: 0xb9ab90, rough: 0.6 }).bar([C[0] + Math.cos(a) * 46, G + 14.2, C[1] + Math.sin(a) * 46], [C[0] + Math.cos(a) * 20, G + 24.2, C[1] + Math.sin(a) * 20], 0.18, 0.18, 4) }
  m.look({ col: 0xc9bda4, rough: 0.7 }).lathe(C[0], G + 27, C[1], [[8, 0], [8, 1.6], [3, 2.8], [0, 2.8]], 20)
}
const POOLS: P[][] = [rect(-420, -676, -404, -572), rect(-362, -676, -346, -572)]
const pools: Draw = (m, ctx, near) => { for (const p of POOLS) { const g = Math.min(...p.map(q => ctx.ground.base(q[0], q[1]))), q = plan(p); m.look({ col: 0xeceae2, rough: 0.6, metal: 0.2, age: 0.3 }).wall(q, g + 8.2, g + 9, true).cap(p, g + 9).cap(p, g + 8.2, false); m.look(CONC); for (let z = -674; z <= -574; z += near ? 10 : 25) for (const x of [p[0][0] + 0.8, p[1][0] - 0.8]) m.box(x, g - 1, z, 0.5, 9.4, 0.5); for (let k = 0; k < 5; k++) m.box((p[0][0] + p[1][0]) / 2 + (p[0][0] < -400 ? -1 : 1) * (k * 1.1 - 2), g - 1, -624, 1.1, 1.6 + k * 0.8, 96) } }
export const each = [
  landmark('stadium', 'GMC Balayogi Athletic Stadium', [-624, -413], 138, 420, [bowl, track], (s, ctx, y) => { for (const p of [OUT, IN]) for (const [a, b, u, v] of spans) { const q = mix(p, a, b, u), r = mix(p, a, b, v); s.addWall(q[0], q[1], r[0], r[1], y - 8, G + 12) } const a = mix(OUT, 0, 1, 0.27), b = mix(IN, 0, 1, 0.27); s.addWall(a[0], a[1], b[0], b[1], y - 8, G + 12); s.addWall(OUT[0][0], OUT[0][1], IN[0][0], IN[0][1], y - 8, G + 12) }),
  landmark('indoor-stadium', 'Gachibowli Indoor Stadium', [-516, -625], 50, 400, [hall], (s, _c, y) => walls(s, HALL, y - 8, G + 14)),
  landmark('aquatics', 'Aquatics Complex', [-383, -624], 60, 300, [pools], (s, _c, y) => { for (const p of POOLS) walls(s, p, y - 6, y + 6) }),
]
export default each[0]
