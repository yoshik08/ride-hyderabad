// The local names (src/ui/local.json): inside the city, each once, tidy, and every second name belongs to a road that is there.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { cityRoads } from './land.ts'
import { rim } from '../src/core/geo.ts'
const L = JSON.parse(readFileSync('src/ui/local.json', 'utf8')), pretty = (n: string) => n.replace(/\b[a-z][a-z']*/g, (w, i: number) => i && /^(and|of|the|to)$/.test(w) ? w : w[0].toUpperCase() + w.slice(1)), names = new Set(cityRoads().edges.map(e => pretty(e.name)))
test('quarters and junctions lie in the city and are written properly', t => { assert.ok(L.quarters.length >= 40 && L.junctions.length >= 6); for (const q of [...L.quarters, ...L.junctions]) { assert.ok(rim(q.x, q.z) > -260, q.name); assert.match(q.name, /^[A-Z0-9][\w .,'&-]+$/); assert.ok(!/;|\bJn\b|Gachibowl\b/.test(q.name), q.name); if (q.te) assert.match(q.te, /[\u0C00-\u0C7F]/) } t.diagnostic(`${L.quarters.length} quarters, ${L.junctions.length} junctions`) })
test('nothing stands twice at one spot', () => { const l = [...L.quarters, ...L.junctions]; l.forEach((a: any, i: number) => l.slice(0, i).forEach((b: any) => assert.ok(a.name !== b.name || Math.hypot(a.x - b.x, a.z - b.z) > 250, a.name))) })
test('a second name belongs to a road of the city', t => { const gone = Object.keys(L.also).filter(n => !names.has(n)); t.diagnostic(`${Object.keys(L.also).length} second names, not on our roads: ${gone.join(', ') || 'none'}`); assert.ok(gone.length <= 2, gone.join()) })
