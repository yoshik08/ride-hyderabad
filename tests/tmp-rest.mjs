import { chromium } from 'playwright'
const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--window-position=-1934,0', '--window-size=1936,1056', '--mute-audio', '--force_high_performance_gpu', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion', '--no-first-run'] })
for (const f of ['', 'cut=shadow', 'cut=soft', 'cut=bloom', 'soft=lean', 'skip=veg', 'skip=people,traffic', 'skip=landmarks']) {
  const c = await b.newContext({ viewport: null }), p = await c.newPage(); await p.goto(process.env.HYD_URL + `?ll=17.4478,78.3780,45&bg=1&cap=1000&${f}`); await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 60000 }); await p.waitForTimeout(3500)
  console.log((f || 'all').padEnd(22), await p.evaluate(async () => { const g = []; for (let n = 0; n < 15; n++) { g.push(__hyd.stats().gpu); await new Promise(f => setTimeout(f, 100)) } const s = __hyd.stats(); g.sort((a, b) => a - b); return `chip ${g[7].toFixed(2)} ms, main ${s.cpu.toFixed(2)} ms, ${s.draws} draws, ${(s.tris / 1e6).toFixed(2)}M` })); await c.close() }
await b.close()
