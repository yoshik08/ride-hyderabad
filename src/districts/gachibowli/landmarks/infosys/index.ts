// Infosys, Gachibowli: the fan-shaped hall with its ribbed roof and the pointed shell beside it (Google satellite view, 2026). Outline of the hall: OSM w413239266, height 15 m: Open Buildings raster 2023.
// Nobody but the staff sees them from the ground; the walls under the roofs are a guess.
import { landmark, ring, walls, type Draw } from '../kit'
const C = [-26, 771] as const, S = [52, 814] as const
const fan: Draw = (m, ctx, near) => {
  const g = ctx.ground.base(C[0], C[1]), n = near ? 32 : 16; m.glass(0x55707a, 0.45, 0.5, 4, { rooms: 3 }).wall([...ring(C[0], C[1], 32, 32)], g - 3, g + 7, true, 0.4, 0.25)
  for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI, b = (i + 1) / n * 2 * Math.PI, p = (t: number, r: number, y: number) => [C[0] + Math.cos(t) * r, y, C[1] + Math.sin(t) * r] as const, w = i % 2 ? 0.7 : 0; m.look({ col: i % 2 ? 0xe4dac8 : 0xc9b89f, rough: 0.6, age: 0.4 }); m.quad(p(b, 38, g + 6 + w), p(a, 38, g + 6 + w), p(a, 20, g + 12), p(b, 20, g + 12)).quad(p(b, 20, g + 12), p(a, 20, g + 12), p(a, 3, g + 16), p(b, 3, g + 16)) }
  m.look({ col: 0xd8ccb6, rough: 0.7 }).lathe(C[0], g + 15.6, C[1], [[4, 0], [4, 1.4], [0, 2.4]], 12)
}
const shell: Draw = (m, ctx, near) => {
  const g = ctx.ground.base(S[0], S[1]), n = near ? 16 : 8, k = near ? 8 : 4, at = (u: number, v: number) => { const w = Math.sin(v * Math.PI * 0.86) * 31, a = (u - 0.5) * 2; return [S[0] + a * w, g + (1 - a * a) * (5 + 13 * Math.sin(v * Math.PI * 0.62)), S[1] + 30 - v * 62] as const }
  m.look({ col: 0xe9e0d0, rough: 0.55, age: 0.35 }); for (let j = 0; j < k; j++) for (let i = 0; i < n; i++) m.quad(at(i / n, j / k), at((i + 1) / n, j / k), at((i + 1) / n, (j + 1) / k), at(i / n, (j + 1) / k))
}
export default landmark('infosys', 'Infosys', [10, 790], 95, 330, [fan, shell], (s, _c, y) => { walls(s, ring(C[0], C[1], 32, 20), y - 6, y + 14); walls(s, ring(S[0], S[1], 26, 16), y - 6, y + 12) })
