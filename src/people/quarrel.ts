// The driver of a vehicle that was hit with the bat: stops, gets out, comes over and has a row with the player; staggers when hit, falls when hit
// again, runs off, and in the end gets back in and drives on. Riders are thrown off, get up, have their say, lift the machine and ride on. When a
// vehicle burns, everybody gets out and runs, and nobody comes back to it. Moves a member of the crowd (sim.ts, state ROW). Pure, no three.js.
// guess: how long anybody argues and when they give up. Lines are written for the game and have not been read by a native speaker (docs/OPEN-WORK.md).
import { CLIP, ST, type Crowd, type Rider } from './sim.ts'
import { ROLE } from './day.ts'
import type { Thrown } from '../traffic/api.ts'
import { hypot2 } from '../core/hypot.ts'
/** Where a blow lands, its direction (length 1), 1 = a full swing of the bat. */
export interface Hit { x: number; y: number; z: number; dx: number; dy: number; dz: number; power: number }
export interface Wheels { x: number; y: number; z: number; h: number; hl: number; hw: number; v: number; seat: number; woman: boolean; key: string; two: boolean; big: boolean; held: boolean; /** a fallen two-wheeler: 1 on its right side, -1 left */ lies?: number }
export interface Garage { car(id: number): Wheels | null; hold(id: number, secs: number): boolean; release(id: number): void; empty(id: number, on: boolean): void; /** 0 as it lies .. 1 upright */ lift?(id: number, k: number): void; /** all out: how many passengers there were */ bail?(id: number): number }
export interface Spoken { x: number; y: number; z: number; text: string; roman?: string; mean?: string; who: string }
type L = [when: string, text: string, roman: string, mean: string, only?: 'car' | 'auto' | 'two']
const LINES: L[] = [
  ['out', 'ఏయ్! ఏం చేస్తున్నావ్ నువ్వు?', 'ey! em chestunnav nuvvu?', 'Hey! What are you doing?'], ['out', 'అయ్యో, నా కారు!', 'ayyo, naa kaaru!', 'Oh no, my car!', 'car'], ['out', 'अरे ओ मियाँ! क्या कर रे तुम?', 'are o miyaan! kya kar re tum?', 'Hey you! What are you doing?'], ['out', 'अरे मेरी आटो!', 'are meri auto!', 'My auto!', 'auto'], ['out', 'Hello, boss! What is this nonsense?', '', ''],
  ['off_bike', 'అమ్మా! నా కాలు!', 'ammaa! naa kaalu!', 'Ow! My leg!'], ['off_bike', 'नई गाड़ी थी मियाँ! तोड़ दिए!', 'nayi gaadi thi miyaan! tod diye!', 'It was a new bike, friend! You broke it!'], ['off_bike', 'నా బండి! నా బండి పోయింది!', 'naa bandi! naa bandi poyindi!', 'My bike! My bike is finished!'], ['off_bike', 'Bro, what is your problem? I was just standing here!', '', ''],
  ['fire', 'పారిపోండి! పేలిపోతుంది!', 'paaripondi! pelipotundi!', 'Run! It is going to blow up!'], ['fire', 'भागो! गाड़ी फटने वाली है!', 'bhaago! gaadi phatne waali hai!', 'Run! It is going to blow up!'], ['fire', 'Fire! Fire! Get back, everybody!', '', ''],
  ['row', 'కొత్త బండి ఇది! నెల కూడా కాలేదు!', 'kotta bandi idi! nela kooda kaaledu!', 'It is new! Not even a month old!'], ['row', 'డబ్బులు ఎవరు కడతారు? మీ నాన్నా?', 'dabbulu evaru kadataaru? mee naannaa?', 'Who will pay for this? Your father?'], ['row', 'పిచ్చి పట్టిందా నీకు?', 'picchi pattindaa neeku?', 'Have you gone mad?'], ['row', 'ఇప్పుడే పోలీసులకు ఫోన్ చేస్తా!', 'ippude poleesulaku phone chestaa!', 'I am calling the police right now!'],
  ['row', 'इसका पैसा कौन देता? तुम देते क्या?', 'iska paisa kaun deta? tum dete kya?', 'Who pays for this? Will you?'], ['row', 'दिमाग़ ख़राब हो गया क्या मियाँ?', 'dimaagh kharaab ho gaya kya miyaan?', 'Have you lost your mind, friend?'], ['row', 'ईएमआई चल री अभी इसकी!', 'EMI chal ri abhi iski!', 'I am still paying the loan on this!'], ['row', 'Which insurance will cover a cricket fight with my car, tell me!', '', '', 'car'], ['row', 'I have your face on my dashcam, okay?', '', '', 'car'],
  ['more', 'ఆపు! ఆపు అంటున్నా!', 'aapu! aapu antunnaa!', 'Stop! I said stop!'], ['more', 'बस करो मियाँ, बस!', 'bas karo miyaan, bas!', 'Enough, friend, enough!'], ['more', 'Again? You are hitting it again?', '', ''], ['more', 'వద్దు! వద్దు! నా బండి!', 'vaddu! vaddu! naa bandi!', 'No! No! My car!'], ['more', 'अरे छोड़ो गाड़ी को!', 'are chhodo gaadi ko!', 'Hey, leave the car alone!'], ['more', 'My car! My poor car!', '', ''],
  ['hit', 'అమ్మా! కొడతావా నన్ను?', 'ammaa! kodataavaa nannu?', 'Ow! You would hit me?'], ['hit', 'अरे! हाथ उठाते क्या?', 'are! haath uthaate kya?', 'Hey! You raise your hand to me?'], ['hit', 'Ow! Are you mad, boss?', '', ''],
  ['beg', 'వద్దు! ప్లీజ్, వదిలేయండి!', 'vaddu! please, vadileyandi!', 'No! Please, let me go!'], ['beg', 'बस! बस! छोड़ दो भाई!', 'bas! bas! chhod do bhai!', 'Enough! Let me go, brother!'], ['beg', 'Please! Stop! I did nothing!', '', ''],
  ['panic', 'అయ్యో! కొడుతున్నాడు! ఎవరైనా ఆపండి!', 'ayyo! kodutunnaadu! evarainaa aapandi!', 'Oh no! He is hitting people! Somebody stop him!'], ['panic', 'अरे मार रा! भागो यहाँ से!', 'are maar ra! bhaago yahaan se!', 'He is hitting people! Run from here!'], ['panic', 'Somebody call the police!', '', ''], ['panic', 'పోలీసులను పిలవండి!', 'poleesulanu pilavandi!', 'Call the police!'],
  ['flee', 'బాబోయ్! కాపాడండి!', 'baaboy! kaapaadandi!', 'Oh God! Somebody help!'], ['flee', 'बचाओ! बचाओ!', 'bachaao! bachaao!', 'Help! Help!'], ['flee', 'Okay, okay! I am going!', '', ''],
  ['leave', 'నీతో మాట్లాడి లాభం లేదు!', 'neetho maatlaadi laabham ledu!', 'There is no use talking to you!'], ['leave', 'जाओ मियाँ, टाइम वेस्ट मत करो।', 'jaao miyaan, time waste mat karo.', 'Go on, friend, do not waste my time.'], ['leave', 'I have noted your number. We will meet.', '', ''],
  ['off', 'ఏయ్, ఎక్కడికి పోతున్నావ్?', 'ey, ekkadiki potunnav?', 'Hey, where are you going?'], ['off', 'अरे, भाग के किधर जाते?', 'are, bhaag ke kidhar jaate?', 'Hey, where are you running to?'],
  ['you', 'సారీ అండి, చేయి జారింది.', 'sorry andi, cheyi jaarindi.', 'Sorry, my hand slipped.'], ['you', 'हल्लू बोलो मियाँ, हल्लू।', 'hallu bolo miyaan, hallu.', 'Softly, friend, softly.'], ['you', 'It is only a small dent, boss.', '', ''], ['you', 'You were standing in my way.', '', ''],
]
export const STAGE = { SIT: 0, COME: 1, ROW: 2, FLEE: 3, BACK: 4, LIFT: 5 } as const
export interface Row { /** number in the crowd, -1 while in the vehicle */ i: number; serial: number; car: number; stage: number; /** seconds in this stage, and in the whole row */ t: number; all: number; blows: number; next: number; turn: number; clip: number; side: number; wait: number; /** which end of the car they go round, 0: the way is clear */ end: number; /** sat behind the rider */ mate?: boolean; /** the vehicle burns or has blown up: no way back */ lost?: boolean }
/** who can have a row at the same time */ const MOST = 4, /** how long somebody argues before giving up, s */ TEMPER = 30
export class Quarrels {
  readonly list: Row[] = []; private c: Crowd; private g: Garage; private say: (s: Spoken) => void; private last = new Map<string, number>(); private quiet = 0; /** vehicles nobody will come back to */ private left = new Set<number>(); private out = new Float32Array(2)
  /** a sound without words at a place: a cry, a scream; drops of blood from a place along (dx, dz), n of them, v m/s. Set by index.ts. */ cry: (id: string, x: number, y: number, z: number, gain: number) => void = () => {}; bleed: (x: number, y: number, z: number, dx: number, dz: number, n: number, v: number) => void = () => {}
  /** what comes a moment later */ private soon: { t: number; f: () => void }[] = []; private wave = 0; private ached = new Map<number, number>()
  constructor(c: Crowd, g: Garage, say: (s: Spoken) => void) { this.c = c; this.g = g; this.say = say; c.struck = (i, rel) => { this.harm(i, Math.min(.75, (rel - 1.5) * .055)); this.moan(i); if (rel > 4) this.bleed(c.x[i], c.y[i] + 1.2 * c.tall[i], c.z[i], c.vx[i] * .2, c.vz[i] * .2, 5, 1.6); this.panic(c.x[i], c.z[i], 12, i) }; c.rowing = (i, dt, r) => this.act(i, dt, r); c.rowUp = i => { const q = this.of(i); if (q) { const v = this.g.car(q.car); q.stage = q.blows > 1 || q.lost ? STAGE.FLEE : STAGE.ROW; q.t = 0; q.next = .2; if (!q.mate) this.speak(q, q.lost ? 'fire' : q.blows > 1 ? 'flee' : v?.two ? 'off_bike' : 'hit', true) } } }
  of(i: number) { return this.list.find(q => q.i === i && this.c.serial[i] === q.serial) }
  /** Somebody hit this vehicle at (x, z). */
  hitCar(id: number, x: number, z: number) {
    const c = this.c, q = this.list.find(k => k.car === id && !k.mate), v = this.g.car(id); if (!v) return; c.stare(x, z, 24); if (q?.lost || this.left.has(id) || v.lies && !q) return
    if (q) { if (q.stage === STAGE.ROW || q.stage === STAGE.COME) { q.all = Math.min(q.all, 8); this.speak(q, 'more'); q.clip = 0; q.next = Math.max(q.next, 1.6) } else if (q.stage === STAGE.BACK || q.stage === STAGE.LIFT) { q.stage = STAGE.COME; q.t = 0 } this.g.hold(id, 90); return }
    if (v.two || v.key === 'bus' || this.list.length >= MOST) { this.g.hold(id, v.two ? 2 : 5); this.voice(v, 'out'); return } // riders and bus drivers stay where they are and shout
    if (this.g.hold(id, 90)) this.list.push({ i: -1, serial: -1, car: id, stage: STAGE.SIT, t: 0, all: 0, blows: 0, next: .4, turn: 0, clip: 0, side: 1, wait: .5 + c.rnd() * .5, end: 0 })
  }
  /** A cry of pain from person i, not more than one breath at a time. */
  private moan(i: number, gain = 1) { const c = this.c; if (c.time - (this.ached.get(i) ?? -9) < .32) return; if (this.ached.size > 60) this.ached.clear(); this.ached.set(i, c.time); this.cry(c.fem[i] ? 'pain_f' : 'pain_m', c.x[i], c.y[i] + 1.5 * c.tall[i], c.z[i], gain) }
  private harm(i: number, k: number) { this.c.hurt[i] = Math.min(1, this.c.hurt[i] + k) }
  /** Whoever sees it: up to three of them scream, one after the other, and somebody shouts for help. Not again for a moment. */
  panic(x: number, z: number, reach: number, not = -1) {
    const c = this.c; if (c.time < this.wave) return; const near: [number, number][] = []; for (let i = 0; i < c.max; i++) { if (!c.st[i] || i === not || c.child[i] || c.st[i] === ST.FALL || !c.fadeTo[i]) continue; const d = hypot2(c.x[i] - x, c.z[i] - z); if (d < reach) near.push([d + c.rnd() * 5, i]) } if (!near.length) return
    this.wave = c.time + 2.6 + c.rnd() * 1.6; near.sort((a, b) => a[0] - b[0]); let t = .12 + c.rnd() * .25; const n = Math.min(3, near.length)
    for (let k = 0; k < n; k++) { const i = near[k][1], s = c.serial[i], last = k === n - 1, all = last && near.length > 4 && c.rnd() < .6; this.soon.push({ t, f: () => { if (c.serial[i] !== s || !c.st[i]) return; this.cry(all ? 'panic' : c.fem[i] ? 'scream_f' : 'scream_m', c.x[i], c.y[i] + 1.5 * c.tall[i], c.z[i], .8); if (!k && this.quiet <= 0) this.voiceAt(c.x[i], c.y[i] + 1.8 * c.tall[i], c.z[i], 'panic', '') } }); t += .3 + c.rnd() * .7 }
  }
  /** The bat, or a fist (1 straight left, 2 straight right, 3 hook), met person i, coming along (dx, dz). False if it did nothing. */
  hitPerson(i: number, dx: number, dz: number, x: number, z: number, y = NaN, power = 1, fist = 0) {
    // a real fall wherever a body is free for it (limp.ts), else the clips
    // Punches make them stagger; they go down when they have had enough, and again when they cannot take any more. The bat knocks anybody over.
    const c = this.c, q = this.of(i); if (fist && c.limp(i)) return false; const was = c.hurt[i], now = Math.min(1, was + (fist ? [.13, .16, .21][fist - 1] : .36 * power)), past = (k: number) => was < k && now >= k, down = fist ? past(.42) || past(.86) || was >= .86 && fist === 3 : q ? q.blows > 0 : c.rnd() < .5; c.hurt[i] = now
    if (!((!fist || down) && c.fling(i, { x, y: y === y ? y : c.y[i] + 1.2, z, dx, dy: 0, dz, power: fist ? .32 + .32 * power : power })) && !(fist && !down ? c.reel(i, dx, dz, [.9, 1.2, 1.5][fist - 1]) : c.strike(i, dx, dz, down))) { c.hurt[i] = was; return false }
    c.scare(x, z, 9, i); this.moan(i, down ? 1 : .85); const s = c.serial[i], head = c.y[i] + (y === y && c.limp(i) && y - c.y[i] < .9 ? .25 : 1.5 * c.tall[i])
    if (now > .12) this.bleed(c.x[i] - dx * .1, fist || y !== y ? head : y, c.z[i] - dz * .1, dx, dz, Math.round((fist ? 2 : 4) + 9 * now), fist ? 1.3 : 2); if (down && now > .4) this.soon.push({ t: 1.5, f: () => { if (c.serial[i] === s && c.st[i] === ST.FALL) this.bleed(c.x[i], c.y[i] + .2, c.z[i], 0, 0, Math.round(5 * now), .3) } })
    this.panic(x, z, 14, i); if (q) { q.blows++; q.next = 1 } else if (this.quiet <= 0 || down) this.voiceAt(c.x[i], c.y[i] + 1.7, c.z[i], now > .4 ? 'beg' : 'hit', ''); return true
  }
  /** Thrown off a two-wheeler by a blow, rider first. */
  unseat(id: number, who: Thrown[], hit: Hit) {
    const c = this.c; let some = false; who.forEach((t, k) => { const i = c.thrown(t, hit); if (i < 0) return; some = true; this.harm(i, .2 + .16 * hit.power); this.moan(i); if (id) this.list.push({ i, serial: c.serial[i], car: id, stage: STAGE.ROW, t: 0, all: 0, blows: 1, next: 1, turn: 0, clip: 0, side: 1, wait: 0, end: 0, mate: k > 0 }) })
    if (!id) return; this.g.hold(id, 90); this.g.empty(id, true); if (!some) this.left.add(id); c.scare(hit.x, hit.z, 6)
  }
  /** It burns: whoever is still in it gets out and runs, and so does whoever stood there arguing about it. */
  bail(id: number) {
    const c = this.c, v = id ? this.g.car(id) : null; if (!v) return; let near = false
    for (let k = this.list.length - 1; k >= 0; k--) { const q = this.list[k]; if (q.car !== id) continue; if (q.i < 0) { this.list.splice(k, 1); continue } near ||= !q.mate; q.lost = true; if (c.st[q.i] === ST.ROW) { q.stage = STAGE.FLEE; q.t = 0; if (!q.mate) this.speak(q, 'fire', true) } }
    const n = Math.min(3, this.g.bail?.(id) ?? 0) + (near || this.left.has(id) ? 0 : 1), s = Math.sin(v.h), o = Math.cos(v.h); this.g.hold(id, 1e4); this.g.empty(id, true); this.left.add(id)
    for (let k = 0, m = 0; k < n * 2 && m < n; k++) { const e = k % 2 ? -1 : 1, b = v.seat + (k >> 1) * .9, x = v.x - s * b + o * e * (v.hw + .4), z = v.z + o * b + s * e * (v.hw + .4); if (c.w.push(x, v.y, z, .24, this.out)) continue; const i = c.enlist(x, v.y, z, v.h + e * Math.PI / 2, v.key === 'auto' && !m ? ROLE.RIDER : ROLE.SHOPPER, m ? +(c.rnd() < .5) : v.woman ? 1 : 0); if (i < 0) break
      const q: Row = { i, serial: c.serial[i], car: id, stage: STAGE.FLEE, t: 0, all: 0, blows: 0, next: 3, turn: 0, clip: 0, side: e, wait: 0, end: 0, mate: m > 0, lost: true }; this.list.push(q); if (!m) this.speak(q, 'fire', true); m++ }
  }
  update(dt: number, r: Rider) {
    this.quiet -= dt; for (let k = this.soon.length - 1; k >= 0; k--) if ((this.soon[k].t -= dt) <= 0) this.soon.splice(k, 1)[0].f()
    for (let k = this.list.length - 1; k >= 0; k--) {
      const q = this.list[k], c = this.c, v = this.g.car(q.car); q.t += dt; q.all += dt; if (q.i >= 0 && (c.serial[q.i] !== q.serial || !c.st[q.i])) { if (v && !q.lost && !q.mate) { if (v.lies && hypot2(r.x - v.x, r.z - v.z) < 40) this.left.add(q.car); else { if (v.lies) this.g.lift?.(q.car, 1); this.g.empty(q.car, false); this.g.release(q.car) } } this.list.splice(k, 1); continue }
      if (!v) { this.left.delete(q.car); if (q.i >= 0 && c.st[q.i] === ST.ROW) c.amble(q.i); this.list.splice(k, 1); continue } if (q.i >= 0) { if (!v.held) this.g.hold(q.car, 90); this.g.empty(q.car, true); continue }
      // still in the seat: out by the right door, on the left if somebody or a wall is in the way there
      if (q.t < q.wait || v.v > .3) continue; const s = Math.sin(v.h), o = Math.cos(v.h); let done = false
      for (const e of [1, -1]) { const x = v.x - s * v.seat + o * e * (v.hw + .36), z = v.z + o * v.seat + s * e * (v.hw + .36); if (hypot2(x - r.x, z - r.z) < .5 || c.w.push(x, v.y, z, .24, this.out)) continue; const i = c.enlist(x, v.y, z, v.h + e * Math.PI / 2, v.key === 'auto' ? ROLE.RIDER : ROLE.SHOPPER, v.woman ? 1 : 0); if (i < 0) break
        q.i = i; q.serial = c.serial[i]; q.side = e; q.stage = STAGE.COME; q.t = 0; this.g.empty(q.car, true); this.speak(q, 'out', true); done = true; break }
      if (!done && q.t > 3) { this.voice(v, 'row'); q.t = 0; if (q.all > 9) { this.g.release(q.car); this.list.splice(k, 1) } }
    }
  }
  /** Thinks for driver i: where to, which clip, what to say. Writes c.gx, c.gz, c.want. */
  private act(i: number, dt: number, r: Rider) {
    const c = this.c, q = this.of(i); if (!q) { c.amble(i); return } const dx = r.x - c.x[i], dz = r.z - c.z[i], d = hypot2(dx, dz) || 1e-3, v = this.g.car(q.car); let gx = 0, gz = 0; c.calm[i] = 3; q.next -= dt
    const go = (x: number, z: number, pace: number, stop = 0) => { const X = x - c.x[i], Z = z - c.z[i], l = hypot2(X, Z); if (l > stop) { gx = X / l * pace; gz = Z / l * pace } return l }
    /** Walks to a place round the car, not through it: along the own side to the nearer end, then across. Says whether the way is clear. */
    const round = (x: number, z: number, pace: number, stop: number) => {
      if (!v) { go(x, z, pace, stop); return true } const s = Math.sin(v.h), o = Math.cos(v.h), at = (X: number, Z: number) => [(X - v.x) * s - (Z - v.z) * o, (X - v.x) * o + (Z - v.z) * s], [a, b] = at(c.x[i], c.z[i]), [ta, tb] = at(x, z), L = v.hl + .3, W = v.hw + .22
      let t0 = 0, t1 = 1; for (const [p, d, m] of [[a, ta - a, L], [b, tb - b, W]]) { if (Math.abs(d) < 1e-6) { if (Math.abs(p) > m) t1 = -1; continue } const u = (-m - p) / d, w = (m - p) / d; t0 = Math.max(t0, Math.min(u, w)); t1 = Math.min(t1, Math.max(u, w)) }
      if (t0 >= t1 || t1 - t0 < .02) { q.end = 0; go(x, z, pace, stop); return true }
      const E = v.hl + .8; if (!q.end) q.end = Math.abs(a - E) + Math.abs(ta - E) < Math.abs(a + E) + Math.abs(ta + E) ? 1 : -1; const past = a * q.end > v.hl + .5, B = (past ? Math.sign(tb) || 1 : Math.sign(b) || 1) * (v.hw + .75); go(v.x + s * q.end * E + o * B, v.z - o * q.end * E + s * B, pace); return false
    }
    if (q.stage === STAGE.COME || q.stage === STAGE.ROW) {
      c.look(i, r.x, r.z, 1, 1); c.face[i] = Math.atan2(dx, -dz); const free = d > (q.stage === STAGE.ROW ? 2.1 : 1.6) ? round(r.x, r.z, d > 4 ? 2.6 : 1.9, 1.5) : true; if (!free) c.face[i] = NaN
      if (q.stage === STAGE.COME && (d < 1.75 && free || q.t > 12 && d < 4)) { q.stage = STAGE.ROW; q.t = 0; q.next = Math.min(q.next, .6) }
      if (v && hypot2(c.x[i] - v.x, c.z[i] - v.z) > 26 || d > 30) { this.speak(q, 'off', true); this.home(q) } else if (q.all > TEMPER) { this.speak(q, 'leave', true); this.home(q) }
      else if (q.next <= 0 && (q.stage === STAGE.ROW || d < 9)) { q.turn++; q.next = 3.4 + c.rnd() * 1.4; q.clip = q.turn; if (q.turn % 3 === 0 && d < 4) this.voiceAt(r.x, r.y + 1.7, r.z, 'you', 'You'); else this.speak(q, 'row') }
      c.want[i] = q.turn % 3 === 0 && q.turn ? CLIP.LISTEN : [CLIP.ANGRY, CLIP.POINT, CLIP.ANGRY, CLIP.STOP_HAND, CLIP.TALK][q.clip % 5]
    } else if (q.stage === STAGE.FLEE && q.lost) { // away from the fire; then they watch it burn and call for help
      const X = c.x[i] - (v?.x ?? r.x), Z = c.z[i] - (v?.z ?? r.z), D = hypot2(X, Z) || 1; if (D < 17 && q.t < 12) { gx = X / D * 3.6; gz = Z / D * 3.6; c.face[i] = NaN } else { c.face[i] = Math.atan2(-X, Z); c.want[i] = q.mate ? CLIP.POINT : CLIP.CALL; if (d > 45 || q.t > 55) { this.list.splice(this.list.indexOf(q), 1); c.gx[i] = c.gz[i] = 0; c.amble(i); return } }
    } else if (q.stage === STAGE.FLEE) {
      if (d < 20 && q.t < 14) { gx = -dx / d * 3.3; gz = -dz / d * 3.3; c.face[i] = NaN; q.next = 3 } else { c.face[i] = Math.atan2(dx, -dz); c.want[i] = CLIP.CALL; if (d < 8) q.t = 0; const far = v ? hypot2(r.x - v.x, r.z - v.z) : 99; if (far > 24 || q.t > 45 && far > 9) this.home(q) }
    } else if (v && v.two) { // the machine is picked up, and off they go
      const s = Math.sin(v.h), o = Math.cos(v.h), X = v.x + o * q.side * (v.hw + .42) - s * (q.mate ? .8 : .1), Z = v.z + s * q.side * (v.hw + .42) + o * (q.mate ? .8 : .1), l = hypot2(X - c.x[i], Z - c.z[i]), all = this.list.filter(k => k.car === q.car), late = q.t > 25
      if (q.stage === STAGE.BACK) { if (q.t > 1 && d < 2.2 && q.blows > 1 && !late) { q.stage = STAGE.FLEE; q.t = 0 } round(X, Z, 1.7, .12); c.face[i] = l < .9 ? v.h - q.side * Math.PI / 2 : NaN; c.want[i] = CLIP.IDLE; if (l < .4 && !q.mate || late) { q.stage = STAGE.LIFT; q.t = 0 } }
      else if (!q.mate) { const k = Math.min(1, q.t / 1.5); c.face[i] = v.h - q.side * Math.PI / 2; c.want[i] = k < 1 ? CLIP.PACK : CLIP.IDLE; if (v.lies) this.g.lift?.(q.car, k); if (k >= 1 && (q.t > 9 || all.every(m => m === q || c.st[m.i] !== ST.FALL && hypot2(c.x[m.i] - v.x, c.z[m.i] - v.z) < 2.4))) { this.g.lift?.(q.car, 1); this.g.empty(q.car, false); this.g.release(q.car); for (const m of all) { c.gone(m.i, 5); this.list.splice(this.list.indexOf(m), 1) } } }
    } else if (v) {
      if (q.t > 1 && d < 2.2 && q.blows > 1) { q.stage = STAGE.FLEE; q.t = 0 }
      const s = Math.sin(v.h), o = Math.cos(v.h), X = v.x - s * v.seat + o * q.side * (v.hw + .5), Z = v.z + o * v.seat + s * q.side * (v.hw + .5), l = hypot2(X - c.x[i], Z - c.z[i]); round(X, Z, 1.6, .12)
      c.face[i] = l < .8 ? v.h - q.side * Math.PI / 2 : NaN; c.want[i] = CLIP.IDLE; if (l < .45 || q.t > 25) { this.g.empty(q.car, false); this.g.release(q.car); c.gone(i, 5); this.list.splice(this.list.indexOf(q), 1) }
    }
    c.gx[i] = gx; c.gz[i] = gz
  }
  private home(q: Row) { q.stage = STAGE.BACK; q.t = 0; const v = this.g.car(q.car); if (v?.two) { if (v.lies) q.side = -Math.sign(v.lies); for (const m of this.list) if (m.mate && m.car === q.car && this.c.st[m.i] === ST.ROW) { m.stage = STAGE.BACK; m.side = q.side; m.t = 0 } } }
  /** A line that has not been heard for a while; `now`: it cannot wait for the last one to end. */
  private pick(when: string, key: string): L | null { const t = this.c.time, ok = LINES.filter(l => l[0] === when && (!l[4] || l[4] === (key === 'auto' || key === 'two' ? key : 'car')) && t - (this.last.get(l[1]) ?? -1e9) > 45), all = ok.length ? ok : LINES.filter(l => l[0] === when && !l[4]); const l = all[Math.floor(this.c.rnd() * all.length)] ?? null; if (l) this.last.set(l[1], t); return l }
  private speak(q: Row, when: string, now = false) { if (q.i < 0) return; const c = this.c; if (this.quiet > 0 && !now) return; this.voiceAt(c.x[q.i], c.y[q.i] + 1.8, c.z[q.i], when, this.g.car(q.car)?.two ? 'Rider' : 'Driver', this.kind(this.g.car(q.car))) }
  private kind(v: Wheels | null) { return v?.two ? 'two' : v?.key ?? 'car' }
  private voice(v: Wheels, when: string) { this.voiceAt(v.x, v.y + 1.4, v.z, when, v.two ? 'Rider' : 'Driver', this.kind(v)) }
  private voiceAt(x: number, y: number, z: number, when: string, who: string, key = 'car') { const l = this.pick(when, key); if (!l) return; this.quiet = 1.8; this.say({ x, y, z, text: l[1], roman: l[2] || undefined, mean: l[3] || undefined, who }) }
}
