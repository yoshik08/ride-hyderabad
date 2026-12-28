// Reasons to ride. This file joins the pure parts of the game layer (jobs, trials, places, awards, first ride) to the running city
// and fills the store the interface reads. Rule of the house: nothing here may stop anybody from simply riding around.
import { DISTRICT, MIYAPUR, shiftOf } from '../districts/active.ts'
import { rim, toX, toZ, toLat, toLon } from '../core/geo.ts'
import type { Ctx, System } from '../core/types'
import { MOVER } from '../core/movers'
import { NODE } from '../core/roads'
import { Atlas, halt, type Halt } from './atlas'
import { AWARDS, earned, type Ride } from './awards'
import { BEGIN, DESTINATION, END, FirstRide, GOLD, type Hands } from './first'
import { iconId } from './icons'
import { JOBS, RULES, within, type Job } from './jobs'
import { LINES } from './lines'
import { Marks, TINT } from './markers'
import { Motion } from './motion'
import { PLACE_ICON, PLACES, place, type Place } from './places'
import { turnsOf } from './turns'
import { Follow, Router, type Route, type Vehicle } from './route'
import { JobRun, PHOTO, Planner, Tail } from './run'
import { fresh, read, write, type Save } from './save'
import { SECRETS, thing } from './secrets'
import { Skill } from './skill'
import { act, changed, game, type Card, type Goal, type Meter, type Tone } from './store'
import { Auto, Find, GhostRider } from './things'
import { course, Ghost, medalOf, medals, TRIALS, TrialRun, VIA, viaSpots, type Course, type TrialDef } from './trials'

/** Somebody waiting, or a start line. `jobs` take turns. */
interface Stand { kind: 'job' | 'trial'; id: string; at: Halt; jobs: Job[]; def: TrialDef | null; icon: number; y: number; gx: number; gz: number; /** just used: the rider must leave first */ rest: boolean }
type Mode = 'free' | 'first' | 'job' | 'line' | 'trial'

let C: Ctx, router: Router, plan: Planner, atlas: Atlas, S: Save = fresh(), marks: Marks, find: Find, ghost: GhostRider, auto: Auto, store: Storage | null = null
let mode: Mode = 'free', run: JobRun | null = null, trial: TrialRun | null = null, best: Ghost | null = null, first: FirstRide | null = null, stand: Stand | null = null, goal: Goal | null = null
let quiet = false, wantYes = false, wantStop = false, dirty = false, saveIn = 5, cardLeft = 0, slow = 0, ms = 0, was = { metres: 0, near: 0 }, lineAt = 0, seenV = -1, lx = 0, lz = 0, still = 0, belled = false, told = 0, clock = 0, homeHour = 0
const stands: Stand[] = [], motion = new Motion(), skill = new Skill(), tail = new Tail(), courses = new Map<string, Course>(), hands: Hands = { throttle: 0, brake: 0, steer: 0, horn: false }, ghostAt = { x: 0, y: 0, z: 0, heading: 0, lean: 0 }, leaving = new Map<string, boolean>()
const rideNow: Ride = { clean: 0, smooth: 100, metres: 0, hour: 12, wet: 0, speed: 0, still: 0, onBridge: false }

const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`, tenths = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`
const sound = (id: string, gain = 0.6) => C.bus.emit('sound', { id, gain })
const showCard = (c: Omit<Card, 'te' | 'line' | 'rupees' | 'bits' | 'secs'> & Partial<Card>) => { const k: Card = { te: '', line: null, rupees: 0, bits: [], secs: 6, ...c }; game.card = k; cardLeft = k.secs; changed() }
/** Small remarks. Never two within a few seconds, none during a time trial or under a card. */
let quietFor = 6
const remark = (text: string, sub = '', gap = 9) => { if (quietFor > 0 || cardLeft > 0 || mode === 'trial' || mode === 'line' || mode === 'first') return false; quietFor = gap; C.bus.emit('toast', { text, sub }); return true }

// ---- hour and weather: both glide, and what the rider had set comes back afterwards
let hourTo = NaN, hourPace = 0; const sky = { rain: 0, cloud: 0, secs: 0 }, before = { rain: 0, cloud: 0, rate: 0, on: false }
const hourGap = (to: number) => { const d = (to - C.env.hour) % 24; return d > 12 ? d - 24 : d < -12 ? d + 24 : d }
const goHour = (to: number, secs: number) => { hourTo = to; hourPace = Math.abs(hourGap(to)) / Math.max(0.01, secs) }
function glide(dt: number) {
  const e = C.env; if (hourTo === hourTo) { const d = hourGap(hourTo), s = hourPace * dt; if (Math.abs(d) <= s + 1e-4) { e.hour = (hourTo + 24) % 24; hourTo = NaN } else e.hour = (e.hour + Math.sign(d) * s + 24) % 24 }
  if (sky.secs > 0) { const k = Math.min(1, dt / sky.secs); sky.secs -= dt; e.rain += (sky.rain - e.rain) * k; e.cloud += (sky.cloud - e.cloud) * k; if (sky.secs <= 0) { e.rain = sky.rain; e.cloud = sky.cloud; C.bus.emit('weather', { wet: e.wet }) } }
}
function moment(j: Job) {
  const e = C.env; homeHour = e.hour; before.rate = e.rate; before.on = true; before.rain = e.rain; before.cloud = e.cloud
  if (j.hours && !within(e.hour, j.hours)) { const a = hourGap(j.hours[0] % 24), b = hourGap(j.hours[1] % 24); goHour(j.until !== undefined || Math.abs(a) <= Math.abs(b) ? j.hours[0] % 24 : j.hours[1] % 24, 3.5) }
  if (j.until !== undefined) e.rate = 0
  if (j.rain) { sky.rain = j.rain; sky.cloud = 0.93; sky.secs = 9 }
}
function moreOver(j: Job) { if (!before.on) return; before.on = false; C.env.rate = before.rate; if (j.rain) { sky.rain = before.rain; sky.cloud = before.cloud; sky.secs = 25 } }

// ---- goal
let routes = 0
const newGoal = (kind: Goal['kind'], id: string, icon: string, title: string, who: string): Goal => ({ kind, id, icon, title, task: '', who, x: 0, y: 0, z: 0, target: '', route: new Float32Array(0), routeN: 0, routeAt: 0, routeV: ++routes, left: 0, time: -1, limit: 0, step: 1, steps: 1, meters: [], clock: 0, delta: NaN })
function lay(g: Goal, r: Route | null) { const n = r ? r.n : 0, a = new Float32Array(n * 2); for (let i = 0; i < n; i++) { a[i * 2] = r!.x[i]; a[i * 2 + 1] = r!.z[i] } g.route = a; g.routeN = n; g.routeAt = 0; g.routeV = ++routes
  if (MIYAPUR && g.kind==='job') {
    g.turns=r ? turnsOf(r,()=>'' ).map(t=>({dir:t.dir,left:r.len-t.at})) : []
  }
}
const task = (g: Goal, t: string) => { if (g.task !== t) { g.task = t; changed() } }
/** The text is only made when its number changes. */
const meter = (m: Meter, value: number, n: number, unit: string, tone: Tone) => { m.value = value; m.tone = tone; if (m.n !== n) { m.n = n; m.text = n + unit } }
function put(g: Goal, x: number, y: number, z: number, name: string) { g.x = x; g.y = y; g.z = z; g.target = name }

// ---- jobs
const jobOf = (s: Stand) => { let b = s.jobs[0], n = 1e9; for (const j of s.jobs) { const k = S.jobs[j.id]?.n ?? 0; if (k < n) { n = k; b = j } } return b }
function offer(s: Stand | null) {
  if (!s) { if (game.prompt) { game.prompt = null; changed() } return }
  if (s.kind === 'job') { const j = jobOf(s); game.prompt = { key: 'E', icon: (j.rules ?? RULES[j.kind]).icon, title: `${j.who}: ${j.title}`, sub: j.ask, line: LINES[j.say] }; say(s.at, j.say) }
  else { const d = s.def!, c = courses.get(d.id), m = c && medals(c.route, C.player.vehicle), b = S.trials[d.id + '/' + C.player.vehicle]; game.prompt = { key: 'E', icon: 'flag', title: `Time trial: ${d.name}`, sub: `${d.about}${m ? ` Gold in ${mmss(m.gold)}.` : ''}${b ? ` Your best: ${tenths(b.t)}.` : ''}`, line: null } }
  changed()
}
let saidAt = -99
function say(at: { mx: number; mz: number; y: number }, id: Job['say'], force = false) { if (!force && clock - saidAt < 25) return; saidAt = clock; const l = LINES[id]; C.bus.emit('chat', { x: at.mx, y: at.y + 1.6, z: at.mz, text: l.text, roman: l.roman, mean: l.mean }) }
function startJob(s: Stand, j: Job) {
  const p = C.player; mode = 'job'; run = new JobRun(j, atlas, plan, p.vehicle, p); seenV = -1; const r = run.rules, g = goal = newGoal('job', j.id, r.icon, j.title, j.who); g.steps = j.to.length; g.task = j.to[0].task; put(g, run.halt.mx, run.halt.y, run.halt.mz, nameOf(run.halt.id))
  if (r.heat) g.meters.push({ id: 'heat', label: r.heat.label, value: 1, text: '', tone: 'good', n: -1 }); if (r.spill) g.meters.push({ id: 'load', label: r.spill.label, value: 1, text: '', tone: 'good', n: -1 })
  if (r.follow) { void auto.load(); const h = s.at; tail.start(h.x + (h.mx - h.x) * 0.55, h.y, h.z + (h.mz - h.z) * 0.55, h.heading); told = 0 }
  moment(j); game.goal = g; game.prompt = null; s.rest = true; stand = null; sound('ui_yes'); changed()
}
const nameOf = (id: string) => place(id)?.name ?? (id === 'lake-gate' ? 'the lake gate' : id)
const jobGoal = () => { const r = run!, g = goal!; g.step = r.i + 1; put(g, r.halt.mx, r.halt.y, r.halt.mz, nameOf(r.halt.id)) }
function jobStep(dt: number, p: Ctx['player']) {
  const r = run!, g = goal!, j = r.job, ev = r.update(dt, p, motion); if (r.routeV !== seenV) { seenV = r.routeV; lay(g, r.follow.route) }
  if(MIYAPUR)g.offRoute=r.follow.off>25
  g.routeAt = r.follow.i; g.left = r.distance(p); g.time = r.left; g.limit = r.limit
  const h = r.rules.heat, l = r.rules.spill; let k = 0
  if (h) { const v = r.heat, q = (v - h.to) / (h.from - h.to); meter(g.meters[k++], Math.max(0, q), Math.round(v), ' ' + h.unit, q > 0.45 ? 'good' : q > 0.18 ? 'warn' : 'bad') }
  if (l) { const q = (r.load - l.keep) / (1 - l.keep); meter(g.meters[k], r.load, Math.round(r.load * 100), ' %', q > 0.55 ? 'good' : q > 0.25 ? 'warn' : 'bad') }
  if (j.until !== undefined && hourTo !== hourTo && r.metres > 0 && j.hours) { let done = -g.left; for (let i = 0; i <= r.i; i++) done += r.legs[i]?.len ?? 0; const a = Math.max(0, Math.min(1, done / r.metres)), want = j.hours[0] + (j.until - j.hours[0]) * a, gap = hourGap(want % 24); if (gap > 0) C.env.hour = (C.env.hour + Math.min(gap, dt * 0.02 + gap * dt * 0.3)) % 24 }
  if (r.phase === 'ride') { const s = r.stop; if (s.how === 'photo') { const d = Math.hypot(p.x - r.halt.x, p.z - r.halt.z); let a = ((s.look! - p.heading) % 360 + 540) % 360 - 180; task(g, d > PHOTO.reach || Math.abs(p.y - r.halt.y) > 4 ? s.task : Math.abs(p.speed) > 0.9 ? 'Here is good. Stop for the picture' : Math.abs(a) > PHOTO.turn ? a > 0 ? 'Turn the bike a little to the right' : 'Turn the bike a little to the left' : 'Hold still') } else task(g, s.task) }
  if (r.rules.follow) { tail.update(dt, p); r.astray = tail.astray; if (tail.gap > 55 && clock - told > 14) { told = clock; C.bus.emit('horn', { x: tail.x, y: tail.y, z: tail.z, kind: 'auto', by: 'traffic' }); C.bus.emit('toast', { text: `${j.who} is falling behind`, sub: 'Slow down until you hear the engine.' }) } }
  if (ev === 'stop') { sound('ui_gate'); jobGoal(); if (j.kind === 'heritage') tell(place(r.halts[r.i - 1].id)); changed() }
  else if (ev === 'done') endJob(true); else if (ev === 'fail') endJob(false)
}
function endJob(ok: boolean) {
  const r = run!, j = r.job; mode = 'free'; run = null; goal = null; game.goal = null; moreOver(j); dirty = true; const at = r.halt, bits: string[] = []; for (const s of stands) if (Math.hypot(s.at.mx - C.player.x, s.at.mz - C.player.z) < 30) s.rest = true
  if (ok) {
    const pay = r.pay(S.streak), b = S.jobs[j.id] ?? { n: 0, best: 0 }; S.streak++; S.bestStreak = Math.max(S.bestStreak, S.streak); S.rupees += pay; S.jobs[j.id] = { n: b.n + 1, best: Math.max(b.best, pay) }
    bits.push(mmss(r.t)); if (r.rules.heat) bits.push(`${Math.round(r.heat)} ${r.rules.heat.unit}`); else if (r.rules.spill) bits.push(`${r.rules.spill.label} ${Math.round(r.load * 100)} %`); if (S.streak > 1) bits.push(`${S.streak} in a row`)
    if (j.kind !== 'heritage' && !S.places.includes(at.id) && PLACES.some(p=>p.id===at.id)) S.places.push(at.id)
    if (j.kind === 'heritage') tell(place(at.id))
    say(at, j.thanks, true); sound('ui_done', 0.8); showCard({ kind: 'job', id: j.id, icon: r.rules.icon, title: j.title, body: j.done, rupees: pay, bits, secs: 7 })
  } else {
    const pay = Math.round(j.pay[0] * 0.25 / 5) * 5; S.rupees += pay; if (S.streak > 2) bits.push(`${S.streak} in a row ends here`); S.streak = 0; saidAt = clock
    sound('ui_fail', 0.6); showCard({ kind: 'fail', id: j.id, icon: r.rules.icon, title: r.reason === 'spill' ? (j.rules ? 'The load came loose' : 'Too much went over') : r.reason === 'lost' ? 'Lost each other' : 'Not this time', body: j.fail, rupees: pay, bits, line: LINES[j.sorry], secs: 6 })
  }
  lists(); changed()
}

// ---- time trials
function gates(c: Course) { for (const g of c.gates) { const n = C.roads.nearest(g.x, g.z, 6, g.y); if (n) g.hw = Math.max(2.8, Math.min(8, C.roads.edges[n.edge].w / 2 + 0.35)) } return c }
function startTrial(s: Stand) { const c = courses.get(s.def!.id); if (!c) return; mode = 'line'; const g = goal = newGoal('trial', s.id, 'flag', s.def!.name, ''); g.task = 'Line up at the start'; g.steps = c.gates.length - 1; lay(g, c.route); const q = c.gates[0]; put(g, q.x, q.y, q.z, 'Start'); trial = new TrialRun(c, C.player.vehicle, S.trials[key()]?.splits ?? null); best = Ghost.decode(S.trials[key()]?.ghost ?? '', c.gates[0]); lineAt = 0; passed = 0; aimGates(); game.goal = g; game.prompt = null; s.rest = true; stand = null; sound('ui_yes'); changed() }
const key = () => goal!.id + '/' + C.player.vehicle
function trialStep(dt: number, p: Ctx['player']) {
  const t = trial!, g = goal!, c = t.c, a = c.gates[0]; if (passed > 0) passed -= dt
  if (mode === 'line') {
    let dh = Math.abs(((p.heading - a.heading) % 360 + 540) % 360 - 180); const d = Math.hypot(p.x - a.x, p.z - a.z), ok = d < 9 && Math.abs(p.speed) < 0.8 && dh < 60 && Math.abs(p.y - a.y) < 4; g.left = d
    if (!ok) { if (lineAt > 0) sound('ui_no', 0.4); lineAt = 0; t.count = 3; task(g, d < 9 ? dh >= 60 ? 'Turn round, the road runs the other way' : 'Stop here for the start' : 'Line up at the start'); return }
    lineAt += dt; const n = Math.ceil(3 - lineAt); if (n > 0) { const w = n === 3 ? '3' : n === 2 ? '2' : '1'; if (g.task !== w) { task(g, w); sound('ui_count', 0.6) } t.update(dt, p); if (t.phase === 'count') return }
    while (t.phase === 'count') t.update(0.05, p); mode = 'trial'; task(g, 'Go'); sound('ui_go', 0.9)
  }
  const ev = t.update(dt, p, motion.jumped), q = t.gate; g.clock = t.t; g.step = t.i; g.routeAt = t.follow.i; g.left = t.follow.left; g.delta = t.delta; put(g, q.x, q.y, q.z, t.i === c.gates.length - 1 ? 'Finish' : 'Next gate')
  if (ev === 'gate') { sound('ui_gate', 0.7); passed = 0.5; aimGates(); task(g, t.i === c.gates.length - 1 ? 'Last stretch' : 'Through the next gate') } else if (ev === 'stop') endTrial('The clock was stopped') ; else if (ev === 'finish') finish()
}
function endTrial(why: string) { mode = 'free'; trial = null; best = null; goal = null; game.goal = null; ghost.hide(); C.bus.emit('toast', { text: why, sub: '' }); changed() }
function finish() {
  const t = trial!, k = key(), m = medals(t.c.route, t.veh), old = S.trials[k], medal = medalOf(t.t, m), was = old ? medalOf(old.t, m) : '', R = { '': 0, bronze: 20, silver: 40, gold: 80 } as Record<string, number>, better = !old || t.t < old.t, pay = Math.max(0, R[medal] - R[was]); S.rupees += pay
  if (better) S.trials[k] = { t: Math.round(t.t * 100) / 100, splits: t.splits.slice(), ghost: t.rec.encode() }
  const bits = [tenths(t.t)]; if (medal) bits.push(medal); if (old) bits.push(`${t.t < old.t ? '-' : '+'}${Math.abs(t.t - old.t).toFixed(1)} s`); mode = 'free'; trial = null; best = null; goal = null; game.goal = null; dirty = true; ghost.hide(); sound('ui_done', 0.9)
  showCard({ kind: 'trial', id: t.c.def.id, icon: 'flag', title: t.c.def.name, body: better ? old ? 'Your best yet. The ghost has moved up.' : 'First time on the board. Next time you ride against yourself.' : 'Your ghost was quicker today.', rupees: pay, bits, secs: 7 }); lists(); changed()
}
/** left x y z, right x y z, slope x z for the gate just passed and the next two */ const G = new Float32Array(32); let passed = 0
function aimGates() { const c = trial?.c; if (!c) return; for (let k = 0; k < 4; k++) { const g = c.gates[trial!.i - 1 + k]; if (!g) continue; const h = g.heading * Math.PI / 180, x = Math.cos(h) * g.hw, z = Math.sin(h) * g.hw, o = k * 8; G[o] = g.x - x; G[o + 1] = C.ground.at(g.x - x, g.z - z, g.y + 0.8).y; G[o + 2] = g.z - z; G[o + 3] = g.x + x; G[o + 4] = C.ground.at(g.x + x, g.z + z, g.y + 0.8).y; G[o + 5] = g.z + z; const t = C.ground.at(g.x, g.z, g.y + 0.8); G[o + 6] = t.y } }

// ---- places, finds, honours
let scan = 0
function tell(p: Place | undefined) { if (!p) return; const isNew = !S.places.includes(p.id); if (isNew) { S.places.push(p.id); dirty = true; lists() } C.bus.emit('place', { id: p.id, name: p.name }); showCard({ kind: 'place', id: p.id, icon: PLACE_ICON[p.kind] ?? 'dot', title: p.name, te: p.te, body: p.fact, secs: 7, bits: isNew ? [`${PLACES.filter(q => S.places.includes(q.id)).length} of ${PLACES.length} places`] : [] }) }
function arrive(p: Ctx['player']) {
  for (let k = 0; k < 8; k++) {
    const q = PLACES[scan = (scan + 1) % PLACES.length], h = atlas.get(q.id), d = Math.min(Math.hypot(p.x - h.x, p.z - h.z), Math.hypot(p.x - q.x, p.z - q.z) + 6), near = d < 26 && Math.abs(p.y - h.y) < 4.5
    if (!near) { if (d > 90 && leaving.has(q.id)) leaving.delete(q.id); continue } if (leaving.has(q.id) || cardLeft > 2.5) continue; leaving.set(q.id, true)
    if (S.places.includes(q.id)) C.bus.emit('place', { id: q.id, name: q.name }); else if (mode === 'trial' || mode === 'line') { S.places.push(q.id); dirty = true; lists(); C.bus.emit('place', { id: q.id, name: q.name }) } else tell(q)
  }
}
const spots: Halt[] = []; let hid = -1, taken = 0
function look(p: Ctx['player']) {
  let b = -1, bd = 130; for (let i = 0; i < spots.length; i++) { if (S.secrets.includes(SECRETS[i].id)) continue; const h = spots[i], d = Math.hypot(p.x - h.mx, p.z - h.mz); if (d < bd) { bd = d; b = i } }
  if (taken > 0) return; if (b !== hid) { hid = b; if (b < 0) find.hide() } if (b < 0) return; const h = spots[b]; h.y = C.ground.at(h.mx, h.mz, h.y + 0.8).y; find.show(thing(SECRETS[b].id), h.mx, h.y, h.mz, h.heading * Math.PI / 180)
}
function found(i: number) { const s = SECRETS[i]; S.secrets.push(s.id); dirty = true; taken = 0.6; sound('ui_find', 0.9); showCard({ kind: 'found', id: s.id, icon: 'dot', title: s.name, body: s.found, bits: [`${SECRETS.filter(q => S.secrets.includes(q.id)).length} of ${SECRETS.length} hidden things`], secs: 7 }); lists() }
function honours(p: Ctx['player']) {
  const r = rideNow; r.clean = skill.clean; r.smooth = skill.smooth; r.metres = skill.metres; r.hour = C.env.hour; r.wet = C.env.wet; r.speed = Math.abs(p.speed); r.still = still; const n = C.roads.edges.length ? C.roads.nearest(p.x, p.z, 10, p.y) : null; r.onBridge = !!n && C.roads.edges[n.edge].bridge && C.roads.edges[n.edge].name === 'Durgam Cheruvu Cable Bridge'
  if (MIYAPUR) r.atStation = Math.abs(p.x - 1171) < 80 && Math.abs(p.z+170) < 34
  if (n && C.roads.nodes[C.roads.edges[n.edge].b][3] & NODE.WORLD_EDGE && Math.abs(p.speed) > 2 && p.mode === 'ride' && rim(p.x, p.z) < 45) remark('The map ends here', 'The city does not. Turn round when it suits you.', 40)
  if (mode === 'trial' || mode === 'line' || mode === 'first' || cardLeft > -1.5) return; const a = earned(S, r); if (!a) return; S.awards.push(a.id); dirty = true; sound('ui_award', 0.8); showCard({ kind: 'award', id: a.id, icon: 'sun', title: a.name, body: a.text, secs: 6 }); lists()
}
const CLOSE = ['That was close', 'Mirror to mirror', 'One coat of paint to spare', 'You both held your breath', 'An auto driver would be proud']
let topSaid = 0, kmSaid = 0
function remarks(p: Ctx['player']) {
  if (skill.close) { sound('ui_near', 0.4); remark(CLOSE[skill.near % CLOSE.length], skill.near === 1 ? 'First close pass of this ride' : `${skill.near} close passes this ride`, 14) }
  const v = skill.top; if (v > 11 && v > S.top + 0.6 && v > topSaid + 1.5 && Math.abs(p.speed) < v * 0.8 && remark(`Your fastest yet: ${Math.round(v * 3.6)} km/h`, '', 14)) topSaid = v
  const km = Math.floor(skill.metres / 5000); if (km > kmSaid && remark(`${km * 5} km today`, skill.smooth > 85 ? 'And smooth all the way.' : '')) kmSaid = km
}

// ---- first ride
function jobIcon(s:Stand) { const j=jobOf(s); return (j.rules ?? RULES[j.kind]).icon }
function startFirst() { after=0; mode = 'first'; first = new FirstRide(); game.first = first.view; homeHour = C.env.hour; game.prompt = null; changed() }
function endFirst(how: 'end' | 'away' | 'stop') {
  mode = 'free'; first = null; game.first = null; goal = null; game.goal = null; S.taught = true; dirty = true
  if (how === 'end') { tell(place(DESTINATION.id)); after = 8.5 } else after = MIYAPUR ? 0 : 2; changed()
}
let after = 0
function firstStep(dt: number, p: Ctx['player']) {
  const i = C.input, f = first!; hands.throttle = i.throttle; hands.brake = i.brake; hands.steer = i.steer; hands.horn = belled || i.pressed('KeyH'); belled = false; const was = f.i, ev = f.update(dt, p, hands)
  if (hourTo !== hourTo) { const g = Math.max(0, Math.min(1, 1 - (f.far - 20) / 390)), d = hourGap(homeHour + (GOLD - homeHour) * g); if (homeHour > 14 && homeHour < GOLD && d > 0) C.env.hour += Math.min(d, dt * 0.05) }
  if (!goal && (!MIYAPUR || f.i !== was && f.view.teach === 'ride')) { const g = goal = newGoal('first', 'first', DESTINATION.icon, DESTINATION.name, ''); g.task = DESTINATION.task; put(g, END.x, MIYAPUR ? atlas.get(DESTINATION.id).y : C.ground.at(END.x, END.z, 30).y, END.z, DESTINATION.name); game.goal = g; plan.ask(p, END, p.vehicle, r => { if (goal === g) { lay(g, r); way.set(r) } }, p.heading) }
  if (goal) { way.update(p.x, p.y, p.z); goal.routeAt = way.i; goal.left = way.route ? way.left : f.far }
  if (ev === 'next') { sound('ui_gate', 0.5); changed() } else if (ev === 'end' || ev === 'away') endFirst(ev)
}
const way = new Follow()

// ---- lists for the journal and the map
function lists() {
  game.places = PLACES.map(p => ({ id: p.id, name: p.name, te: p.te, fact: p.fact, seen: S.places.includes(p.id) })); game.secrets = SECRETS.map(s => ({ id: s.id, name: s.name, hint: s.hint, found: S.secrets.includes(s.id) })); game.awards = AWARDS.map(a => ({ id: a.id, name: a.name, text: a.text, got: S.awards.includes(a.id) }))
  game.trials = TRIALS.map(d => { const c = courses.get(d.id), m = c ? medals(c.route, C.player.vehicle) : { gold: 0, silver: 0, bronze: 0 }, b = S.trials[d.id + '/' + C.player.vehicle]; return { id: d.id, name: d.name, metres: c?.route.len ?? 0, gates: c?.gates.length ?? 0, ...m, best: b?.t ?? 0, medal: b && c ? medalOf(b.t, m) as '' : '' } })
  game.pins = [...stands.map(s => ({ kind: s.kind, id: s.id, icon: s.kind === 'job' ? jobIcon(s) : 'flag', name: s.kind === 'job' ? `${jobOf(s).who}: ${jobOf(s).title}` : s.def!.name, x: s.at.mx, y: s.at.y, z: s.at.mz, done: s.kind === 'trial' && !!S.trials[s.id + '/' + C.player.vehicle] })), ...PLACES.map(p => ({ kind: 'place' as const, id: p.id, icon: PLACE_ICON[p.kind] ?? 'dot', name: p.name, x: p.x, y: atlas.get(p.id).y, z: p.z, done: S.places.includes(p.id) }))]
  let n = 0; for (const k in S.jobs) n += S.jobs[k].n; game.rupees = S.rupees; game.streak = S.streak; game.bestStreak = S.bestStreak; game.jobsDone = n; game.finished = Object.keys(S.jobs).filter(id=>S.jobs[id].n>0); changed()
}
function keep(p: Ctx['player']) {
  S.metres += skill.metres - was.metres; S.near += skill.near - was.near; was.metres = skill.metres; was.near = skill.near; S.top = Math.max(S.top, skill.top); S.vehicle = p.vehicle; S.hour = mode === 'free' ? C.env.hour : homeHour || C.env.hour
  if (p.mode === 'ride' && Math.abs(p.speed) < 30) S.at = { x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100, z: Math.round(p.z * 100) / 100, heading: Math.round(p.heading) }; write(store, S); dirty = false
}
async function goTo(x: number, y: number, z: number, heading: number) { const T = (window as any).__hyd?.teleport; if (T) await T({ lat: toLat(z), lon: toLon(x), heading, y }) }

const sys: System = {
  name: 'game', after: ['ground', 'bike', 'traffic', 'people'],
  init(ctx) {
    C = ctx; const q = ctx.params, p = ctx.player; quiet = q.get('ui') === '0' && q.get('game') !== '1'
    try { store = q.has('nosave') || quiet ? null : localStorage } catch { store = null } S = read(store); if (DISTRICT === 'gachibowli' && S.at && S.at.x > shiftOf('gachibowli')[0] + 1250) S.at = null /* asked for this area by name: begin there, not where the last ride ended elsewhere */
    router = new Router(ctx.roads); plan = new Planner(router); atlas = Atlas.of(ctx.roads, router); marks = new Marks(ctx); find = new Find(ctx); ghost = new GhostRider(ctx); auto = new Auto(ctx)
    for (const j of JOBS) { const s = stands.find(k => k.id === j.from); if (s) s.jobs.push(j); else stands.push({ kind: 'job', id: j.from, at: atlas.get(j.from), jobs: [j], def: null, icon: 0, y: 0, gx: 0, gz: 0, rest: false }) }
    for (const d of TRIALS) { const v = viaSpots(d); stands.push({ kind: 'trial', id: d.id, at: halt(router, d.id, v[0].x, v[0].z, !!v[0].deck, -0.2), jobs: [], def: d, icon: iconId('flag'), y: 0, gx: 0, gz: 0, rest: false }) }
    for (const s of stands) s.y = s.at.y; for (const s of SECRETS) spots.push(halt(router, s.id, s.x, s.z, s.deck, s.off))
    for (const d of TRIALS) plan.chain(viaSpots(d), 'scooter', legs => { if (legs.every(l => l)) { courses.set(d.id, gates(course(d, legs as Route[]))); lists() } else console.warn('[game] no way round for', d.id) }, NaN, VIA)
    // Carry on where the last ride stopped, unless the address says where to be.
    const free = !q.has('ll') && !quiet; game.canResume = !!S.at && q.has('ll')
    if (free && S.at && S.taught) { p.x = S.at.x; p.z = S.at.z; p.heading = S.at.heading; p.y = ctx.ground.at(p.x, p.z, S.at.y + 0.5).y; p.vx = p.vy = p.vz = p.speed = 0 }
    if (free && !q.has('hour') && S.taught) ctx.env.hour = S.hour
    ctx.bus.on('vehicle', e => { const v = e.id as Vehicle; if (v !== 'cycle' && v !== 'scooter' && v !== 'bullet') return; if (mode === 'line' || mode === 'trial') endTrial('A new ride, a new clock'); S.vehicle = v; game.vehicle = v; dirty = true; ready = 0 })
    ctx.bus.on('bell', () => { belled = true }); ctx.bus.on('horn', e => { if (e.by === 'player') belled = true }); addEventListener('pagehide', () => { if (game.ready) keep(C.player) }); document.addEventListener('visibilitychange', () => { if (document.hidden && game.ready) keep(C.player) })
    act.yes = () => { wantYes = true }; act.stop = () => { wantStop = true }; act.resume = () => { if (S.at) { const a = S.at; void goTo(a.x, a.y, a.z, a.heading); game.canResume = false; changed() } }
    act.teach = () => { stopAll(); const e = C.env; e.hour = MIYAPUR ? 8.25 : 16.4; void goTo(toX(BEGIN.lon), 1e9, toZ(BEGIN.lat), BEGIN.heading).then(startFirst) }
    act.forget = () => { stopAll(); S = fresh(); S.taught = true; was.metres = skill.metres; was.near = skill.near; leaving.clear(); write(store, S) /* not just removed: the old saves of the single areas would be read again */; lists() }
    lx = p.x; lz = p.z; if (free && !S.taught && q.get('freeze') !== '1' && p.mode !== 'free') startFirst(); lists(); game.ready = true
  },
  update(dt, ctx) {
    if (quiet) return; const t0 = performance.now(), p = ctx.player
    if (ready < 2 && ++ready === 2) { S.vehicle = game.vehicle = p.vehicle /* the rider's own choice is in prefs, else the motorbike */; lists() }
    if (dt > 0 && p.mode !== 'free') step(dt, p); else { wantYes = wantStop = false; plan.step(40); slow += 1 / 60; if (slow > 0.5) { slow = 0; survey(p) } }
    draw(ctx, p); ms = ms * 0.97 + (performance.now() - t0) * 0.03
  },
  stats: () => ({ ms: +ms.toFixed(3), marks: marks?.n ?? 0, places: S.places.length, courses: courses.size }),
}
let ready = 0
function stopAll() { if (mode === 'job') { const j = run!.job; mode = 'free'; run = null; goal = null; game.goal = null; moreOver(j) } else if (mode === 'line' || mode === 'trial') endTrial('The clock was stopped'); else if (mode === 'first') endFirst('stop'); offer(null); stand = null; changed() }
function step(dt: number, p: Ctx['player']) {
  clock += dt; quietFor -= dt; plan.step(40); motion.update(p, dt); if (motion.crashed) { S.falls++; dirty = true }
  const moved = Math.hypot(p.x - lx, p.z - lz); lx = p.x; lz = p.z; still = Math.abs(p.speed) < 0.3 && p.mode === 'ride' ? still + dt : 0
  skill.update(dt, p, motion, C.movers, p.mode === 'ride'); const k = game.skill; k.metres = skill.metres; k.top = skill.top; k.near = skill.near; k.smooth = skill.smooth; k.allMetres = S.metres + skill.metres - was.metres; k.allTop = Math.max(S.top, skill.top); k.allNear = S.near + skill.near - was.near
  const yes = wantYes || C.input.pressed('KeyE'), no = wantStop || C.input.pressed('KeyX'); wantYes = wantStop = false
  if (cardLeft > -9) { cardLeft -= dt; if (cardLeft <= 0 && game.card) { game.card = null; changed() } }
  if (no && mode !== 'free') { if (mode === 'job') { const w = run!.job.who; stopAll(); C.bus.emit('toast', { text: 'Job put down', sub: `${w} will ask somebody else. No hard feelings.` }) } else stopAll() }
  if (motion.jumped && moved > 120 && mode === 'job') { stopAll(); C.bus.emit('toast', { text: 'Job put down', sub: 'You took the map instead of the road.' }) }
  if (mode === 'job') jobStep(dt, p); else if (mode === 'line' || mode === 'trial') trialStep(dt, p); else if (mode === 'first') firstStep(dt, p)
  glide(dt); if (mode !== 'first') arrive(p); if (mode === 'free' || mode === 'job') remarks(p)
  if (after > 0 && (after -= dt) <= 0 && (!MIYAPUR || (mode==='free' && !stand))) { quietFor = 12; C.bus.emit('toast', { text: MIYAPUR ? 'Ready for the science fair?' : 'That is all there is to learn', sub: MIYAPUR ? 'Stop at the book sign. Anjali needs a careful rider.' : 'Round signs over the kerb mark people with something for you to do.' }) }
  if (taken > 0) { taken -= dt; find.shrink(taken / 0.6); if (taken <= 0) hid = -1 }
  // Somebody within reach?
  if (mode === 'free') {
    let b: Stand | null = null, bd = stand ? 14 : 10; const slowly = Math.abs(p.speed) < (stand ? 9 : 7)
    for (let i = 0; i < stands.length; i++) { const s = stands[i], a = Math.hypot(p.x - s.at.mx, p.z - s.at.mz), d = Math.min(a, Math.hypot(p.x - s.at.x, p.z - s.at.z) + 2); if (s.rest) { if (a > 32) s.rest = false; continue } if (d < bd && Math.abs(p.y - s.at.y) < 4) { bd = d; b = s } }
    if (!slowly || p.mode === 'crash') b = null; if (b !== stand) { stand = b; offer(b) } if (yes && stand) { if (stand.kind === 'job') startJob(stand, jobOf(stand)); else startTrial(stand) }
  } else if (stand) { stand = null; offer(null) }
  if (hid >= 0 && taken <= 0 && mode !== 'trial') { const h = spots[hid]; if (Math.hypot(p.x - h.mx, p.z - h.mz) < 4.6 && Math.abs(p.y - h.y) < 3 && Math.abs(p.speed) < 9) found(hid) }
  slow += dt; if (slow > 0.5) { slow = 0; survey(p); honours(p); if (trial) aimGates(); if (moved > 0) dirty = true }
  saveIn -= dt; if (saveIn <= 0) { saveIn = 5; if (dirty) keep(p) }
}
/** Twice a second: what is near, and how high the ground is there now that its tile has come. */
function survey(p: Ctx['player']) { look(p); const s = stands; for (let i = 0; i < s.length; i++) { const a = s[i].at; if (Math.abs(a.mx - p.x) + Math.abs(a.mz - p.z) < 380) { const h = C.ground.at(a.mx, a.mz, a.y + 0.8); s[i].y = h.y; s[i].gx = -h.nx / h.ny; s[i].gz = -h.nz / h.ny } } }
const slope = { gx: 0, gz: 0, y: 0 }
const under = (x: number, y: number, z: number) => { const h = C.ground.at(x, z, y + 0.8); slope.y = h.y; slope.gx = -h.nx / h.ny; slope.gz = -h.nz / h.ny; return slope }
const ramp = (d: number, full: number, none: number) => d <= full ? 1 : d >= none ? 0 : (none - d) / (none - full)
function draw(ctx: Ctx, p: Ctx['player']) {
  const m = marks, t = ctx.time, e = ctx.camera.position; m.begin()
  // Keep the live scene, without job markers or trial gates, in saved views.
  if (ctx.still) { m.end(); ghost.hide(); find.hide(); return }
  if (mode === 'free') for (let i = 0; i < stands.length; i++) { const s = stands[i], d = Math.hypot(s.at.mx - e.x, s.at.mz - e.z); if (d > 300 || (s.rest && d < 40)) continue; const a = ramp(d, 200, 300), c = s.kind === 'job' ? TINT.job : TINT.trial; if (s.kind === 'job' && !s.icon) s.icon = iconId(jobIcon(s)); if (d < 90) m.ring(s.at.mx, s.y, s.at.mz, s === stand ? 1.5 : 1.15, c, a * ramp(d, 60, 90), s.gx, s.gz, i * 0.37); m.sign(s.at.mx, s.y + 2.75 + Math.sin(t * 1.6 + i) * 0.05, s.at.mz, s === stand ? 0.5 : 0.42, s.icon, c, a) }
  if (mode === 'job' && run) { const h = run.halt, d = Math.hypot(h.mx - e.x, h.mz - e.z), g = under(h.mx, h.y, h.mz), photo = run.stop.how === 'photo'; if (d < 160) m.ring(h.mx, g.y, h.mz, 2.1, TINT.goal, ramp(d, 110, 160), g.gx, g.gz); m.sign(h.mx, g.y + 3 + Math.sin(t * 1.6) * 0.05, h.mz, 0.5, photo ? iconId('camera') : iconId(run.rules.icon), TINT.goal, ramp(d, 500, 700)); m.beam(h.mx, g.y, h.mz, 0.4, 22, TINT.goal, (1 - ramp(d, 30, 70)) * ramp(d, 500, 800)) }
  if (mode === 'first' && goal) { const g = under(END.x, goal.y, END.z), d = Math.hypot(END.x - e.x, END.z - e.z); m.ring(END.x, g.y, END.z, 2.6, TINT.goal, ramp(d, 200, 300), g.gx, g.gz); m.sign(END.x, g.y + 3.2, END.z, 0.55, iconId(DESTINATION.icon), TINT.goal, 1) }
  if (trial) {
    if (mode === 'line') { const a = trial.c.gates[0]; const o = 0; m.post(G[o], G[o + 1], G[o + 2], 3.4, TINT.trial, 1); m.post(G[o + 3], G[o + 4], G[o + 5], 3.4, TINT.trial, 1); m.line(a.x, G[o + 6], a.z, a.hw, a.heading * Math.PI / 180, TINT.trial, 1) }
    const n = trial.c.gates.length; for (let k = 0; k < 4; k++) { const gi = trial.i - 1 + k, g = trial.c.gates[gi]; if (!g || (k === 0 && passed <= 0)) continue; const o = k * 8, a = k === 0 ? passed * 2 : k === 1 ? 1 : k === 2 ? 0.45 : 0.22, col = k === 0 ? TINT.done : gi === n - 1 ? TINT.job : k === 1 ? TINT.trial : TINT.next, H = k === 0 ? 3.4 + (0.5 - passed) * 3 : 3.4; m.post(G[o], G[o + 1], G[o + 2], H, col, a); m.post(G[o + 3], G[o + 4], G[o + 5], H, col, a); if (k) m.line(g.x, G[o + 6], g.z, g.hw, g.heading * Math.PI / 180, col, a * 0.85, 0, 0, gi === n - 1) }
    if (best && mode === 'trial') { const s = Math.min(trial.t, best.secs); best.at(s, ghostAt); const d = Math.hypot(ghostAt.x - p.x, ghostAt.z - p.z); ghost.show(trial.veh, ghostAt.x, ghostAt.y, ghostAt.z, ghostAt.heading, ghostAt.lean, ramp(d, 120, 260) * Math.min(1, 0.15 + d / 5) * (trial.t > best.secs ? Math.max(0, 1 - (trial.t - best.secs)) : 1)) } else ghost.hide()
  }
  if (run?.rules.follow) { const g = under(tail.x, tail.y, tail.z), s = Math.sin(tail.heading), c = -Math.cos(tail.heading); auto.place(tail.x, g.y, tail.z, tail.heading, Math.atan(g.gx * s + g.gz * c)); if (auto.ready) ctx.movers.add(tail.x, g.y, tail.z, tail.heading, 1.34, 0.76, 1.72, s * tail.speed, c * tail.speed, MOVER.VEHICLE, 480, 90001) } else if (auto.group.visible && Math.hypot(tail.x - e.x, tail.z - e.z) > 90) auto.hide()
  if (hid >= 0 && taken <= 0) { const h = spots[hid], d = Math.hypot(h.mx - e.x, h.mz - e.z); m.glint(h.mx, h.y + 0.55, h.mz, 0.5, TINT.find, ramp(d, 45, 80), hid * 0.21) }
  m.end()
}
export default sys
