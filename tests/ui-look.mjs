// Pictures of every screen of the interface, for looking at after a change:  HYD_CHANNEL=chrome node tools/serve-dist.mjs dist -- node tests/ui-look.mjs [folder] [desk|phone]
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const out = process.argv[2] ?? 'shots/ui', phone = process.argv[3] === 'phone', url = process.env.HYD_URL ?? 'http://127.0.0.1:5199/'; mkdirSync(out, { recursive: true })
const b = await chromium.launch({ channel: process.env.HYD_CHANNEL ?? 'chromium', headless: true, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--force_high_performance_gpu', '--mute-audio'] }), c = await b.newContext(phone ? { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1920, height: 953 } }), p = await c.newPage(), log = []; p.on('pageerror', e => log.push(String(e).slice(0, 300))); p.on('console', m => { if (m.type() === 'error') log.push(m.text().slice(0, 300)) })
const wait = ms => p.waitForTimeout(ms), shot = n => p.screenshot({ path: `${out}/${n}.png` }), key = async (k, ms = 500) => { await p.keyboard.press(k); await wait(ms) }
await p.goto(url + (process.env.FLAGS ?? '')); await wait(6500); await shot('00-loading'); await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 90000 }); await wait(2600); await shot('01-start')
if (!phone) {
  await p.keyboard.down('KeyW'); await wait(2500); await shot('02-ride'); await p.keyboard.up('KeyW')
  await p.evaluate(() => __hyd.ui.card({ kind: 'job', id: 'x', title: 'Dinner under the Red Line', te: 'ఎర్రగడ్డ', body: 'Two boxes, four minutes. He was lying.', rupees: 62, bits: ['on time', 'nothing spilt'], secs: 8 })); await wait(900); await shot('03-card'); await key('KeyT', 1500); await shot('04-moment')
}
if (phone) await p.evaluate(() => __hyd.ui.menu.root && document.querySelector('.topbar .hold').click()); else await key('KeyP', 900)
for (const t of ['ride', 'travel', 'day', 'picture', 'sound', 'controls', 'screen', 'journal', 'credits']) { await p.evaluate(t => document.querySelector(`[data-tab="${t}"]`).click(), t); await wait(500); await shot('10-menu-' + t) }
if (!phone) { await p.evaluate(() => document.querySelector('[data-tab=controls]').click()); await p.evaluate(() => document.querySelector('.menu .key.used').click()); await wait(300); await shot('11-rebind'); await key('Escape'); await key('Escape', 700); await p.keyboard.press('F1'); await wait(700); await shot('12-controls'); await key('Escape', 600); await key('KeyM', 1500); await shot('13-map'); await p.fill('#map-q', 'inorbit'); await wait(200); await key('Enter', 900); await shot('14-map-place'); await key('Escape'); await key('Escape', 700); await key('KeyO', 900); await shot('15-photo'); await key('Escape', 600) }
console.log(log.length ? 'ERRORS ' + log.join(' | ') : 'no errors'); await b.close()
