/** What the player wants, from keyboard, gamepad, touch or a test. Systems read `throttle`, `brake`, `steer`; UI adds actions. */
export class Input {
  throttle = 0; brake = 0; steer = 0; lookX = 0; lookY = 0; hop = false; /** analogue source active */ analogue = false
  /** set by tests: replaces the player's hands */ override: { throttle?: number; brake?: number; steer?: number } | null = null
  /** set by touch controls */ touch: { throttle: number; brake: number; steer: number } | null = null
  enabled = true; private down = new Set<string>(); private hits: string[] = []; dragging = false
  /** The mouse belongs to the game: no cursor, and every count of it turns the view, as in any game with a camera. */ locked = false
  /** radians per count of the mouse at sensitivity 1; the player's own factor */ static COUNT = 0.0022; sense = 1; flipY = false
  /** left button pressed since the last frame, while the mouse was already ours */ click = false; private click_ = false
  /** the player took the mouse back (Esc, another window) */ freed: () => void = () => {}
  private el: HTMLElement; private ours = false; private never = false
  constructor(el: HTMLElement) {
    this.el = el; const fine = typeof matchMedia === 'undefined' || !matchMedia('(pointer: coarse)').matches; this.never = !fine || !el.requestPointerLock || new URLSearchParams(location.search).get('mouse') === 'drag'
    // The browser's own menu has no place over a game. Text fields keep it.
    addEventListener('contextmenu', e => { if (!(e.target as HTMLElement)?.closest?.('input, textarea')) e.preventDefault() })
    document.addEventListener('pointerlockchange', () => { const was = this.locked; this.locked = document.pointerLockElement === el; if (was && !this.locked) { this.down.clear(); if (!this.ours) this.freed() } this.ours = false })
    document.addEventListener('pointerlockerror', () => { /* too soon after Esc: the next click or key asks again */ })
    document.addEventListener('mousemove', e => { if (!this.locked || !this.enabled || Math.abs(e.movementX) > 900 || Math.abs(e.movementY) > 900 /* a known slip of Chrome: one huge step */) return; const k = Input.COUNT * this.sense; this.lookX += e.movementX * k; this.lookY += e.movementY * k * (this.flipY ? -1 : 1) })
    el.addEventListener('mousedown', e => { if (this.never) return; if (!this.locked) { this.lock(); return } if (e.button === 0) this.click_ = true }); addEventListener('blur', () => { this.dragging = false })
    window.addEventListener('keydown', (e: KeyboardEvent) => { if (e.repeat || e.metaKey || e.ctrlKey || (e.target as HTMLElement)?.tagName === 'INPUT') return; if (e.isTrusted && e.code !== 'Escape') this.lock(); this.down.add(e.code); this.hits.push(e.code); if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault() })
    window.addEventListener('keyup', (e: KeyboardEvent) => { this.down.delete(e.code) }); window.addEventListener('blur', () => this.down.clear())
    el.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && this.never && e.button === 0) { this.dragging = true; el.setPointerCapture(e.pointerId) } }); for (const k of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(k, () => { this.dragging = false })
    // A finger on the picture itself, outside the controls, looks round like the mouse does. Safari gives no movementX for fingers.
    let id = -1, x = 0, y = 0; el.addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && id === -1) { id = e.pointerId; x = e.clientX; y = e.clientY } }); for (const k of ['pointerup', 'pointercancel'] as const) el.addEventListener(k, e => { if (e.pointerId === id) id = -1 })
    el.addEventListener('pointermove', e => { if (e.pointerId === id && this.enabled) { this.lookX += (e.clientX - x) * 0.006; this.lookY += (e.clientY - y) * 0.0045; x = e.clientX; y = e.clientY } })
    el.addEventListener('pointermove', e => { if (this.dragging) { this.lookX += e.movementX * 0.0032; this.lookY += e.movementY * 0.0026 } })
  }
  /** Asks for the mouse, raw: without the system's acceleration where the browser can (Chrome, Edge). Only works from a click or a key, so it is asked for at each of them until it is there. */
  lock() {
    if (this.never || this.locked || !this.enabled) return; const ask = (o?: object) => (this.el as any).requestPointerLock(o) as Promise<void> | undefined
    try { ask({ unadjustedMovement: true })?.catch?.((e: Error) => { if (e.name === 'NotSupportedError') ask()?.catch?.(() => {}) }) } catch { /* not allowed now */ }
  }
  /** A menu needs the cursor. */
  unlock() { if (this.locked) { this.ours = true; document.exitPointerLock() } this.down.clear() }
  held(c: string) { return this.down.has(c) }
  /** Keys pressed since the last frame. */
  pressed(c: string) { return this.hits.includes(c) }
  poll() {
    const k = this.down, on = this.enabled; this.click = on && this.click_; this.click_ = false
    let t = on && (k.has('KeyW') || k.has('ArrowUp')) ? 1 : 0, b = on && (k.has('KeyS') || k.has('ArrowDown')) ? 1 : 0, s = on ? (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) : 0; this.analogue = false
    const g = on ? navigator.getGamepads?.().find(p => p?.connected) : null
    if (g) { const ax = g.axes[0] ?? 0, rt = g.buttons[7]?.value ?? 0, lt = g.buttons[6]?.value ?? 0; if (Math.abs(ax) > 0.08 || rt > 0.03 || lt > 0.03) { this.analogue = true; s = Math.abs(ax) > 0.08 ? (Math.abs(ax) - 0.08) / 0.92 * Math.sign(ax) : 0; t = Math.max(t, rt); b = Math.max(b, lt) } const lx = g.axes[2] ?? 0, ly = g.axes[3] ?? 0; if (Math.abs(lx) > 0.12) this.lookX += lx * 0.04; if (Math.abs(ly) > 0.12) this.lookY += ly * 0.025 }
    if (this.touch && on) { this.analogue = true; t = Math.max(t, this.touch.throttle); b = Math.max(b, this.touch.brake); if (this.touch.steer) s = this.touch.steer }
    const o = this.override; if (o) { this.analogue = true; t = o.throttle ?? 0; b = o.brake ?? 0; s = o.steer ?? 0 }
    this.throttle = t; this.brake = b; this.steer = s; this.hop = on && k.has('Space')
  }
  endFrame() { this.hits.length = 0 }
}
