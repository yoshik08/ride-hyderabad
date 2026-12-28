// Does the short way for things that stand still (`restStill` in src/core/upload.ts) leave the picture as it is? The same frozen moments with ?rest=0 and without, compared pixel by pixel.
//   HYD_CHANNEL=chrome node tools/serve-dist.mjs dist -- node tests/ui-same.mjs
import { chromium } from 'playwright'
import sharp from 'sharp'
const b = await chromium.launch({ channel: process.env.HYD_CHANNEL ?? 'chromium', headless: true, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--force_high_performance_gpu', '--mute-audio'] }), P = {}; let bad = 0
const only = process.argv[2], at = [['start by day', -60, 254, 126, 16.4], ['hitec at night', -520, -1080, 45, 21], ['Moti Nagar at sunset', 4188, -2165, 0, 17.5], ['the bridge at night', 700, 700, 100, 20]].filter(q => !only || new RegExp(only).test(q[0]))
for (const f of ['rest=0', 'rest=1', 'rest=0&again', 'rest=1&again']) { const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage(); await p.goto(`${process.env.HYD_URL}?${f}&auto=0&ui=0&skip=traffic,people&flow=0&hour=16.4&cap=60&seed=1&nosave&cloud=0`); await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 90000 })
  for (const [n, x, z, h, hour] of at) { await p.evaluate(async ([x, z, h, hour]) => { __hyd.freeze(false); __hyd.set({ hour }); await __hyd.teleport({ lat: 17.438 - z / 110668, lon: 78.383 + x / 106212, heading: h }) }, [x, z, h, hour]); await p.waitForTimeout(3000); await p.evaluate(() => __hyd.freeze(true)); await p.waitForTimeout(900); (P[n] ??= []).push(await sharp(await p.screenshot()).removeAlpha().raw().toBuffer()) } await p.context().close() }
const off = (a, q) => { let n = 0; for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - q[i]) > 20) n++; return n / a.length * 100 }
// Wind and clouds move, so no two runs are quite alike: what counts is whether old and new differ by more than two runs of one kind do.
for (const [n, [o1, n1, o2, n2]] of Object.entries(P)) {
  const same = Math.max(off(o1, o2), off(n1, n2)), mixed = Math.min(off(o1, n1), off(o1, n2), off(o2, n1), off(o2, n2)), ok = mixed <= same + 0.15; console.log(ok ? 'ok  ' : 'FAIL', n.padEnd(22), `old against old ${off(o1, o2).toFixed(2)} %, new against new ${off(n1, n2).toFixed(2)} %, old against new at best ${mixed.toFixed(2)} %`)
  if (!ok) { bad++; const d = Buffer.alloc(o1.length); for (let i = 0; i < d.length; i++) d[i] = Math.min(255, Math.abs(o1[i] - n1[i]) * 4); for (const [k, q] of [['old', o1], ['new', n1], ['off', d]]) await sharp(q, { raw: { width: 1280, height: 720, channels: 3 } }).png().toFile(`.run/same-${n.replace(/\W+/g, '-')}-${k}.png`) }
}
await b.close(); process.exit(bad ? 1 : 0)
