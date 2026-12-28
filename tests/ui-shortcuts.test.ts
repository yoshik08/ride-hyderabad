// The page behind the question mark has every action of keys.ts once, with the keys it has now; and when the two buttons at the top right are there.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'
;(globalThis as any).window ??= globalThis // prefs.ts waits a moment with window.setTimeout before it saves
registerHooks({ resolve: (s, c, next) => next(s.startsWith('.') && !/\.(ts|json|css)$/.test(s) ? s + '.ts' : s, c) }) // src/ui imports without endings, for Vite
const { ACTIONS, bind, unbind } = await import('../src/ui/keys.ts'), { asks, keysOf, reason, sheet, visible } = await import('../src/ui/topbar.ts')

const rows = () => { const s = sheet(); return [...s.first, ...s.groups.flatMap(g => g.rows)] }, of = (id: string) => { const r = rows().find(q => q.ids.includes(id))!; return [...r.keys, ...r.also] }
test('every action stands on the page once, with all its keys and its gamepad button', () => {
  assert.equal(sheet().first.length, 6); assert.equal(rows().flatMap(r => r.ids).length, ACTIONS.length + 1)
  for (const a of ACTIONS) { const r = rows().filter(q => q.ids.includes(a.id)); assert.equal(r.length, 1, a.id); assert.ok(r[0].name && keysOf(a).length, a.id); for (const k of keysOf(a)) assert.ok(k && of(a.id).includes(k), a.id); assert.ok(r[0].pad.includes(a.pad), a.id) }
  assert.deepEqual(of('go'), ['W', 'Up']); assert.deepEqual(of('left'), ['A', 'D', 'Left', 'Right']); assert.deepEqual(of('sprint'), ['Shift']); assert.deepEqual(of('pause'), ['Esc', 'P'])
})
test('a changed key shows, and the action that had it shows the other one', () => {
  bind('horn', 'KeyV'); assert.deepEqual(of('horn'), ['V']); assert.deepEqual(of('camera'), ['H']); bind('pause', 'KeyQ'); assert.deepEqual(of('pause'), ['Q']); unbind(); assert.deepEqual(of('horn'), ['H'])
})
test('the buttons are there when they may be needed and gone on the ride', () => {
  const n = { held: false, touched: false, fallen: false, began: 0, still: Infinity, last: -Infinity }
  assert.ok(visible(n, 5.9)); assert.ok(!visible(n, 6)); assert.ok(!visible(n, 60)); assert.ok(visible({ ...n, last: 60 }, 62.4)); assert.ok(!visible({ ...n, last: 60 }, 62.5))
  assert.ok(!visible({ ...n, still: 60 }, 62.9)); assert.ok(visible({ ...n, still: 60 }, 63)); for (const k of ['held', 'touched', 'fallen']) assert.ok(reason({ ...n, [k]: true }, 60) && visible({ ...n, [k]: true }, 60), k)
})
test('looking around with the mouse does not call them, going to the top or moving while standing does', () => {
  const m = { moving: true, locked: false, dragging: false, y: .6 }; assert.ok(!asks(m)); assert.ok(asks({ ...m, y: .2 })); assert.ok(!asks({ ...m, y: .2, dragging: true })); assert.ok(asks({ ...m, moving: false })); assert.ok(!asks({ ...m, moving: false, locked: true })); assert.ok(!asks({ ...m, y: .1, locked: true }))
})
