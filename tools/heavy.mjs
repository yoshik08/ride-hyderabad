#!/usr/bin/env node
// Machine guard. Every GPU- or CPU-heavy command goes through here so agents share the laptop politely.
//   node tools/heavy.mjs gpu -- <cmd...>     two at a time, a third while 45 % of the memory is free (browsers, screenshots; each takes about 1.5 GB), 180 s at most
//   node tools/heavy.mjs perf -- <cmd...>    alone on the machine (frame-time runs): waits for running browsers, holds new ones back, and cpu jobs stand still while it measures. Keep it under a minute
//   node tools/heavy.mjs cpu -- <cmd...>     four at a time (bakes, texture encodes, builds; three while swap is over 9.5 GB), three threads each; type checks: tools/types.mjs
//   node tools/heavy.mjs bake -- <cmd...>    a cpu job that goes to the head of the line and has a slot of its own: only for bakes of the ground and what stands on it, because everybody waits for them
//   perf-first: a frame-time run that goes to the head of the line, only when the lead says so
// First come, first served. Frame-time runs go in groups of up to three, back to back, so that the browsers are cleared once and not three times; then the others get five minutes if anybody is waiting.
// Waits while memory is short or macOS reports thermal pressure; cpu and gpu jobs also wait up to 60 s while the load is above 26. Runs the command at lower priority (cpu slot only, not bakes).
// A ticket of a sleeping process (.run/wait-perf-0-<pid>) is the lead's way of holding a line back for a while; it goes by itself when that process ends.
import { spawn, execSync } from 'node:child_process'
import { loadavg } from 'node:os'
import { dirname, join } from 'node:path'
import { measuring, GPU_SLOTS } from './quiet.mjs'
import { mkdirSync, writeFileSync, readFileSync, rmSync, appendFileSync, readdirSync, statSync, existsSync } from 'node:fs'
if (process.argv[2] === 'later') { try { process.stdout.write(readFileSync('.run/later.log', 'utf8')) } catch {} process.exit(0) }
const [asked, sep, ...cmd] = process.argv.slice(2), kind = asked === 'bake' ? 'cpu' : asked === 'perf-first' ? 'perf' : asked === 'gpu-first' ? 'gpu' : asked, first = asked !== kind
const SLOTS = { gpu: GPU_SLOTS, cpu: 4, perf: 1 }, MAX = { gpu: 180, perf: 150 } // seconds a job may hold the graphics slots; split longer work
const MIN_FREE = kind === 'gpu' ? 25 : 12 // percent; some swap is fine, the user said so
if (!SLOTS[kind] || sep !== '--' || !cmd.length) { console.error('usage: heavy.mjs gpu|cpu|bake|perf -- cmd...'); process.exit(2) }
mkdirSync('.run', { recursive: true })
// The full type check is shared: one incremental run answers everybody (tools/types.mjs). It needs no slot.
if (kind === 'cpu' && /^(npx )?tsc --noEmit( -p \.)?$/.test(cmd.join(' '))) { const c = spawn('node', ['tools/types.mjs'], { stdio: 'inherit' }); await new Promise(r => c.on('exit', (code, sig) => { process.exitCode = code ?? 1; r(sig) })); process.exit() }
const sh = c => { try { return execSync(c, { stdio: ['ignore', 'pipe', 'ignore'] }).toString() } catch { return '' } }
export const freePct = () => +(sh('memory_pressure').match(/free percentage: (\d+)/)?.[1] ?? 100)
/** Over 9.5 GB of swap the fourth cpu job and the third browser wait: at 11:14 on 24 December four jobs of three processes each and three browsers took 14 GB. */
const crowded = () => loadavg()[0] > 40 || +(sh('sysctl -n vm.swapusage').match(/used = ([\d.]+)M/)?.[1] ?? 0) > 9500 // 11000 until 21:52, when three browsers and three people bakes took the swap to 13.6 GB twice and the load to 124; the load too: at 145 pages no longer started within 90 s
/** On battery the owner is carrying the laptop or working on it: one browser, two cpu jobs, no frame-time runs (their numbers would not count anyway). Bakes go on. Read from the watchdog's log. */
const onBattery = () => { try { const l = readFileSync('.run/health.log', 'utf8').trimEnd(); return / BATTERY$/.test(l.slice(l.lastIndexOf('\n') + 1)) } catch { return false } }
/** `.run/save-battery` (made by the lead, 25 December: twelve hours without mains): while it is there and the Mac runs on battery, no browser starts at all and cpu jobs go one at a time. A refused job is
 *  written to .run/later.log and ends at once with code 75, because a process that waits for hours costs battery too. `node tools/heavy.mjs later` prints the list. */
const saving = () => existsSync('.run/save-battery') && /Battery Power/.test(sh('pmset -g batt'))
if ((kind === 'gpu' || kind === 'perf') && !process.env.HYD_LEAD /* the lead's few, short looks before the end */ && saving()) { appendFileSync('.run/later.log', `${new Date().toISOString()} ${asked} -- ${cmd.join(' ')}\n`); console.error(`[heavy] saving battery: no browser now. Noted in .run/later.log; do not wait and do not repeat it, go on without pictures (docs/BATTERY.md).`); process.exit(75) }
const thrifty = kind === 'cpu' && saving()
const hot = () => { const m = sh('pmset -g therm').match(/CPU_Speed_Limit\s*=\s*(\d+)/); return m ? +m[1] < 80 : false }
const alive = pid => { try { process.kill(pid, 0); return true } catch { return false } }
const grab = d => { try { mkdirSync(d); writeFileSync(d + '/pid', String(process.pid)); writeFileSync(d + '/asked', asked); return true } catch {
  let pid = 0; try { pid = +readFileSync(d + '/pid', 'utf8') } catch {}
  if (pid === process.pid) return true
  if (pid && !alive(pid)) rmSync(d, { recursive: true, force: true }); return false } }
const held = d => { try { const pid = +readFileSync(d + '/pid', 'utf8'); return pid && pid !== process.pid && alive(pid) } catch { return false } }
const GATE = '.run/lock-perf-gate', LAST = '.run/perf-last', born = Date.now(), ticket = `.run/wait-${kind}-${first ? born - 36e5 : born}-${process.pid}`
writeFileSync(ticket, asked)
const tear = () => { try { rmSync(ticket, { force: true }) } catch {} }
/** Living tickets of a kind, oldest first. */
const line = k => readdirSync('.run').filter(f => f.startsWith(`wait-${k}-`)).map(f => { const [, , t, pid] = f.split('-'); return { f, t: +t, pid: +pid } }).filter(x => { if (alive(x.pid)) return true; try { rmSync('.run/' + x.f, { force: true }) } catch {} return false }).sort((a, b) => a.t - b.t || a.pid - b.pid)
const text = f => { try { return readFileSync(f, 'utf8') } catch { return '' } }
/** The fifth cpu slot is for bakes alone: everybody waits for the ground, it must not wait for four long jobs. Bakes go first, but only two at once while other cpu jobs wait: on 24 December they held all four slots for 20 minutes. */
const baking = () => CPU.some(d => held(d) && text(d + '/asked') === 'bake') // no third browser meanwhile: on 24 December the ground got a quarter of a core
const BAKES = 2, CPU = [0, 1, 2, 3, 4].map(i => `.run/lock-cpu-${i}`), bakesFull = () => CPU.filter(d => held(d) && text(d + '/asked') === 'bake').length >= BAKES
/** The line as it counts now: with two bakes at work the waiting bakes step behind the others. */
const queue = () => { const l = line(kind); if (kind !== 'cpu' || !bakesFull()) return l; const bake = x => text('.run/' + x.f) === 'bake'; return [...l.filter(x => !bake(x)), ...l.filter(bake)] }
const myTurn = () => { const open = Array.from({ length: SLOTS[kind] }, (_, i) => `.run/lock-${kind}-${i}`).filter(d => !held(d)).length, at = queue().findIndex(x => x.pid === process.pid); return at < 0 || at < Math.max(1, kind === 'perf' ? 1 : open) }
const GROUP = 3, last = () => { try { return { n: +readFileSync(LAST, 'utf8') || GROUP, ago: Date.now() - statSync(LAST).mtimeMs } } catch { return { n: GROUP, ago: 1e12 } } }
/** A frame-time run has just ended and the next one of its group may follow at once: browsers hold back for these few seconds. */
const follows = () => { const l = last(); return l.n < GROUP && l.ago < 5000 && line('perf').length > 0 }
/** perf-first rests four minutes too while more than ten pictures wait: from 20:45 to 21:30 on 24 December frame-time runs took 30 of 45 minutes and pictures waited 14 to 26 minutes. */
/** With a long line of pictures ten minutes instead of five: at 16:52 on 24 December groups of frame-time runs held everything else still for more than half of the time. */
const resting = () => { const n = line('gpu').length; return !follows() && last().ago < (first ? (n > 10 ? 240000 : 0) : n > 10 ? 600000 : 300000) && n > 0 }; let nth = 1
/** The other two browsers have run for 20 s, so that the memory they need shows in the numbers. */
const settled = () => [0, 1].every(i => { try { return Date.now() - statSync(`.run/lock-gpu-${i}`).mtimeMs > 20000 } catch { return true } })
let mine = []
const take = () => {
  // Whoever holds the gate already goes on, even if somebody was put before them in the meantime: otherwise both wait for ever.
  if (!mine.length && (!myTurn() || kind === 'perf' && !held(GATE) && resting())) return
  if (kind === 'perf' && !mine.length && !process.env.HYD_LEAD && onBattery()) return // until 24 December 20:52 this stood only behind the next line, where a frame-time run never came: one ran on battery from 20:48 on, another was let in at 20:50
  if (kind === 'perf') { // first the gate, so that no new screenshot starts, then every GPU slot
    if (!mine.length) nth = follows() ? last().n + 1 : 1
    if (!grab(GATE)) return; const all = Array.from({ length: SLOTS.gpu }, (_, i) => `.run/lock-gpu-${i}`); mine = [GATE, ...all.filter(grab)]; return mine.length === all.length + 1 ? mine : undefined }
  if (kind === 'gpu' ? held(GATE) || follows() : measuring()) return // no new browser once a frame-time run is due; cpu jobs only wait while it measures
  if (thrifty && CPU.filter(held).length > 1) return // two at a time on battery, bakes too
  if (kind === 'cpu' && asked !== 'bake' && CPU.filter(held).length > 2 && crowded()) return
  if (asked !== 'bake' && onBattery() && ((kind === 'gpu' ? [0, 1, 2].filter(i => held(`.run/lock-gpu-${i}`)).length > 0 : CPU.filter(d => held(d) && text(d + '/asked') !== 'bake').length > 1))) return
  for (let i = 0; i < (asked === 'bake' ? CPU.length : SLOTS[kind]); i++) if (!(kind === 'gpu' && i === 2 && (freePct() < 45 || !settled() || crowded() || baking())) && grab(`.run/lock-${kind}-${i}`)) return mine = [`.run/lock-${kind}-${i}`]
}
const t0 = Date.now(); let lock, said = 0
for (const g of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(g, () => { tear(); for (const d of mine) try { rmSync(d, { recursive: true, force: true }) } catch {}; process.exit(130) })
while (true) {
  const busy = kind !== 'perf' && asked !== 'bake' && loadavg()[0] > 26 && Date.now() - t0 < 60000
  // Only those at the head of the line look at the machine: on 24 December 67 waiting jobs started about 200 `memory_pressure` and `pmset` a second and drove the load over 100.
  const turn = mine.length > 0 || myTurn()
  if (turn && !busy && freePct() >= MIN_FREE && !hot()) { lock = take(); if (lock) {
    if (kind !== 'perf') break
    // Alone on the GPU now. The cpu jobs see that and stand still within a second; wait up to 60 s for any that do not.
    const cpus = () => CPU.filter(d => { try { return held(d) && !existsSync('.run/paused-' + readFileSync(d + '/pid', 'utf8')) } catch { return false } }).length, t = Date.now()
    await new Promise(r => setTimeout(r, 1500)); while (cpus() && Date.now() - t < 60000) await new Promise(r => setTimeout(r, 300))
    console.error(`[heavy] frame-time run starts: ${cpus()} cpu jobs beside it, load ${loadavg()[0].toFixed(0)}${cpus() || loadavg()[0] > 30 ? ' (busy machine: repeat before you trust small differences)' : ''}`); break } }
  if (Date.now() - said > 30000) { said = Date.now(); console.error(`[heavy] waiting for a ${kind} slot (${Math.round((Date.now() - t0) / 1000)}s, mem free ${freePct()}%)`) }
  await new Promise(r => setTimeout(r, (turn ? 400 : kind === 'perf' ? 1000 : 2000) + Math.random() * 400))
}
tear()
const t1 = Date.now(), free = () => { if (kind === 'perf') try { writeFileSync(LAST, String(nth)) } catch {}
  for (const d of mine) try { rmSync(d, { recursive: true, force: true }) } catch {} }
// Number libraries start one thread per core by default; three such jobs would swamp the machine.
const few = kind === 'cpu' ? Object.fromEntries(['OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS', 'VECLIB_MAXIMUM_THREADS', 'NUMEXPR_NUM_THREADS', 'POLARS_MAX_THREADS'].map(k => [k, process.env[k] ?? '3'])) : {}
const env = { ...process.env, ...few, HEAVY_KIND: kind }
// On battery everything goes to the efficiency cores: about three times slower, for a fraction of the energy (25 December: 25 to 34 W with loose scripts on the fast cores, empty in 2.5 hours).
// Windows has no `nice` and starts npx and npm only through a shell: there the command runs as it is, and npx and npm through their own scripts, so that arguments need no quoting.
const WIN = process.platform === 'win32', cli = n => [process.env.npm_execpath && join(dirname(process.env.npm_execpath), n + '-cli.js'), join(dirname(process.execPath), 'node_modules/npm/bin', n + '-cli.js')].find(f => f && existsSync(f))
const bare = () => { const js = /^np[mx]$/.test(cmd[0]) && cli(cmd[0]); return js ? spawn(process.execPath, [js, ...cmd.slice(1)], { stdio: 'inherit', env }) : spawn(cmd[0], cmd.slice(1), { stdio: 'inherit', env }) }
const p = WIN ? bare() : thrifty ? spawn('taskpolicy', ['-b', ...cmd], { stdio: 'inherit', env }) : kind === 'cpu' && asked !== 'bake' ? spawn('nice', ['-n', '8', ...cmd], { stdio: 'inherit', env }) : spawn(cmd[0], cmd.slice(1), { stdio: 'inherit', env })
// A cpu job stands still while a frame-time run measures: its own processes are stopped, then go on where they were. Five minutes at most.
const note = `.run/paused-${process.pid}`, family = () => { const kids = {}; for (const l of sh('ps -Ao pid=,ppid=').split('\n')) { const [a, b] = l.trim().split(/\s+/).map(Number); if (a) (kids[b] ??= []).push(a) } const out = [], walk = x => { out.push(x); for (const k of kids[x] ?? []) walk(k) }; if (p.pid) walk(p.pid); return out }
/** On Windows a signal ends only the process itself, not what it has started. */
const end = s => { if (WIN) sh(`taskkill /T /F /PID ${p.pid}`); else p.kill(s) }
let still = [], since = 0
const signal = (l, s) => { for (const x of l) try { process.kill(x, s) } catch {} }
const go = () => { if (!still.length) return; signal(still.reverse(), 'SIGCONT'); still = []; try { rmSync(note, { force: true }) } catch {} }
if (kind === 'cpu' && !WIN /* nothing there stops and goes on */) setInterval(() => { const m = measuring(); if (m && !still.length && !since) { since = Date.now(); still = family(); writeFileSync(note, still.join(' ')); signal(still, 'SIGSTOP') } else if (!m || Date.now() - since > 300000) { go(); if (!m) since = 0 } }, 500).unref()
/** After a frame-time run: wake what was left standing by a job whose own guard is gone. */
const wake = () => { if (kind === 'perf') for (const f of readdirSync('.run').filter(f => f.startsWith('paused-'))) if (!alive(+f.slice(7))) { try { signal(readFileSync('.run/' + f, 'utf8').split(' ').map(Number).filter(x => x > 1), 'SIGCONT'); rmSync('.run/' + f, { force: true }) } catch {} } }
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { go(); end(s); free(); wake(); process.exit(130) })
process.on('exit', () => { go(); tear(); free(); wake() })
if (MAX[kind]) setTimeout(() => { console.error(`[heavy] stopped: a ${kind} job may hold its slot for ${MAX[kind]} s. Split it into parts.`); end('SIGTERM'); setTimeout(() => end('SIGKILL'), 4000).unref() }, MAX[kind] * 1000).unref()
p.on('error', e => { console.error('[heavy]', e.message); process.exit(127) })
p.on('exit', c => { appendFileSync('.run/heavy.log', `${new Date().toISOString()} ${kind} wait=${t1 - t0}ms run=${Date.now() - t1}ms exit=${c} ${cmd.join(' ').slice(0, 140)}\n`); free(); process.exit(c ?? 1) })
