import { chromium } from 'playwright'
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--force_high_performance_gpu', '--mute-audio'] }), p = await (await b.newContext({ viewport: { width: 1920, height: 953 } })).newPage()
await p.goto(process.env.HYD_URL + '?cap=30&auto=0&ui=0&cars=0&skip=people&seed=1'); await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 60000 }); await p.waitForTimeout(3000); await p.evaluate(() => { __hyd.ctx.quality.auto = false; __hyd.freeze(true) })
for (const r of [1.5, 1.25, 1]) { await p.evaluate(r => __hyd.engine.resize(r), r); await p.waitForTimeout(1500); await p.screenshot({ path: `.run/look-${r}.png` }) }
await b.close()
