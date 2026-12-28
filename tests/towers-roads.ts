// Which tower solids stand on a carriageway? The same test as tests/ride-solids.ts, for towers alone, in a few seconds.
//   node tests/towers-roads.ts [least metres into the road, 0.25] [towers.json] [file for the list]
import { fileURLToPath } from 'node:url'
import { readFileSync, writeFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'
registerHooks({ resolve(s, c, next) { if (/^\.\.?(\/|$)/.test(s) && !/\.(ts|js|mjs|json)$/.test(s)) for (const t of [s + '.ts', s.replace(/\/?$/, '/index.ts')]) try { return next(t, c) } catch { /* the other one */ } return next(s, c) } })
const { Ground } = await import('../src/core/ground.ts'), { RoadGraph } = await import('../src/core/roads.ts'), { Solids } = await import('../src/core/solids.ts'), { plan, walls } = await import('../src/towers/kit.ts')
const PUB = fileURLToPath(new URL('../public/world/', import.meta.url)), STAGE = process.env.HYD_WORLD ? fileURLToPath(new URL('../' + process.env.HYD_WORLD.replace(/\/$/, '') + '/', import.meta.url)) : '', file = (f: string) => STAGE && existsSync(STAGE + f) ? STAGE + f : PUB + f, json = (f: string) => JSON.parse(readFileSync(file(f), 'utf8'))
export interface Hit { id: string; edge: number; cls: string; name: string; w: number; into: number; x: number; z: number; closed: boolean }
export function onRoads(least = 0.25, from?: string): Hit[] {
  const ground = new Ground(), roads = new RoadGraph(), S = new Solids(), meta = json('height.json'), hb = readFileSync(file(meta.file ?? 'height.bin')); ground.setHeights(meta, new Int16Array(hb.buffer.slice(hb.byteOffset, hb.byteOffset + hb.byteLength) as ArrayBuffer)); ground.setDecks(json('decks.json')); roads.load(json('roads.json'))
  const T = (from ? JSON.parse(readFileSync(from, 'utf8')) : json('towers.json')).towers as any[], gy = (x: number, z: number) => ground.base(x, z)
  T.forEach((t, i) => { const w = walls(plan(t, gy), gy); for (let o = 0; o < w.length; o += 6) if (w[o + 2] !== w[o + 2]) S.addCircle(w[o], w[o + 1], w[o + 3], w[o + 4], w[o + 5], 100 + i); else S.addWall(w[o], w[o + 1], w[o + 2], w[o + 3], w[o + 4], w[o + 5], 100 + i) })
  const d = S.data, seen = new Map<string, Hit>(), p: any = {}
  for (const e of roads.edges as any[]) { if (e.cls === 'foot' || e.len < 4) continue
    for (let s = 0.5; s < e.len; s += 0.5) { roads.point(e.id, s, 0, p); const { x, z, y, heading: h } = p, q = S.query(x, z, e.w / 2 + 0.5), nx = Math.cos(h), nz = Math.sin(h)
      for (let k = 0; k < q.n; k++) { const o = q.idx[k] * 10; if (d[o + 7] < y + 0.3 || d[o + 6] > y + 1.6) continue
        const ax = d[o + 1] - x, az = d[o + 2] - z, bx = d[o + 3] - x, bz = d[o + 4] - z, a = ax * Math.sin(h) - az * Math.cos(h), b = bx * Math.sin(h) - bz * Math.cos(h), r = d[o + 5]; if (Math.min(a, b) > 0.25 + r || Math.max(a, b) < -0.25 - r) continue
        const t = Math.abs(b - a) < 1e-6 ? 0 : Math.max(0, Math.min(1, -a / (b - a))), side = (ax + (bx - ax) * t) * nx + (az + (bz - az) * t) * nz, into = e.w / 2 - Math.max(0, Math.abs(side) - r); if (into < least) continue
        const who = d[o + 8] - 100; const id = T[who].id, key = id + ' ' + e.id, was = seen.get(key); if (!was || was.into < into) seen.set(key, { id, edge: e.id, cls: e.cls, name: e.name ?? '', w: e.w, into: +into.toFixed(2), x: +x.toFixed(1), z: +z.toFixed(1), closed: was?.closed ?? false }) }
    } }
  // Closed for a motorbike (0.9 m wide with its bars): no way from one end of the road to the other between the solids. Flood fill on a grid of 0.25 m.
  for (const id of new Set([...seen.values()].map(h => h.edge))) { const e = roads.edges[id] as any, ns = Math.max(2, Math.ceil(e.len / 0.25)), nw = Math.max(1, Math.floor((e.w - 0.9) / 0.25) + 1), ok = new Uint8Array(ns * nw), by = new Set<number>()
    for (let i = 0; i < ns; i++) { roads.point(id, e.len * i / (ns - 1), 0, p); const nx = Math.cos(p.heading), nz = Math.sin(p.heading); for (let j = 0; j < nw; j++) { const c = (j - (nw - 1) / 2) * 0.25, x = p.x + nx * c, z = p.z + nz * c, q = S.query(x, z, 0.6); let free = 1
      for (let k = 0; k < q.n; k++) { const o = q.idx[k] * 10; if (d[o + 7] < p.y + 0.3 || d[o + 6] > p.y + 1.6) continue; const ux = d[o + 3] - d[o + 1], uz = d[o + 4] - d[o + 2], l = ux * ux + uz * uz, t = l < 1e-6 ? 0 : Math.max(0, Math.min(1, ((x - d[o + 1]) * ux + (z - d[o + 2]) * uz) / l)); if (Math.hypot(x - d[o + 1] - ux * t, z - d[o + 2] - uz * t) < 0.45 + d[o + 5]) { free = 0; by.add(d[o + 8] - 100) } } ok[i * nw + j] = free } }
    const todo: number[] = []; for (let j = 0; j < nw; j++) if (ok[j]) { ok[j] = 2; todo.push(j) } let through = false
    while (todo.length) { const c = todo.pop()!, i = Math.floor(c / nw), j = c % nw; if (i === ns - 1) { through = true; break } for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const u = i + a, v = j + b; if (u >= 0 && u < ns && v >= 0 && v < nw && ok[u * nw + v] === 1) { ok[u * nw + v] = 2; todo.push(u * nw + v) } } }
    if (!through) for (const h of seen.values()) if (h.edge === id && by.has(T.findIndex(t => t.id === h.id))) h.closed = true }
  return [...seen.values()].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : b.into - a.into)
}
if (process.argv[1]?.endsWith('towers-roads.ts')) {
  const H = onRoads(+(process.argv[2] ?? 0.25), process.argv[3] || undefined), by: any = {}; for (const h of H) by[h.cls] = (by[h.cls] ?? 0) + 1
  console.log(JSON.stringify({ towers: new Set(H.map(h => h.id)).size, places: H.length, by, closedRoads: new Set(H.filter(h => h.closed).map(h => h.edge)).size, closedBy: [...new Set(H.filter(h => h.closed).map(h => h.id))] })); if (process.argv[4]) writeFileSync(process.argv[4], '[\n' + H.map(h => JSON.stringify(h)).join(',\n') + '\n]\n')
}
