// The keyboard as a drawing: every key the game listens to says what it does. Used by the page behind the question mark and by the controls in the menu, where a key can be clicked to change it.
import { h } from './dom'
import { ACTIONS, keyName, keyOf, type Action } from './keys'
import { prefs } from './prefs'
/** One word, short enough to stand on a key. */
export const WORD: Record<string, string> = { go: 'Ride', brake: 'Brake', left: 'Left', right: 'Right', sprint: 'Faster, run', up: 'Rescue', hop: 'Handbrake, hop, jump', horn: 'Horn', vehicle: 'Swap bike', foot: 'Get off', swing: 'Hit', bat: 'Bat', camera: 'View', back: 'Look back', time: 'Time', yes: 'Say yes', stop: 'Give up', map: 'Map', pause: 'Pause', photo: 'Photo' }
const L = (s: string): [string, number][] => [...s].map(c => ['Key' + c, 1])
const ROWS: [string, number][][] = [
  [['Escape', 1.5], ['F1', 1.5], ['', 12]],
  [['Backquote', 1], ...[...'1234567890'].map(c => ['Digit' + c, 1] as [string, number]), ['Minus', 1], ['Equal', 1], ['Backspace', 2]],
  [['Tab', 1.5], ...L('QWERTYUIOP'), ['BracketLeft', 1], ['BracketRight', 1], ['Backslash', 1.5]],
  [['CapsLock', 1.75], ...L('ASDFGHJKL'), ['Semicolon', 1], ['Quote', 1], ['Enter', 2.25]],
  [['ShiftLeft', 2.25], ...L('ZXCVBNM'), ['Comma', 1], ['Period', 1], ['Slash', 1], ['ShiftRight', 2.75]],
  [['ControlLeft', 1.5], ['AltLeft', 1.5], ['Space', 6.5], ['AltRight', 1.5], ['ArrowLeft', 1], ['ArrowUp', 1], ['ArrowDown', 1], ['ArrowRight', 1]],
]
const GLYPH: Record<string, string> = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Backspace: '', CapsLock: '', AltLeft: '', AltRight: '', ControlLeft: '', Tab: '', Enter: '', F1: 'F1', Slash: '?' }
/** Which action answers to which key now: the rider's own keys first, then the second ones that nobody else has taken. */
export function onKeys(): Map<string, { a: Action; first: boolean }> {
  const m = new Map<string, { a: Action; first: boolean }>(); for (const a of ACTIONS) m.set(keyOf(a.id), { a, first: true })
  for (const a of ACTIONS) if (!(a.id === 'pause' && prefs.keys.pause)) for (const c of a.codes.slice(1)) if (!m.has(c)) m.set(c, { a, first: false }); return m
}
/** `pick` makes the keys buttons; `wait` is the action that is being given a new key. */
export function keyboard(pick?: (id: string) => void, wait = '') {
  const on = onKeys(), number = [...on.keys()].some(c => /^Digit|^Minus|^Equal|^Backquote|^Backspace/.test(c))
  return h('div.kb', { role: 'group', 'aria-label': 'Keyboard' }, ...ROWS.filter((_, i) => i !== 1 || number).map(r => h('div.kb-row', ...r.map(([code, w]) => {
    const u = on.get(code), help = code === 'F1' || code === 'Slash' && !u, cap = GLYPH[code] ?? keyName(code), word = u ? WORD[u.a.id] : help ? 'This page' : '', name = h('b', cap), say = word ? h('small', word) : null, cls = code ? 'key' + (u ? '.used' : help ? '.used' : '') + (u && !u.first ? '.also' : '') + (u && ['go', 'brake', 'left', 'right'].includes(u.a.id) ? '.drive' : '') + (u && u.a.id === wait ? '.wait' : '') : 'gap'
    const e = pick && u?.first ? h('button.' + cls, { type: 'button', 'data-code': code, 'aria-label': `${u.a.label}: ${keyName(code)}. Change`, onclick: () => pick(u.a.id) }, name, say) : h('div.' + cls, name, say); e.style.setProperty('--u', String(w)); return e
  }))))
}
