# One city

HITEC City and Gachibowli are one map since 28 December 2026: one road network, one ground, one save. You ride from one into the other without a loading screen. Miyapur is still a world of its own, because Kondapur, Kothaguda and Hafeezpet lie between and are not made yet.

**This is for this fork only.** Gachibowli used Google Street View as a source, which the original project does not allow.

## What is joined

| | |
| --- | --- |
| The seam | the line x = -2230, from z = -1708 to 712. West of it everything comes from Gachibowli's data, east of it from HITEC City's |
| Roads | 59 road ends joined, 53 streets for vehicles, among them DLF Road, Old Bombay Road, the Outer Ring Road and the flyovers of Gachibowli, Shilpa Layout and PJR |
| Heights | the two maps differed by -1.0 to +1.6 m. Gachibowli's ground is bent to HITEC City's at the seam; the bend dies away over 160 m |
| Flyovers | both maps ended them at the seam, one still climbing, one already going down. Now one even curve. On HITEC City's side up to 100 m of deck are lower than before (3.5 m at most on the Gachibowli flyover, 1.9 m on the PJR) |
| The strip between | 65 m wide. Roads and ground were in both maps; 189 houses, 138 pieces of street and their crossings come from Overture Maps |
| Coordinates | everything lies in HITEC City's metres and on its grid of 256 m tiles |

What changed in HITEC City's published files: the ground, paint and surface of the eleven tiles `t_-9_-7` to `t_-9_3` west of the seam, the ends of five flyover decks with their lamps, two houses, 51 pieces of street furniture and 2,140 plants that now belong to Gachibowli. As they were before: `data/areas/hitec`.

## How it works

- `src/districts/active.ts` is the **list of areas**. Each has a folder with its files, its limits, its tiles, and the place its handmade things are counted from (`shift`).
- `ctx.assets.each(...)` reads the same file from every area; `src/core/land.ts` puts heights, roads and decks together. If a file of a neighbour does not come, the ride begins without it.
- Handmade landmarks, places and jobs go on using the metres of their own area. Landmarks are moved in one place, `src/landmarks/shift.ts`; jobs and courses in `src/districts/gachibowli/routes.ts` and `src/game/places.ts`.
- `rim()`, `within()` and `toBorder()` in `src/core/geo.ts` know the outer border of a city that is no rectangle. `BOUNDS` is only the box round it.
- The save is `hyd3d.city`. On the first start the three old saves are added up; they stay as they were. Names that two areas used for different things were made different (`RENAMED` in `src/game/save.ts`).
- `?district=gachibowli` begins at Gachibowli's start in the one city. `?areas=hitec` loads HITEC City alone, for measuring.

All areas of a page are loaded behind the loading screen; during the ride only tiles come and go, as before. So a crossing costs nothing extra. Gachibowli costs 3 MB more to fetch and about 32 MB more memory (572 instead of 540 MB in the test browser).

## Making it again

```sh
node tools/areas/join.mjs                 # about 15 s: data/areas/gachibowli -> public/gachibowli, and the seam in public/world
```

It always starts from `data/areas`, so it can be run as often as you like. After a new bake of Gachibowli (`pipeline/area_bake.py gachibowli` writes to `data/areas/gachibowli`) run it again. The houses of the strip come from `tools/areas/seam_houses.py`, its streets are in `data/areas/gachibowli/seam-roads.json`.

## Adding an area

1. Bake it as described in [MIYAPUR.md](MIYAPUR.md), with `HYD_DISTRICT=<name>` and `src/districts/<name>.json`. Give it a `shift` there (its middle in HITEC City's metres, whole quarter metres) and let its limits touch an existing area.
2. `tools/areas/join.mjs` knows one seam, a north-south line with the new area in the west. For another side it has to learn it: the places are `X`, `west()`, the bend of the heights and the two rims of the roads. **This is the next piece of work before a third area.**
3. Add it to `AREAS` and `together()` in `src/districts/active.ts`.
4. Copy `tests/seam.test.ts` for the new seam. A ride counts only if nobody falls, no step in a lane is higher than 5 cm and nothing solid stands in one.

## Checks

| | |
| --- | --- |
| `node --test tests/seam.test.ts` | ground, roads, routes, houses, trees, flyovers, traffic, people, and a rider on each of the three vehicles over all 53 streets, both ways, fast and slowly: 522 rides |
| `node tests/seam-cross.mjs --cost` | what a crossing fetches, parses and sends to the graphics chip (dev server must run) |
| `node tests/seam-cross.mjs --memory` | 21 times there and back: nothing may stay behind |
| `node --test tests/save-gather.test.ts` | three saves become one |

Measured on 28 December 2026 without a graphics chip, so these are counts and not frame rates:

| a second of riding at 54 km/h | fetched | parsed on the main thread | sent to the chip | shaders made |
| --- | --- | --- | --- | --- |
| inside HITEC City | 499 KB | 0 | 2.0 MB | 4 in 48 s |
| over the seam, west | 217 KB | 0 | 1.8 MB | 0 |
| over the seam, east | 174 KB | 0 | 1.7 MB | 0 |
| inside Gachibowli | 84 KB | 0 | 1.1 MB | 0 |

Two old faults came to light and are repaired: everything that was ever near stayed in memory (80 MB for 1.2 km there and back, in HITEC City too), and street furniture behind the first gate of a tile stayed solid for ever.

## What is a guess

- Use, style and colour of the 189 houses in the strip are those of the nearest house of similar size. 34 of their heights are guessed, the others come from Google Open Buildings.
- The curve of the flyovers between the two maps. Their real height at the seam is not known.
- Three blocks are cut where a street of the strip runs through them; the largest really has a passage there, but our houses have no gateways.
- The open ground between Gachibowli's limit and the end of its tiles.

## Open

- **Areas do not come and go during the ride.** All areas of a page stay loaded. With areas the size of Gachibowli that is fine for a few more; it will not carry a whole city. Buildings, plants, landmarks and the map for reflections would have to accept pieces that leave again.
- **Miyapur is not joined.** It needs Kondapur, Kothaguda and Hafeezpet, and those need the OpenStreetMap servers (Overpass), which could not be reached.
- The turning point under the Gachibowli flyover and the one at the south end of ISB Road are still there: the first is real, the second is where the map ends. The one on DLF Road is gone; its gap in the median is still drawn.
- At the seam a kerb may jog by up to 0.3 m, and small lanes by up to 1 m, because the two maps gave them different widths.
- The sheet with street names (`src/props/atlas-layout.ts`) has room for 112 names; 110 are used.
- Smoothness on a real graphics chip has not been measured, and WebGPU has not been seen: everything was looked at with `?gl=1`.
