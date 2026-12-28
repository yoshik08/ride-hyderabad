#!/usr/bin/env node
// After `vite build`: gzips every .bin in dist in place (same name). Loaders recognise gzip by its first two bytes, so nothing else changes
// and any static host works. Reports the sizes a player downloads.  node tools/pack-dist.mjs [dir]
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { join, sep } from 'node:path'
import { gzip, gunzipSync } from 'node:zlib'
import { promisify } from 'node:util'
const dir = process.argv[2] ?? 'dist', gz = promisify(gzip), sum = {}, walk = d => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]), inside = f => f.slice(dir.length + 1).split(sep).join('/')
const files = walk(dir), // Files directly in assets/ are bundled from src/ by Vite and read as they are; everything from public/ goes through gzip-aware loaders.
  bins = files.filter(f => f.endsWith('.bin') && !/^assets\/[^/]+$/.test(inside(f))); let at = 0, before = 0, after = 0, checked = 0
await Promise.all(Array.from({ length: 4 }, async () => { while (at < bins.length) { const f = bins[at++], b = await readFile(f); before += b.length
  if (b[0] === 0x1f && b[1] === 0x8b) { after += b.length; continue }
  const z = await gz(b, { level: 9 }); if (at % 40 === 0) { if (!gunzipSync(z).equals(b)) throw new Error('round trip failed: ' + f); checked++ } await writeFile(f, z); after += z.length } }))
for (const f of files) { const k = inside(f).split('/').slice(0, 2).join('/'); sum[k] = (sum[k] ?? 0) + statSync(f).size }
console.log(`${bins.length} .bin files: ${(before / 1e6).toFixed(1)} MB -> ${(after / 1e6).toFixed(1)} MB (${checked} verified by unpacking)`)
console.log(Object.entries(sum).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `${(v / 1e6).toFixed(2).padStart(8)} MB  ${k}`).join('\n'))
