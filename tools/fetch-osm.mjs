// Fetches the OSM layers for the play area, one file per layer, with retry across mirrors.
// Usage: node tools/fetch-osm.mjs [layer ...]   (default: every layer that is missing)
import { readFileSync } from 'node:fs'
import { writeFile, stat, mkdir } from 'node:fs/promises'
const local = process.argv.find(a => /^--(miyapur|gachibowli|kondapur|hafeezpet|erragadda)$/.test(a))?.slice(2) ?? '', region = local ? JSON.parse(readFileSync(`src/districts/${local}.json`)) : null, raw = local ? 'data/raw/' + local : 'data/raw'
const BB = local ? region.fetch.join(',') : '17.416,78.362,17.460,78.404'
const MIRRORS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']
const L = {
  roads: `(way["highway"](${BB});way["railway"](${BB});way["bridge"](${BB});way["man_made"](${BB}););out body geom;`,
  buildings: `(way["building"](${BB});relation["building"](${BB});way["building:part"](${BB}););out body geom;`,
  land: `(way["natural"](${BB});relation["natural"](${BB});way["landuse"](${BB});relation["landuse"](${BB});way["leisure"](${BB});relation["leisure"](${BB});way["waterway"](${BB}););out body geom;`,
  lines: `(way["barrier"](${BB});way["power"](${BB});way["amenity"](${BB});relation["amenity"](${BB});way["tourism"](${BB}););out body geom;`,
  nodes: `(node(${BB})[amenity];node(${BB})[shop];node(${BB})[highway];node(${BB})[natural];node(${BB})[barrier];node(${BB})[power];node(${BB})[tourism];node(${BB})[office];node(${BB})[public_transport];node(${BB})[railway];node(${BB})[man_made];);out body;`,
  routes: `(relation["route"~"subway|light_rail|bus|bicycle"](${BB});relation["restriction"](${BB}););out body;`,
}
await mkdir(raw, { recursive: true })
const want = process.argv.slice(2).filter(k => k !== '--' + local)
const has = async f => (await stat(f).catch(() => null))?.size > 2000
const layers = []
for (const k of want.length ? want : Object.keys(L)) if (want.length || !(await has(`${raw}/osm_${k}.json`))) layers.push(k)
await Promise.all(layers.map(async (k, i) => {
  for (let t = 0; t < 8; t++) {
    const url = MIRRORS[(i + t) % MIRRORS.length], t0 = Date.now()
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'User-Agent': 'city-ride-build/0.1', 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent('[out:json][timeout:60];' + L[k]), signal: AbortSignal.timeout(60000) })
      const s = await r.text()
      if (r.ok && s.trimStart().startsWith('{')) { const n = JSON.parse(s).elements.length; if (n) { await writeFile(`${raw}/osm_${k}.json`, s); console.log(k, n, 'elements', (s.length / 1e6).toFixed(1) + 'MB', new URL(url).host, Date.now() - t0 + 'ms'); return } }
      console.log(k, 'retry', r.status, new URL(url).host)
    } catch (e) { console.log(k, 'retry', e.name, new URL(url).host) }
    await new Promise(r => setTimeout(r, 1500 * (t + 1)))
  }
  console.log(k, 'FAILED'); process.exitCode = 1
}))
