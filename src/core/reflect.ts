// What glass and polished metal mirror: the mirrored ray walks across the map of the city (citymap.ts) to the house, tree, vehicle or
// patch of street it meets, and that is painted from a few numbers. Every pixel finds its own point, so edges are straight and stand
// where the houses stand, nothing is redrawn while riding, and the picture never jumps. docs/research/materials.md
import { ClampToEdgeWrapping, DataArrayTexture, DataTexture, LinearFilter, NearestFilter, NoColorSpace, RedFormat, RGBAFormat, UnsignedByteType, Vector4, type Mesh, type Texture } from 'three/webgpu'
import * as TSL from 'three/tsl'
import { workerName } from '../districts/active.ts'
import { COARSE, DIST, HIGH, LOOKS, MAP, STACK, STEP, type CityMap } from './citymap'
import { MOVER } from './movers'
import { SOLIDS } from './texindex.ts'
import type { Built } from './mesh.ts'
import type { Ctx } from './types'
type N = any
const { abs, Break, clamp, dot, exp, exp2, log2, float, floor, fract, If, int, ivec2, length, Loop, max, min, mix, normalize, select, smoothstep, step, texture, uniform, uniformArray, renderGroup, vec2, vec3, vec4 } = TSL as N
const sat = (x: N): N => clamp(x, 0, 1)
/** Share of a stretch of width `w` round `x` that is filled, when each unit is filled from 0 to `fill`: a mean, so nothing flickers far off. */
const bars = (x: N, fill: N, w: N): N => { const o = max(w, 0.001), I = (t: N) => floor(t).mul(fill).add(min(fract(t), fill)); return sat(I(x.add(o.mul(0.5))).sub(I(x.sub(o.mul(0.5)))).div(o)) }
const setup = <T extends Texture>(t: T, soft: boolean): T => { t.magFilter = t.minFilter = soft ? LinearFilter : NearestFilter; t.wrapS = t.wrapT = ClampToEdgeWrapping; t.generateMipmaps = false; t.colorSpace = NoColorSpace; t.unpackAlignment = 1; t.needsUpdate = true; return t }
const plane = (px: Uint8Array, w: number, h: number, soft: boolean) => setup(new DataTexture(px as N, w, h, RGBAFormat, UnsignedByteType), soft)
const pile = (px: Uint8Array, w: number, h: number, n: number) => { const t = new DataArrayTexture(px as N, w, h, n); t.format = RedFormat; t.type = UnsignedByteType; return setup(t as unknown as Texture, true) }

/** Uniforms and noise the city's materials have anyway. */
export interface Light { night: N; late: N; haze: N; hazeK: N; sunDir: N; sun: N; floor: N; rnd: N; wx: N }
export interface Ray {
  /** where the mirror is, and the mirrored direction */ p: N; r: N; /** how steeply the ray leaves the wall: dot of ray and wall */ lift: N; /** metres from the eye */ dist: N; /** metres above the street */ above: N
  /** the sky in that direction, and what lies on the horizon there */ sky: N; land: N; /** light from the whole sky on the mirror's wall */ irr: N; /** spread of the mirrored picture in radians */ blur?: N; /** longest walk */ steps: N; /** houses in one mean colour, no lit rooms, nobody on the street */ plain?: boolean
}
const REACH = 450
/** How many vehicles and people round the rider low glass can mirror, and from how far away. */ const MANY = 16, ROUND = 42
/** guess: for vehicles the traffic does not know (`paintOf`), the usual shares: white, silver, grey, black, red, blue */
const PAINTS = [[0.72, 0.72, 0.7], [0.72, 0.72, 0.7], [0.72, 0.72, 0.7], [0.45, 0.46, 0.47], [0.45, 0.46, 0.47], [0.1, 0.1, 0.11], [0.03, 0.03, 0.03], [0.34, 0.03, 0.03], [0.04, 0.08, 0.24]], SHIRTS = [[0.5, 0.5, 0.48], [0.1, 0.17, 0.32], [0.3, 0.08, 0.07], [0.06, 0.07, 0.09], [0.42, 0.33, 0.18], [0.12, 0.22, 0.12]]

export class CityMirror {
  private map: N = texture(plane(new Uint8Array([255, 0, 0, 0]), 1, 1, true)); private looks: N = texture(plane(new Uint8Array(LOOKS * 12), LOOKS, 3, false)); private stack: N = texture(pile(new Uint8Array(STACK.n).fill(255), 1, 1, STACK.n))
  /** 0 until the map is in, then up to 1 in a second */ on = (uniform(0) as N).setGroup(renderGroup)
  private pixel = (uniform(0.0008) as N).setGroup(renderGroup); private roof = (uniform(170) as N).setGroup(renderGroup)
  /** x, z, sine and cosine of the heading */ private where = Array.from({ length: MANY }, () => new Vector4()); /** half length, half width, height, foot */ private size = Array.from({ length: MANY }, () => new Vector4()); /** colour; kind: 0 person, 1 two-wheeler, 2 car, 3 bus or lorry */ private kind = Array.from({ length: MANY }, () => new Vector4())
  private whereU = (uniformArray(this.where as N, 'vec4') as N).setGroup(renderGroup); private sizeU = (uniformArray(this.size as N, 'vec4') as N).setGroup(renderGroup); private kindU = (uniformArray(this.kind as N, 'vec4') as N).setGroup(renderGroup); private many = (uniform(0, 'int') as N).setGroup(renderGroup); private pick = new Int32Array(MANY); private off = new Float32Array(MANY)
  private u: Light; private got: CityMap | null = null; private roofs: Uint8Array | null = null; private cell = -1; private asked = false; private fresh: Texture[] = []; private piled: DataArrayTexture | null = null; private layer = 0
  /** what loading cost, in ms */ times: Record<string, number> = {}
  constructor(u: Light) { this.u = u }

  /** real colour of a vehicle by its number in the list of movers; fetched with the map, so nothing here depends on the traffic being there */ private paintOf: ((id: number, out: number[]) => boolean) | null = null; private paint = [0, 0, 0]
  private kept: { m: Mesh; b: Built; glass: boolean }[] = []
  /** Far twin of a landmark, for the map: kept here, as the drawing side lets go of its numbers once they are on the graphics card. */
  keep(m: Mesh, b: Built, glass: boolean) { if (!this.asked) this.kept.push({ m, b, glass }) }
  /** Fetches and bakes in a worker; the first ride does not wait for it. */
  load(ctx: Ctx) {
    if (this.asked) return; this.asked = true; import('../traffic/api').then(a => { this.paintOf = a.paintOf }).catch(() => {}); const g = ctx.ground, t0 = performance.now(), w = new Worker(new URL('./citymap.worker.ts', import.meta.url), { type: 'module', name: workerName('citymap') })
    w.onmessage = (e: MessageEvent<CityMap & { error?: string }>) => { w.terminate(); if (e.data.error) { console.error('[glass] map:', e.data.error); return } this.got = e.data; this.times = { ...e.data.ms, worker: performance.now() - t0 } }
    w.onerror = e => { w.terminate(); console.error('[glass] map:', e.message) }
    w.postMessage({ files: { houses: ctx.assets.everywhere('world/buildings/all.json'), towers: ctx.assets.everywhere('world/towers.json'), plants: ctx.assets.everywhere('world/scatter/plants_all.bin') }, g: { x0: g.x0, z0: g.z0, nx: g.nx, nz: g.nz, step: g.step, h: g.h }, natural: SOLIDS.map(s => s.mean), models: this.kept.map(({ m, b, glass }) => ({ id: m.name.replace(/:far.*/, ''), at: m.matrixWorld.elements.slice(12, 15), glass, pos: b.pos, att: b.att, index: b.index })) }); this.kept = []
  }
  /** Once a frame. */
  tick(ctx: Ctx, dt: number) {
    const R = ctx.renderer as N, c = ctx.camera as N, m = this.got
    if (m) { // One texture a frame, so that no single frame carries all 33 MB.
      const k = this.fresh.length, t0 = performance.now(), give = (t: Texture, to: N) => { t.needsUpdate = true; R.initTexture(t); to.value = t; this.fresh.push(t); (t.image as N).data = new Uint8Array(0) } // a second version, or three.js takes it for the blank one that stood here; the copy in main memory goes
      if (k === 0) give(plane(m.looks, LOOKS, 3, false), this.looks)
      else if (k === 1) { const t = this.piled ??= pile(m.stack, STACK.w, STACK.h, STACK.n) as DataArrayTexture; t.addLayerUpdate(this.layer); t.needsUpdate = true; R.initTexture(t); if (++this.layer === STACK.n) { this.stack.value = t; this.fresh.push(t); (t.image as N).data = new Uint8Array(0) } }
      else if (k === 2) give(plane(m.map, MAP.w, MAP.h, true), this.map)
      else { this.roofs = m.roofs; this.got = null; this.fresh.length = 0; this.cell = -1 }
      this.times['upload' + k] = Math.max(this.times['upload' + k] ?? 0, performance.now() - t0)
    } else if (this.roofs && this.on.value < 1) this.on.value = Math.min(1, this.on.value + dt)
    if (this.on.value > 0) this.crowd(ctx)
    this.pixel.value = 2 * Math.tan((c.fov ?? 60) * Math.PI / 360) / Math.max(1, R.domElement?.height ?? 900)
    if (this.roofs) { // Highest roof within reach: above that a ray only meets the sky.
      const W = Math.ceil(MAP.w * STEP / COARSE), H = this.roofs.length / W, i = Math.floor((c.position.x - MAP.x0) / COARSE), j = Math.floor((c.position.z - MAP.z0) / COARSE)
      if (j * 1000 + i !== this.cell) { this.cell = j * 1000 + i; let top = 0; for (let b = Math.max(0, j - 14); b <= Math.min(H - 1, j + 14); b++) for (let a = Math.max(0, i - 14); a <= Math.min(W - 1, i + 14); a++) top = Math.max(top, this.roofs[b * W + a]); this.roof.value = top / HIGH.per + HIGH.lo + 1 }
    }
  }

  /** The rider and the nearest of what moves, for glass at street level. */
  private crowd(ctx: Ctx) {
    const M = ctx.movers, d = M.d, S = M.stride, me = ctx.player; let n = 0
    M.each(me.x, me.z, ROUND, i => { const o = i * S, q = (d[o] - me.x) ** 2 + (d[o + 2] - me.z) ** 2; if (q > ROUND * ROUND || d[o + 9] === MOVER.PROP || (n === MANY - 1 && q >= this.off[n - 1])) return; let k = n < MANY - 1 ? n++ : n - 1; while (k > 0 && this.off[k - 1] > q) { this.off[k] = this.off[k - 1]; this.pick[k] = this.pick[k - 1]; k-- } this.off[k] = q; this.pick[k] = i })
    const put = (k: number, x: number, y: number, z: number, h: number, hl: number, hw: number, H: number, c: number[], kind: number) => { this.where[k].set(x, z, Math.sin(h), Math.cos(h)); this.size[k].set(hl, hw, H, y); this.kind[k].set(c[0], c[1], c[2], kind) }
    for (let k = 0; k < n; k++) { const o = this.pick[k] * S, m = d[o + 10], id = d[o + 11] | 0, kind = d[o + 9] !== MOVER.VEHICLE ? 0 : m < 420 && d[o + 5] < 0.5 ? 1 : m < 3500 ? 2 : 3, auto = kind === 2 && d[o + 5] < 0.8; put(k, d[o], d[o + 1], d[o + 2], d[o + 3], d[o + 4], d[o + 5], d[o + 6], kind > 1 && this.paintOf?.(id, this.paint) ? this.paint : auto ? [0.6, 0.38, 0.02] : kind > 1 ? PAINTS[(id * 7) % PAINTS.length] : SHIRTS[(id * 5) % SHIRTS.length], kind) }
    if (me.mode !== 'free') put(n++, me.x, me.y, me.z, me.heading * Math.PI / 180, me.mode === 'walk' ? 0.25 : 0.95, 0.27, 1.68, [0.05, 0.14, 0.13], me.mode === 'walk' ? 0 : 1)
    this.many.value = n
  }

  private uv(q: N, w: number, h: number, s: number): N { return q.sub(vec2(MAP.x0, MAP.z0)).div(vec2(w * s, h * s)) }
  /** x: metres to the nearest wall, y: height of ground and trees */
  private near(q: N): N { const c = this.map.sample(this.uv(q, MAP.w, MAP.h, STEP)).level(0); return vec2(c.x.mul(255 / DIST.per).add(DIST.lo), c.y.mul(255 / HIGH.per).add(HIGH.lo)) }
  /** x: height of the roof, y: number of the look; not blended with the neighbours */
  private house(q: N): N { const i = clamp(floor(q.sub(vec2(MAP.x0, MAP.z0)).div(STEP)), vec2(0), vec2(MAP.w - 1, MAP.h - 1)), c = this.map.load(ivec2(int(i.x), int(i.y))); return vec2(c.z.mul(255 / HIGH.per).add(HIGH.lo), c.w.mul(255)) }
  /** number of the highest rung below y */ private rungAt(y: N): N { return clamp(floor(log2(max(y.sub(STACK.base).mul(STACK.grow).add(1), 0.4)).mul(3).add(1)), 0, STACK.n - 1) }
  private far(q: N, k: N): N { return this.stack.sample(this.uv(q, STACK.w, STACK.h, STACK.step)).depth(int(k)).level(0).x.mul(255 / STACK.per) }

  /**
   * For wet ground: what stands behind point `p` in direction `r` (upwards), houses in their mean colour and trees. Colour, and in w the share that is not sky; take it times
   * `on`, and call it inside an If where it shows. `sky` and `irr` as in Ray.
   */
  behind(p: N, r: N, { dist, sky, irr, steps = 6 }: { dist: N; sky: N; irr: N; steps?: number }): N { return this.trace({ p, r, lift: float(1), dist, above: float(0.1), sky, land: sky, irr, steps, plain: true }) }

  /** Colour and, in w, the share of it that is not sky. */
  trace({ p, r, lift, dist, above, sky, land, irr, blur, steps, plain }: Ray): N {
    const u = this.u, flat = max(length(r.xz), 0.03).toVar(), dir = r.xz.div(flat).toVar(), up = r.y.div(flat).toVar(), cone = this.pixel.add(blur ?? 0).toVar(), street = p.y.sub(above).toVar()
    const floorAt = select(up.lessThan(-0.002), max(above, 0.05).div(max(up.negate(), 0.002)), float(REACH)).toVar(), last = min(select(up.greaterThan(0.02), this.roof.sub(p.y).div(max(up, 0.02)), float(REACH)), min(floorAt, REACH)).toVar()
    // The walk. Each step is as long as two free circles that still touch may lie apart; how fast the free space grows or shrinks along the ray is taken from the last step.
    // (After Balint and Valasek, "Accelerating sphere tracing", 2018.) Close to a wall it aims for the wall itself.
    const L = clamp(lift.div(flat), 0.02, 0.95).toVar(), s = clamp(max(dist.mul(cone), 0.3).mul(1.5).add(3).div(L), 1.5, 24).toVar(), deep = float(-9).toVar(), free = float(0).toVar(), hit = float(0).toVar(), hs = float(0).toVar(), hd = float(0).toVar(), leaf = float(0).toVar(), ls = float(0).toVar()
    const was = float(0).toVar(), wc = float(0).toVar(), m = min(L, 0.5).toVar(), start = float(1).toVar(), from = float(0).toVar()
    Loop(steps, () => {
      If(s.greaterThan(last).or(leaf.greaterThan(1.2)).or(hit.greaterThan(0.97)), () => { Break() });
      const q = p.xz.add(dir.mul(s)).toVar(), y = p.y.add(up.mul(s)).toVar(), k = this.rungAt(y).toVar(), t = this.far(q, k).toVar(), low = y.sub(street).lessThan(14).toVar(), d = float(99).toVar(), top = float(-99).toVar()
      If(t.lessThan(8).or(low), () => { const a = this.near(q).toVar(); d.assign(a.x); top.assign(a.y) })
      const c = max(t, select(d.lessThan(90), d, -99)).toVar()
      // The two circles do not touch: something may stand between them. Back to the edge of the first.
      If(was.greaterThan(max(c, 0).add(wc).add(0.6)), () => { s.subAssign(was.sub(max(wc, 0.8))); was.assign(0); m.assign(-1) })
        .ElseIf(start.greaterThan(0.5).and(d.lessThan(-0.5)).and(s.greaterThan(3)), () => { s.assign(min(s.mul(0.3), 2.5)); start.assign(0); m.assign(0) })
        .Else(() => {
          start.assign(0); m.assign(select(was.greaterThan(0), clamp(c.sub(wc).div(max(was, 0.1)), -1, 0.5), m))
          const w = max(s.add(dist).mul(cone), 0.3).toVar(), wall = d.lessThan(w.mul(1.5)).and(t.lessThan(w.mul(1.5).add(0.5))).toVar(), aim = m.lessThan(-0.25).and(c.lessThan(10)).and(d.lessThan(90)).toVar(), go = max(c.mul(1.9).div(m.oneMinus()), 0.8).toVar()
          If(aim, () => { go.assign(min(max(c, 0).div(m.negate()), c.mul(4)).add(0.4)) })
          If(up.lessThan(0).and(t.greaterThan(d)), () => { go.assign(min(go, max(y.sub(select(k.lessThan(0.5), -99, exp2(k.sub(1).div(3)).sub(1).div(STACK.grow).add(STACK.base))).div(max(up.negate(), 0.001)), 1.2))) })
          If(wall, () => {
            const v = sat(this.house(q.add(dir)).x.sub(y).div(w).add(0.5)).mul(sat(float(1.5).sub(d.div(w)))).mul(free).toVar(); If(v.greaterThan(hit), () => { hit.assign(v); hs.assign(s); hd.assign(d) })
            go.assign(select(v.lessThan(0.03).and(free.greaterThan(0.5)), 8, max(abs(d), max(w, 1.2)))) // over the roof of a lower house in long steps
          }).Else(() => { free.assign(1) })
          If(free.lessThan(0.5), () => { go.assign(max(go, max(d.mul(2), max(2.5, select(d.lessThan(0).and(d.greaterThan(-12)), min(float(0.5).sub(d).div(L), 60), 0))))) }) // the drawn wall may stand a few metres inside that of the map
          If(low, () => { const over = top.sub(y).toVar(); go.assign(min(go, max(s.mul(0.5).add(3.5), over.mul(-1.5)))); If(over.greaterThan(-1), () => { const crown = smoothstep(1.2, 2.8, y.sub(street)).toVar(); ls.assign(select(ls.greaterThan(0), ls, s)); deep.assign(max(deep, over.sub(crown.oneMinus().mul(9)))); leaf.addAssign(max(min(over, 3), 0).mul(go).mul(crown.mul(0.12).add(0.02))) }) })
          was.assign(select(go.greaterThan(c).and(wall.not()).and(aim.not()), go, 0)); wc.assign(c); from.assign(s); s.addAssign(go)
        })
    })
    // Out of steps while nearing something: take it that the free space goes on shrinking as it did, and look whether a wall high enough stands there. Halves what is missed.
    const more = wc.div(max(m.negate(), 0.05)).toVar()
    If(s.lessThan(last).and(hit.lessThan(0.5)).and(leaf.lessThan(1.2)).and(m.lessThan(-0.05)).and(more.lessThan(60)), () => { const s2 = from.add(max(more, 0)).toVar(), q = p.xz.add(dir.mul(s2)).toVar(), d = this.near(q).x.toVar(); If(d.lessThan(3).and(this.house(q.add(dir.mul(max(d, 0).add(1)))).x.greaterThan(p.y.add(up.mul(s2)))), () => { hit.assign(1); hs.assign(s2); hd.assign(d) }) })
    // Sky, the haze on the horizon, or the street.
    const down = step(floorAt, s).mul(step(floorAt, REACH - 1)).mul(hit.oneMinus()), out = vec3(sky).toVar(), solid = max(hit, down).toVar(), lost = step(s, last).mul(smoothstep(0.35, 0.12, up)), fog = (path: N): N => exp(path.mul(u.hazeK).negate())
    out.assign(mix(out, land, lost.mul(hit.oneMinus())))
    const wallAt = select(hit.greaterThan(0.5), hs, float(1e4)).toVar(), road = u.floor.mul(vec3(0.075, 0.07, 0.064)).add(vec3(0.95, 0.72, 0.42).mul(u.night).mul(0.02)); out.assign(mix(out, mix(u.haze, road, fog(floorAt.div(flat))), down))
    If(hit.greaterThan(0.01), () => {
      // The wall's direction from the slope of the map, a little inside where it is even; then the exact point on the wall. In a slab so thin that the slope of its far side
      // counts too there is no telling: it faces the ray, or it would flicker from pixel to pixel.
      const e = p.xz.add(dir.mul(hs.add(2.4))).toVar(), at = (x: number, z: number): N => vec2(x, z).mul(this.near(e.add(vec2(x * STEP, z * STEP))).x), g = at(0, 1).add(at(0.866, -0.5)).add(at(-0.866, -0.5)).toVar(), n = normalize(mix(dir.mul(-3), g, smoothstep(1, 2, length(g)))).toVar(), into = max(dot(n, dir).negate(), 0.15).toVar()
      wallAt.assign(select(hit.greaterThan(0.5), hs.add(hd), float(1e4))); const s1 = max(hs.add(clamp(hd.div(into), -9, 9)), 0.5).toVar(); s1.assign(max(s1.add(clamp(this.near(p.xz.add(dir.mul(s1))).x.div(into), -4, 4)), 0.5))
      const q = p.xz.add(dir.mul(s1)).toVar(), y = p.y.add(up.mul(s1)).toVar(), h = this.house(q.add(dir)).toVar(), row = (k: number): N => this.looks.load(ivec2(int(h.y.add(0.5)), int(k))), A = row(0).toVar(), B = row(1).toVar(), C = row(2).toVar(), wall = A.xyz.mul(A.xyz).toVar(), hue = B.xyz.mul(B.xyz).toVar(), fl = max(A.w.mul(8), 2.5).toVar(), bay = max(B.w.mul(8), 0.8).toVar(), path = s1.div(flat).toVar(), w = path.add(dist).mul(cone).toVar()
      // Panes are counted along one of four fixed directions 45 degrees apart: along the wall itself the count would tremble with its angle. They change where hardly a wall of this city stands (31 degrees and every 45 on: 1 in 12 of the facade area within 4 degrees).
      const turn = (v: N): N => vec2(v.x.mul(0.989).add(v.y.mul(0.1478)), v.y.mul(0.989).sub(v.x.mul(0.1478))), tn = turn(vec2(n.y.negate(), n.x)).toVar(), tq = turn(q).toVar(), U = select(abs(tn.y).lessThan(abs(tn.x).mul(0.414)), tq.x, select(abs(tn.x).lessThan(abs(tn.y).mul(0.414)), tq.y, select(tn.x.mul(tn.y).greaterThan(0), tq.x.add(tq.y), tq.x.sub(tq.y)).mul(0.707))).div(bay).toVar(), V = h.x.sub(1.1).sub(y).div(fl).toVar(), wv = w.div(fl).toVar(), pane = plain ? C.x.mul(C.y).toVar() : bars(U, C.x, w.div(into).div(bay)).mul(bars(V.sub(0.12), C.y, wv)).mul(sat(V.div(max(wv, 0.02)).add(0.5))).toVar()
      const sx = u.sunDir.xz, nl = max(dot(n, sx), 0).toVar(), lamp = exp(max(y.sub(street), 0).mul(-0.13)).mul(u.night), shade = smoothstep(0, 7, this.far(q.add(n.mul(3)).add(sx.mul(20)), this.rungAt(y.add(u.sunDir.y.mul(20))))), open = smoothstep(-2, 16, y.sub(street)).mul(0.5).add(0.5), light = irr.mul(open).add(u.sun.mul(nl).mul(shade).mul(1 / Math.PI)).add(vec3(1, 0.72, 0.42).mul(lamp).mul(0.16)).toVar()
      const cell: N = u.rnd.load(ivec2(int(floor(U.div(3)).add(h.y.mul(7))).bitAnd(127), int(floor(V).add(h.y.mul(3))).bitAnd(127))), storey: N = u.rnd.load(ivec2(int(floor(V).add(h.y.mul(5))).bitAnd(127), int(77))), office = step(0.3, C.z), share = C.w.mul(mix(u.late.y, u.late.x, office)).toVar(), lit = step(cell.x, mix(share, sat(share.sub(storey.x).mul(3).add(0.5)).mul(step(0.01, share)), office))
      const rooms = plain ? vec3(1, 0.9, 0.76).mul(share).mul(u.night).mul(0.34) : mix(vec3(1, 0.7, 0.4), vec3(1, 0.93, 0.84), step(0.3, storey.y)).mul(mix(share, lit, smoothstep(0.9, 0.3, wv))).mul(u.night).mul(0.34)
      const top = max(max(hue.x, max(hue.y, hue.z)), 0.03), glass = sky.mul(hue.div(top).mul(0.5).add(0.5)).mul(C.z.mul(C.z).mul(0.55).add(0.1)).add(hue.mul(light).mul(0.25)).add(rooms), col = mix(mix(wall, vec3(dot(wall, vec3(0.3, 0.6, 0.1))), 0.25).mul(light), glass, pane)
      const roof = vec3(0.24, 0.22, 0.2).mul(irr.add(u.sun.mul(u.sunDir.y).mul(1 / Math.PI))); out.assign(mix(out, mix(u.haze, select(y.greaterThan(h.x.add(0.4)), roof, col), fog(path)), hit)); ls.assign(select(ls.lessThan(s1), ls, float(1e4)))
    })
    // Crowns: the map knows how high they are, noise frays the outline and gives light and dark; below two metres one sees through between the trunks.
    If(deep.greaterThan(-1).and(ls.lessThan(9e3)), () => {
      const q = p.xz.add(dir.mul(ls)), y = p.y.add(up.mul(ls)), side = dot(q, vec2(dir.y.negate(), dir.x)).toVar(), a: N = u.wx.sample(vec2(side.mul(0.05), y.mul(0.05))).level(0).toVar(), b: N = u.wx.sample(vec2(side.mul(0.31).add(0.3), y.mul(0.27))).level(log2(max(ls.div(flat).add(dist).mul(cone).mul(80), 1))).toVar(), c = smoothstep(0, 0.7, deep.add(a.x.sub(0.5).mul(1.6)).add(b.x.sub(0.5).mul(2.6))).mul(sat(leaf.mul(3).add(step(deep, 0.4)))).toVar()
      const green = mix(vec3(0.034, 0.05, 0.016), vec3(0.1, 0.13, 0.042), sat(a.x.mul(0.5).add(b.x.mul(1.2)).sub(0.4))).mul(mix(float(1.3), float(0.65), sat(deep.mul(0.22)))).mul(irr.mul(0.8).add(u.sun.mul(0.1))).add(vec3(1, 0.72, 0.42).mul(u.night).mul(0.012)); out.assign(mix(out, mix(u.haze, green, fog(ls.div(flat))), c)); solid.assign(max(solid, c))
    })
    // Who drives, rides and walks past, for glass near the street: boxes with a cabin, wheels and lamps, each where it really is.
    if (!plain) If(above.lessThan(6).and(dist.lessThan(70)), () => {
      const best = min(floorAt, wallAt).toVar(), look = vec4(0).toVar(), part = vec3(0).toVar(), cover = float(0).toVar(), away = select(leaf.greaterThan(0.6), ls, float(1e4))
      Loop({ start: int(0), end: this.many, type: 'int' } as N, ({ i }: N) => {
        const P = this.whereU.element(i).toVar(), Z = this.sizeU.element(i).toVar(), c = P.xy.sub(p.xz).toVar(), a = vec2(P.w, P.z), f = vec2(P.z, P.w.negate()), o = vec2(dot(c, a), dot(c, f)).toVar(), d0 = vec2(dot(dir, a), dot(dir, f)).toVar(), d = select(abs(d0).lessThan(1e-3), vec2(1e-3), d0).toVar(), half = Z.yx, t1 = o.sub(half).div(d).toVar(), t2 = o.add(half).div(d).toVar(), a1 = min(t1, t2), a2 = max(t1, t2), go = max(a1.x, a1.y).toVar(), out1 = min(a2.x, a2.y)
        If(go.lessThan(out1).and(go.greaterThan(0.4)).and(go.lessThan(best)), () => {
          const y = p.y.add(up.mul(go)).sub(Z.w).div(Z.z).toVar(), K = this.kindU.element(i).toVar(), m = d.mul(go).sub(o).div(half).toVar(), w = max(go.add(dist).mul(cone).mul(1.5), 0.03).div(Z.z), edge = sat(y.oneMinus().div(w).add(0.5)).toVar()
          // Cars narrow above the bonnet; a rider sits upright on a low machine.
          const long = abs(m.y), slim = select(K.w.lessThan(0.5), float(1), select(K.w.lessThan(1.5), mix(float(1), float(0.36), smoothstep(0.45, 0.6, y)), select(K.w.lessThan(2.5), mix(float(1), float(0.62), smoothstep(0.52, 0.66, y)).sub(smoothstep(0.7, 1, y).mul(0.12)), float(1)))); edge.mulAssign(sat(slim.sub(long).mul(Z.x).div(w.mul(Z.z)).add(0.5)))
          If(edge.greaterThan(0.4).and(y.greaterThan(-0.02)), () => { best.assign(go); look.assign(K); part.assign(vec3(m.x, y, m.y)); cover.assign(edge) })
        })
      })
      If(cover.greaterThan(0).and(best.lessThan(away)), () => {
        const y = part.y, car = step(1.5, look.w), lit = irr.mul(0.75).add(u.sun.mul(0.07)), pane = car.mul(smoothstep(0.5, 0.56, y)).mul(smoothstep(0.93, 0.86, y)), low = smoothstep(mix(float(0.42), float(0.2), car), mix(float(0.3), float(0.13), car), y), body = mix(mix(look.rgb, vec3(0.03), low), vec3(0.02), pane).mul(lit).add(sky.mul(pane.mul(0.25).add(car.mul(0.05)))).add(vec3(1, 0.72, 0.42).mul(u.night).mul(look.rgb).mul(0.06)).toVar()
        const e = vec2(abs(part.x).sub(select(look.w.lessThan(1.5), 0, 0.72)).mul(1.1), y.sub(select(look.w.lessThan(1.5), 0.5, select(look.w.lessThan(2.5), 0.42, 0.24))).mul(1.4)), face = smoothstep(0.93, 0.99, abs(part.z)).mul(step(0.5, look.w)), spot = exp(dot(e, e).mul(-60)).mul(face).mul(u.night); body.addAssign(select(part.z.greaterThan(0), vec3(5, 4.6, 3.9), vec3(1.1, 0.04, 0.03)).mul(spot))
        out.assign(mix(out, body, cover)); solid.assign(max(solid, cover))
      })
    })
    return vec4(out, solid)
  }
}
