// Draws the minimap and the full map. Knows nothing of the game: it gets messages and paints canvases, in a worker where the
// browser allows it (see client.ts), so the main thread only posts a few numbers.
import { unpackBin } from '../../core/unpack.ts'
import { tier, weight } from '../places'
type Ctx2D = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D
type AnyCanvas = OffscreenCanvas | HTMLCanvasElement
export interface PackedRoads { xy: Float32Array; off: Uint32Array; rank: Uint8Array; up: Uint8Array; name: Uint16Array; names: string[] }
export interface Place { id: string; name: string; te?: string; keywords?: string; x: number; z: number; r: number; kind: string; /** folders in src/landmarks this name stands for */ lm?: string[]; /** 1: on the map only from closer up */ minor?: number }
export interface Area { name: string; te?: string; x: number; z: number; pull: number; hide?: number; /** a quarter inside an area: on the map only from this many pixels a metre on */ from?: number }
export interface MapFile { places: Place[]; areas: Area[]; water: number[][]; parks: number[][]; metro: number[][]; streets: Record<string, string>; /** what people also call a road */ also?: Record<string, string> }
/** Files with the outlines of houses, each counted from a point of its own. */
export type Prints = { url: string; x: number; z: number }[]
/** The maps of several areas as one. */
export const mergeMaps = (l: MapFile[]): MapFile => l.length === 1 ? l[0] : { places: l.flatMap(f => f.places), areas: l.flatMap(f => f.areas), water: l.flatMap(f => f.water), parks: l.flatMap(f => f.parks), metro: l.flatMap(f => f.metro), streets: Object.assign({}, ...[...l].reverse().map(f => f.streets)) }
export interface MapPin { kind: string; id: string; name: string; x: number; z: number; done: boolean }
export type ToMap =
  | { t: 'data'; roads: PackedRoads; file: MapFile; prints: Prints }
  | { t: 'places'; places: Place[] } | { t: 'mini'; canvas: AnyCanvas; size: number; dpr: number } | { t: 'miniSize'; size: number; dpr: number }
  | { t: 'pose'; x: number; z: number; h: number; v: number; up: boolean }
  | { t: 'full'; canvas: AnyCanvas } | { t: 'view'; w: number; h: number; dpr: number; x: number; z: number; s: number; on: boolean; pick: string; /** the chosen place, which need not be one of ours */ mark?: Place | null; /** pixels at the left hidden by the list */ pad: number }
  | { t: 'route'; id: 0 | 1; pts: Float32Array | null; at: number } | { t: 'dest'; x: number; z: number; on: boolean }
  | { t: 'pins'; pins: MapPin[] }

const C = { land: '#000000', park: '#0d2417', water: '#0e3550', lake: '#8fc6ea', house: '#17181b', metro: '#6db1ff', edge: '#000000', ink: '#ffffff', soft: '#a2a4ab', yellow: '#ffc20e', black: '#000000' }
/** foot, service, residential, tertiary, secondary, primary and trunk: colour, metres, fewest pixels, smallest scale it shows at */
const ROAD: [string, number, number, number][] = [['#2b2d31', 2.4, .8, .9], ['#2b2d31', 4, .8, .4], ['#3a3c42', 6, .8, .12], ['#62656d', 8, 1.2, 0], ['#8f929a', 9, 1.7, 0], ['#d3d5da', 11, 2.3, 0]]
/** pixels a metre from which places of tier 1, 2, 3 and 4 show, and road names of rank 3 (4 and 5 always) and below */ const FROM = [0, 0, .33, .55, .8], LANES = [1.3, .5]
/** how round the corners of the small map are, of its width; style.css has the same */ const ROUND = .13
const CELL = 512, TAU = Math.PI * 2, F = 'Anek, "Anek Te", system-ui, sans-serif'
interface Cell { x0: number; z0: number; x1: number; z1: number; low: (Path2D | null)[]; high: (Path2D | null)[]; house: Path2D | null }
interface Tag { name: string; x: number; z: number; a: number; len: number; rank: number }

export function mapServer(changed: () => void = () => {}) {
  const cells = new Map<number, Cell>(); let file: MapFile | null = null, prints: Prints = [], asked = false, tags: Tag[] = [], water: Path2D, parks: Path2D, rail: Path2D
  let mini: Ctx2D | null = null, ms = 168, md = 2, full: Ctx2D | null = null, fv: { w: number; h: number; dpr: number; x: number; z: number; s: number; on: boolean; pick: string; mark?: Place | null; pad: number } = { w: 0, h: 0, dpr: 1, x: 0, z: 0, s: .2, on: false, pick: '', pad: 0 }, frame = 0
  const pose = { x: 0, z: 0, h: 0, v: 0, up: false }, routes: (Path2D | null)[] = [null, null], dest = { x: 0, z: 0, on: false }; let pins: MapPin[] = [], zoom = .34
  const width = new Map<string, number>()

  const cellAt = (x: number, z: number) => { const k = (Math.floor(x / CELL) + 64) * 256 + Math.floor(z / CELL) + 64; let c = cells.get(k); if (!c) cells.set(k, c = { x0: 1e9, z0: 1e9, x1: -1e9, z1: -1e9, low: ROAD.map(() => null), high: ROAD.map(() => null), house: null }); return c }
  const grow = (c: Cell, x: number, z: number) => { if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (z < c.z0) c.z0 = z; if (z > c.z1) c.z1 = z }
  const ring = (list: number[][], close: boolean) => { const p = new Path2D(); for (const r of list) { p.moveTo(r[0], r[1]); for (let i = 2; i < r.length; i += 2) p.lineTo(r[i], r[i + 1]); if (close) p.closePath() } return p }
  const load = (r: PackedRoads, f: MapFile) => {
    file = f; water = ring(f.water, true); parks = ring(f.parks, true); rail = ring(f.metro, false); const best = new Map<string, Tag[]>()
    for (let e = 0; e + 1 < r.off.length; e++) {
      const a = r.off[e], b = r.off[e + 1], m = a + ((b - a) >> 1), c = cellAt(r.xy[m * 2], r.xy[m * 2 + 1]), set = r.up[e] ? c.high : c.low, k = r.rank[e], p = set[k] ??= new Path2D(); let len = 0
      for (let i = a; i < b; i++) { const x = r.xy[i * 2], z = r.xy[i * 2 + 1]; if (i === a) p.moveTo(x, z); else { p.lineTo(x, z); len += Math.hypot(x - r.xy[i * 2 - 2], z - r.xy[i * 2 - 1]) } grow(c, x, z) }
      const n = r.names[r.name[e]]; if (n && len > 30 && b - a > 1) { let i = Math.max(a + 1, m); const q = Math.min(b - 1, i + 1), o = Math.max(a, i - 2); let ang = Math.atan2(r.xy[q * 2 + 1] - r.xy[o * 2 + 1], r.xy[q * 2] - r.xy[o * 2]); if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI; const l = best.get(n) ?? []; l.push({ name: n, x: r.xy[i * 2], z: r.xy[i * 2 + 1], a: ang, len, rank: k }); best.set(n, l) }
    }
    tags = []; for (const l of best.values()) { l.sort((a, b) => b.len - a.len); tags.push(...l.slice(0, 12)) } tags.sort((a, b) => b.rank - a.rank || b.len - a.len)
  }
  const houses = async () => {
    if (asked || !prints.length) return; asked = true
    try {
      const got = await Promise.all(prints.map(async q => ({ q, b: await fetch(q.url).then(r => r.ok ? r.arrayBuffer() : null).then(b => b && unpackBin(b)) }))); for (const { q, b } of got) { if (!b) continue
      const d = new DataView(b), n = d.getUint16(0, true); let o = 2; for (let i = 0; i < n; i++) { const k = d.getUint8(o++); let c: Cell | null = null; for (let j = 0; j < k; j++, o += 4) { const x = d.getInt16(o, true) / 8 + q.x, z = d.getInt16(o + 2, true) / 8 + q.z; c ??= cellAt(x, z); c.house ??= new Path2D(); if (j) c.house.lineTo(x, z); else c.house.moveTo(x, z); grow(c, x, z) } c?.house?.closePath() } }
      ask()
    } catch { asked = false }
  }
  /** everything below the labels; x0..z1 is what can be seen, in metres */
  const land = (c: Ctx2D, s: number, x0: number, z0: number, x1: number, z1: number) => {
    const px = 1 / s; c.lineJoin = 'round'; c.lineCap = 'round'; c.fillStyle = C.park; c.fill(parks); c.fillStyle = C.water; c.fill(water)
    const seen: Cell[] = []; for (const k of cells.values()) if (k.x1 > x0 && k.x0 < x1 && k.z1 > z0 && k.z0 < z1) seen.push(k)
    if (s > .16) { c.fillStyle = C.house; for (const k of seen) if (k.house) c.fill(k.house) }
    const lay = (which: 'low' | 'high', casing: boolean) => { for (let r = 0; r < ROAD.length; r++) { const [col, m, min, from] = ROAD[r]; if (s < from) continue; const w = Math.max(m, min * px); c.strokeStyle = casing ? C.edge : col; c.lineWidth = casing ? w + 2.4 * px : w; for (const k of seen) { const p = k[which][r]; if (p) c.stroke(p) } } }
    lay('low', false); lay('high', true); lay('high', false)
    c.strokeStyle = C.edge; c.lineWidth = 4.5 * px; c.stroke(rail); c.strokeStyle = C.metro; c.lineWidth = 2 * px; c.stroke(rail)
  }
  const way = (c: Ctx2D, s: number) => { for (const i of [1, 0]) { const p = routes[i]; if (!p) continue; const px = 1 / s; c.strokeStyle = C.black; c.lineWidth = 8 * px; c.stroke(p); c.strokeStyle = i && routes[0] ? C.ink : C.yellow; c.lineWidth = 4.5 * px; c.stroke(p) } }
  const arrow = (c: Ctx2D, k: number) => { c.beginPath(); c.moveTo(0, -11 * k); c.lineTo(8 * k, 9 * k); c.lineTo(0, 5 * k); c.lineTo(-8 * k, 9 * k); c.closePath(); c.lineJoin = 'round'; c.strokeStyle = C.black; c.lineWidth = 3.5 * k; c.stroke(); c.fillStyle = C.yellow; c.fill() }
  const goal = (c: Ctx2D, x: number, y: number, k: number) => { c.beginPath(); c.arc(x, y, 6.5 * k, 0, TAU); c.fillStyle = C.black; c.fill(); c.beginPath(); c.arc(x, y, 5 * k, 0, TAU); c.fillStyle = C.yellow; c.fill(); c.beginPath(); c.arc(x, y, 2 * k, 0, TAU); c.fillStyle = C.black; c.fill() }
  /** places are a dot (metro stations a blue one), whatever one can do is an amber diamond */
  const mark = (c: Ctx2D, kind: string, x: number, y: number, k: number, hot = false) => {
    c.beginPath(); const r = (hot ? 5 : 3.2) * k; if (kind === 'thing') { c.moveTo(x, y - r * 1.5); c.lineTo(x + r * 1.5, y); c.lineTo(x, y + r * 1.5); c.lineTo(x - r * 1.5, y); c.closePath() } else c.arc(x, y, r, 0, TAU)
    c.lineJoin = 'miter'; c.strokeStyle = C.edge; c.lineWidth = 2.5 * k; c.stroke(); c.fillStyle = kind === 'metro' ? C.metro : kind === 'thing' || hot ? C.yellow : C.ink; c.fill()
  }

  const drawMini = () => {
    const c = mini; if (!c || !file) return
    const S = ms * md, R = S / 2, rim = 1.5 * md, want = .4 - Math.min(.17, Math.abs(pose.v) * .0095); zoom += (want - zoom) * .12
    const s = zoom * md, rot = pose.up ? 0 : -pose.h * Math.PI / 180, reach = R / s * 1.85, corner = S * ROUND, inside = (x: number, y: number) => Math.max(Math.abs(x - R), Math.abs(y - R)) < R - rim * 3
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, S, S); c.save(); c.beginPath(); c.roundRect(0, 0, S, S, corner); c.clip(); c.fillStyle = C.land; c.fillRect(0, 0, S, S)
    const oy = pose.up ? 0 : R * .28; c.translate(R, R + oy); c.rotate(rot); c.scale(s, s); c.translate(-pose.x, -pose.z); land(c, s / 1, pose.x - reach, pose.z - reach, pose.x + reach, pose.z + reach); way(c, s / md)
    const cos = Math.cos(rot), sin = Math.sin(rot), to = (x: number, z: number) => { const a = (x - pose.x) * s, b = (z - pose.z) * s; return [R + a * cos - b * sin, R + oy + a * sin + b * cos] }
    c.setTransform(1, 0, 0, 1, 0, 0); for (const p of file.places) { if (tier(p) > 1) continue; const [x, y] = to(p.x, p.z); if (inside(x, y)) mark(c, p.kind, x, y, md) }
    for (const p of pins) if (p.kind !== 'place') { const [x, y] = to(p.x, p.z); if (inside(x, y)) mark(c, 'thing', x, y, md) }
    c.save(); c.translate(R, R + oy); c.rotate(pose.up ? pose.h * Math.PI / 180 : 0); arrow(c, md * .86); c.restore(); c.restore()
    // A thin line round it; the N goes round the edge as the city turns.
    c.beginPath(); c.roundRect(rim / 2, rim / 2, S - rim, S - rim, corner - rim / 2); c.strokeStyle = 'rgba(255,255,255,.28)'; c.lineWidth = rim; c.stroke()
    const na = rot - Math.PI / 2, nk = (R - rim - 11 * md) / Math.max(Math.abs(Math.cos(na)), Math.abs(Math.sin(na)), .78), nx = R + Math.cos(na) * nk, ny = R + Math.sin(na) * nk; c.font = `700 ${12 * md}px ${F}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.strokeStyle = C.land; c.lineWidth = 4 * md; c.strokeText('N', nx, ny + md); c.fillStyle = C.yellow; c.fillText('N', nx, ny + md)
    if (dest.on) { let [x, y] = to(dest.x, dest.z); const d = Math.max(Math.abs(x - R), Math.abs(y - R)), m = R - rim - 10 * md; if (d > m) { x = R + (x - R) / d * m; y = R + (y - R) / d * m } goal(c, x, y, md) }
  }

  const drawFull = () => {
    const c = full; if (!c || !fv.on || !file) return; const { w, h, dpr, x: cx, z: cz } = fv, s = fv.s, W = Math.round(w * dpr), H = Math.round(h * dpr), cv = c.canvas
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H } if (s > .16) houses()
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = C.land; c.fillRect(0, 0, W, H); c.setTransform(s * dpr, 0, 0, s * dpr, W / 2 - cx * s * dpr, H / 2 - cz * s * dpr); land(c, s, cx - w / 2 / s, cz - h / 2 / s, cx + w / 2 / s, cz + h / 2 / s); way(c, s)
    c.setTransform(dpr, 0, 0, dpr, 0, 0); const X = (x: number) => w / 2 + (x - cx) * s, Y = (z: number) => h / 2 + (z - cz) * s, taken: number[][] = [], free = (x: number, y: number, a: number, b: number) => { for (const t of taken) if (x < t[2] && x + a > t[0] && y < t[3] && y + b > t[1]) return false; taken.push([x, y, x + a, y + b]); return true }
    const wide = (t: string, font: string) => { const k = font + t; let v = width.get(k); if (v === undefined) { c.font = font; width.set(k, v = c.measureText(t).width) } return v }
    const put = (t: string, x: number, y: number, col: string, halo = C.land) => { c.strokeStyle = halo; c.lineWidth = 4; c.lineJoin = 'round'; c.strokeText(t, x, y); c.fillStyle = col; c.fillText(t, x, y) }
    c.textBaseline = 'middle'; c.textAlign = 'left'
    // the rider, the buttons and the key keep their room; then the places in the order of how well they are known. A name without room takes its dot along: no dot is left unexplained.
    const box = (x: number, y: number, r: number) => taken.push([x - r, y - r, x + r, y + r]); box(X(pose.x), Y(pose.z), 20); taken.push([w - 72, 0, w, 256], w > 760 ? [w - 200, h - 118, w, h] : [0, 0, 190, 104])
    for (const p of pins) if (p.kind !== 'place') box(X(p.x), Y(p.z), 7); if (dest.on) box(X(dest.x), Y(dest.z), 11)
    const extra = fv.mark && !file.places.some(p => p.id === fv.pick) ? [fv.mark] : [], hotly = (p: Place) => p.id === fv.pick, show = [...extra, ...file.places].filter(p => s >= FROM[tier(p)] || hotly(p)).sort((a, b) => +hotly(b) - +hotly(a) || weight(a) - weight(b)), big = `600 14px ${F}`, dots: [string, number, number, boolean][] = []
    for (const p of show) {
      const x = X(p.x), y = Y(p.z), hot = hotly(p); if (x < fv.pad + 4 || x > w - 6 || y < 6 || y > h - 6) continue; const tw = wide(p.name, big), wet = p.kind === 'lake' && !hot
      const spots = wet ? [[x - tw / 2, y]] : [[x + 10, y], [x - 10 - tw, y], [x - tw / 2, y - 16], [x - tw / 2, y + 17]], at = spots.find(([a, b]) => a > fv.pad + 6 && a + tw < w - 10 && free(a - 5, b - 11, tw + 10, 22)); if (!at && !hot) continue
      if (!wet) { dots.push([p.kind, x, y, hot]); box(x, y, 6) } if (at) { c.font = big; put(p.name, at[0], at[1] + 1, hot ? C.yellow : wet ? C.lake : C.ink) }
    }
    const af = `500 15px ${F}`; for (const a of file.areas) { if (a.hide || (a.from ? s < a.from || s > 2.2 : s > .8)) continue; const t = a.name, tw = wide(t, af), x = X(a.x) - tw / 2, y = Y(a.z); if (x + tw > w - 10 || x < fv.pad + 8 || y < 0 || y > h || !free(x - 6, y - 12, tw + 12, 24)) continue; c.font = af; put(t, x, y, '#7d8088') }
    if (s > .2) {
      const sf = `500 12px ${F}`, last = new Map<string, number[][]>(); let n = 0; c.textAlign = 'center'
      for (const t of tags) {
        if (n > 90) break; const x = X(t.x), y = Y(t.z); if (x < fv.pad + 40 || x > w || y < 0 || y > h || (t.rank < 4 && s < LANES[+(t.rank > 2)])) continue; const tw = wide(t.name, sf); if (t.len * s < tw * .75) continue
        const l = last.get(t.name) ?? []; if (l.some(q => Math.hypot(q[0] - x, q[1] - y) < 560)) continue; const ca = Math.abs(Math.cos(t.a)), sa = Math.abs(Math.sin(t.a)), bw = tw * ca + 14 * sa, bh = tw * sa + 14 * ca; if (!free(x - bw / 2, y - bh / 2, bw, bh)) continue
        l.push([x, y]); last.set(t.name, l); n++; c.save(); c.translate(x, y); c.rotate(t.a); c.font = sf; put(t.name, 0, 1, C.soft); c.restore()
      }
    }
    for (const d of dots) mark(c, d[0], d[1], d[2], 1, d[3]); for (const p of pins) if (p.kind !== 'place') mark(c, 'thing', X(p.x), Y(p.z), 1)
    if (dest.on) goal(c, X(dest.x), Y(dest.z), 1.5); c.save(); c.translate(X(pose.x), Y(pose.z)); c.beginPath(); c.arc(0, 0, 25, 0, TAU); c.fillStyle = 'rgba(255,194,14,.22)'; c.fill(); c.rotate(pose.h * Math.PI / 180); arrow(c, 1.35); c.restore()
  }

  const ask = () => { if (!frame && fv.on) frame = requestAnimationFrame(() => { frame = 0; drawFull() }); changed() }
  return (m: ToMap) => {
    switch (m.t) {
      case 'data': load(m.roads, m.file); prints = m.prints; drawMini(); ask(); break
      case 'places': if (file) file = { ...file, places: m.places }; drawMini(); ask(); break
      case 'mini': mini = m.canvas.getContext('2d') as Ctx2D; ms = m.size; md = m.dpr; m.canvas.width = m.canvas.height = Math.round(ms * md); drawMini(); break
      case 'miniSize': if (mini) { ms = m.size; md = m.dpr; mini.canvas.width = mini.canvas.height = Math.round(ms * md); drawMini() } break
      case 'pose': pose.x = m.x; pose.z = m.z; pose.h = m.h; pose.v = m.v; pose.up = m.up; if (fv.on) ask(); else drawMini(); break
      case 'full': full = m.canvas.getContext('2d', { alpha: false }) as Ctx2D; break
      case 'view': fv = m; if (m.on) ask(); else drawMini(); break
      case 'route': { let p: Path2D | null = null; if (m.pts && m.pts.length > 3) { p = new Path2D(); for (let i = m.at * 2; i < m.pts.length; i += 2) i === m.at * 2 ? p.moveTo(m.pts[i], m.pts[i + 1]) : p.lineTo(m.pts[i], m.pts[i + 1]) } routes[m.id] = p; if (fv.on) ask(); else drawMini(); break }
      case 'dest': dest.x = m.x; dest.z = m.z; dest.on = m.on; if (fv.on) ask(); else drawMini(); break
      case 'pins': pins = m.pins; if (fv.on) ask(); else drawMini(); break
    }
  }
}
