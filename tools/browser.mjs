// One place that knows how to start Chromium with the real GPU.
import { chromium } from 'playwright'
export const BASE = process.env.HYD_URL ?? 'http://127.0.0.1:5199/'
/** Metal on a Mac, Vulkan on Linux, Direct3D (the default) on Windows. A laptop with two chips would else give the weaker one: Chrome does not heed `powerPreference` there. */
const GPU = process.platform === 'darwin' ? ['--use-angle=metal'] : ['--force_high_performance_gpu', ...(process.platform === 'linux' ? ['--use-angle=vulkan', '--enable-features=Vulkan'] : [])]
/** What the numbers were measured on; a run on the wrong chip, or on the processor, says nothing. */
export const chip = p => p.evaluate(async () => { const i = (await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }))?.info; return i ? [i.vendor, i.architecture, i.device, i.description].filter(Boolean).join(' ') : 'no WebGPU' })
export async function open({ w = 1512, h = 893, dpr = 1, vsync = false } = {}) {
  const b = await chromium.launch({ channel: process.env.HYD_CHANNEL ?? 'chromium' /* chrome: the installed one */, headless: true, args: ['--enable-unsafe-webgpu', ...GPU, '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--enable-precise-memory-info', ...(vsync ? [] : ['--disable-frame-rate-limit', '--disable-gpu-vsync'])] })
  const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr }), p = await c.newPage(), log = []
  // Somebody else's half-typed file must not cover the picture with Vite's error panel; the error itself is in the page log.
  await p.addInitScript(() => { const hide = () => { const t = document.createElement('style'); t.textContent = 'vite-error-overlay{display:none!important}'; document.documentElement.append(t) }; document.documentElement ? hide() : addEventListener('DOMContentLoaded', hide, { once: true }) })
  p.on('console', m => { if (['error', 'warning'].includes(m.type()) || m.text().startsWith('[ready]')) log.push(`${m.type()}: ${m.text().slice(0, 600)}`) }); p.on('pageerror', e => log.push('pageerror: ' + String(e).slice(0, 600)))
  return { b, p, log }
}
export async function go(p, query, wait = 60000) { // a first start on a busy machine took more than 30 s at 16:42 on 24 December
  // Pictures and tests need 60 frames a second, not 500. Only a run in a perf slot goes flat out.
  if (process.env.HEAVY_KIND === 'gpu' && !/(^|&)cap=/.test(query)) query += '&cap=60'
  await p.goto(BASE + '?' + query, { waitUntil: 'domcontentloaded', timeout: 20000 })
  await p.waitForFunction(() => document.documentElement.dataset.ready, null, { timeout: wait }); const r = await p.evaluate(() => document.documentElement.dataset.ready); if (r !== '1') throw new Error('page did not become ready: ' + await p.evaluate(() => document.body.innerText.slice(0, 400)))
}
