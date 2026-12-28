// Where every picture sits in the shared atlas. Pure data: the same in the worker (geometry) and on the page (drawing).
export const ATLAS = { w: 4096, h: 3072 }
const L: [string, number, number][] = [
  // round, triangular and square road signs (IRC 67)
  ...['sp30', 'sp40', 'sp50', 'sp60', 'nopark', 'nostop', 'nouturn', 'noentry', 'noright', 'noleft', 'keepleft', 'noheavy', 'horn', 'hump', 'pedwarn', 'school', 'work', 'merge', 'signalw', 'giveway', 'stop', 'uturn', 'oneway', 'pedx', 'parking', 'bus', 'hospital', 'cycle'].map(n => [n, 124, 124] as [string, number, number]),
  // direction panels over the road
  ...Array.from({ length: 12 }, (_, i) => ['gan' + i, 384, 184] as [string, number, number]),
  // hoardings, posters, banners
  ...Array.from({ length: 12 }, (_, i) => ['ad' + i, 512, 256] as [string, number, number]), ...Array.from({ length: 6 }, (_, i) => ['film' + i, 192, 280] as [string, number, number]),
  ...Array.from({ length: 6 }, (_, i) => ['kiosk' + i, 124, 248] as [string, number, number]), ...Array.from({ length: 6 }, (_, i) => ['flex' + i, 384, 124] as [string, number, number]),
  // Site-specific artwork stays outside the shared picture pools.
  ['nervWide', 512, 256], ['nervTall', 192, 288],
  ['nervWall', 384, 92], ['nervFlex', 384, 124], ['nervPole', 124, 248], ['nervBox', 156, 248],
  // stalls
  ...['tea', 'tiffin', 'fruit', 'coconut', 'pan', 'juice', 'flower', 'chaat', 'mirchi', 'cycle_repair'].map(n => ['st_' + n, 384, 92] as [string, number, number]),
  ['menu_tea', 156, 184], ['menu_tiffin', 156, 184], ['menu_chaat', 156, 184], ['menu_juice', 156, 184], ['sachets', 124, 184], ['mags', 184, 124], ['matka', 124, 124],
  // boards and labels
  ['visitor', 184, 248], ['atm', 384, 92], ['police', 384, 92], ['police_v', 184, 92], ['barricade', 384, 92], ['cyberabad', 384, 92], ['shelter', 384, 60], ['busmap', 184, 248], ['danger', 92, 92], ['danger_w', 184, 92], ['bin_wet', 92, 92], ['bin_dry', 92, 92], ['worktop', 384, 92], ['letterbox', 92, 124], ['bikeshare', 184, 124], ['reg_plate', 124, 60], ['gate_in', 184, 60], ['gate_out', 184, 60], ['nohorn', 92, 92], ['cctv', 124, 92], ['chevron', 124, 124], ['hazard', 60, 248], ['paper', 124, 124], ['clock', 60, 60],
  // flat things with holes, and ground marks
  ['mesh_link', 124, 124], ['bars', 124, 124], ['net', 124, 124], ['garland', 124, 124], ['tangle', 184, 248], ['rangoli0', 506, 506], ['rangoli1', 506, 506], ['rangoli2', 400, 400], ['manhole', 124, 124], ['manhole2', 124, 124], ['grate', 184, 92], ['leaves', 184, 124], ['heap', 184, 124], ['basket', 92, 60], ['rosette', 60, 60], ['tyre', 60, 60], ['fan', 92, 92],
  // seen in the photographs of these streets
  ['totem', 156, 330], ['wallad0', 384, 92], ['wallad1', 384, 92], ['wallad2', 384, 92], ['shelter_te', 384, 92], ['perf', 60, 60], ['tanker', 384, 60], ['chai_sign', 506, 146], ['chai_panel', 330, 124],
  // roadside.ts: painted arch, auto stand, fast food, notices, light boxes in the metro median
  ['arch_band', 1018, 124], ['arch_post', 80, 248], ['auto_stand', 330, 184], ['ff_sign', 506, 92], ['ff_panel', 330, 184], ['eggs', 184, 92], ['helmets', 184, 92], ['plot', 184, 124], ['nopark_board', 92, 184], ...Array.from({ length: 4 }, (_, i) => ['mbox' + i, 156, 248] as [string, number, number]),
]
export const RECT: Record<string, readonly [number, number, number, number]> = {}
/** Street name boards: filled from the names the placement uses, 104 in HITEC City and what its neighbours add. */
export const NAMES = { x: 2048, y: 0, cols: 8, rows: 18, w: 248, h: 78, dx: 256, dy: 84, max: 144 }
{ // Shelf packing, tallest first: left half, then below the name boards.
  const G = 6, items = L.map((l, i) => ({ l, i })).sort((a, b) => b.l[2] - a.l[2] || b.l[1] - a.l[1] || a.i - b.i)
  const bins = [{ x0: 0, y0: 0, x1: 2048, y1: ATLAS.h }, { x0: 2048, y0: NAMES.dy * NAMES.rows, x1: 4096, y1: ATLAS.h }]; const shelves: { x: number; y: number; h: number; x1: number }[] = []; const tops = bins.map(b => b.y0)
  for (const { l: [n, w, h] } of items) {
    let s = shelves.find(s => s.h >= h && s.h < h * 1.35 && s.x + w + G <= s.x1) ?? null
    if (!s) for (let b = 0; b < bins.length && !s; b++) if (tops[b] + h + G <= bins[b].y1) { s = { x: bins[b].x0, y: tops[b], h, x1: bins[b].x1 }; tops[b] += h + G; shelves.push(s) }
    if (!s) s = shelves.find(s => s.h >= h && s.x + w + G <= s.x1) ?? null
    if (!s) throw new Error('atlas full at ' + n); RECT[n] = [s.x + G / 2, s.y + G / 2, w, h]; s.x += w + G
  }
}
export const LIST = L
/** Numbered pictures an instance can point to: first the fixed ones, then the name boards. */
export const PICS = L.map(l => l[0]), PIC: Record<string, number> = Object.fromEntries(PICS.map((n, i) => [n, i])), NAME0 = PICS.length
/** x, y, w, h in 0..1 for each picture number, y at the top edge and h downwards, as the shader wants them. */
export function rectTable() {
  const f = new Float32Array((NAME0 + NAMES.max) * 4)
  PICS.forEach((n, i) => { const r = RECT[n]; f.set([r[0] / ATLAS.w, r[1] / ATLAS.h, r[2] / ATLAS.w, r[3] / ATLAS.h], i * 4) })
  for (let i = 0; i < NAMES.max; i++) f.set([(NAMES.x + 4 + (i % NAMES.cols) * NAMES.dx) / ATLAS.w, (NAMES.y + 3 + Math.floor(i / NAMES.cols) * NAMES.dy) / ATLAS.h, NAMES.w / ATLAS.w, NAMES.h / ATLAS.h], (NAME0 + i) * 4)
  return f
}
