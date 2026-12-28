import type { Ctx, System } from './types'
import { ORDER } from './ahead'
// Every folder with an index.ts that default-exports a System is a system. A broken one is reported and left out.
const found = import.meta.glob<{ default: System }>(['../*/index.ts', '!../core/index.ts'])
export interface Loaded { name: string; ok: boolean; ms: number; /** when it began, ms */ at?: number; error?: string; sys?: System }
export async function loadSystems(ctx: Ctx, onStep: (done: number, of: number, name: string) => void, scripts?: () => void) {
  const skip = (ctx.params.get('skip') ?? '').split(',').filter(Boolean), only = (ctx.params.get('only') ?? '').split(',').filter(Boolean)
  const names = Object.keys(found).map(p => ({ p, folder: p.split('/')[1] })).filter(n => !skip.includes(n.folder) && (!only.length || only.includes(n.folder)))
  const log: Loaded[] = []; let done = 0
  const mods = await Promise.all(names.map(async n => { try { return { n, s: (await found[n.p]()).default } } catch (e) { log.push({ name: n.folder, ok: false, ms: 0, error: String(e) }); console.error(`[system ${n.folder}] did not load`, e); return null } })); scripts?.()
  const ready = new Map<string, Promise<void>>(), all = mods.filter(m => m && m.s) as { n: { folder: string }; s: System }[], byName = new Map(all.map(m => [m.s.name, m.s]))
  const start = (s: System): Promise<void> => {
    let p = ready.get(s.name); if (p) return p
    p = (async () => { for (const a of s.after ?? []) { const d = byName.get(a); if (d && d !== s) await start(d) } const t = performance.now(); try { await s.init(ctx); log.push({ name: s.name, ok: true, ms: performance.now() - t, at: t, sys: s }) } catch (e) { log.push({ name: s.name, ok: false, ms: performance.now() - t, error: String((e as Error)?.stack ?? e) }); console.error(`[system ${s.name}] init failed`, e) } onStep(++done, all.length, s.name) })()
    ready.set(s.name, p); return p
  }
  // On phones and tablets one after another: side by side they need 2.6 GB for a moment (Safari's engine, 26 December), and iOS ends a page long before that.
  const at = (m: { s: System }) => (ORDER.indexOf(m.s.name) + 99) % 99 /* unknown ones last */
  if (ctx.assets.ahead) all.sort((a, b) => at(a) - at(b))
  if (ctx.quality.device) for (const m of all) { await start(m.s); await new Promise(f => setTimeout(f, 0)) } else await Promise.all(all.map(m => start(m.s)))
  return log
}
