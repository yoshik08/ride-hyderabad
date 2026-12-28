// On foot: the popup that says which key puts the rider straight back on the bike, there as long as they walk, and a small line with what the hands can do.
import { foot } from '../bike/api'
import { dist, Flag, h, Txt } from './dom'
import { keyName, keyOf, press } from './keys'
import type { Device } from './hud'

export class OnFootSign {
  root: HTMLElement; private on: Flag; private key: Txt; private sub: Txt; private line = h('p.can'); private said = ''; private t = 0; private full: Flag
  constructor(back: () => void) {
    const k = h('kbd'), s = h('small'); this.key = new Txt(k); this.sub = new Txt(s)
    this.root = h('div.onfoot', this.line, h<HTMLButtonElement>('button', { type: 'button', onclick: (e: Event) => { (e.currentTarget as HTMLElement).blur(); back() } }, k, h('span', h('b', 'Back on the bike'), s))); this.on = new Flag(this.root, 'on'); this.full = new Flag(this.line, 'on')
  }
  /** `t`: seconds since the last call. */
  update(t: number, dev: Device, mi: boolean) {
    this.on.set(foot.on); if (!foot.on) { this.t = 0; return } this.t += t; const K = (id: string) => keyName(keyOf(id)), pad = dev === 'pad', touch = dev === 'touch'
    this.key.set(touch ? '' : pad ? 'D-pad left' : K('up')); this.sub.set(foot.far < 4 ? 'It stands right beside you' : `Jump back from here, it is ${dist(foot.far, mi)} away`)
    // what else one can do: told for a while, and again whenever the bat comes out or goes away
    const say: [string, string][] = touch ? [] : foot.bat ? [[pad ? 'X' : 'Click', 'Swing'], [pad ? 'B' : K('bat'), 'Put the bat away']] : [[pad ? 'X' : 'Click', 'Punch'], [pad ? 'A' : 'Space', 'Jump'], [pad ? 'B' : K('bat'), 'Take out the bat'], [pad ? 'Left stick press' : K('sprint'), 'Run']]; if (!touch && foot.near) say.push([pad ? 'Right stick press' : K('foot'), 'Get on'])
    const id = say.map(s => s.join()).join('|'); if (id !== this.said) { this.said = id; this.t = 0; this.line.replaceChildren(...say.map(([k, what]) => h('span', h('kbd', k), what))) } this.full.set(!!say.length && this.t < 12)
  }
}
/** Presses R for a tap or a click. */
export const jump = () => { press('KeyR', true); setTimeout(() => press('KeyR', false), 120) }
