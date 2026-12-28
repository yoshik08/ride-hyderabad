// Which hand-made places stand in full detail, and which one is built next. Numbers only, no three.js: tests/landmark-plan.test.ts rides it through every street without a browser.
/** One place. `near` and `close` in triangles are what was built last; before that the ceilings of src/landmarks/README.md. */
export interface Spot { id: string; x: number; z: number; r: number; reach: number; closeReach: number; more: boolean; far: number; near: number; close: number
  /** what stands now: 0 the massing, 1 near, 2 near and close */ level: number; /** what should stand */ want: number; /** what the two rules ask for, whatever the limit says */ due: number; /** no rule lets go of it before this second */ held: number
  /** what its massing covers, north-south runs of squares, stored as x, z0 and z1 */ cells: number[]; /** metres to the nearest of them */ gap: number
  /** metres to the circle its builder drew round it; its reach counts from there */ away: number; /** some of it is in the picture, if nothing stands before it */ seen: boolean; /** how much of its detail the rider can see */ score: number
  /** it had to give way: not back before this second */ rest: number; /** still loading something of its own */ busy: boolean }
export const spot = (id: string, x: number, z: number, r: number, reach = 450, closeReach = 120, more = true, far = 3000, cells: number[] = []): Spot => ({ id, x, z, r, reach, closeReach, more, far, cells, gap: 1e9, near: 45000, close: 25000, level: 0, want: 0, due: 0, held: 0, away: 1e9, seen: false, score: 0, rest: 0, busy: false })
const CELL = 6
/** The squares that the triangles of a massing cover, seen from above. (x, z) is what its positions count from. */
export function covers(list: { pos: ArrayLike<number>; index: ArrayLike<number> }[], x: number, z: number): number[] {
  const seen = new Set<number>(), out: number[] = []
  for (const { pos, index } of list) for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3, X = pos[a] + x, Z = pos[a + 2] + z, bx = pos[b] - pos[a], bz = pos[b + 2] - pos[a + 2], cx = pos[c] - pos[a], cz = pos[c + 2] - pos[a + 2]
    const n = Math.max(1, Math.ceil(Math.max(Math.hypot(bx, bz), Math.hypot(cx, cz), Math.hypot(cx - bx, cz - bz)) / (CELL * 0.7)))
    for (let u = 0; u <= n; u++) for (let v = 0; u + v <= n; v++) { const I = Math.floor((X + (bx * u + cx * v) / n) / CELL), J = Math.floor((Z + (bz * u + cz * v) / n) / CELL), k = I * 65536 + J; seen.add(k) }
  }
  // Merge adjacent squares before riding. This preserves gaps between
  // structures (e.g. MDAV's open court) without scanning a dense raster
  // every eighth frame. Both districts are well inside ±32768 cells.
  for (const id of [...seen].sort((a,b)=>a-b)) {
    const i=Math.round(id/65536), x=i*CELL, z=(id-i*65536)*CELL
    const n=out.length
    if(n>0 && out[n-3]===x && out[n-1]===z) out[n-1]=z+CELL
    else out.push(x,z,z+CELL)
  }
  return out
}
function gap(s:Spot,x:number,z:number) {
  const c=s.cells
  if(!c.length)return Math.max(0,s.away)
  let best=Infinity
  for(let i=0;i<c.length;i+=3) {
    const a=c[i]-x
    const dx=a>0?a:a< -CELL?a+CELL:0
    const dz=z<c[i+1]?c[i+1]-z:z>c[i+2]?z-c[i+2]:0
    const d=dx*dx+dz*dz
    if(d<best)best=d
  }
  return Math.sqrt(best)
}
/** The rider: where, which way the camera looks (length 1), half the width of its picture in radians, and how he moves, m/s. */
export interface Eye { x: number; z: number; dx: number; dz: number; half: number; vx: number; vz: number }
/** Triangles of all places together, massings included, by quality level; level 2 is the budget of docs/CONTRACTS.md. guess: levels 0, 1 and 3 are not measured on any device yet. */
export const LIMIT = [150e3, 260e3, 400e3, 800e3]
/**
 * Two rules stand above the limit. Within CALM metres nothing turns from massing to detail or back while it is in the picture, so all of that is in detail, behind the rider too: he may look round. And the
 * place he stands at, up to HERE metres away, is complete, with the close parts its builder wants there. Metres to what stands there, not to the circle round it: the circles of large sites lie over each
 * other and over the roads between, and counted from them the rules alone asked for 516,000 beside RMZ Spire; counted from the buildings, 395,000 (the 46 places of noon, 25 December).
 */
export const CALM = 150, HERE = 20
/** So what the rider comes nearer to has to stand before it is CALM metres away. Building takes a second or two and others may be before it in the line: metres, and seconds at the speed he nears it. */
export const AHEAD = 20, SECS = 2
/** What stands stays: under the rules HOLD metres longer, and while there is room STAY metres beyond its reach. What the rules asked for goes last for LINGER seconds (a bend takes a place out of the picture
 * and back into it), and so does what they will ask for within SOON seconds; else it gives way only to something clearly better to see, a newcomer needs ROOM triangles to spare, and one that had to go rests for REST seconds unless the rules call it. */
const UNSEEN = 0.5, HOLD = 10, LINGER = 6, SOON = 6, STAY = 80, STAY_CLOSE = 40, KEEP = 2, ROOM = 30e3, REST = 8
const sees = (s: Spot, e: Eye) => { const cx = s.x - e.x, cz = s.z - e.z, d = Math.hypot(cx, cz); return d <= s.r || Math.acos(Math.max(-1, Math.min(1, (cx * e.dx + cz * e.dz) / d))) < e.half + Math.asin(s.r / d) }
/** Sets `want` of every place at second `now` and gives the triangles that makes. Reorders the list: the best to see first. */
export function plan(all: Spot[], e: Eye, limit: number, now = 0): number {
  let sum = 0
  // How large its details are and how much of the picture they fill grow with nearness, so distance squared. The size of the place counts up to 40 m only: a foot bridge at 70 m
  // shows more than a block of 150 m at 100.
  for (const s of all) { const d = Math.hypot(e.x - s.x, e.z - s.z) - s.r, g = (s.away = d, gap(s, e.x, e.z)), a = g < 20 ? 20 : g; s.gap = g; s.seen = sees(s, e); s.want = s.due = 0; s.score = Math.min(40, s.r) / (a * a) * (s.level ? KEEP : 1) * (s.seen ? 1 : UNSEEN); sum += s.far }
  all.sort(better)
  // What the rules ask for, whatever its own reach says; seen or not, for the rider may turn into the next street.
  for (const s of all) {
    const cx = s.x - e.x, cz = s.z - e.z, nears = Math.max(0, cx * e.vx + cz * e.vz) / (Math.hypot(cx, cz) || 1)
    // A structure just evicted under load gets a shorter lookahead.
    // It still receives its full detail before the protected radius,
    // without repeatedly rebuilding it on the edge of a bend.
    const margin=!s.level && now<s.rest ? HOLD + nears * 1.2 : AHEAD + SECS * nears + (s.level ? HOLD : 0)
    if (s.gap < CALM + margin) { s.due = 1; s.held = now + LINGER } else if (s.gap < CALM + AHEAD + (SECS + SOON) * nears) s.held = Math.max(s.held, now + 0.5)
    if (s.due) { sum += s.near - s.far; if (s.more && s.gap < HERE && s.away < s.closeReach) { s.due = 2; sum += s.close } s.want = s.due }
  }
  // A rider leaving a dense block has already passed some of the
  // places kept for the approach. Under pressure let those falling
  // behind compete for spare room again. Retain a margin beyond CALM
  // and the full lookahead for everything the rider is approaching.
  if (sum > limit && (e.vx || e.vz)) {
    for (let i=all.length-1; i>=0 && sum>limit; --i) {
      const s=all[i]
      if (s.due!==1 || s.gap<CALM+AHEAD) continue
      if ((s.x-e.x)*e.vx+(s.z-e.z)*e.vz>=0) continue
      sum-=s.near-s.far
      s.due=s.want=0
    }
  }
  // Then the others and the close parts, while there is room.
  for (let round = 0; round < 2; round++) for (const s of all) {
    if (round === 0 && !(s.level && s.seen && !s.want && now < s.held)) continue // what is far off or outside the picture gives way first
    if (!s.want) { if (s.away >= s.reach + (s.level ? STAY : 0) || !s.level && now < s.rest || sum + s.near - s.far > limit - (s.level ? 0 : ROOM)) continue; sum += s.near - s.far; s.want = 1 }
    if (s.want < 2 && s.more && s.away < s.closeReach + (s.level > 1 ? STAY_CLOSE : 0) && sum + s.close <= limit - (s.level > 1 ? 0 : ROOM)) { sum += s.close; s.want = 2 }
  }
  for (const s of all) if (s.level && !s.want) s.rest = now + REST
  return sum
}
const better = (a: Spot, b: Spot) => b.score - a.score || (a.id < b.id ? -1 : 1)
/** Behind the loading screen what the rules ask for comes first, and every part within FIRST metres; the screen waits for it. A sign beside the road must not pop up. */
const FIRST = 60
export const owed = (s: Spot) => s.want > s.level && (s.due > s.level || s.gap < FIRST)
/** The one to build next, or null: first what the rules ask for; then what is best to see, and what lies in the picture before the rest. `only` what is owed: behind the loading screen. */
export function next(all: Spot[], only = false): Spot | null {
  let best: Spot | null = null, top = 0
  for (const s of all) { if (s.busy || s.want <= s.level || only && !owed(s)) continue
    const v = s.score * (s.level ? 0.6 : s.due ? 100 : 1); if (v > top) { top = v; best = s } } // the rest of one that stands already can wait for the first of another
  return best
}
