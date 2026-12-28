// Puts the placed things into the world as tiles come and go, and gives them their life: collision, opening hours, shutters, booms, lamps, knocks.
import { MIYAPUR } from '../districts/active.ts'
import { PROPS, PROP0 } from '../core/kinds'
import { MOVER } from '../core/movers'
import type { Ctx, TileKey } from '../core/types'
import { own, type Gate, type Place, type Seat, type Stall } from './api'
import { NAME0, PIC } from './atlas-layout'
import { Bodies } from './bodies'
import { Cables } from './cables'
import type { Field } from './field'
import { landmarkLamps, type Lot } from './landmark-lamps'
import { darkRun, dusk, moment, paintLamps, TWIN, type Lamp } from './lightgrid'
import type { Meta } from './meta'
import { boardNames, Packed, type Row } from './pack'
import { SignalPosts } from './signals'
import { sitePicture } from './site-art'
interface Shop extends Stall { /** in which half of the tile's list it stands */ part: 0 | 1; /** seconds until the shutter comes down: the seller goes out first */ lag: number; i: number; kind0: number; with: number[]; roll: number; shut: number; keep: boolean; rnd: number; lamps: Lamp[]; r: number; /** half width and half depth of its body */ hw: number; hd: number; cool: number; spill: Meta['spill'] }
interface Boom extends Gate { arm: number; ax: number; az: number; ah: number; len: number; hold: number; wait: number; solid: boolean; want: number; /** a vehicle stood before it at the last look, eight frames apart */ car: boolean }
/** ids, lamps, seats and stops are kept by part (0 seen from afar, 1 the rest), because part 1 comes and goes while part 0 stays. */
interface Tile { ids: number[][]; shops: Shop[]; booms: Boom[]; lamps: Lamp[][]; seats: Seat[][]; stops: Seat[][]; /** how near it is wanted now: 0 all, 1 only part 0 */ lod: number; /** which parts stand complete */ done: boolean[]; /** goes up whenever part 1 is cleared, so that a filling under way knows it is out of date */ gen: number; /** the one filling under way */ busy: Promise<void> | null }
/** places along the machine, metres before the rider */ const NOSE = [1.1, 0.7, 0.2, -0.3, -0.8]
const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s) }, D = Math.PI / 180, breath = () => new Promise<void>(f => setTimeout(f, 0))
/** local (right, back) at heading h, in the world */ const at = (x: number, z: number, h: number, lx: number, lz: number): [number, number] => { const s = Math.sin(h * D), c = Math.cos(h * D); return [x + lx * c - lz * s, z + lx * s + lz * c] }
/** half size of what is solid, along x (0) or z (1) */ const ext = (M: Meta, k: 0 | 1) => (M.solid ?? []).reduce((m, s) => Math.max(m, Math.abs(s[k]), s.length > 4 ? Math.abs(s[k + 2]) : 0), 0)
const STOOLS = new Set(['stool', 'chair']), SEATS = new Set(['bench', 'bench_stone']), HIDE = new Set(['stool', 'chair', 'crate', 'bottle_crate', 'water_can', 'gas_cyl', 'carton', 'sack', 'basket', 'bucket', 'coconut'])
export class Town {
  tiles = new Map<string, Tile>(); private F: Field; private wires: Cables; private posts = new SignalPosts(); bodies: Bodies; private lampAt = { x: 1e9, z: 1e9, n: -1, on: false, hour: 99, t: 0, /** the clock runs (T key): the lamps follow within a second or so, and finish that even if the run ends before */ quick: false }; private lampVer = 0; ms = { lamps: 0, tile: 0 }; private all: Promise<Packed[]> | null = null; private fails = 0; private wait = 2; private t = 0; private spilled: { i: number; t: number }[] = []; private frame = 0
  private ctx: Ctx
  constructor(ctx: Ctx, F: Field) { this.ctx = ctx; this.F = F; this.wires = new Cables(ctx); this.bodies = new Bodies(F) }
  get cables() { return this.wires.n }
  /** The pack is read once; when that fails it is read again at the next asking. */
  private load(t: TileKey) { const all = this.all ??= Promise.all([this.ctx.assets.eachBin('world/scatter/props.bin'), this.ctx.assets.each<{ names: [string, string, string?][] }>('world/scatter/props_names.json').catch(() => [])]).then(([l, names]) => { const { number } = boardNames(names.map(q => q?.names)); return l.flatMap((b, i) => b ? [new Packed(b, this.ctx.roads.from[i] ?? undefined, i ? number[i] : null)] : []) }); return all.then(p => { this.fails = 0; return p.flatMap(q => q.rows(t.key)) }, e => { if (this.all === all) { this.all = null; console.warn(`[props] props.bin did not load, again in ${this.wait = Math.min(30, 2 ** ++this.fails)} s:`, String(e)) } return null }) }
  async tile(t: TileKey, on: boolean) {
    const lod = !on || t.lod === 2 ? 9 : t.lod, old = this.tiles.get(t.key); if (lod === 9) { if (old) this.drop(t.key, old, 0); return }
    const T: Tile = old ?? { ids: [[], []], shops: [], booms: [], lamps: [[], []], seats: [[], []], stops: [[], []], lod, done: [false, false], gen: 0, busy: null }; if (old && T.lod !== lod && lod !== 0) this.drop(t.key, T, 1); T.lod = lod; this.tiles.set(t.key, T)
    return T.busy ??= this.work(t, T)
  }
  /** Brings a tile to what is wanted, one part after the other, however often that changes meanwhile. Only one of these runs for a tile. */
  private async work(t: TileKey, T: Tile) {
    const dead = () => this.tiles.get(t.key) !== T
    try {
      const rows = await this.load(t); if (!rows) { setTimeout(() => { if (!dead()) T.busy ??= this.work(t, T) }, this.wait * 1000); return }
      while (!dead()) { const part = !T.done[0] ? 0 : T.lod === 0 && !T.done[1] ? 1 : -1; if (part < 0) return; const gen = T.gen, late = () => dead() || (part === 1 && T.gen !== gen); await this.fill(t.key, T, rows, part as 0 | 1, late); if (!late()) T.done[part] = true }
    } finally { T.busy = null }
  }
  /** Part 0: what is seen from afar. Part 1: the rest, with collision and life. */
  private async fill(key: string, T: Tile, rows: Row[], part: 0 | 1, dead: () => boolean) {
    const F = this.F, S = this.ctx.solids, ids = T.ids[part], wires: Row[] = [], posts: any[] = [], small: { i: number; x: number; z: number; n: string }[] = []; let c = performance.now(); if (part) S.begin('props:' + key)
    for (let q = 0; q < rows.length; q++) {
      if ((q & 127) === 127 && performance.now() - c > 1.2) { S.end(); this.ms.tile = Math.max(this.ms.tile, performance.now() - c); await breath(); if (dead()) return; c = performance.now(); if (part) S.begin('props:' + key) }
      const r = rows[q], n = PROPS[r[0] - PROP0] as string; if (n === 'wire') { if (!part === r[5] > 90) wires.push(r); continue }
      const k = F.id[n]; if (k === undefined) continue; const M = F.meta[k], far = (M.range?.[2] ?? (F.lib.bounds[n][1] > 5 ? 480 : 230)) > 260; if (far === !!part) { if (part) this.solid(r, M, S); if (part && n.startsWith('signal') && r[7]) { /* its lamps are set from part 0 */ } continue }
      const [, x, y, z, h, sc, seed] = r, u = hash(seed + 0.37), sig = n.startsWith('signal'), boom = n === 'boom_post', sx = !r[7] || sig || boom ? sc : r[7]; let tb = M.tintsB ? M.tintsB[Math.floor(hash(seed + 5.1) * M.tintsB.length)] : 0xffffff
      if (n === 'name_board') tb = NAME0 + (r[8] ?? 0)
      else if (n === 'gantry_panel' || n === 'dir_board') tb = PIC.gan0 + (r[8] ?? 0)
      else if (M.pics) {
        const usual = M.pics[(r[8] ?? Math.floor(u * 997)) % M.pics.length]
        tb = PIC[sitePicture(MIYAPUR, n, x, z, usual)]
      } else if (sig) tb = 1
      const dark = darkRun(n, x, z); if (dark) tb = -1 // its circuit is off: material.ts leaves the head dark
      const i = F.add(k, x, y, z, h, sc, sx, M.tints ? M.tints[Math.floor(u * M.tints.length)] : 0xffffff, tb); ids.push(i); if (part) this.solid(r, M, S); if (sig) posts.push({ i, x, z, h, node: r[7] ?? 0, edge: r[8] ?? 0 })
      if (M.lamp && !M.hours && !dark) this.lamp(T.lamps[part], r, M); if (HIDE.has(n)) small.push({ i, x, z, n }); if (SEATS.has(n)) T.seats[part].push({ x, y, z, heading: (h + 180) % 360, kind: n }); if (n.startsWith('bus_shelter')) T.stops[part].push({ x, y, z, heading: (h + 180) % 360, kind: n }); if (boom) this.boom(key, T, ids, r); if (M.hours) this.shop(key, T, part, r, i, k, M)
    }
    if (part) S.end(); if (posts.length) this.posts.add(key + part, posts); if (wires.length) this.wires.add(key + part, wires); this.lampVer++; this.ms.tile = Math.max(this.ms.tile, performance.now() - c); if (!part) return
    for (const s of small) { let b: Shop | null = null, bd = 16; for (const o of T.shops) { const d = (o.x - s.x) ** 2 + (o.z - s.z) ** 2; if (d < bd) { bd = d; b = o } } if (b) { b.with.push(s.i); if (STOOLS.has(s.n)) { const o = F.a; b.stools.push({ x: s.x, y: o[s.i * 12 + 1], z: s.z, heading: (Math.atan2(b.x - s.x, -(b.z - s.z)) / D + 360) % 360 }) } } }
    for (const s of T.shops) this.set(s, this.isOpen(s), true); own.set(key, T.shops, T.booms, T.seats.flat(), T.stops.flat())
  }
  private solid(r: Row, M: Meta, S: Ctx['solids']) {
    if (!M.solid || M.loose) return; const [, x, y, z, h, sc] = r, n = PROPS[r[0] - PROP0] as string, sx = !r[7] || n.startsWith('signal') || n === 'boom_post' || n === 'chevron' ? sc : r[7]
    for (const s of M.solid) if (s.length <= 4) { const [a, b] = at(x, z, h, s[0] * sx, s[1] * sc); S.addCircle(a, b, s[2] * sc, y - 0.5, y + s[3] * sc) } else { const [a, b] = at(x, z, h, s[0] * sx, s[1] * sc), [c, d] = at(x, z, h, s[2] * sx, s[3] * sc); S.addWall(a, b, c, d, y - 0.5 + (s[5] ?? 0), y + s[4] * sc) }
  }
  private lamp(to: Lamp[], r: Row, M: Meta) { const L = M.lamp!; const two = L.at?.length === 2; for (const o of two ? [[0, 0]] : L.at ?? [[0, 0]]) { const [a, b] = at(r[1], r[3], r[4], o[0] * r[5], o[1] * r[5]); to.push({ x: a, z: b, y: r[2] + L.h * r[5], h: L.h * r[5], p: L.p * (two ? TWIN : 1), at: moment(r[1], r[3]), rgb: L.c ?? [1, 0.95, 0.86], along: r[4] * D, long: L.long }) } }
  private shop(key: string, T: Tile, part: 0 | 1, r: Row, i: number, k: number, M: Meta) {
    const [, x, y, z, h, , seed] = r, u = hash(seed + 9.3), F = this.F, n = F.names[k], hours = [M.hours![0] + (u - 0.5), M.hours![1] + (hash(seed + 4.4) - 0.5) * 1.5] as const, P = (lx: number, lz: number, head: number): Place => { const [a, b] = at(x, z, h, lx, lz); return { x: a, y, z: b, heading: (head + 360) % 360 } }, lamps: Lamp[] = []; if (M.lamp) this.lamp(lamps, r, M)
    const s: Shop = { part, id: key + ':' + i, kind: n, x, y, z, heading: h, hours, open: true, vendor: n === 'pan_shop' ? P(0, -0.2, h + 180) : P(0.2, -1.05, h + 180), door: n === 'pan_shop' ? [P(0.7, -0.2, h + 90), P(1.5, -0.2, h + 90)] : undefined, customers: [P(-0.55, 1.25, h), P(0.35, 1.35, h), P(1.0, 1.55, h - 20)], stools: [], i, kind0: k, with: [], roll: -1, shut: 0, keep: u < 0.62 && !M.gone, rnd: u, lamps, r: F.lib.bounds[n][0], hw: ext(M, 0), hd: ext(M, 1), cool: 0, lag: 0, spill: M.spill }
    if (n === 'pan_shop') { s.roll = F.add(F.id.shutter, x, y, z, h, 1, 0.05); T.ids[part].push(s.roll); const [a, b] = at(x, z, h, 0, 0.665); this.hang(s.roll, a, y + 2.38, b, h, -Math.PI / 2) } T.shops.push(s)
  }
  /** Places a flat thing whose length runs along its own x axis, turned by `a` in its upright plane. */
  private hang(i: number, x: number, y: number, z: number, h: number, a: number) { const H = -h * D / 2, s = Math.sin(H), c = Math.cos(H), p = Math.sin(a / 2), q = Math.cos(a / 2); this.F.pose(i, x, y, z, s * p, s * q, c * p, c * q) }
  private boom(key: string, T: Tile, ids: number[], r: Row) {
    const [, x, y, z, h] = r, f = r[7] || 1, side = r[8] || 1, ah = side > 0 ? h : h + 180, F = this.F, arm = F.add(F.id.boom_arm, x, y + 1, z, ah, 1, f); ids.push(arm); const g = at(x, z, h, -side * 1.1, -0.6), b: Boom = { id: `b${Math.floor(x)}_${Math.floor(z)}` /* the same as in props_places.json */, x, y, z, heading: h, guard: { x: g[0], y, z: g[1], heading: (h + 180) % 360 }, up: 0, lift: (s = 4) => { b.hold = Math.max(b.hold, s) }, arm, ax: x, az: z, ah, len: 3.6 * f, hold: 0, wait: 0, solid: false, want: 0, car: false }; T.booms.push(b); this.bar(b, true)
  }
  private bar(b: Boom, on: boolean) { if (b.solid === on) return; b.solid = on; const S = this.ctx.solids; if (on) { const [x, z] = at(b.ax, b.az, b.ah, b.len, 0); S.begin('boom:' + b.id); S.addWall(b.ax, b.az, x, z, b.y + 0.6, b.y + 1.15); S.end() } else S.remove('boom:' + b.id) }
  private drop(key: string, T: Tile, from: 0 | 1) {
    T.gen++
    for (let p = from; p < 2; p++) { for (const i of T.ids[p]) { this.bodies.drop(i); this.F.remove(i) } T.ids[p] = []; T.lamps[p] = []; T.seats[p] = []; T.stops[p] = []; T.done[p] = false; this.wires.drop(key + p); this.posts.drop(key + p) } this.ctx.solids.remove('props:' + key); for (const b of T.booms) this.bar(b, false); T.booms = []; T.shops = T.shops.filter(s => s.part < from); for (const s of T.shops) { s.with = []; s.stools = [] } own.drop(key); this.lampVer++
    if (from === 0) this.tiles.delete(key)
  }
  private isOpen(s: Shop) { const h = this.ctx.env.hour, [a, b] = s.hours; return (h >= a && h < b) || h + 24 < b }
  private set(s: Shop, open: boolean, now = false) {
    if (!now && s.open === open) return; s.open = open; const F = this.F; for (const i of s.with) F.show(i, open)
    if (s.kind === 'tea_kiosk') { /* the hut stays; its seller, goods and light go */ } else if (s.roll < 0) { F.setKind(s.i, open || !s.keep ? s.kind0 : F.id.stall_shut); F.show(s.i, open || s.keep) } else if (now) { s.shut = open ? 0 : 1; s.lag = 0; F.stretch(s.roll, 0.05 + 1.34 * s.shut) } else s.lag = open ? 0.01 : 7
    this.lampVer++; own.touch()
  }
  update(dt: number) {
    const { ctx, F } = this, p = ctx.player, slow = (this.t += dt) > 0.5; this.frame++; if (slow) this.t = 0; this.posts.update(dt, ctx, F)
    for (const T of this.tiles.values()) {
      for (const s of T.shops) { if (slow) this.set(s, this.isOpen(s)); s.cool -= dt; if (s.roll >= 0) { const want = s.open ? 0 : 1; if (s.lag > 0) { if ((s.lag -= dt) <= 0 && s.shut !== want) this.ctx.bus.emit('sound', { id: 'shutter', x: s.x, y: s.y + 1.5, z: s.z, gain: 0.7 }) } else if (s.shut !== want) { s.shut += Math.sign(want - s.shut) * Math.min(Math.abs(want - s.shut), dt / 2.4); F.stretch(s.roll, 0.05 + 1.34 * s.shut) } } }
      for (const b of T.booms) this.gate(b, dt)
    }
    this.knock(dt); if (slow) { this.bodies.tidy(p.x, p.z, i => this.spilled.some(q => q.i === i)); this.spilled = this.spilled.filter(s => { const o = s.i * 12; if (ctx.time - s.t < 60 || (F.a[o] - p.x) ** 2 + (F.a[o + 2] - p.z) ** 2 < 1600) return true; this.bodies.drop(s.i); F.remove(s.i); return false }) }
    this.bodies.draw(); this.light(dt)
  }
  /** Arms out to 200 m move (their picture ends at 190 m). One opens for the rider within 8 m and for a vehicle any part of whose length is within 5.5 m of the middle of the arm: a 12 m bus stops with its middle 7.2 m away. */
  private gate(b: Boom, dt: number) {
    const { ctx } = this, p = ctx.player, d2 = (b.x - p.x) ** 2 + (b.z - p.z) ** 2; if (d2 > 40000) return; const [mx, mz] = at(b.ax, b.az, b.ah, b.len / 2, 0); const me = (mx - p.x) ** 2 + (mz - p.z) ** 2 < 64 && Math.abs(p.speed) < 6
    if ((this.frame & 7) === 0) { b.car = false; ctx.movers.each(mx, mz, 13, i => { const o = i * ctx.movers.stride, m = ctx.movers.d; if (b.car || m[o + 9] !== MOVER.VEHICLE || Math.abs(m[o + 1] - b.y) > 3) return; const s = Math.sin(m[o + 3]), c = -Math.cos(m[o + 3]), dx = mx - m[o], dz = mz - m[o + 2], l = Math.max(-m[o + 4], Math.min(m[o + 4], dx * s + dz * c)); b.car = (dx - l * s) ** 2 + (dz - l * c) ** 2 < 30 }) }
    // The guard needs a moment to look before the arm goes up, and lets it down when the way has been clear for a while.
    if (me || b.car) { if ((b.wait += dt) > 0.7 || b.up > 0) b.hold = Math.max(b.hold, 3) } else b.wait = 0; b.hold -= dt; const want = b.hold > 0 ? 1 : 0; if (b.want !== want) { b.want = want; if (d2 < 3600) ctx.bus.emit('sound', { id: 'hit_metal', x: b.x, y: b.y + 1, z: b.z, gain: 0.12 }) } if (b.up === want) return
    b.up += Math.sign(want - b.up) * Math.min(Math.abs(want - b.up), dt / 1.7); const e = b.up * b.up * (3 - 2 * b.up); this.hang(b.arm, b.ax, b.y + 1, b.az, b.ah, e * 82 * D); this.bar(b, b.up < 0.45)
  }
  /** Who touches what: the rider first, then cars near the rider. */
  private knock(dt: number) {
    const { ctx, F, bodies } = this, p = ctx.player, v = Math.hypot(p.vx, p.vz), M = ctx.movers
    F.looseNear(p.x, p.z, i => { if (F.flag[i] !== 1) return; const o = i * 12, a = F.a, dx = a[o] - p.x, dz = a[o + 2] - p.z; if (dx * dx + dz * dz > 100) return; const L = F.meta[F.kind[i]].loose!; if (L.m >= 5 && !bodies.has(i)) M.add(a[o], a[o + 1], a[o + 2], 2 * Math.atan2(-a[o + 5], a[o + 7]), L.h[2] * a[o + 9], L.h[0] * a[o + 9], L.h[1] * 2 * a[o + 9], 0, 0, MOVER.PROP, L.m, 900000 + i) })
    if (v > 0.5) this.hit(p.x, p.y, p.z, p.vx, p.vz, v, 0.95 + v * dt, 0.34, p.mode === 'walk' ? 75 : 170)
    if ((this.frame & 3) === 0) M.each(p.x, p.z, 40, i => { const o = i * M.stride, d = M.d; if (d[o + 9] !== MOVER.VEHICLE) return; const w = Math.hypot(d[o + 7], d[o + 8]); if (w > 1) this.hit(d[o], d[o + 1], d[o + 2], d[o + 7], d[o + 8], w, d[o + 4] + w * dt * 4, d[o + 5], d[o + 10]) })
    // The rider's machine from tail to front wheel (a person on foot: one point) against the body of each open stall, just before the two touch: a kerb in front of a stall leaves a bike with about 2.4 m/s, and that still upsets cups.
    if (v > 1.3) { const ride = p.mode !== 'walk', fx = Math.sin(p.heading * D), fz = -Math.cos(p.heading * D); for (const T of this.tiles.values()) for (const s of T.shops) {
      if (s.cool > 0 || !s.open || (s.x - p.x) ** 2 + (s.z - p.z) ** 2 > 25 || Math.abs(s.y - p.y) > 1.5) continue; const c = Math.cos(s.heading * D), n = Math.sin(s.heading * D)
      for (let q = 0; q < (ride ? NOSE.length : 1); q++) {
        const l = ride ? NOSE[q] : 0, X = p.x + fx * l - s.x, Z = p.z + fz * l - s.z, a = X * c + Z * n, b = Z * c - X * n, ex = a - Math.max(-s.hw, Math.min(s.hw, a)), ez = b - Math.max(-s.hd, Math.min(s.hd, b)), d = Math.hypot(ex, ez), va = p.vx * c + p.vz * n, vb = p.vz * c - p.vx * n, to = d > 0.01 ? -(va * ex + vb * ez) / d : v
        if (to > 1.2 && d < 0.42 + to * Math.max(dt, 1 / 60) * 1.5) { this.bash(s, to, p.vx / v, p.vz / v); break }
      } } }
  }
  private hit(x: number, y: number, z: number, vx: number, vz: number, v: number, front: number, half: number, mass: number) {
    const F = this.F, fx = vx / v, fz = vz / v
    F.looseNear(x, z, i => {
      if (F.flag[i] !== 1) return; const o = i * 12, a = F.a, L = F.meta[F.kind[i]].loose!, sc = a[o + 9], R = Math.max(L.h[0], L.h[2]) * sc, dx = a[o] - x, dz = a[o + 2] - z, al = dx * fx + dz * fz, si = -dx * fz + dz * fx; if (al > front + R || al < -front - R || Math.abs(si) > half + R * 0.9 || Math.abs(a[o + 1] - y) > 1.4) return
      const k = 1.3 * mass / (mass + L.m), r = Math.random(), s = v * k * (0.75 + 0.3 * r), out = Math.max(-1, Math.min(1, si / (half + R))) * v * 0.35, h = Math.max(0.15, L.h[1] * sc), sp = Math.min(16, v * 0.5 / h) * (r < 0.65 ? 1 : -0.7), was = this.bodies.has(i)
      const b = this.bodies.wake(i, fx * s - fz * out, 0.5 + v * 0.13 * (0.6 + r), fz * s + fx * out, fz * sp, (r - 0.5) * v * 0.9, -fx * sp); if (b && !was) this.ctx.bus.emit('sound', { id: L.snd === 'metal' || L.snd === 'bin' ? 'hit_metal' : L.snd === 'glass' ? 'cup' : 'bump_soft', x: a[o], y: a[o + 1] + 0.4, z: a[o + 2], gain: Math.min(1, 0.2 + v * 0.07) })
    })
  }
  /** The rider ran into a stall: goods tumble out and the vendor hears about it. */
  private bash(s: Shop, v: number, fx: number, fz: number) {
    const F = this.F; s.cool = 20; this.ctx.bus.emit('sound', { id: s.kind === 'tea_stall' ? 'cup' : 'fall', x: s.x, y: s.y + 0.9, z: s.z, gain: 0.9 }); let left = Math.min(16, 1 + Math.floor(v * 2))
    for (const [n, c] of s.spill ?? []) { const k = F.id[n]; if (k === undefined) continue; for (let q = 0; q < c && left > 0; q++, left--) { const a = Math.random(), b = Math.random(), [x, z] = at(s.x, s.z, s.heading, (a - 0.5) * 1.5, 0.3 + b * 0.5), M = F.meta[k], i = F.add(k, x, s.y + 1.0 + b * 0.3, z, a * 360, 1, 1, M.tints ? M.tints[Math.floor(a * M.tints.length)] : 0xffffff); this.spilled.push({ i, t: this.ctx.time }); this.bodies.wake(i, fx * v * 0.35 * a - Math.sin(s.heading * D) * (0.5 + b), 0.8 + a * 1.4, fz * v * 0.35 * a + Math.cos(s.heading * D) * (0.5 + b), b * 9 - 4, a * 8 - 4, b * 7 - 3, true) } }
    own.hit(s, v)
  }
  /** Lamps: a clock that runs up within a minute at dusk and down at dawn, and the map of their light on the ground. */
  /** Lamps of the landmarks (see landmark-lamps.ts), fetched at the first dusk. */
  lots: Lot[] | null = null
  private landmarks() { this.lots = []; void landmarkLamps(MIYAPUR ? import.meta.glob('../districts/miyapur/landmarks/*/lamps.ts') : import.meta.glob('../landmarks/*/lamps.ts'), this.ctx.ground, l => { this.lots!.push(l); this.lampVer++ }) }
  private light(dt: number) {
    const { ctx } = this, e = ctx.env, L = this.lampAt, p = ctx.player, was = dusk.value as number, jump = Math.abs(e.hour - L.hour) > 0.02; L.hour = e.hour
    if (e.night > 0.3) L.on = true; else if (e.night < 0.25) L.on = false
    if (e.skipping) L.quick = true; const d = jump ? +L.on : Math.max(0, Math.min(1, was + (L.on ? dt : -dt) / (L.quick ? 1.2 : 60))); dusk.value = d; if (d !== was && (d === 0 || d === 1 || jump)) L.n = -1
    L.t += dt; const t = performance.now(), far = (p.x - L.x) ** 2 + (p.z - L.z) ** 2 > 3600, some = d > 0 && d < 1; if (!e.skipping && d === +L.on) L.quick = false; if (!d && L.n !== -1) return
    if (L.n !== -1 && !far && !(some && L.t > (L.quick ? 0.12 : 1)) && (L.n === this.lampVer || this.frame % 20)) return
    const l: Lamp[] = [], R = 300, take = (q: Lamp) => { if (q.at! + 0.001 <= d && Math.abs(q.x - p.x) < R && Math.abs(q.z - p.z) < R) l.push(q) }; if (d) { if (!this.lots) this.landmarks(); for (const o of this.lots!) if (o.x0 < p.x + R && o.x1 > p.x - R && o.z0 < p.z + R && o.z1 > p.z - R) o.lamps.forEach(take); for (const T of this.tiles.values()) { for (const a of T.lamps) a.forEach(take); for (const s of T.shops) if (s.open) s.lamps.forEach(take) } }
    paintLamps(l, p.x + p.vx * 3, p.z + p.vz * 3); L.x = p.x; L.z = p.z; L.n = this.lampVer; L.t = 0; this.ms.lamps = performance.now() - t
  }
  after(fx: number, fz: number) { return this.wires.update(this.ctx, fx, fz) }
  fixed(dt: number) { if (this.bodies.n) this.bodies.fixed(dt, this.ctx) }
}
