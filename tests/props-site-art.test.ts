import { unzip } from './land.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { PROP0, PROPS } from '../src/core/kinds.ts'
import { Packed } from '../src/props/pack.ts'
import { RECT } from '../src/props/atlas-layout.ts'
import { sitePicture } from '../src/props/site-art.ts'
import './props-loader.mjs'
const { META } = await import('../src/props/meta.ts')
await import('../src/props/kinds/index.ts')

test('twenty fixed sign locations, no random rotation or close neighbours', () => {
  for (const miyapur of [false, true]) {
    const data = unzip(readFileSync(miyapur ? 'public/miyapur/world/scatter/props.bin' : 'public/world/scatter/props.bin'))
    const pack = new Packed(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength))
    const counts: Record<string, number> = {}
    const centres: [number, number][] = []
    for (const key of pack.tiles.keys()) for (const [id, x, , z, , , seed, , index] of pack.rows(key)) {
      const kind = PROPS[id - PROP0], pics = META[kind]?.pics
      if (!pics) continue
      // The pack can select a design by index or leave it to the seed.
      const s = Math.sin((seed + 0.37) * 127.1) * 43758.5453
      const usual = pics[(index ?? Math.floor((s - Math.floor(s)) * 997)) % pics.length]
      assert.ok(!usual.startsWith('nerv'))
      const pic = sitePicture(miyapur, kind, x, z, usual)
      if (pic === usual) continue
      counts[pic] = (counts[pic] ?? 0) + 1
      for (const [u, v] of centres) assert.ok(Math.hypot(x - u, z - v) >= 800, 'signs too close')
      centres.push([x, z])
      const [, , w, h] = RECT[pic]
      // The previous shelter art was wide, but its physical panel is portrait.
      const [, , ow, oh] = RECT[usual]
      assert.equal(w / h, kind === 'bus_shelter' ? 2 / 3 : ow / oh)
      assert.equal(sitePicture(miyapur, kind, x, z, 'film2'), 'film2')
      assert.equal(sitePicture(!miyapur, kind, x, z, usual), usual)
    }
    assert.deepEqual(counts, miyapur ? { nervTall: 2 } : {
      nervWide: 2, nervBox: 2, nervPole: 3, nervWall: 2, nervFlex: 9,
    })
  }
})
