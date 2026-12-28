#!/usr/bin/env node
// The finished game with one command, on Windows, macOS and Linux: builds if the sources are newer than dist/, then serves dist/ on this computer only.
//   npm run play
import { createServer } from 'node:http'
import { createReadStream, existsSync, readdirSync, statSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { dirname, extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
const PORT = 5190, url = `http://127.0.0.1:${PORT}/`, home = dirname(dirname(fileURLToPath(import.meta.url))), root = join(home, 'dist')
/** Last change of a file or of anything in a folder; the folders count too, so that a deleted file is noticed. */
const changed = f => { const s = statSync(f, { throwIfNoEntry: false }); return !s ? 0 : !s.isDirectory() ? s.mtimeMs : readdirSync(f, { withFileTypes: true }).reduce((t, e) => Math.max(t, e.isDirectory() ? changed(join(f, e.name)) : statSync(join(f, e.name)).mtimeMs), s.mtimeMs) }
const built = changed(join(root, 'index.html')), sources = Math.max(...['index.html', 'package.json', 'package-lock.json', 'vite.config.ts', 'src', 'public', 'tools/pack-dist.mjs'].map(f => changed(join(home, f))))
if (sources > built) {
  if (!existsSync(join(home, 'node_modules'))) { console.error('The packages are missing. Run `npm ci` once, then `npm run play` again.'); process.exit(1) }
  console.log(built ? 'The sources are newer than the finished build. Building again, less than a minute ...' : 'First start: building the game, less than a minute ...')
  const r = spawnSync('npm run build', { cwd: home, stdio: 'inherit', shell: true }); if (r.status !== 0) { console.error('The build failed, see above.'); process.exit(r.status || 1) }
}
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.ktx2': 'image/ktx2', '.webp': 'image/webp', '.avif': 'image/avif', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webm': 'audio/webm', '.txt': 'text/plain; charset=utf-8' }
// Packed .bin and .gz files go out as they are, without Content-Encoding: the loaders unpack them themselves (tools/pack-dist.mjs).
// What Vite names after its content never changes; for everything else the browser asks each time and gets a short "not modified".
const s = createServer(async (q, r) => {
  const no = (code, text) => { r.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8' }); r.end(text) }
  let p; try { p = decodeURIComponent(q.url.split('?')[0]) } catch { return no(400, 'bad address') }
  const f = normalize(join(root, p.endsWith('/') ? p + 'index.html' : p)); if (!f.startsWith(root + sep)) return no(403, 'not allowed')
  const i = await stat(f).catch(() => null); if (!i?.isFile()) return no(404, 'not found: ' + p)
  const tag = `"${i.size.toString(36)}-${Math.floor(i.mtimeMs).toString(36)}"`, head = { ETag: tag, 'Cache-Control': /^\/assets\/[^/]+-[\w-]{8}\.\w+$/.test(p) ? 'public, max-age=31536000, immutable' : 'no-cache' }
  if (q.headers['if-none-match'] === tag) { r.writeHead(304, head); return r.end() }
  r.writeHead(200, { ...head, 'Content-Type': TYPES[extname(f)] ?? 'application/octet-stream', 'Content-Length': i.size }); if (q.method === 'HEAD') return r.end()
  createReadStream(f).on('error', () => r.destroy()).pipe(r)
})
s.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is taken. If the game already runs in another window, open ${url}` : e.message); process.exit(1) })
s.listen(PORT, '127.0.0.1', () => console.log(`Ride Hyderabad runs at ${url}\nOpen it in Chrome. Ctrl+C stops it.`))
