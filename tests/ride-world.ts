// The whole town as the bike meets it, without a browser: ground, decks, speed breakers and every solid that the ground, building, tower, landmark, prop and
// plant systems put into ctx.solids, made by their own code. Each solid carries a tag in its `kind`, so that a hit names the module at fault.
import { fileURLToPath } from 'node:url'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { gunzipSync } from 'node:zlib'
import { DISTRICT, MIYAPUR, SECTION, worldRoot } from '../src/districts/active.ts'
import { toLat, toLon } from '../src/core/geo.ts'
import { Ground } from '../src/core/ground.ts'
import { RoadGraph } from '../src/core/roads.ts'
import { Solids } from '../src/core/solids.ts'
import { Movers } from '../src/core/movers.ts'
import { Bumps, type World } from '../src/bike/physics.ts'
// The modules of the game import each other without file endings; Vite adds them, Node has to be told.
registerHooks({ resolve(s, c, next) { if (/^\.\.?(\/|$)/.test(s) && !/\.(ts|js|mjs|json)$/.test(s)) for (const t of [s + '.ts', s.replace(/\/?$/, '/index.ts')]) try { return next(t, c) } catch { /* the other one */ } return next(s, c) } })
/** HYD_WORLD=data/build/world rides a ground that is baked but not published; what it lacks (houses, props, plants) comes from public/world. */
const PUB = fileURLToPath(new URL('../public/' + worldRoot + 'world/', import.meta.url)), STAGE = process.env.HYD_WORLD ? fileURLToPath(new URL('../' + process.env.HYD_WORLD.replace(/\/$/, '') + '/', import.meta.url)) : ''
export const file = (f: string) => STAGE && existsSync(STAGE + f) ? STAGE + f : PUB + f
const W = PUB
export const hasWorld = existsSync(W + 'roads.json') && existsSync(W + 'surf')
const raw = (f: string) => { const b = readFileSync(file(f)); return b[0] === 0x1f && b[1] === 0x8b ? gunzipSync(b) : b }, json = (f: string) => JSON.parse(raw(f).toString()), bin = (f: string) => { const u = raw(f); return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer }

export const TAG0 = 100, tags: string[] = []
const tagId = new Map<string, number>()
const tag = (name: string) => { let i = tagId.get(name); if (i === undefined) { i = tags.length; tags.push(name); tagId.set(name, i) } return TAG0 + i }
/** What a HIT event ran into. */
export const what = (id: number, kind: number) => id >= 0 ? `mover ${kind}` : kind === 99 ? 'ground step' : tags[kind - TAG0] ?? `solid ${kind}`
export class TaggedSolids extends Solids {
  now = tag('?')
  as(name: string) { this.now = tag(name); return this }
  override addWall(x0: number, z0: number, x1: number, z1: number, lo: number, hi: number) { super.addWall(x0, z0, x1, z1, lo, hi, this.now) }
  override addCircle(x: number, z: number, r: number, lo: number, hi: number) { super.addCircle(x, z, r, lo, hi, this.now) }
}
/** 361 rasters of 1 MB would fill the laptop's memory three times over: tiles are read when a wheel gets there, the oldest leave. */
class LazySurf extends Map<string, Uint8Array> {
  max = 28; reads = 0
  override get(k: string) {
    const t = super.get(k); if (t) return t.length ? t : undefined
    const f = `surf/t_${k}.bin`, n = existsSync(file(f)) ? new Uint8Array(bin(f)) : new Uint8Array(0); this.reads++; if (this.size >= this.max) this.delete(this.keys().next().value!); super.set(k, n); return n.length ? n : undefined
  }
}
export interface Boom { x0: number; z0: number; x1: number; z1: number; y: number }
export interface RideWorld { ground: Ground; roads: RoadGraph; solids: TaggedSolids; movers: Movers; world: World; booms: Boom[]; decks: any[]; /** footprints: at(x, z) gives the building one stands in, or -1 */ city: any; counts: Record<string, number>; notes: string[] }
export const where = (x: number, z: number, heading?: number) => `${toLat(z).toFixed(6)},${toLon(x).toFixed(6)}${heading === undefined ? '' : ',' + Math.round(((heading * 180 / Math.PI) % 360 + 360) % 360)}`

export async function loadWorld(opt: { solids?: boolean; wet?: number } = {}): Promise<RideWorld> {
  const ground = new Ground(), roads = new RoadGraph(), solids = new TaggedSolids(), movers = new Movers(), meta = json('height.json'), counts: Record<string, number> = {}, notes: string[] = [], booms: Boom[] = []
  ground.setHeights(meta, new Int16Array(bin(meta.file ?? 'height.bin'))); const decks = json('decks.json'); ground.setDecks(decks); ground.surf = new LazySurf(); roads.load(json('roads.json'))
  const world: World = { ground, solids, movers, roads: roads as any, bumps: new Bumps(json('bumps.json')), wet: opt.wet ?? 0, windX: 0, windZ: 0, moverAge: 0 }, out = { ground, roads, solids, movers, world, booms, decks, city: null as any, counts, notes }
  if (opt.solids === false) return out
  let had = 0; const count = (k: string) => { counts[k] = solids.count - had; had = solids.count }, src = (f: string) => import(new URL('../src/' + f, import.meta.url).href)
  // ---- decks: parapets, trench walls, piers (src/ground/index.ts and worker.ts)
  { const { buildDecks } = await src('ground/deck.ts'), under = roads.edges.map(e => ({ pts: e.pts, w: e.w, cls: e.cls, surf: e.surf ?? 1, oneway: e.oneway, flat: !e.bridge && !e.tunnel && !(e.layer > 0), a: e.a, b: e.b })).filter(e => e.flat && e.cls !== 'foot'), d = buildDecks(decks, under, (x: number, z: number) => ground.base(x, z)), w = d.walls, p = d.posts
    solids.as('deck wall'); for (let k = 0; k < w.length; k += 6) solids.addWall(w[k], w[k + 1], w[k + 2], w[k + 3], w[k + 4], w[k + 5]); solids.as('deck pier'); for (let k = 0; k < p.length; k += 5) solids.addCircle(p[k], p[k + 1], p[k + 2], p[k + 3], p[k + 4]); count('decks') }
  // ---- what the landmarks take over: asked as the game asks (src/build/claims.ts, src/towers/claims.ts), so a missing, broken or half-built landmark leaves the walls of the plain building
  const lmDir = SECTION ? `districts/${DISTRICT}/landmarks/` : 'landmarks/'
  const LM = new URL('../src/' + lmDir, import.meta.url), files = (f: string) => Object.fromEntries(readdirSync(LM).filter(id => existsSync(new URL(`${id}/${f}`, LM))).map(id => [`../landmarks/${id}/${f}`, () => src(lmDir + `${id}/${f}`)])), say = (...a: unknown[]) => notes.push(a.join(' '))
  const rng = (v: number) => { let a = v || 1; const n = () => (a = Math.imul(a, 48271) >>> 0) / 4294967296; return { next: n, range: (x: number, y: number) => x + (y - x) * n(), int: (k: number) => Math.floor(n() * k), pick: (l: any[]) => l[Math.floor(n() * l.length)], chance: (q: number) => n() < q, weighted: () => 0 } }
  const { Mesher } = await src('core/mesh.ts'), asked: any = { ground, roads, solids, env: { hour: 16, night: 0 }, quality: { level: 2, p: {} }, params: new URLSearchParams(), rng }, far = (l: any) => { const [x, z] = l.at, y = ground.base(x, z), m = new Mesher(); l.far(m, asked, y); return { built: m.out(), x, y, z } }
  // ---- generic buildings and their compound walls (src/build/worker.ts, 'solids')
  { const [{ City }, { posts }, { fence, fenceSolids }, { towerIds }, { askLandmarks, leftOut }] = await Promise.all(['build/plan.ts', 'build/city.ts', 'build/street.ts', 'build/tower-ids.ts', 'build/claims.ts'].map(src)), ids = towerIds(json('towers.json')), city = out.city = new City(); city.roads = roads
    if (existsSync(W + 'buildings/all.json')) city.add(json('buildings/all.json')); else for (const f of readdirSync(W + 'buildings').sort()) if (/^t_.*\.json$/.test(f)) city.add(json('buildings/' + f))
    const { gone, note } = leftOut(city.recs, await askLandmarks([...new Set(city.recs.flatMap((r: any) => r.lm ? [r.lm] : []))] as string[], files('ids.ts'), files('index.ts'), asked.params, far, say)); notes.push(...note)
    city.recs.forEach((r: any, n: number) => { if (gone.has(r.id) || ids.has(r.id)) return; const pl = city.plan(n); if (pl.st.pattern === 'open') { solids.as('build post'); for (const [x, z] of posts(pl)) solids.addCircle(x, z, 0.24, pl.foot, pl.top); return } solids.as('build ' + r.id); for (const e of pl.walls) solids.addWall(e.ax, e.az, e.bx, e.bz, pl.foot, pl.top); const f = fence(city, pl); if (f) { const w: number[] = []; fenceSolids(pl, f, w); solids.as('build fence ' + r.id); for (let o = 0; o < w.length; o += 7) solids.addWall(w[o + 1], w[o + 2], w[o + 3], w[o + 4], w[o + 5], w[o + 6]) } }); count('buildings') }
  // ---- towers (src/towers/worker.ts), without those that a landmark has taken over (src/towers/claims.ts, the same check as in the game)
  { const { plan, walls } = await src('towers/kit.ts'), gy = (x: number, z: number) => ground.base(x, z), { claims, handOver } = await src('towers/claims.ts'), over = handOver(json('towers.json').towers ?? [], await claims(files('ids.ts'), files('index.ts'), asked.params, far, say)); notes.push(...over.note)
    for (const t of over.stay) try { const w = walls(plan(t, gy), gy); solids.as('tower ' + t.id); for (let o = 0; o < w.length; o += 6) if (w[o + 2] !== w[o + 2]) solids.addCircle(w[o], w[o + 1], w[o + 3], w[o + 4], w[o + 5]); else solids.addWall(w[o], w[o + 1], w[o + 2], w[o + 3], w[o + 4], w[o + 5]) } catch (e) { notes.push(`tower ${t.id}: ${(e as Error).message}`) } count('towers') }
  // ---- landmarks (src/landmarks/index.ts)
  for (const id of readdirSync(LM)) {
    if (id === 'zz-test' || !existsSync(new URL(`${id}/index.ts`, LM))) continue
    try {
      const mod = await src(lmDir + id + '/index.ts')
      solids.as('landmark ' + id)
      for (const l of mod.each ?? [mod.default]) l.solids?.(solids, asked, ground.base(l.at[0], l.at[1]))
      count('landmark ' + id)
    } catch (e) { notes.push(`landmark ${id}: ${(e as Error).message}`) }
  }
  // ---- props (src/props/town.ts, solid() and boom()) and plants (src/veg/index.ts, tile())
  const kinds = await src('core/kinds.ts'), { PROPS, PROP0, PLANTS } = kinds, { META } = await src('props/meta.ts'), { SHAPES } = await src('props/kinds/index.ts'), D = Math.PI / 180, at = (x: number, z: number, h: number, lx: number, lz: number): [number, number] => { const s = Math.sin(h * D), c = Math.cos(h * D); return [x + lx * c - lz * s, z + lx * s + lz * c] }
  const { Packed } = await src('props/pack.ts'), props = new Packed(bin('scatter/props.bin')); let some = 0
  for (const key of props.tiles.keys()) for (const r of props.rows(key)) { some++
    const n = PROPS[r[0] - PROP0] as string, M = META[n]; if (n === 'wire' || !M || !SHAPES[n]) continue; const [, x, y, z, h, sc] = r
    if (n === 'boom_post') { const len = 3.6 * (r[7] || 1), a = (r[8] || 1) > 0 ? h : h + 180, [bx, bz] = at(x, z, a, len, 0); booms.push({ x0: x, z0: z, x1: bx, z1: bz, y }) }
    if (!M.solid || M.loose) continue; const sx = !r[7] || n.startsWith('signal') || n === 'boom_post' || n === 'chevron' ? sc : r[7]; solids.as('prop ' + n)
    for (const s of M.solid) if (s.length <= 4) { const [a, b] = at(x, z, h, s[0] * sx, s[1] * sc); solids.addCircle(a, b, s[2] * sc, y - 0.5, y + s[3] * sc) } else { const [a, b] = at(x, z, h, s[0] * sx, s[1] * sc), [c, d] = at(x, z, h, s[2] * sx, s[3] * sc); solids.addWall(a, b, c, d, y - 0.5 + (s[5] ?? 0), y + s[4] * sc) }
  } count('props')
  { // plants_all.bin as src/veg/index.ts reads it: a count per 32 m cell, then x, z, height difference, kind, heading and scale, a byte or two each
    const b = bin('scatter/plants_all.bin'), v = new DataView(b), CELL = 32; if (v.getUint32(0, true) !== 0x33544c50) throw new Error('plants_all.bin is of another format: see src/veg/index.ts')
    const n = v.getUint32(4, true), x0 = v.getFloat32(8, true), z0 = v.getFloat32(12, true), nx = Math.round(v.getFloat32(16, true) / CELL), cells = nx * Math.round(v.getFloat32(20, true) / CELL), many = new Uint16Array(b, 24, cells), B = 24 + 2 * cells, P = (k: number) => new Uint8Array(b, B + k * n, n), px = P(0), pz = P(1), lo = P(2), hi = P(3), kd = P(4), sc = P(6); let q = 0, yq = 0
    for (let c = 0; c < cells; c++) for (const end = q + many[c]; q < end; q++) { const d = lo[q] | hi[q] << 8; yq += d & 1 ? -(d + 1 >> 1) : d >> 1; const p = PLANTS[kd[q] - 1], s = (sc[q] & 127) / 25, y = yq / 50; if (!p || !(p.r > 0)) continue; solids.as('plant ' + p.key); solids.addCircle(x0 + (c % nx) * CELL + (px[q] + 0.5) / 256 * CELL, z0 + Math.floor(c / nx) * CELL + (pz[q] + 0.5) / 256 * CELL, p.r * s, y - 0.5, y + p.h * s * 0.45) }
    if (some < (MIYAPUR ? 12000 : SECTION ? 4500 : 20000) || n < (SECTION ? 50000 : 20000)) throw new Error(`only ${some} props and ${n} plants read: the format has changed, and a test that sees none looks clean`)
  } count('plants')
  return out
}
