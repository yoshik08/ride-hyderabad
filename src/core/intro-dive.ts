import type { PerspectiveCamera } from 'three'
/** The way from the loading picture down to the rider. The picture's camera (index.html, `window.__intro`: heading and pitch in degrees, metres from the start, field of view) hands
 * over to the game's: for `LONG` seconds the camera is moved after the bike has set it, on a path that ends exactly where the bike wants it, and put back after the drawing, so the bike
 * never notices. A key, click or touch ends it at once. index.html moves on the same curve while it fades. */
const LONG = 1.6, QUICK = 0.25, REACH = 6, RAD = Math.PI / 180
export class Dive {
  private k = 0; private rate = 1 / LONG; private keep = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1, fov: 68 }; private ui = document.getElementById('ui')
  private from: number[]
  private constructor(from: number[]) { this.from = from; for (const e of ['keydown', 'pointerdown', 'touchstart']) addEventListener(e, this.hurry, { capture: true, passive: true }); if (this.ui) this.ui.style.opacity = '0.004' /* not 0: the browser leaves out what cannot be seen at all, and painting everything for the first time at the end of the way stopped the ride for 75 ms */ }
  static start(params: URLSearchParams): Dive | null {
    const from = (window as any).__intro as number[] | undefined
    return !from || params.get('ui') === '0' || params.get('intro') === '0' || params.get('view') === 'free' || params.get('freeze') === '1' || matchMedia('(prefers-reduced-motion: reduce)').matches ? null : new Dive(from)
  }
  private hurry = () => { this.rate = 1 / QUICK }
  /** Before the drawing: the camera on its way. */
  pose(c: PerspectiveCamera, dt: number): void {
    const o = this.keep, p = c.position, q = c.quaternion; o.x = p.x; o.y = p.y; o.z = p.z; o.qx = q.x; o.qy = q.y; o.qz = q.z; o.qw = q.w; o.fov = c.fov
    const k = this.k, s = k * k * (3 - 2 * k), [h, d, far, fov] = this.from
    const fx = -2 * (q.x * q.z + q.w * q.y), fy = -2 * (q.y * q.z - q.w * q.x), fz = -(1 - 2 * (q.x * q.x + q.y * q.y)) // where the bike's camera looks
    const h1 = Math.atan2(fx, -fz), d1 = -Math.asin(Math.max(-1, Math.min(1, fy))), turn = ((h1 - h * RAD) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI
    const a = h1 - turn * (1 - s), b = d1 + (d * RAD - d1) * (1 - s), r = REACH * Math.pow(far / REACH, 1 - s), x = Math.sin(a) * Math.cos(b), y = -Math.sin(b), z = -Math.cos(a) * Math.cos(b)
    const tx = o.x + fx * REACH, ty = o.y + fy * REACH, tz = o.z + fz * REACH
    p.set(tx - x * r, ty - y * r, tz - z * r); c.lookAt(tx, ty, tz); const w = s * s * s, sg = q.x * o.qx + q.y * o.qy + q.z * o.qz + q.w * o.qw < 0 ? -1 : 1 // the bike's lean comes in late
    q.set(q.x + (o.qx * sg - q.x) * w, q.y + (o.qy * sg - q.y) * w, q.z + (o.qz * sg - q.z) * w, q.w + (o.qw * sg - q.w) * w).normalize()
    c.fov = o.fov + (fov - o.fov) * (1 - s); c.updateProjectionMatrix(); this.k = Math.min(1, k + Math.min(dt, 0.05) * this.rate)
  }
  /** After the drawing: the bike's camera as it was. False when the dive is over. */
  back(c: PerspectiveCamera): boolean { const o = this.keep; c.position.set(o.x, o.y, o.z); c.quaternion.set(o.qx, o.qy, o.qz, o.qw); c.fov = o.fov; c.updateProjectionMatrix(); if (this.k < 1) return true; this.stop(); return false }
  stop(): void { for (const e of ['keydown', 'pointerdown', 'touchstart']) removeEventListener(e, this.hurry, { capture: true }); if (this.ui) { this.ui.style.transition = 'opacity .4s'; this.ui.style.opacity = '1' } }
}
