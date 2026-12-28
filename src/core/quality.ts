import type { Device } from './device.ts'
export interface Preset { pixelRatio: number; samples: number; shadow: [number, number, number]; near: number; mid: number; far: number; people: number; cars: number; trees: number; bloom: boolean; /** contact shading (core/ao.ts): looks better, but on 25 December it was not shown to stay within 0.6 ms at quality 2, so only 3 has it; ?ao=1 elsewhere */ ao: boolean }
const P: Preset[] = [
  { pixelRatio: 1, samples: 1, shadow: [1024, 1024, 0], near: 160, mid: 420, far: 1800, people: 40, cars: 40, trees: 0.45, bloom: false, ao: false },
  { pixelRatio: 1.15, samples: 4, shadow: [1536, 1536, 1024], near: 230, mid: 620, far: 3000, people: 80, cars: 70, trees: 0.7, bloom: true, ao: false },
  { pixelRatio: 1.5, samples: 4, shadow: [2048, 2048, 2048], near: 300, mid: 850, far: 5000, people: 140, cars: 110, trees: 1, bloom: true, ao: false },
  { pixelRatio: 2, samples: 4, shadow: [3072, 2048, 2048], near: 380, mid: 1100, far: 6000, people: 200, cars: 150, trees: 1.2, bloom: true, ao: true },
]
/**
 * A phone or tablet starts at level 0 with these on top: fewer pixels, one shadow map, shorter reach of everything. Its owner may pick a higher level in the menu; the pixels stay capped.
 * guess: chosen from counts of triangles and draws, not measured on a real phone.
 */
const HAND = {
  phone: { ratio: [1.15, 1.25, 1.25, 1.5], low: { shadow: [1024, 0, 0], near: 110, mid: 280, far: 1400, people: 22, cars: 24, trees: 0.3 } },
  tablet: { ratio: [1.35, 1.4, 1.5, 1.5], low: { shadow: [1024, 0, 0], near: 130, mid: 340, far: 1600, people: 28, cars: 30, trees: 0.38 } },
} satisfies Record<'phone' | 'tablet', { ratio: number[]; low: Partial<Preset> }>
/** An iPhone with much memory (`strong` in device.ts): smooth edges, more pixels and the reach of a tablet. When its frames run long it goes back to the usual picture of a phone. guess: not measured on a real one. */
const RICH: Partial<Preset> = { ...HAND.tablet.low as Partial<Preset>, samples: 4, pixelRatio: 1.5 }
/** What a phone or tablet gets after its page was ended by the system: a shorter reach, fewer people and cars. Fewer pixels alone save next to nothing there (measured in Safari's engine on 26 December). */
const SPARE: Record<1 | 2, Partial<Preset>> = { 1: { near: 80, mid: 190, far: 1000, people: 12, cars: 14, trees: 0.2 }, 2: { shadow: [512, 0, 0], near: 60, mid: 130, far: 700, people: 6, cars: 8, trees: 0.12 } }
/** `lean` (rescue.ts): 1 no more pixels than the screen's plain ones, 2 fewer still, and at the lowest level the short reach of a phone. */
export const presets = (d: Device, memory = 0, lean = 0, rich = false): Preset[] => { if (rich && d && !lean) return presets(d, memory).map((p, i) => i ? p : { ...p, ...RICH }); if (lean) return presets(d, memory).map((p, i) => ({ ...p, ...(d && !i ? SPARE[lean > 1 ? 2 : 1] : lean > 1 && !i ? HAND.phone.low as Partial<Preset> : {}), pixelRatio: Math.min(p.pixelRatio, lean > 1 ? 0.8 : 1) })); if (!d) return P; const h = HAND[d], less = memory && memory < 4 ? 0.85 : 1; return P.map((p, i) => ({ ...p, ...(i ? {} : h.low as Partial<Preset>), pixelRatio: h.ratio[i] * less })) }
/** Quality level plus a resolution scale that gives way first when frames run long. */
export class Quality {
  level: 0 | 1 | 2 | 3 = 2; scale = 1; auto = true; private slow = 0; private fast = 0; /** set once at the start */ device: Device = null; private list = P; private wait = 600; /** the lighter picture of rescue.ts */ lean = 0
  /** Half-size pictures of leaves, clothes, far ground and a few boards (tools/small): for phones and tablets that are short of memory or do not say how much they have, as all of Apple's. */ small = false
  /** more pixels than the screen has, up to one and a half times each way. Side by side the picture is no sharper for it on a plain screen (29 December), and the chip has 4 of 11 ms more to do */ extra = false; private plain: Preset | null = null
  get p(): Preset {
    const q = this.list[this.level]; if (this.device || this.extra || this.level !== 2 || this.lean) return q; const r = Math.min(q.pixelRatio, Math.max(1, globalThis.devicePixelRatio || 1))
    if (this.plain?.pixelRatio !== r) this.plain = { ...q, pixelRatio: r }; return this.plain!
  }
  /** Pictures a second worth drawing on this screen, 0 while it is not known or slow enough by itself: the first whole number of beats of 11 ms or more, 90 at 180. More would only come unevenly, and the chip rests in between. */
  get pace() { return this.beat && this.beat < 10 ? 1000 / (Math.ceil(11 / this.beat - 0.05) * this.beat) : 0 }
  /** Height of the picture for choosing how detailed a far person or car is. While the resolution gives way on a computer it stays that of the full picture, or a rider two hundred metres off would lose his helmet each time. */
  tall(drawn: number) { return this.device ? drawn : drawn / this.scale }
  /** a strong phone, and whether it has its better picture now */ strong = false; rich = false; /** it went back to the usual one: say so to those who count people and cars */ eased = false; private memory = 0
  on(d: Device, memory = 0, lean = 0, rich = false) { this.device = d; this.memory = memory; this.lean = lean; this.rich = rich && !!d && !lean; this.list = presets(d, memory, lean, this.rich) }
  /** A phone's owner picked a quality in the menu; below 0: the game decides. */
  choose(v: number) { if (this.device && !this.lean) this.on(this.device, this.memory, 0, v < 0 && this.strong) }
  /** Asked once, at the start. `chosen`: the quality its owner picked in the menu, if any; whoever asks for more than the lowest gets the large pictures, until the page falls. */
  static small(d: Device, memory: number, lean: number, chosen: number, rich = false): boolean { return !!d && (lean > 0 || !rich && memory < 8 && !(chosen >= 1)) }
  static guess(phone: boolean, cores: number): 0 | 1 | 2 | 3 { return phone ? 0 : cores >= 8 ? 2 : 1 }
  /** Called with the smoothed frame time; returns true when the scale changed. */
  tune(ms: number, target = 13.5) {
    if (!this.auto) return false; if (this.device) return this.hand(ms, 1.25); if (!this.looked && this.seen.length) return false /* the screen is not known yet: hold still */; if (this.beat && this.beat < 10) return this.quick(ms); if (ms < 14) this.sixty = false; if (this.sixty) return this.hand(ms, 1)
    if (ms > target * 1.12) { this.slow++; this.fast = 0 } else if (ms < target * 0.72) { this.fast++; this.slow = 0 } else { this.slow = this.fast = 0 }
    // A screen of 60 a second shows 16.7 ms whatever the scale: when two steps down change nothing, that is the screen and not the load. Back to where it began, and from then on the rule for such screens.
    if (this.slow > 45 && ms > 15.9 && ms < 17.6) { if (!this.held++) this.from = this.scale; if (this.held > 2 || this.scale <= 0.6) { this.sixty = true; this.held = this.slow = 0; const up = this.from !== this.scale; this.scale = this.from; return up } } else if (this.slow > 45) this.held = 0
    if (this.slow > 45 && this.scale > 0.6) { this.scale = Math.max(0.6, this.scale - 0.08); this.slow = 0; return true }
    if (this.fast > 240 && this.scale < 1) { this.scale = Math.min(1, this.scale + 0.05); this.fast = 0; return true }
    return false
  }
  /**
   * The time between two beats of the screen, learnt from the raw times between pictures: the slowest of the usual rates of which nine in ten of them are whole multiples. 0 until found; it
   * only gets shorter, because a machine that stays at three beats of a fast screen looks like a slow screen. A wrong guess of 60 a second is today's rule, so nothing is lost by it.
   */
  see(raw: number) {
    const s = this.seen; s.push(raw); if (s.length < 240) return
    for (const hz of [60, 75, 90, 120, 144, 165, 180, 240]) { const b = 1000 / hz; let n = 0; for (const t of s) if (t > b * 0.7 && Math.abs(t - Math.round(t / b) * b) < 0.7) n++; if (n >= s.length * 0.9) { if (!this.beat || b < this.beat) this.beat = b; break } }
    s.length = 0; this.looked = true
  } beat = 0; private seen: number[] = []; private looked = false
  /**
   * A computer with a screen faster than 100 a second: aim for the first whole number of beats of 11 ms or more (90 a second at 180), and give way early, in two long steps down to the screen's
   * own pixels, each of which makes every picture buffer anew. More pixels than the screen has are all that is given up for a pace above 60; below native only by the old rule, past 16.7 ms.
   * A step up is tried after a calm stretch, and waits twice as long each time it proved too much. Steps that gain nothing (the processor is the limit) are taken back for a long while.
   */
  private quick(ms: number) {
    const beat = this.beat, aim = Math.ceil(11 / beat - 0.05) * beat, floor = Math.max(0.6, Math.min(1, (globalThis.devicePixelRatio || 1) / this.p.pixelRatio)); if (this.rest > 0) this.rest--
    if (ms > aim * 1.12) { this.slow++; this.fast = 0 } else { this.slow = 0; if (ms < aim * 1.06) this.fast++; else this.fast = 0 }
    const long = ms > 17.6
    if (this.slow > 45 && (long ? this.scale > 0.6 : this.scale > floor && !this.rest)) {
      if (this.scale === 1) this.before = ms
      this.scale = long && this.scale <= floor ? Math.max(0.6, this.scale - 0.08) : Math.max(floor, this.scale - 0.17); this.slow = 0; if (this.rose) this.wait = Math.min(this.wait * 2, 9600); this.rose = false; return true
    }
    if (this.slow > 90 && !long && this.scale <= floor && this.scale < 1 && ms > this.before * 0.93) { this.scale = 1; this.slow = 0; this.rest = 5400; return true }
    if (this.fast > this.wait && this.scale < 1) { this.scale = Math.min(1, this.scale < floor ? Math.min(floor, this.scale + 0.08) : this.scale + 0.17); this.fast = 0; this.rose = true; return true }
    return false
  } private rest = 0; private before = 0
  /**
   * On a phone or tablet: down after a third of a second, up after ten seconds without a long picture, up to a quarter more than the start. Its screen shows 60 a second at most, so 16.7 ms is
   * the best there is and counts as fast (`tune` above waits for 9.7 ms and would only ever go down there). Each time going up was too much, the next try waits twice as long.
   */
  private hand(ms: number, top: number) {
    if (ms > 19) { this.slow++; this.fast = 0 } else { this.slow = 0; if (ms < 17.6) this.fast++; else this.fast = 0 }
    if (this.slow > 20 && this.rich && this.scale < 0.8) { this.on(this.device, this.memory); this.eased = true; this.scale = 1; this.slow = 0; return true }
    if (this.slow > 20 && this.scale > 0.6) { this.scale = Math.max(0.6, this.scale - 0.12); this.slow = 0; if (this.rose) this.wait = Math.min(this.wait * 2, 9600); this.rose = false; return true }
    if (this.fast > this.wait && this.scale < top) { this.scale = Math.min(top, this.scale + 0.05); this.fast = 0; this.rose = true; return true }
    return false
  } private rose = false; /** the screen shows 60 a second, found out by itself */ private sixty = false; private held = 0; private from = 1
}
