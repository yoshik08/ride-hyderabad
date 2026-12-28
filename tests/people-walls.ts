// The crowd in the real city with its real walls, posts and trees: how much of their time do people spend walking against something? node tests/people-walls.ts [seconds]
import { readFileSync } from 'node:fs'
import { loadWorld } from './ride-world.ts'
import { shrubs } from './people-city.ts'
const { Crowd, ST } = await import('../src/people/sim.ts') as any, { cityWorld } = await import('../src/people/world.ts'), { Spots } = await import('../src/people/spots.ts')
export const PLACES: Record<string, [number, number]> = { start: [-60, 255], inorbit: [330, 520], hitec: [-520, -1080], mindspace: [-190, -350], kondapur: [-1450, -1700], lane: [760, -900], junction: [-617, -178] }
export interface Walls { /** people-seconds of walking within 45 m of the player */ walked: number; /** of these, wanting to go on and getting nowhere with something solid in front */ pressed: number; /** the longest one body stood pressing, s */ longest: number; /** times somebody pressed for more than a second */ times: number; /** per place, share in percent */ by: Record<string, number>; worst: string[] }
let W: any
export async function measure(secs = 40, hour = 18): Promise<Walls> {
  W ??= await loadWorld(); shrubs(); const data = JSON.parse(readFileSync(new URL('../src/people/places.json', import.meta.url), 'utf8')), out: Walls = { walked: 0, pressed: 0, longest: 0, times: 0, by: {}, worst: [] }, o = new Float32Array(2)
  for (const [name, [px, pz]] of Object.entries(PLACES)) {
    const w = cityWorld({ ground: W.ground, roads: W.roads, solids: W.solids } as never, data), c = new Crowd(w, { max: 189, radius: 135, seed: 3 }), s = new Spots(c, data, W.ground), r: any = { x: px, z: pz, y: W.ground.at(px, pz).y, vx: 0, vz: 0, speed: 0, heading: 0, crash: false, free: true, cx: px, cz: pz, fx: 0, fz: -1 }
    c.update(1 / 60, r, hour, 0); s.update(c, r, true); c.refill(); const n = c.max, X = new Float64Array(n), Z = new Float64Array(n), far = new Float64Array(n), T = new Float64Array(n), hold = new Float64Array(n); let walked = 0, pressed = 0
    for (let k = 0; k < (secs + 6) * 30; k++) {
      c.update(1 / 30, r, hour, 0); if (k % 6 === 0) s.update(c, r, false); if (k % 15) continue
      for (let i = 0; i < n; i++) { // every half second
        const st = c.st[i], go = st === ST.WALK || st === ST.PATH || st === ST.FOLLOW, d = Math.hypot(c.x[i] - X[i], c.z[i] - Z[i]), was = T[i]; X[i] = c.x[i]; Z[i] = c.z[i]; T[i] = go ? 1 : 0; if (k < 180 || !go || !was || d > 3 || Math.hypot(c.x[i] - px, c.z[i] - pz) > 45) { hold[i] = 0; continue }
        walked += .5; const g = Math.hypot(c.gx[i], c.gz[i]); let bad = false
        if (g > .35 && d < .12) { const h = c.h[i]; bad = w.push(c.x[i] + Math.sin(h) * .4, c.y[i], c.z[i] - Math.cos(h) * .4, .25, o) }
        if (bad) { pressed += .5; hold[i] += .5; if (hold[i] === 1) out.times++; if (hold[i] > out.longest) { out.longest = hold[i]; out.worst.push(`${name} ${c.x[i].toFixed(1)},${c.z[i].toFixed(1)} ${Object.keys(ST).find(q => ST[q] === st)} ${hold[i]} s`) } } else hold[i] = 0
      }
    }
    out.walked += walked; out.pressed += pressed; out.by[name] = Math.round(1e4 * pressed / Math.max(1, walked)) / 100
  }
  return out
}
if (process.argv[1]?.replace(/\\/g, '/').endsWith('people-walls.ts')) { const t = performance.now(), m = await measure(+(process.argv[2] ?? 40)); console.log(`walked ${m.walked.toFixed(0)} s, against something ${m.pressed.toFixed(0)} s = ${(100 * m.pressed / m.walked).toFixed(2)} %, ${m.times} times over 1 s, longest ${m.longest} s`, m.by, m.worst.slice(-4), `${((performance.now() - t) / 1000).toFixed(0)} s`) }
