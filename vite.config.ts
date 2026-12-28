import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { extname, join, normalize, sep } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
const TYPES: Record<string, string> = { '.json': 'application/json', '.bin': 'application/octet-stream', '.gz': 'application/octet-stream', '.glb': 'model/gltf-binary', '.ktx2': 'image/ktx2', '.webp': 'image/webp', '.avif': 'image/avif', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.hdr': 'application/octet-stream', '.woff2': 'font/woff2', '.ogg': 'audio/ogg', '.webm': 'audio/webm', '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg', '.txt': 'text/plain; charset=utf-8', '.wasm': 'application/wasm' }
/**
 * Serves public/world, the districts' folders and public/assets from disk at the moment of the request. Vite itself lists public files once at
 * start and follows them with its watcher, which is off for public/ (thousands of baked tiles): new files would come back
 * as index.html. A file that is not there is an honest 404.
 */
const livePublic = (): Plugin => ({
  name: 'live-public', apply: 'serve',
  configureServer(server) {
    const root = join(server.config.root, 'public')
    server.middlewares.use((req, res, next) => {
      let path = ''; try { path = decodeURIComponent((req.url ?? '').split('?')[0]) } catch { return next() }
      if (!/^\/(world|miyapur|gachibowli|kondapur|hafeezpet|erragadda|assets)\//.test(path)) return next()
      const file = normalize(join(root, path)); if (!file.startsWith(root + sep)) { res.statusCode = 403; return res.end() }
      stat(file).then(s => {
        if (!s.isFile()) throw new Error('not a file')
        const tag = `"${s.size.toString(36)}-${Math.floor(s.mtimeMs).toString(36)}"`
        res.setHeader('ETag', tag); res.setHeader('Cache-Control', 'no-cache')
        if (req.headers['if-none-match'] === tag) { res.statusCode = 304; return res.end() }
        res.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream'); res.setHeader('Content-Length', s.size)
        if (req.method === 'HEAD') return res.end()
        createReadStream(file).on('error', () => res.destroy()).pipe(res)
      }).catch(() => { res.statusCode = 404; res.setHeader('Content-Type', 'text/plain'); res.end('not found: ' + path) })
    })
  },
})
/** With hot reload off, Vite never refreshes `import.meta.glob` lists, so a new system or landmark folder would stay invisible. */
const liveGlobs = (): Plugin => {
  const users = new Set<string>()
  return {
    name: 'live-globs', apply: 'serve', enforce: 'pre',
    transform(code, id) { if (code.includes('import.meta.glob')) users.add(id); return null },
    configureServer(server) {
      const stale = (file: string) => { if (!file.includes(`${sep}src${sep}`)) return; const g = server.environments.client.moduleGraph; for (const id of users) { const m = g.getModuleById(id); if (m) g.invalidateModule(m) } }
      server.watcher.on('add', stale); server.watcher.on('unlink', stale)
    },
  }
}
// Many agents edit at once, so no hot reload: every page load sees the files as they are at that moment.
export default defineConfig({
  plugins: [livePublic(), liveGlobs()],
  server: { hmr: false, watch: { ignored: ['**/data/**', '**/.run/**', '**/public/**', '**/docs/**', '**/shots/**', '**/pipeline/**', '**/credits/**'] } },
  build: { target: 'es2023', assetsInlineLimit: 0, chunkSizeWarningLimit: 1500, sourcemap: false },
  worker: { format: 'es' },
  optimizeDeps: { include: ['three/webgpu', 'three/tsl', 'meshoptimizer'] },
})
