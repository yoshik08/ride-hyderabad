#!/usr/bin/env node
// Frame-time run along a route, at the budget's resolution (1512x893, pixel ratio 1.5, quality 2).
// npm run perf -- --route start|lake|bridge|hitec|mindspace|knowledge|seam-west|seam-east|stadium|miyapur|all [--cold 1] [--rides 1] [--secs 8] [--hz 120] [--q 2] [--extra "skip=traffic"] [--json out.json] [--ab "skip=sky"]
// Moves the free camera along real road centrelines at 14 m/s, so it works without the bike. --ab rides a second time with those flags. --rides 3 prints the median of three; split it over routes, a job may take 150 s.
//
// What a player sees comes first: from the moment the page says "ready", the game runs --secs seconds at the pace of a --hz display, and the GPU stamps the end of the pass that
// fills the canvas. `p50 p95 p99` and `longest` are times between two finished pictures (the first counts from "ready"; alone it is `first`), `missed` the share of ticks in percent without a new one. The callbacks of the main thread
// are no measure: flat out, the browser sends off two or three frames and then waits for the GPU, so their p99 reads 24 ms on a ride where the pictures come 11.6 ms apart at worst in a hundred.
// --cold 1 changes three numbers in every shader by a few millionths, so that neither the browser nor macOS has it ready: the state of a first visitor.
// Then 3 s flat out: `flat` is the mean time a picture takes (what is left to `1000/hz` is air), `gpu` from the start of a frame's first pass to the end of its last. Then 2 s at 60 Hz for `cpu`, the main thread's own work.
// The pace is a timer on a fixed grid, not a real display (this browser's own clock runs at 60). `keptMB` is the heap a forced collection leaves, `heapMB` the highest reading, garbage included.
import { execFileSync, spawnSync } from 'node:child_process'
import { loadavg } from 'node:os'
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
if (!process.env.HYD_LOCKED) { const r = spawnSync('node', ['tools/heavy.mjs', 'perf', '--', 'node', ...process.argv.slice(1)], { stdio: 'inherit', env: { ...process.env, HYD_LOCKED: '1' } }); process.exit(r.status ?? 1) }
const a = {}; for (let i = 2; i < process.argv.length; i += 2) a[process.argv[i].replace(/^--/, '')] = process.argv[i + 1]
// Miyapur is opt-in. Keep the default HITEC City route set comparable.
const R = { start: '17.4357,78.382439,126', lake: '17.432425,78.386606,126', bridge: '17.43235,78.38655,118', hitec: '17.4478,78.3780,45', mindspace: '17.4412,78.3812,240', knowledge: '17.43301,78.37929,127', /* over the seam between HITEC City and Gachibowli on Old Bombay Road, and Gachibowli by itself; only when named */ 'seam-west': '17.43931,78.362569,304', 'seam-east': '17.440331,78.361439,124', stadium: '17.450407,78.347192,130' } // each within 120 m of a road; knowledge was not before 24 December 2026, 04:45 UTC, and stood still
/** Runs on battery and on mains do not compare. */
const power = () => { try { const o = k => execFileSync('pmset', ['-g', ...k], { encoding: 'utf8' }); return (/AC Power/.test(o(['batt'])) ? 'mains' : 'battery') + (/(lowpowermode|powermode)\s+1/.test(o([])) ? ', low power mode' : '') } catch { return 'unknown' } }
const from = power(), load = Math.round(loadavg()[0]), cold = !!+(a.cold ?? 0), hz = +(a.hz ?? 120), rides = +(a.rides ?? 1), names = (a.route ?? 'all') === 'all' ? Object.keys(R).filter(n => !['lake', 'seam-west', 'seam-east', 'stadium'].includes(n)) : a.route.split(','), secs = +(a.secs ?? 8)
console.log(`power: ${from}, machine load ${load}${cold ? ', cold: every shader new to the browser and to macOS' : ''}`)
const { chip, open, go } = await import('./browser.mjs'), { inject, seen } = await import('./pace.mjs')
let told = false
const run = async extra => {
  const { b, p, log } = await open({ dpr: 1.5 }), out = {}; await p.addInitScript(inject, [hz, cold])
  try { for (const n of names) {
    const start = n === 'miyapur' ? 'district=miyapur&ll=17.493718,78.367953,265' : 'll=' + R[n]
    await go(p, `${start}&view=free&hour=${a.hour ?? 16.4}&q=${a.q ?? 2}&auto=0&alt=1.7&ui=0&${a.extra ?? ''}&${extra}`); if (!told) { told = true; console.log('chip:', await chip(p)) }
    const o = await p.evaluate(async secs => {
      const H = window.__hyd, P = window.__run, E = H.engine, smp = { cpu: [], gpu: [], draws: [], tris: [], heap: [] }, ride = secs => P.ride(secs, H => { const s = H.stats(); for (const k in smp) smp[k].push(s[k]) })
      const metres = await ride(secs), pics = await P.read(), first = P.first, made = P.made.filter(m => m[0] > P.ready).map(m => m[1])
      P.pace(0); await ride(0.5); P.start(); await ride(1.5); const flat = await P.read(); E.timer = P.timer; await ride(0.3); smp.gpu.length = 0; await ride(1.5); const gpu = smp.gpu.slice()
      P.pace(60); await ride(0.7); smp.cpu.length = 0; await ride(1.5); P.pace(0); const s = H.stats(); return { metres, first, pics, flat, gpu, made, smp, marks: H.marks, cost: H.cost, mb: s.mb, parts: s.parts, failed: s.failed }
    }, secs), cdp = await p.context().newCDPSession(p); await cdp.send('HeapProfiler.enable'); await cdp.send('HeapProfiler.collectGarbage'); o.kept = await p.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 1e6)); await cdp.detach(); (out[n] ??= []).push(o)
  } } finally { await b.close() } return { out, log }
}
const f = v => Math.round(v * 100) / 100, mean = l => l.reduce((x, y) => x + y, 0) / l.length, pct = (l, q) => { const s = [...l].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * q))] }, sum = {}
const row = o => ({ ...seen(o.pics, hz), madeAtOnce: o.made.filter(m => m === 'at once').length, madeBeside: o.made.filter(m => m === 'beside').length, flat: f(mean(o.flat)), gpu: f(pct(o.gpu, .5)), cpu: f(mean(o.smp.cpu)), draws: Math.round(Math.max(...o.smp.draws)), tris: Math.round(Math.max(...o.smp.tris)), keptMB: o.kept, heapMB: Math.max(...o.smp.heap), dlMB: o.mb, ready: o.marks.ready, first: Math.round(o.first), metres: Math.round(o.metres) })
const show = (tag, all) => { for (const n of names) { const l = all.map(({ out }) => row(out[n][0])); for (const x of l) console.log((tag + n).padEnd(12), JSON.stringify(x)); if (l.length > 1) console.log((tag + n + ' median').padEnd(12), JSON.stringify(Object.fromEntries(Object.keys(l[0]).map(k => [k, pct(l.map(x => x[k]), .5)])))); sum[tag + n] = l; const o = all.at(-1).out[n][0]; console.log('   main thread ms:', Object.entries(o.cost).filter(([, v]) => v >= 0.005).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', '), o.failed.length ? 'FAILED ' + JSON.stringify(o.failed) : '') } const s = [...new Set(all.flatMap(x => x.log))].filter(l => !l.startsWith('log')); if (s.length) console.log('--- page log\n' + s.slice(0, 12).join('\n')) }
const A = [], B = []; for (let i = 0; i < rides; i++) { if (a.ab && i % 2) B.push(await run(a.ab)); A.push(await run('')); if (a.ab && !(i % 2)) B.push(await run(a.ab)) } show('', A); if (a.ab) { console.log(`--- with ${a.ab}`); show('B:', B) }
if (a.json) writeFileSync(a.json, JSON.stringify(sum, null, 1)); mkdirSync('.run', { recursive: true }); appendFileSync('.run/perf.log', JSON.stringify({ at: new Date().toISOString(), args: a, power: power() === from ? from : `${from}, then ${power()}`, load, sum }) + '\n')
