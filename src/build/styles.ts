// Facade styles that occur between HITEC City, Madhapur, Raidurg and Jubilee Hills. Plain data, no three.js.
// This file is the source; `node pipeline/buildings_styles.mjs` writes the JSON twin (styles.json) that the Python bake reads.
//
// How a building uses it: `style` in public/world/buildings/t_i_j.json is a StyleId, `col` is an index into `palettes`,
// `lv` counts storeys above ground (the ground floor included), `h` is ground to parapet top or roof ridge in metres.
// Colours are sRGB hex of the material itself (no light, no dirt). Numbers are typical values, not measurements.  // guess:
// all bay widths, window shares and probabilities were set from general knowledge of the area, not surveyed.

export type StyleId =
  | 'it_glass_blue' | 'it_glass_dark' | 'it_acp_ribbon' | 'it_beige' | 'office_small'
  | 'apt_balcony' | 'apt_tower' | 'mixed_shop' | 'house' | 'villa' | 'brick_bare' | 'tin_shed' | 'canopy'
  | 'hotel' | 'hospital' | 'mall' | 'temple' | 'mosque' | 'institute' | 'site_net'

/** How the wall between two floors is divided. */
export type Pattern =
  | 'curtain'     // glass from slab to slab, thin mullions
  | 'fins'        // dark glass behind vertical fins
  | 'ribbon'      // continuous window band under a solid spandrel
  | 'punched'     // separate windows in a wall
  | 'balcony'     // windows alternating with projecting balconies
  | 'bare'        // unplastered wall, few openings, visible slab edges
  | 'sheet'       // corrugated sheet, no floors
  | 'open'        // posts and a roof, no walls
  | 'big'         // large blank panels with a few glazed bays (malls, halls)
  | 'arches'      // pointed arches
  | 'net'         // slabs and columns behind scaffolding and green net

export type GroundFloor = 'lobby' | 'shops' | 'stilt' | 'wall' | 'gate' | 'open'
export type Roof = 'plant' | 'terrace' | 'sheet' | 'tile' | 'shikhara' | 'dome' | 'bare' | 'slab'

export interface Palette { wall: string; trim: string; glass: string; accent: string }

export interface Style {
  id: StyleId
  name: string
  note: string
  pattern: Pattern
  ground: GroundFloor
  roof: Roof
  /** Metres: ground storey, typical storey, bay width along the facade. */
  groundH: number
  floorH: number
  bay: number
  /** Share of a typical bay that is glass, 0..1. */
  glass: number
  /** Punched windows: width, height, sill in metres. Ignored by curtain, fins, sheet, open. */
  win: [w: number, h: number, sill: number]
  /** Balcony depth in metres and share of bays that have one. */
  balcony: [depth: number, share: number]
  /** Vertical fins: spacing and depth in metres; 0 = none. */
  fins: [every: number, depth: number]
  /** Height of the parapet in metres; it is part of `h`. */
  parapet: number
  /** Chance per building of: black or white plastic water tanks, stair head room, solar heater, dish or mast. */
  top: { tank: number; stair: number; solar: number; mast: number }
  /** Chance per bay and floor of a split AC unit, a clothes line, a window grille. */
  clutter: { ac: number; wash: number; grille: number }
  /** Chance per building of outside pipes and utility ducts on the back and sides. */
  duct: number
  /** PBR hints for the wall and the glass. */
  rough: number
  metal: number
  glassRough: number
  /** 0 = clean, 1 = heavy monsoon streaks and dust. */
  dirt: number
  /** Share of windows lit at 20:00 and the colour temperature in kelvin. */
  lit: number
  litK: number
  palettes: Palette[]
}

const p = (wall: string, trim: string, glass: string, accent: string): Palette => ({ wall, trim, glass, accent })

export const STYLES: Record<StyleId, Style> = {
  it_glass_blue: {
    id: 'it_glass_blue', name: 'Blue-green glass IT block',
    note: 'Unitised curtain wall, reflective blue or green glass, thin silver mullions, spandrel band at each slab. 2005 to today.',
    pattern: 'curtain', ground: 'lobby', roof: 'plant', groundH: 5.4, floorH: 4.0, bay: 1.5, glass: 0.92,
    win: [1.42, 2.9, 0.1], balcony: [0, 0], fins: [0, 0], parapet: 1.8,
    top: { tank: 0, stair: 1, solar: 0.1, mast: 0.4 }, clutter: { ac: 0, wash: 0, grille: 0 }, duct: 0,
    rough: 0.45, metal: 0.4, glassRough: 0.06, dirt: 0.2, lit: 0.55, litK: 4300,
    palettes: [
      p('#a9b4b8', '#c9d0d2', '#4f7f8c', '#2e5566'), p('#9fb0b5', '#d3d8d9', '#4a8a86', '#275a57'),
      p('#b8bec2', '#dfe2e3', '#5a86a6', '#2f4f73'), p('#8f9ea6', '#b9c4c8', '#3f6c80', '#c98a2b'),
      p('#c4c8c6', '#e4e6e3', '#6a9c98', '#7c8a86'),
    ],
  },
  it_glass_dark: {
    id: 'it_glass_dark', name: 'Dark glass tower with fins',
    note: 'High-performance grey or bronze glass, vertical aluminium fins, tall lobby. The Knowledge City and Raidurg generation, 2017 on.',
    pattern: 'fins', ground: 'lobby', roof: 'plant', groundH: 7.5, floorH: 4.2, bay: 3.0, glass: 0.9,
    win: [2.8, 3.1, 0.1], balcony: [0, 0], fins: [1.5, 0.35], parapet: 2.4,
    top: { tank: 0, stair: 1, solar: 0, mast: 0.5 }, clutter: { ac: 0, wash: 0, grille: 0 }, duct: 0,
    rough: 0.35, metal: 0.6, glassRough: 0.05, dirt: 0.1, lit: 0.6, litK: 4000,
    palettes: [
      p('#8a8f93', '#d6d8d8', '#2f3b44', '#b9bdbe'), p('#6f7478', '#a8adb0', '#27323b', '#4e6a7a'),
      p('#9a948a', '#cfc8bb', '#3a3a38', '#a8834f'), p('#7d868c', '#eceeee', '#34454f', '#dfe3e4'),
    ],
  },
  it_acp_ribbon: {
    id: 'it_acp_ribbon', name: 'ACP panel and ribbon window',
    note: 'Aluminium composite panel spandrels in white, silver or grey with a continuous window band; glass corner or entrance bay.',
    pattern: 'ribbon', ground: 'lobby', roof: 'plant', groundH: 4.8, floorH: 3.8, bay: 3.0, glass: 0.5,
    win: [3.0, 1.9, 0.9], balcony: [0, 0], fins: [0, 0], parapet: 1.4,
    top: { tank: 0.2, stair: 1, solar: 0.1, mast: 0.4 }, clutter: { ac: 0, wash: 0, grille: 0 }, duct: 0.1,
    rough: 0.4, metal: 0.3, glassRough: 0.08, dirt: 0.35, lit: 0.5, litK: 4500,
    palettes: [
      p('#d9dcdc', '#b4babd', '#3f5e6b', '#1f4f82'), p('#c3c8ca', '#8c9498', '#45606a', '#b0392e'),
      p('#e4e2dc', '#a9a59b', '#4b6a72', '#5b6b3e'), p('#9aa1a5', '#d5d9da', '#36505c', '#d08a2a'),
      p('#b9a98f', '#e3dccd', '#40565c', '#7a5b3a'),
    ],
  },
  it_beige: {
    id: 'it_beige', name: 'Beige and glass campus block',
    note: 'The early Mindspace and Cyber Gateway look: cream or sandstone-coloured plaster and granite, blue-green glass bays, 6 to 12 floors, 1999 to 2010.',
    pattern: 'ribbon', ground: 'lobby', roof: 'plant', groundH: 4.8, floorH: 3.9, bay: 4.2, glass: 0.45,
    win: [3.6, 1.9, 0.9], balcony: [0, 0], fins: [0, 0], parapet: 1.5,
    top: { tank: 0.2, stair: 1, solar: 0.1, mast: 0.4 }, clutter: { ac: 0, wash: 0, grille: 0 }, duct: 0.05,
    rough: 0.75, metal: 0, glassRough: 0.1, dirt: 0.4, lit: 0.5, litK: 4300,
    palettes: [
      p('#d8c9ab', '#b89f78', '#4c7a80', '#8d5f3e'), p('#e2d8c3', '#c2ae8c', '#507c8a', '#6d7f86'),
      p('#cdb893', '#efe6d3', '#47707c', '#94503a'), p('#dcd4c6', '#a88f72', '#5b858a', '#4d6a6e'),
    ],
  },
  office_small: {
    id: 'office_small', name: 'Small commercial building',
    note: 'Four to seven floors on a 300 to 800 sq m plot: tinted glass front in an ACP frame, plain plastered sides, name board over the door, cellar ramp.',
    pattern: 'ribbon', ground: 'shops', roof: 'terrace', groundH: 3.8, floorH: 3.4, bay: 3.2, glass: 0.55,
    win: [2.8, 1.7, 0.8], balcony: [0, 0], fins: [0, 0], parapet: 1.1,
    top: { tank: 0.7, stair: 0.95, solar: 0.1, mast: 0.35 }, clutter: { ac: 0.18, wash: 0, grille: 0.05 }, duct: 0.4,
    rough: 0.6, metal: 0.1, glassRough: 0.12, dirt: 0.5, lit: 0.4, litK: 5000,
    palettes: [
      p('#dcd9d1', '#8b2f2a', '#3c5a66', '#c94f2d'), p('#c9ccce', '#3a4a56', '#40616e', '#2b6ca3'),
      p('#e6dfcf', '#6f6a60', '#4a6468', '#d79a2b'), p('#b7bdbf', '#e8eaea', '#33505e', '#4d8a57'),
      p('#e9e6e0', '#494f54', '#476a78', '#7b4a8c'), p('#c8b79c', '#5a4634', '#3f5557', '#b5552c'),
    ],
  },
  apt_balcony: {
    id: 'apt_balcony', name: 'Five-floor apartment block',
    note: 'Stilt parking and four or five floors, two-tone painted plaster, steel or brick balcony rails, utility duct with pipes, tanks on the roof.',
    pattern: 'balcony', ground: 'stilt', roof: 'terrace', groundH: 2.9, floorH: 3.0, bay: 3.4, glass: 0.22,
    win: [1.5, 1.25, 0.9], balcony: [1.2, 0.4], fins: [0, 0], parapet: 1.05,
    top: { tank: 0.95, stair: 1, solar: 0.3, mast: 0.6 }, clutter: { ac: 0.28, wash: 0.22, grille: 0.6 }, duct: 0.9,
    rough: 0.85, metal: 0, glassRough: 0.18, dirt: 0.6, lit: 0.55, litK: 3600,
    palettes: [
      p('#e8dcc0', '#b56a3c', '#4d5a5e', '#7d3f27'), p('#eadfd0', '#8c4a3a', '#4a565a', '#d9b48a'),
      p('#dfe3df', '#5f7f8a', '#465458', '#3c5b66'), p('#f0e6b8', '#c08a2e', '#50595a', '#8b5a2b'),
      p('#e3c7b0', '#a4543e', '#4c5557', '#f0e8dc'), p('#d5dcc6', '#6e8456', '#475356', '#efeee2'),
      p('#ece9e2', '#9a9a96', '#434f54', '#6b6f72'), p('#dfc9d0', '#8d5a72', '#4a5458', '#f2ebec'),
    ],
  },
  apt_tower: {
    id: 'apt_tower', name: 'High-rise gated apartments',
    note: 'Ten to forty floors, white and beige or grey bands, stacked balconies with glass or steel rails, crown frame at the top, podium parking.',
    pattern: 'balcony', ground: 'lobby', roof: 'plant', groundH: 4.5, floorH: 3.15, bay: 3.8, glass: 0.35,
    win: [2.0, 1.6, 0.6], balcony: [1.7, 0.45], fins: [0, 0], parapet: 1.5,
    top: { tank: 0.2, stair: 1, solar: 0.2, mast: 0.5 }, clutter: { ac: 0.12, wash: 0.1, grille: 0.05 }, duct: 0.6,
    rough: 0.8, metal: 0, glassRough: 0.12, dirt: 0.35, lit: 0.55, litK: 3500,
    palettes: [
      p('#ebe6da', '#b9a68a', '#4a5f68', '#8a6d4f'), p('#e9e9e6', '#8f979b', '#48606c', '#5b666c'),
      p('#ded2be', '#a07a56', '#4c5d62', '#f1ece2'), p('#f0ece4', '#c0785a', '#50666e', '#7f8a8e'),
    ],
  },
  mixed_shop: {
    id: 'mixed_shop', name: 'Shops below, rooms above',
    note: 'The Madhapur main-road building: roller shutters and flex boards on the ground floor, three to five floors of rooms, a hostel or an office above.',
    pattern: 'punched', ground: 'shops', roof: 'terrace', groundH: 3.6, floorH: 3.05, bay: 3.2, glass: 0.28,
    win: [1.6, 1.3, 0.9], balcony: [1.0, 0.25], fins: [0, 0], parapet: 1.0,
    top: { tank: 0.95, stair: 0.95, solar: 0.15, mast: 0.5 }, clutter: { ac: 0.35, wash: 0.18, grille: 0.5 }, duct: 0.8,
    rough: 0.85, metal: 0, glassRough: 0.18, dirt: 0.7, lit: 0.5, litK: 4500,
    palettes: [
      p('#e4d6b4', '#a24a32', '#48565a', '#c43c2c'), p('#d3dcd8', '#4e7c86', '#45545a', '#1f6fa8'),
      p('#efd9a2', '#b5762c', '#4b5658', '#d8792a'), p('#e7e3da', '#6d6a64', '#434f54', '#2f8a4e'),
      p('#dcb79c', '#8a4030', '#4a5356', '#e0b030'), p('#c6d3b4', '#5d7546', '#465254', '#b8302c'),
      p('#e8cdd0', '#a0586a', '#4a5558', '#6a3f86'), p('#bcd0da', '#3f6a86', '#42525a', '#e06a2a'),
    ],
  },
  house: {
    id: 'house', name: 'Independent house',
    note: 'One to three floors with a brick parapet, stairs outside, black water tank, painted walls, iron gate and compound wall.',
    pattern: 'punched', ground: 'wall', roof: 'terrace', groundH: 3.1, floorH: 3.05, bay: 3.3, glass: 0.18,
    win: [1.3, 1.2, 0.95], balcony: [1.1, 0.25], fins: [0, 0], parapet: 0.95,
    top: { tank: 0.95, stair: 0.6, solar: 0.2, mast: 0.45 }, clutter: { ac: 0.14, wash: 0.25, grille: 0.85 }, duct: 0.5,
    rough: 0.88, metal: 0, glassRough: 0.2, dirt: 0.65, lit: 0.5, litK: 3800,
    palettes: [
      p('#efe3c6', '#a5613b', '#465155', '#7a3b22'), p('#cfe0dc', '#4f8580', '#445054', '#e9efe9'),
      p('#f2d79a', '#bf7a2a', '#485254', '#8a4a22'), p('#e9c3b0', '#a84e3c', '#475154', '#f3e7dd'),
      p('#dfe6c4', '#7d9150', '#465153', '#5f6f3a'), p('#f0eee8', '#8b8d8c', '#424d52', '#a33a2c'),
      p('#c9d2e4', '#5a6f9c', '#434e55', '#eef0f4'), p('#e6d0dc', '#99608a', '#465054', '#f4ecf0'),
    ],
  },
  villa: {
    id: 'villa', name: 'Jubilee Hills villa',
    note: 'Two or three floors on a large plot, white or stone-clad, deep overhangs, some pitched tile roofs, big windows, trees and a high wall.',
    pattern: 'punched', ground: 'gate', roof: 'tile', groundH: 3.5, floorH: 3.4, bay: 4.0, glass: 0.34,
    win: [2.2, 1.8, 0.6], balcony: [1.8, 0.35], fins: [0, 0], parapet: 0.95,
    top: { tank: 0.6, stair: 0.7, solar: 0.5, mast: 0.2 }, clutter: { ac: 0.12, wash: 0.02, grille: 0.3 }, duct: 0.15,
    rough: 0.75, metal: 0, glassRough: 0.1, dirt: 0.25, lit: 0.45, litK: 3000,
    palettes: [
      p('#f1efe9', '#8f8578', '#46565c', '#9c4f33'), p('#e6dcc9', '#7c5b40', '#45535a', '#a85a3a'),
      p('#d9d6cf', '#4f4d4a', '#3e4c53', '#8d6a48'), p('#efe6da', '#b08a5e', '#4a5a5f', '#7f3f2c'),
    ],
  },
  brick_bare: {
    id: 'brick_bare', name: 'Unplastered brick and concrete',
    note: 'Lived in but never finished: red brick or grey block infill between a concrete frame, reinforcing bars left standing on the roof.',
    pattern: 'bare', ground: 'wall', roof: 'bare', groundH: 3.1, floorH: 3.0, bay: 3.4, glass: 0.12,
    win: [1.1, 1.1, 1.0], balcony: [0.9, 0.12], fins: [0, 0], parapet: 0.6,
    top: { tank: 0.8, stair: 0.4, solar: 0.02, mast: 0.4 }, clutter: { ac: 0.03, wash: 0.35, grille: 0.5 }, duct: 0.4,
    rough: 0.95, metal: 0, glassRough: 0.3, dirt: 0.8, lit: 0.35, litK: 4500,
    palettes: [
      p('#a45a3f', '#a39e95', '#3f4648', '#8f8a82'), p('#9b9890', '#8a867e', '#3f4648', '#a45a3f'),
      p('#b46a4a', '#b1aca2', '#3f4648', '#c9c3b7'),
    ],
  },
  tin_shed: {
    id: 'tin_shed', name: 'Tin shed',
    note: 'Corrugated steel or asbestos sheet on a light frame: labour huts, workshops, godowns, canteens.',
    pattern: 'sheet', ground: 'wall', roof: 'sheet', groundH: 3.2, floorH: 3.2, bay: 3.0, glass: 0.03,
    win: [0.9, 0.8, 1.2], balcony: [0, 0], fins: [0, 0], parapet: 0,
    top: { tank: 0.15, stair: 0, solar: 0, mast: 0.1 }, clutter: { ac: 0, wash: 0.1, grille: 0.2 }, duct: 0,
    rough: 0.55, metal: 0.6, glassRough: 0.3, dirt: 0.8, lit: 0.25, litK: 5500,
    palettes: [
      p('#4f7fa6', '#8c9296', '#3f4648', '#a35a3a'), p('#a9aeb0', '#7d8386', '#3f4648', '#9a5a3c'),
      p('#8a4b3a', '#9a9a96', '#3f4648', '#6c4030'), p('#5f8f6c', '#8f9592', '#3f4648', '#a07048'),
    ],
  },
  canopy: {
    id: 'canopy', name: 'Open canopy',
    note: 'A roof on posts: petrol pumps, parking shade, bus bays, walkway covers. No walls.',
    pattern: 'open', ground: 'open', roof: 'slab', groundH: 5.0, floorH: 5.0, bay: 6.0, glass: 0,
    win: [0, 0, 0], balcony: [0, 0], fins: [0, 0], parapet: 0,
    top: { tank: 0, stair: 0, solar: 0.1, mast: 0 }, clutter: { ac: 0, wash: 0, grille: 0 }, duct: 0,
    rough: 0.45, metal: 0.3, glassRough: 0.1, dirt: 0.4, lit: 1, litK: 5500,
    palettes: [p('#e8eaea', '#c23a2e', '#445056', '#1f5fa0'), p('#d6dadb', '#e07a24', '#445056', '#2b7a46'), p('#b9bec0', '#8a9094', '#445056', '#6b7074')],
  },
  hotel: {
    id: 'hotel', name: 'Hotel',
    note: 'Stone or ACP frame, regular guest-room windows, glass base with a porte-cochere, lit crown.',
    pattern: 'punched', ground: 'lobby', roof: 'plant', groundH: 5.4, floorH: 3.4, bay: 3.8, glass: 0.45,
    win: [2.6, 1.9, 0.5], balcony: [0, 0], fins: [0, 0], parapet: 1.5,
    top: { tank: 0.2, stair: 1, solar: 0.4, mast: 0.4 }, clutter: { ac: 0.02, wash: 0, grille: 0 }, duct: 0.1,
    rough: 0.6, metal: 0.1, glassRough: 0.08, dirt: 0.25, lit: 0.5, litK: 3000,
    palettes: [
      p('#d8cbb6', '#8a6b4a', '#46606b', '#b98a4a'), p('#c9c7c3', '#5e6266', '#3f5864', '#a07a4c'),
      p('#e8e4dc', '#9a8a74', '#4a656e', '#6a4a34'),
    ],
  },
  hospital: {
    id: 'hospital', name: 'Hospital',
    note: 'White and pale blue or green ACP with ribbon windows, glass atrium, ambulance porch, big red cross-type sign.',
    pattern: 'ribbon', ground: 'lobby', roof: 'plant', groundH: 4.6, floorH: 3.8, bay: 3.6, glass: 0.48,
    win: [3.0, 1.7, 0.9], balcony: [0, 0], fins: [0, 0], parapet: 1.4,
    top: { tank: 0.4, stair: 1, solar: 0.2, mast: 0.4 }, clutter: { ac: 0.05, wash: 0, grille: 0 }, duct: 0.3,
    rough: 0.45, metal: 0.2, glassRough: 0.08, dirt: 0.3, lit: 0.75, litK: 4800,
    palettes: [p('#e9ecec', '#4a90a8', '#4a6e7c', '#c43530'), p('#dfe6e2', '#4f9a78', '#4a6c70', '#c43530'), p('#e6e2da', '#8a7ab0', '#4c6672', '#c43530')],
  },
  mall: {
    id: 'mall', name: 'Shopping mall or multiplex',
    note: 'Large blank ACP or stone panels, a glazed entrance bay, billboard faces, parking on top or below.',
    pattern: 'big', ground: 'shops', roof: 'plant', groundH: 5.6, floorH: 5.0, bay: 8.0, glass: 0.28,
    win: [6.5, 3.2, 0.4], balcony: [0, 0], fins: [0, 0], parapet: 1.6,
    top: { tank: 0.2, stair: 1, solar: 0.3, mast: 0.3 }, clutter: { ac: 0, wash: 0, grille: 0 }, duct: 0.1,
    rough: 0.5, metal: 0.2, glassRough: 0.07, dirt: 0.25, lit: 0.8, litK: 4000,
    palettes: [p('#d9d3c8', '#8f8a82', '#48626c', '#c2452e'), p('#c4c8ca', '#50585e', '#3f5a66', '#d99a2a'), p('#e3dccf', '#a4672f', '#4a636a', '#7a2f52')],
  },
  temple: {
    id: 'temple', name: 'Temple',
    note: 'Small sanctum under a painted stepped tower (gopuram or vimana), open pillared hall, saffron flag.',
    pattern: 'punched', ground: 'open', roof: 'shikhara', groundH: 4.0, floorH: 3.4, bay: 3.0, glass: 0.05,
    win: [1.0, 1.4, 0.8], balcony: [0, 0], fins: [0, 0], parapet: 0.8,
    top: { tank: 0.2, stair: 0, solar: 0, mast: 1 }, clutter: { ac: 0, wash: 0, grille: 0.4 }, duct: 0,
    rough: 0.85, metal: 0, glassRough: 0.3, dirt: 0.4, lit: 0.7, litK: 3000,
    palettes: [p('#f1dfae', '#c4552c', '#4a4a44', '#3f8a8c'), p('#f4efe2', '#d88a24', '#4a4a44', '#b33a52'), p('#e9b98c', '#a8402c', '#4a4a44', '#4d7f4a')],
  },
  mosque: {
    id: 'mosque', name: 'Mosque or dargah',
    note: 'White and green, pointed arches, one or more domes and slim minarets with speakers.',
    pattern: 'arches', ground: 'open', roof: 'dome', groundH: 4.2, floorH: 3.6, bay: 3.2, glass: 0.12,
    win: [1.3, 2.1, 0.5], balcony: [0, 0], fins: [0, 0], parapet: 1.0,
    top: { tank: 0.4, stair: 0.2, solar: 0, mast: 1 }, clutter: { ac: 0.02, wash: 0, grille: 0.4 }, duct: 0,
    rough: 0.8, metal: 0, glassRough: 0.3, dirt: 0.4, lit: 0.6, litK: 4500,
    palettes: [p('#eff0ea', '#3f8a5a', '#45504c', '#cfae4e'), p('#e6ead9', '#2f7a6a', '#45504c', '#f4f4ee')],
  },
  institute: {
    id: 'institute', name: 'School, college or government block',
    note: 'Long two to five-floor blocks with open corridors, sunshades over every window, cream, pink or brick-red paint.',
    pattern: 'punched', ground: 'wall', roof: 'terrace', groundH: 3.8, floorH: 3.6, bay: 3.6, glass: 0.3,
    win: [2.0, 1.5, 0.9], balcony: [1.8, 0.35], fins: [0, 0], parapet: 1.0,
    top: { tank: 0.8, stair: 0.8, solar: 0.2, mast: 0.5 }, clutter: { ac: 0.12, wash: 0, grille: 0.7 }, duct: 0.4,
    rough: 0.88, metal: 0, glassRough: 0.18, dirt: 0.55, lit: 0.12, litK: 5000,
    palettes: [
      p('#ead9b8', '#9c4a34', '#475458', '#f1ece0'), p('#e6c4b0', '#8f3f30', '#475458', '#f0e6d8'),
      p('#e9e6dc', '#4f7690', '#455358', '#c9a24a'), p('#d9dcd2', '#6a7f5a', '#455254', '#eeeadf'),
    ],
  },
  site_net: {
    id: 'site_net', name: 'Under construction',
    note: 'Bare slabs and columns, steel scaffolding, green safety net on some floors, tower crane or hoist, sheet fence around the plot.',
    pattern: 'net', ground: 'open', roof: 'bare', groundH: 4.5, floorH: 3.8, bay: 6.0, glass: 0,
    win: [0, 0, 0], balcony: [0, 0], fins: [0, 0], parapet: 0,
    top: { tank: 0.1, stair: 0.6, solar: 0, mast: 0.1 }, clutter: { ac: 0, wash: 0.02, grille: 0 }, duct: 0,
    rough: 0.95, metal: 0, glassRough: 0.4, dirt: 0.6, lit: 0.06, litK: 5500,
    palettes: [p('#a7a39b', '#7a7670', '#3f4648', '#3f8a55'), p('#b2ada3', '#86817a', '#3f4648', '#2f7a68'), p('#9f9b94', '#a45a3f', '#3f4648', '#4a9460')],
  },
}

export const STYLE_IDS = Object.keys(STYLES) as StyleId[]
export const styleOf = (id: string): Style => STYLES[id as StyleId] ?? STYLES.house

export type Use = 'it' | 'office' | 'apartments' | 'house' | 'shop' | 'mall' | 'hotel' | 'hospital' | 'school' | 'worship' | 'industrial' | 'shed' | 'site'

/** Landmark modules named by `lm`. */
export type LandmarkId =
  | 'mdav'
  | 'cable-bridge' | 'durgam-lake' | 'inorbit' | 'westin' | 'mindspace' | 'mindspace-south' | 'mindspace-junction' | 'skyview' | 'ikea' | 't-hub' | 'knowledge-city' | 'knowledge-city-west'
  | 'knowledge-park' | 'commerzone' | 'deloitte' | 'sarath-city' | 'cyber-towers' | 'cyber-gateway' | 'trident' | 'shilpakala' | 'medicover' | 'metro'

export type Trade =
  | 'tiffin' | 'biryani' | 'restaurant' | 'cafe' | 'bakery' | 'sweets' | 'juice' | 'icecream' | 'tea' | 'kirana' | 'supermarket'
  | 'fruit' | 'meat' | 'dairy' | 'pharmacy' | 'clinic' | 'dental' | 'lab' | 'optician' | 'salon' | 'spa' | 'gym' | 'mobile' | 'electronics'
  | 'computer' | 'clothes' | 'saree' | 'tailor' | 'shoes' | 'jewellery' | 'gifts' | 'toys' | 'sports' | 'books' | 'print' | 'photo'
  | 'hardware' | 'paint' | 'tiles' | 'furniture' | 'interior' | 'lights' | 'laundry' | 'travel' | 'courier' | 'estate' | 'bank' | 'atm'
  | 'tutor' | 'preschool' | 'hostel' | 'garage' | 'tyres' | 'bikes' | 'cars' | 'pets' | 'florist' | 'wine' | 'bar' | 'office' | 'closed'

/** One shopfront. `side` = index i of the footprint edge p[i] -> p[i+1]; `from` and `to` are fractions 0..1 along it. */
export interface ShopSpan {
  side: number; from: number; to: number; trade: Trade
  name?: string              // a real business, exactly as OpenStreetMap has it: one front, one board
  te?: string                // its Telugu name, only where it is mapped
}

/** A small board beside the entrance for a business upstairs. Entries with the same `side` and `at` are lines of one tenant board. */
export interface Board { side: number; at: number; trade: Trade; name: string; te?: string }

/** One entry of public/world/buildings/t_i_j.json. */
export interface BuildingRec {
  id: string                 // w<OSM way>, r<OSM relation>, v<first 10 hex of the Overture id>, g<x>_<z> outline from the height raster; .b = second part of a split block
  p: [number, number][]      // counter-clockwise seen from above, not closed; metres, 0.1 m
  holes?: [number, number][][] // clockwise seen from above
  y: number                  // lowest ground along the outline
  dy?: number                // how much higher the ground gets along the outline, if over 0.5 m: draw a plinth
  h: number
  lv: number
  use: Use
  style: StyleId
  seed: number               // 0..65535, stable for a given id
  col: number                // index into STYLES[style].palettes
  name?: string              // real places only
  lm?: LandmarkId
  shop?: ShopSpan[]
  boards?: Board[]
  src: 'tag' | 'overture' | 'dossier' | 'laser' | 'raster' | 'guess' // where h comes from; laser = ICESat-2, raster = Open Buildings 2.5D of mid 2023, corrected on laser roofs
}
