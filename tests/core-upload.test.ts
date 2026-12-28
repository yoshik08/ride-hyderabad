import test from 'node:test'
import assert from 'node:assert/strict'
import { BufferAttribute, DynamicDrawUsage } from 'three/webgpu'
import { sendOnce } from '../src/core/upload.ts'
/** three.js' table of buffers with its own rule: send when the version has risen, or always when the buffer is marked dynamic. */
const table = () => { const d = new Map<object, { version?: number }>(), sent: object[] = []; return { sent, has: (b: object) => d.has(b), get: (b: object) => { let v = d.get(b); if (!v) d.set(b, v = {}); return v }, update(b: BufferAttribute) { const v = this.get(b); if (v.version === undefined || v.version < b.version || b.usage === DynamicDrawUsage) { sent.push(b); v.version = b.version } } } }
test('a dynamic buffer goes up once for each change, not once for each pass', () => {
  const A = table(), b = new BufferAttribute(new Float32Array(8), 4); b.setUsage(DynamicDrawUsage); assert.ok(sendOnce(A))
  A.update(b); A.update(b); A.update(b); assert.equal(A.sent.length, 1, 'the first time, then never while nothing changes')
  b.needsUpdate = true; A.update(b); A.update(b); assert.equal(A.sent.length, 2, 'once more after a change')
})
test('other buffers keep the rule of three.js', () => {
  const A = table(), b = new BufferAttribute(new Float32Array(8), 4); sendOnce(A); A.update(b); A.update(b); b.needsUpdate = true; A.update(b); assert.equal(A.sent.length, 2)
})
test('a three.js without such a table is left alone', () => { assert.equal(sendOnce(undefined), false); assert.equal(sendOnce({}), false) })
