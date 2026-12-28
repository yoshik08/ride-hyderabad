// The real worker, without a browser: it says which landmarks carry buildings, waits for the claims, and draws and collides accordingly.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
const root = new URL('../public/', import.meta.url), G = globalThis as any
test('the worker asks for claims, then leaves out what goes and nothing else', async t => {
  if (!existsSync(new URL('world/buildings/all.json', root))) return t.skip('not baked')
  const recs = JSON.parse(readFileSync(new URL('world/buildings/all.json', root), 'utf8')) as any[], towers = new Set(JSON.parse(readFileSync(new URL('world/towers.json', root), 'utf8')).towers.map((q: any) => q.id)), west = recs.filter(r => r.lm === 'westin'), ikea = recs.filter(r => r.lm === 'ikea'); assert(west.length > 1 && ikea.length === 1)
  G.fetch = async (u: string) => ({ ok: true, headers: { get: () => 'application/json' }, json: async () => JSON.parse(readFileSync(new URL(u.slice(2), root), 'utf8')) })
  const got: any[] = [], wait: [string, (m: any) => void][] = [], next = (k: string) => new Promise<any>(ok => { const i = got.findIndex(m => m.t === k); if (i >= 0) ok(got.splice(i, 1)[0]); else wait.push([k, ok]) })
  G.postMessage = (m: any) => { const i = wait.findIndex(w => w[0] === m.t); if (i >= 0) wait.splice(i, 1)[0][1](m); else got.push(m) }; G.onmessage = null
  await import('../src/build/worker.ts'); const send = (data: any) => G.onmessage({ data })
  send({ t: 'init', files: { all: ['x/world/buildings/all.json'], roads: ['x/world/roads.json'], towers: ['x/world/towers.json'] }, index: 0, of: 1, h: null, letters: 0 })
  const carry = await next('carry'); assert(carry.lm.includes('ikea') && carry.lm.includes('westin'))
  // IKEA covered whole; of the Westin only the first of its buildings.
  const cells = (r: any) => { const X = r.p.map((q: any) => q[0]), Z = r.p.map((q: any) => q[1]), o: number[] = []; for (let u = Math.floor(Math.min(...X) / 3); u * 3 <= Math.max(...X); u++) for (let v = Math.floor(Math.min(...Z) / 3); v * 3 <= Math.max(...Z); v++) o.push(u, v, r.y + r.h); return o }
  send({ t: 'claims', list: [{ folder: 'ikea', ids: ['lm:ikea'], tops: Float32Array.from(cells(ikea[0])) }, { folder: 'westin', ids: ['lm:westin'], tops: Float32Array.from(cells(west[0])) }] })
  const ready = await Promise.race([next('ready'), next('failed').then(m => { throw new Error(m.error) })])
  assert.equal(ready.n, recs.length); const gone = recs.length - ready.count.reduce((a: number, b: number) => a + b, 0); assert.equal(gone, ready.left)
  const plain = recs.filter(r => towers.has(r.id)).length; t.diagnostic(`${ready.left} left out, ${plain} of them towers`); assert(ready.left >= plain + 2 && ready.left <= plain + 1 + west.length)
  assert(ready.blocks.length > 3 && ready.blocks.every((b: any) => b.skin.ni > 0))
})
