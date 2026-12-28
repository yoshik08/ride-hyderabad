// People, dogs, cows and birds. sim.ts decides, render.ts draws, this file joins them to the game.
import { Quarrels } from './quarrel'
import { Blood } from './blood'
import { noses } from './wounds'
import { Vector3 } from 'three/webgpu'
import type { Ctx, System } from '../core/types'
import { MOVER } from '../core/movers'
import { areaPath, LAND } from '../districts/active.ts'
import cityData from './places.json'
import { beds, cityWorld, mergePlaces, type PlaceData } from './world'
import { ACT, Crowd, CLIP, CLIPS, GEAR, MAXP, SAY, SELLS, ST, VEH, type Rider } from './sim'
import { THING } from './gear'
import { Dolls, wraps, type Blow } from './limp'
import type { Thrown } from '../traffic/api'
import { clipTable, read, type PackData } from './pack'
import { lend, thePack } from './riders'
import { CrowdDraw, ROWS } from './render'
import { drawer } from './drawer'
import { dress } from './looks'
import { ROLE } from './day'
import { Spots } from './spots'
import { Links } from './links'
import { Animals, BEAST, BODY, MAXA } from './animals'
import { BeastDraw, box } from './beasts'
import { Talk, type Line } from './talk'
import lineData from './lines.json'
import { hypot2, hypot3 } from '../core/hypot.ts'

let C: Crowd | null = null, D: CrowdDraw | null = null, P: PackData, table: Int16Array[] = [], pivot: Float32Array, mesh = new Int16Array(MAXP), lodOf = new Uint8Array(MAXP), dressed = new Uint32Array(MAXP), blob = new Int16Array(MAXP), simMs = 0, drawMs = 0, test = '', S: Spots | null = null, A: Animals | null = null, B: BeastDraw | null = null, talk = new Talk(lineData as unknown as Line[]), nextSpots = 0, size = new Float32Array(MAXP).fill(1), jx = 1e9, jz = 1e9, said = 0, speaker = -1, things: number[][] = [], K = new Links(), L: Dolls | null = null, lid = new Uint8Array(MAXP), nose: Float32Array = new Float32Array(0), blood: Blood | null = null
const R: Rider = { x: 0, y: 0, z: 0, vx: 0, vz: 0, speed: 0, heading: 0, crash: false, free: false, cx: 0, cz: 0, fx: 0, fz: -1 }, fwd = new Vector3()
const RADIUS = [90, 115, 135, 150]

/** Where the head joint is in every row of the animation texture (x, z), for turning heads. */
function pivots(p: PackData) {
  const h = (v: number) => { const s = v & 0x8000 ? -1 : 1, e = v >> 10 & 31, m = v & 1023; return s * (e ? 2 ** (e - 15) * (1 + m / 1024) : m * 2 ** -24) }, out = new Float32Array(p.rows * 2)
  for (const s of p.skels) { const last = s.clips[s.clips.length - 1], n = last.row0 + last.n + (last.loop ? 1 : 0), jx = s.rest[15], jy = s.rest[16], jz = s.rest[17]
    for (let r = s.row0; r < s.row0 + n; r++) { const o = r * 256 + 40, q = [0, 1, 2, 3, 4, 5, 6, 7].map(k => h(p.anim[o + k])), [x, y, z, w, a, b, c, d] = q, tx = 2 * (y * jz - z * jy), ty = 2 * (z * jx - x * jz), tz = 2 * (x * jy - y * jx); out[r * 2] = jx + w * tx + y * tz - z * ty + 2 * (w * a - d * x + y * c - z * b); out[r * 2 + 1] = jz + w * tz + x * ty - y * tx + 2 * (w * c - d * z + x * b - y * a) } }
  return out
}
/** Which bodies suit a role, best tags first; the pack may grow without a change here. */
const FIT: Record<number, string[]> = { [ROLE.OFFICE]: ['office'], [ROLE.STUDENT]: ['student', 'casual'], [ROLE.WORKER]: ['worker', 'vendor', 'casual', 'rider', 'shopper'], [ROLE.FAMILY]: ['family', 'casual', 'shopper'], [ROLE.SHOPPER]: ['shopper', 'casual', 'family'], [ROLE.RIDER]: ['rider', 'casual'], [ROLE.JOGGER]: ['jogger', 'rider', 'casual', 'student'], [ROLE.ELDER]: ['elder', 'festive', 'formal'], [ROLE.VENDOR]: ['vendor', 'casual', 'elder'], [ROLE.GUARD]: ['guard', 'formal'], [ROLE.SWEEPER]: ['sweeper', 'elder', 'casual'], [ROLE.CHILD]: ['child', 'student'], [ROLE.POLICE]: ['police', 'guard', 'formal'], [ROLE.BUILDER]: ['builder', 'rider', 'casual'] }
/** Shares of the bodies we know, after docs/research/street/people.md (kurta-pyjama is rare, sarees belong to older and shop women; weights between them: guess).
 * A body that is not named here counts 10 where one of its tags fits. */
const WEAR: Record<number, Record<string, number>> = {
  [ROLE.OFFICE]: { office_m: 40, office_heavy: 22, tee_jeans: 32, kurta_m: 5, kurti: 40, salwar: 22, formal_f: 14, jeans_f: 16, saree_cotton: 7, saree_silk: 1, abaya: 3 },
  [ROLE.STUDENT]: { tee_jeans: 84, office_m: 16, kurti: 40, jeans_f: 42, salwar: 18, abaya: 6 }, [ROLE.WORKER]: { vendor: 10, tee_jeans: 40, office_heavy: 28, office_m: 14, kurta_m: 4, builder: 4, saree_cotton: 58, salwar: 28, kurti: 8, abaya: 6 },
  [ROLE.FAMILY]: { office_heavy: 34, tee_jeans: 30, office_m: 20, kurta_m: 10, elder: 6, salwar: 36, saree_silk: 14, saree_cotton: 24, kurti: 20, jeans_f: 6, abaya: 9 }, [ROLE.SHOPPER]: { tee_jeans: 44, office_m: 26, office_heavy: 22, kurta_m: 8, kurti: 34, salwar: 28, jeans_f: 20, saree_cotton: 12, saree_silk: 6, abaya: 9 },
  [ROLE.RIDER]: { delivery: 100, tee_jeans: 1 }, [ROLE.JOGGER]: { tee_jeans: 100, jeans_f: 80, kurti: 20 }, [ROLE.ELDER]: { elder: 46, office_heavy: 40, kurta_m: 14, saree_cotton: 62, saree_silk: 24, salwar: 14 }, [ROLE.VENDOR]: { vendor: 40, office_heavy: 30, tee_jeans: 22, elder: 8, saree_cotton: 100 },
  [ROLE.GUARD]: { guard: 100, office_m: 1 }, [ROLE.POLICE]: { police: 100, office_m: 1 }, [ROLE.SWEEPER]: { builder: 70, vendor: 30, sweeper: 100, saree_cotton: 1 }, [ROLE.BUILDER]: { builder: 100, tee_jeans: 1, saree_cotton: 100 }, [ROLE.CHILD]: { tee_jeans: 75, office_m: 25, jeans_f: 40, kurti: 30, salwar: 30 },
}
const KNOWN = new Set(Object.values(WEAR).flatMap(w => Object.keys(w)))
const fits = new Map<number, [number, number][]>()
/** Uniforms on the way to school and home; guess: half past seven to half past nine and three to five. */
const school = (h: number) => h > 7.5 && h < 9.5 || h > 15 && h < 17
function body(role: number, fem: number, r: number) {
  const young = role === ROLE.CHILD && P.meshes.some(m => m.tags.includes(fem ? 'girl' : 'boy')), way = young && school(C!.hour), key = role * 2 + fem + (way ? 1000 : 0); let l = fits.get(key); if (!l && young) { l = []; P.meshes.forEach((m, k) => { if (m.tags.includes(fem ? 'girl' : 'boy')) l!.push([k, m.tags.includes('school') === way ? 10 : 2]) }); fits.set(key, l) } if (!l) { l = []; const sex = fem ? 'f' : 'm'; for (let k = 0; k < P.meshes.length; k++) { const m = P.meshes[k], s = WEAR[role][m.id]; if (!m.tags.includes(sex)) continue; const w = s ?? (!KNOWN.has(m.id) && m.tags.some(t => FIT[role].includes(t)) ? 10 : 0); if (w > 0) l.push([k, w]) } if (!l.length) l.push([Math.max(0, P.meshes.findIndex(m => m.tags.includes(sex))), 1]); fits.set(key, l) }
  let t = 0; for (const e of l) t += e[1]; r *= t; for (const e of l) { r -= e[1]; if (r <= 0) return e[0] } return l[0][0]
}
function newLook(i: number, d: CrowdDraw) {
  const c = C!; dressed[i] = c.serial[i]; lodOf[i] = 9; lid[i] = 0; let seed = c.seed[i], best = 99, keep = seed; const pal = d.palette
  // nobody beside a friend or a neighbour in the same body or the same top: up to six tries, the best one stays. Uniforms are meant to be alike.
  for (let t = 0; t < 7; t++) { if (t === 6) seed = keep; mesh[i] = body(c.role[i], c.fem[i], ((seed >>> 7) % 1009) / 1009); const m = P.meshes[mesh[i]]; dress(pal, i * 64, c.role[i], !!c.fem[i], seed, m.id, m.palettes.length ? P.palettes[m.palettes[(seed >>> 13) % m.palettes.length]] : null); if (t === 6 || /guard|police|delivery|builder|sweeper/.test(m.id)) break
    let same = 0; for (let j = 0; j < c.max; j++) if (j !== i && c.st[j] && dressed[j] === c.serial[j] && (c.lead[j] === c.lead[i] || (c.x[j] - c.x[i]) ** 2 + (c.z[j] - c.z[i]) ** 2 < 50)) { const p = i * 64 + 8, q = j * 64 + 8; if (mesh[j] === mesh[i]) same++; if (pal[p + 3] === pal[q + 3] && Math.abs(pal[p] - pal[q]) + Math.abs(pal[p + 1] - pal[q + 1]) + Math.abs(pal[p + 2] - pal[q + 2]) < 40) same += 2 }
    if (same < best) { best = same; keep = seed } if (!same) break; seed = Math.imul(seed ^ 0x9e3779b9 + t, 0x85ebca6b) >>> 0 }
  fitted(i, d, seed)
}
/** Box, size and steps that go with body mesh[i]. */
function fitted(i: number, d: CrowdDraw, seed: number) {
  const c = C!, m = P.meshes[mesh[i]], sk = P.skels[m.skel], T = table[m.skel]; d.palDirty = true; box(d.data, i, m, sk.rest); if (c.child[i] && m.scale && m.tags.includes('child')) c.tall[i] = (m.scale[0] + (m.scale[1] - m.scale[0]) * ((seed >>> 3) % 101) / 100) * sk.height / 1.7; size[i] = c.tall[i] * 1.7 / sk.height
  for (let k = 0, o = i * CLIPS; k < CLIPS; k++, o++) { const q = sk.clips[T[k]]; c.stride[o] = c.clipSpeed[k] > 0 ? (q.speed || c.clipSpeed[k]) * size[i] * q.dur : 0; c.secs[o] = q.dur }
  const g = c.child[i] && !m.tags.includes('child8') ? undefined : sk.clips[T[c.child[i] ? CLIP.WALK_HAND : CLIP.WALK_LEAD]].grip; c.palm[i * 2] = g ? g[0] * size[i] : NaN; if (g) c.palm[i * 2 + 1] = g[2] * size[i]
}
/** Adds what a person has with them; everything goes into the one shared draw. */
function carry(c: Crowd, d: CrowdDraw, i: number, dist: number) {
  const G = things[mesh[i]]; if (!G) return; const g = c.gear[i], a = c.mix[i] > 0.5 ? c.ca[i] : c.cb[i], put = (t: number) => d.packet(P.pieces[G[t]], dist > 14 ? 1 : 0, i)
  if (g & GEAR.UMBRELLA && (a === CLIP.UMBRELLA || a === CLIP.UMBRELLA_WALK)) put(THING.UMBRELLA); if (g & GEAR.BACKPACK) put(THING.BACKPACK); if (g & GEAR.BAG && dist < 45) put(THING.BAG)
  if (P.meshes[mesh[i]].height < P.skels[P.meshes[mesh[i]].skel].height * 1.025) { if (c.role[i] === ROLE.BUILDER) put(THING.HELMET); else if (g & GEAR.HELMET) put(lid[i] ? lid[i] : c.act[i] !== ACT.SHELTER || c.seed[i] >>> 9 & 1 ? THING.LID : THING.VISOR) /* on foot nobody keeps the visor shut */; else if (c.role[i] === ROLE.GUARD || c.role[i] === ROLE.POLICE) put(THING.CAP) } if (dist > 26) return
  if (g & GEAR.CRATE && (a === CLIP.CARRY || a === CLIP.PACK)) { put(THING.CRATE); return }
  if (g & GEAR.LANYARD) put(THING.LANYARD); if (a === CLIP.PHONE || a === CLIP.PHONE_WALK || a === CLIP.SELFIE) put(THING.PHONE); else if (a === CLIP.CALL || a === CLIP.CALL_WALK) put(THING.CALL); else if (a === CLIP.CHAI) put(THING.CUP); else if (a === CLIP.HOLD) put(THING.SERVED); else if (a === CLIP.EAT) put(THING.PLATE)
  else if (a >= CLIP.POUR && a <= CLIP.PACK) { const t = c.mix[i] > 0.5 ? c.pa[i] : c.pb[i]; if (a === CLIP.PACK) put(THING.BOX); else if (a === CLIP.GIVE) { if (t < 0.58) put(c.anchors[c.anc[i]]?.sells === SELLS.TEA ? THING.SERVED : THING.PARCEL) } else { put(THING.KETTLE); if (t < 0.8 || t > 0.95) put(THING.GLASS); if (t > 0.29 && t < 0.63) put(THING.STREAM) } }
  else if (g & GEAR.BROOM) put(THING.BROOM)
}

/** Rows of the animation texture person i is drawn with now, and how much of the first. */
const at3 = [0, 0, 1]
function clips(c: Crowd, i: number) { const s = P.meshes[mesh[i]].skel, sk = P.skels[s], T = table[s], a = sk.clips[T[c.ca[i]]], b = sk.clips[T[c.cb[i]]], t = c.mix[i]; at3[0] = sk.row0 + a.row0 + c.pa[i] * (a.loop ? a.n : a.n - 1); at3[1] = sk.row0 + b.row0 + c.pb[i] * (b.loop ? b.n : b.n - 1); at3[2] = t * t * (3 - 2 * t); return at3 }
/** A row between two rows, as the texture is read. */
const between = (row: number, w: number): [number, number][] => { const r = Math.floor(row), f = row - r; return f > 0.001 ? [[r, w * (1 - f)], [r + 1, w * f]] : [[r, w]] }
const wrapped: boolean[] = [], cloth = (k: number) => wrapped[k] ??= wraps(P, P.meshes[k])
/** Joins limp.ts to the crowd: takes the pose as it is drawn, gives back place and heading. */
function limp(ctx: Ctx, c: Crowd, d: CrowdDraw) {
  const D = L = new Dolls({ ground: ctx.ground, solids: ctx.solids, movers: ctx.movers }), o2 = new Float32Array(2), size1 = (i: number) => size[i]
  const put = (i: number) => { const q = D.get(i)!; q.serial = c.serial[i]; c.x[i] = q.x; c.y[i] = q.y; c.z[i] = q.z; c.h[i] = q.h; q.write(d.dolls, D.row(i) * 256); d.dollDirty = true }
  c.body = {
    fling(i, hit: Blow, down) {
      if (P.name === 'standin') return false; if (dressed[i] !== c.serial[i]) newLook(i, d); const known = D.get(i); if (down && known) { known.blow(hit); return true } const q = D.take(i); if (!q) return false
      const [ra, rb, t] = clips(c, i), sk = P.skels[P.meshes[mesh[i]].skel], fl = c.floor[i]; q.wrapped = cloth(mesh[i]); q.begin(P.anim, sk, size1(i), [...between(ra, t), ...(t < 0.995 ? between(rb, 1 - t) : [])], c.yaw[i], c.x[i], c.y[i], c.z[i], c.h[i], undefined, fl); q.speed(c.vx[i], 0, c.vz[i]); q.blow(hit); q.rest = 1.1 + c.rnd() * 0.8 + 3.4 * c.hurt[i] ** 2; put(i); return true
    },
    thrown(i, w, hit) {
      const m = P.meshes[w.mesh]; if (P.name === 'standin' || !m) return false; const q = D.take(i); if (!q) return false; const sk = P.skels[m.skel], k = sk.clips.find(e => e.name === w.clip); if (!k) { D.drop(i); return false }
      mesh[i] = w.mesh; dressed[i] = c.serial[i]; lodOf[i] = 9; lid[i] = w.lid; d.palette.set(w.look.subarray(0, 64), i * 64); c.tall[i] = sk.height / 1.7; fitted(i, d, w.seed)
      q.wrapped = cloth(w.mesh); q.begin(P.anim, sk, 1, between(sk.row0 + k.row0 + (w.phase - Math.floor(w.phase)) * k.n, 1), 0, w.x, w.y, w.z, w.h, w); q.speed(w.vx, 0, w.vz); q.blow(hit); q.rest = 1.1 + c.rnd() * 0.8; put(i); return true
    },
    step(i, dt) {
      const q = D.get(i); if (!q) return true; const up = D.step(i, dt)
      if (q.stage === 2 && c.w.push(q.x, q.y, q.z, 0.26, o2)) { const l = hypot2(o2[0], o2[1]), s = Math.min(1, dt * 1.4 / (l || 1)); q.shift(o2[0] * s, o2[1] * s) } put(i); return up
    },
  }
}

/** Where the rider lies after a fall: src/bike moves the figure's own matrix there. Not published otherwise. */
let figure: { matrix: { elements: number[] } } | null | undefined
function lies(ctx: Ctx) { R.bx = R.bz = undefined; if (!R.crash) { figure = undefined; return } figure ??= ctx.scene.getObjectByName('bike-rider') as never; const e = figure?.matrix.elements; if (e && hypot2(e[12] - R.x, e[14] - R.z) < 20) { R.bx = e[12]; R.bz = e[14] } }
/** What stands on the ground with people (spots.ts): drawn as a thing of a figure that stands still and is not drawn itself. */
const SETS = 8, SET0 = ROWS - SETS; let setSeen = -1
function setPieces(ctx: Ctx, d: CrowdDraw, shade: boolean) {
  const l = S?.sets, X = d.data; if (!l) return; if (setSeen !== S!.changed) { setSeen = S!.changed; ctx.solids.remove('people-sets'); ctx.solids.begin('people-sets'); for (const q of l) { const s = Math.sin(q.h), c = -Math.cos(q.h); if (q.what === 'cycle') ctx.solids.addWall(q.x - s * 0.8, q.z - c * 0.8, q.x + s * 0.8, q.z + c * 0.8, q.y - 0.3, q.y + 1.05); else for (const [u, r] of [[0, 0.24], [0.5, 0.24]]) ctx.solids.addCircle(q.x - c * u, q.z + s * u, r, q.y - 0.3, q.y + (u ? 0.26 : 0.8)) } ctx.solids.end() }
  const sk = P.skels[0], ra = sk.row0 + sk.clips.find(q => q.name === 'idle')!.row0, m = P.meshes.findIndex(q => q.skel === 0), cam = ctx.camera.position; let k = 0
  for (const q of l) { if (k >= SETS || hypot2(q.x - cam.x, q.z - cam.z) > 70) continue; const row = SET0 + k++, o = row * 32; X.fill(0, o, o + 32); if (!shade && d.palette[row * 64] !== 255) { d.palette.fill(255, row * 64, row * 64 + 64); d.palDirty = true } X[o + 10] = pivot[ra * 2]; X[o + 11] = pivot[ra * 2 + 1]; X[o] = q.x; X[o + 1] = q.y; X[o + 2] = q.z; X[o + 3] = q.h; X[o + 4] = X[o + 5] = ra; X[o + 6] = 1; X[o + 7] = 1; X[o + 9] = 1; X[o + 12] = 1; d.packet(P.pieces[things[m][q.what === 'cycle' ? THING.CYCLE : THING.STACK]], 0, row) }
}
function draw(ctx: Ctx) {
  const c = C!, d = D!, cam = ctx.camera, e = cam.matrixWorld.elements, X = d.data, px = cam.position.x, py = cam.position.y, pz = cam.position.z, th = Math.tan(cam.fov * Math.PI / 360), tw = th * cam.aspect, H = ctx.quality.tall(ctx.renderer.domElement.height) / (2 * th), q = ctx.quality.level, K = q === 0 ? 0.55 : q === 1 ? 0.8 : q === 3 ? 1.3 : 1; let nb = 0
  d.begin(); const casters = near; let nc = 0
  for (let i = 0; i < c.max; i++) {
    if (!c.st[i]) continue; if (dressed[i] !== c.serial[i]) newLook(i, d); if (c.fade[i] <= 0) continue
    const x = c.x[i], y = c.y[i], z = c.z[i], dx = x - px, dy = y + 0.9 - py, dz = z - pz, depth = -(dx * e[8] + dy * e[9] + dz * e[10]), sx = Math.abs(dx * e[0] + dy * e[1] + dz * e[2]), sy = Math.abs(dx * e[4] + dy * e[5] + dz * e[6]), dist = hypot3(dx, dy, dz)
    const seen = depth > -1 && sx < depth * tw + 1.4 && sy < depth * th + 1.6, shade = dist < 48 && c.fade[i] > 0.5; if (!seen && !shade) continue
    const m = P.meshes[mesh[i]], sk = P.skels[m.skel], T = table[m.skel], a = sk.clips[T[c.ca[i]]], b = sk.clips[T[c.cb[i]]], o = i * 32, ra = sk.row0 + a.row0 + c.pa[i] * (a.loop ? a.n : a.n - 1), rb = sk.row0 + b.row0 + c.pb[i] * (b.loop ? b.n : b.n - 1), t = c.mix[i], pv = Math.round(ra) * 2
    X[o] = x; X[o + 1] = y; X[o + 2] = z; X[o + 3] = c.h[i]; X[o + 4] = ra; X[o + 5] = rb; X[o + 6] = t * t * (3 - 2 * t); X[o + 7] = size[i]; X[o + 8] = c.yaw[i]; X[o + 9] = c.fade[i]; X[o + 10] = pivot[pv]; X[o + 11] = pivot[pv + 1]
    const doll = L ? L.row(i) : -1; if (doll >= 0) { const w = L!.out(i), u = w * w * (3 - 2 * w); X[o + 4] = c.mix[i] > 0.5 || w <= 0 ? ra : rb; X[o + 5] = P.rows + doll; X[o + 6] = u; if (w <= 0) X[o + 4] = X[o + 5]; X[o + 8] *= u }
    X[o + 28] = c.hurt[i]; X[o + 29] = c.seed[i] % 997 / 997; X[o + 30] = nose[mesh[i] * 2]; X[o + 31] = nose[mesh[i] * 2 + 1]
    const flat = c.st[i] === ST.FALL && c.act[i] > 0 && c.act[i] !== 4; X[o + 12] = dist < 60 ? 1 : 0.7; X[o + 13] = flat ? 0.75 : 0.42 * c.tall[i]; X[o + 14] = flat ? 1.3 : 1
    if (seen) {
      const px1 = 1.7 * H / Math.max(0.5, dist) * K; let l = px1 > 250 ? 0 : px1 > 105 ? 1 : px1 > 42 ? 2 : 3; if (lodOf[i] < 4 && l !== lodOf[i]) { const u = px1 * (l > lodOf[i] ? 1.12 : 0.9), l2 = u > 250 ? 0 : u > 105 ? 1 : u > 42 ? 2 : 3; if (l2 === lodOf[i]) l = l2 } lodOf[i] = l; l = Math.min(l, m.lods.length - 1)
      if (l >= 2) d.packet(m, l, i); else d.add(d.kind(mesh[i], l), i); if (px1 > 30) carry(c, d, i, dist)
      if (dist < 90) blob[nb++] = i
    }
    if (shade) casters[nc++] = i
  }
  setPieces(ctx, d, false); d.endFar(); if (ctx.env.night < 0.97) setPieces(ctx, d, true); if (ctx.env.night < 0.97) for (let k = 0; k < nc; k++) { const i = casters[k], far = hypot2(c.x[i] - px, c.z[i] - pz) > 16; d.packet(P.meshes[mesh[i]], far ? 3 : 2, i) } d.end(blob, nb)
}
const near = new Int16Array(MAXP)
function vehicles(ctx: Ctx, c: Crowd) {
  const M = ctx.movers, d = M.d, F = M.stride, V = c.veh; let n = 0; const p = ctx.player, r2 = (c.R + 40) ** 2
  for (let i = 0, o = 0; i < M.n && n < 160; i++, o += F) { if (d[o + 9] !== MOVER.VEHICLE) continue; const dx = d[o] - p.x, dz = d[o + 2] - p.z; if (dx * dx + dz * dz > r2) continue; const q = n++ * VEH; V[q] = d[o]; V[q + 1] = d[o + 2]; V[q + 2] = d[o + 3]; V[q + 3] = d[o + 4]; V[q + 4] = d[o + 5]; V[q + 5] = d[o + 7]; V[q + 6] = d[o + 8] } c.nVeh = n
}
/** Barks, wings: the sound system plays them if it knows the names. */
function noises(ctx: Ctx, a: Animals) { for (let k = 0; k < a.nNoise; k++) { const o = k * 4, n = a.noise; ctx.bus.emit('sound', { id: n[o] === 1 ? 'dog' : 'wings', x: n[o + 1], y: n[o + 2] + 0.4, z: n[o + 3], gain: 0.9 }) } a.nNoise = 0 }
function speak(ctx: Ctx, c: Crowd, dt: number) {
  for (let k = 0; k < c.nSaid; k++) if (c.said[k * 2 + 1] === SAY.WHISTLE) { const i = c.said[k * 2]; ctx.bus.emit('sound', { id: 'whistle', x: c.x[i], y: c.y[i] + 1.6, z: c.z[i], gain: 0.9 }); break }
  const p = ctx.player, o = talk.step(c, dt, { speed: R.speed, vehicle: p.mode === 'walk' ? 'walk' : p.vehicle, free: R.free }); if (!o) return; said++; speaker = o.i
  ctx.bus.emit('chat', { x: c.x[o.i], y: c.y[o.i] + 1.85 * c.tall[o.i], z: c.z[o.i], text: o.line[3], roman: o.line[4] || undefined, mean: o.line[5] }); c.look(o.i, R.x, R.z, 3, 1); if (o.line[2] === 'cycle') c.gesture(o.i, 2.4, R.x, R.z)
}
let rows: Quarrels | null = null
const sys: System = {
  name: 'people', after: ['ground', 'props', 'traffic', 'bike'],
  async init(ctx) {
    test = ctx.params.get('people') ?? ''
    const placeData = mergePlaces((await Promise.all(LAND.map(a => a.root ? ctx.assets.json<PlaceData>(areaPath(a, 'crowd.json')).catch(e => { console.warn('[people]', a.name, e); return null }) : cityData as unknown as PlaceData))).filter(p => p !== null))
    // the plants are read while the systems start, so the first frame knows the flower beds, and the crowd that stands there at the start stays
    beds.at = await import('../veg/shrubs').then(m => m.shrubAt, () => null)
    { const g = await thePack(ctx); P = g.pack; things = g.things } table = clipTable(P); pivot = pivots(P); nose = noses(P)
    C = new Crowd(cityWorld(ctx, placeData, K.signal), { max: Math.min(MAXP, Math.round(ctx.quality.p.people * 1.35)), radius: RADIUS[ctx.quality.level], seed: 1 + Math.abs(parseInt(ctx.params.get('seed') ?? '1')) })
    const k = P.skels[0], T = table[0]; for (let c = 0; c < CLIPS; c++) { const q = k.clips[T[c]]; C.clipDur[c] = q.dur; C.clipSpeed[c] = q.speed; C.clipLoop[c] = q.loop ? 1 : 0; C.travel[c] = q.path ?? null }
    const lamp = await import('../props/lightgrid').then(m => m.lampLight, () => null)
    D = new (drawer(ctx))(ctx, P, 'people', { lamp, wounds: true }); D.start(); lend(D); S = new Spots(C, placeData, ctx.ground); await K.find(ctx, C)
    if (ctx.params.get('beasts') !== '0') { A = new Animals(C, ctx.quality.level === 0 ? 0.5 : 1); A.shore = placeData.shore; B = new BeastDraw(ctx, A, await read(ctx.assets, 'animals').catch(e => (console.warn('[people] plain animals:', e), null)), lamp) }
    if (ctx.params.get('limp') !== '0') limp(ctx, C, D)
    const c = C; void import('../traffic/api').then(t => { rows = new Quarrels(c, { car: t.carOf, hold: t.holdCar, release: t.releaseCar, empty: t.emptyCar, lift: t.liftBike, bail: t.bailOut }, s => ctx.bus.emit('chat', s)); rows.cry = (id, x, y, z, gain) => ctx.bus.emit('sound', { id, x, y, z, gain }); rows.bleed = (...a) => blood?.burst(...a) }).catch(() => {}); blood = new Blood(ctx); ctx.bus.on('blast', e => rows?.panic(e.x, e.z, 45))
    ctx.bus.on('bat', e => { if (e.person !== undefined) rows?.hitPerson(e.person, e.dx, e.dz, e.x, e.z, e.y, e.power, e.fist); else { c.scare(e.x, e.z, 6); if (e.car && !e.thrown?.length) rows?.hitCar(e.car, e.x, e.z); if (e.thrown?.length) rows?.unseat(e.car ?? 0, e.thrown as Thrown[], { x: e.x, y: e.y, z: e.z, dx: e.dx, dy: 0, dz: e.dz, power: e.power ?? 1 }) } })
    ctx.bus.on('horn', e => { c.horn(e.x, e.z, ctx.player.heading * Math.PI / 180, e.by === 'player', e.by === 'player' ? 28 : 16); if (e.by === 'player') A?.startle(e.x, e.z, 22, R) }); ctx.bus.on('bell', e => { c.horn(e.x, e.z, ctx.player.heading * Math.PI / 180, true, 14); A?.startle(e.x, e.z, 9, R) })
    ctx.bus.on('splash', e => { if (e.force > 0.2) c.upset(e.x, e.z, 3, SAY.SPLASH) }); ctx.bus.on('crash', e => { if (!/person|vehicle|car/.test(e.with)) c.stare(e.x, e.z, 20) }) // a stall that was hit comes through props.onHit (links.ts)
    ctx.bus.on('quality', e => { c.max = Math.min(MAXP, Math.round(ctx.quality.p.people * 1.35)); c.R = RADIUS[e.level] ?? 135; c.refill() })
  },
  tile(_t, on) { if (on && C) C.net.forget() },
  update(dt, ctx) {
    const c = C; if (!c || !D) return; const p = ctx.player, t0 = performance.now(); ctx.camera.getWorldDirection(fwd)
    R.x = p.x; R.y = p.y; R.z = p.z; R.vx = p.vx; R.vz = p.vz; R.speed = Math.abs(p.speed); R.heading = p.heading * Math.PI / 180; R.crash = p.mode === 'crash'; R.free = p.mode === 'free'; R.foot = p.mode === 'walk'; R.cx = ctx.camera.position.x; R.cz = ctx.camera.position.z; const l = hypot2(fwd.x, fwd.z) || 1; R.fx = fwd.x / l; R.fz = fwd.z / l; lies(ctx)
    if (test === 'lineup') lineup(c, ctx, dt); else {
      vehicles(ctx, c); rows?.update(dt, R); c.update(dt, R, ctx.env.hour, ctx.env.rain); L?.fade(dt, c)
      if (S && hypot2(R.x - jx, R.z - jz) > 60) { K.update(c, S, R); S.update(c, R, true); c.refill(); c.update(0, R, ctx.env.hour, ctx.env.rain); nextSpots = c.time + 0.5 } else if (S && c.time > nextSpots) { nextSpots = c.time + 0.25; S.update(c, R); K.update(c, S, R) } jx = R.x; jz = R.z
      if (A) { A.update(dt, R, ctx.env.hour, ctx.env.rain); noises(ctx, A) } speak(ctx, c, dt)
    }
    for (let i = 0; i < c.max; i++) if (c.st[i] && c.fadeTo[i]) ctx.movers.add(c.x[i], c.y[i], c.z[i], c.h[i], 0.2, 0.26, 1.72 * c.tall[i], c.vx[i], c.vz[i], MOVER.PERSON, 70, i)
    if (A) for (let i = 0; i < MAXA; i++) { const k = A.kind[i]; if ((k === BEAST.DOG || k === BEAST.COW) && A.fadeTo[i]) { const b = BODY[k]; ctx.movers.add(A.x[i], A.y[i], A.z[i], A.h[i], b[0], b[1], b[2], Math.sin(A.h[i]) * A.v[i], -Math.cos(A.h[i]) * A.v[i], MOVER.ANIMAL, b[3], 2000 + i) } }
    const t1 = performance.now(); draw(ctx); B?.draw(ctx); blood?.update(); const t2 = performance.now(); simMs = simMs * 0.95 + (t1 - t0) * 0.05; drawMs = drawMs * 0.95 + (t2 - t1) * 0.05
  },
  stats: (): Record<string, number> => C && D ? { n: C.n, want: Math.round(C.wanted), simMs: +simMs.toFixed(3), drawMs: +drawMs.toFixed(3), draws: D.draws + (B?.d.draws ?? 0), tris: Math.round(D.tris + (B?.d.tris ?? 0)), animals: A?.n ?? 0, anchors: C.anchors.length, said, strips: C.net.strips.size, crossings: C.crossings, dodges: C.dodges, hits: C.hits } : { n: 0 },
}
/** ?people=lineup : one person per clip in rows in front of the camera, for looking at bodies and clips. */
function lineup(c: Crowd, ctx: Ctx, dt: number) {
  const p = ctx.player, h = p.heading * Math.PI / 180, fx = Math.sin(h), fz = -Math.cos(h)
  if (!c.st[0]) for (let i = 0; i < Math.min(c.max, 64); i++) { const row = i >> 3, col = (i & 7) - 3.5; (c as any).make(i, p.x + fx * (3 + row * 2) - fz * col * 1.1, p.y, p.z + fz * (3 + row * 2) + fx * col * 1.1, i % 13, i & 1, 99); c.st[i] = ST.AT; c.h[i] = h + Math.PI + (row & 1 ? 0.7 : 0); c.ca[i] = c.cb[i] = i % CLIPS; c.gear[i] = [GEAR.BACKPACK, GEAR.LANYARD, GEAR.BAG, 0, GEAR.LANYARD | GEAR.BACKPACK][i % 5] | GEAR.UMBRELLA; c.n = i + 1 }
  for (let i = 0; i < c.n; i++) { const s = c.clipSpeed[c.ca[i]]; c.pa[i] = (c.pa[i] + dt / c.clipDur[c.ca[i]]) % 1; c.y[i] = ctx.ground.at(c.x[i], c.z[i], p.y).y; void s }
}
export default sys
export const quarrels = () => rows
export { C as crowd, A as animals, S as spots }
export const dolls = () => L
