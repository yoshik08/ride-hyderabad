# One city

HITEC City, Gachibowli (28 December 2026) Kondapur with Kothaguda, Hafeezpet, and Erragadda with Moti Nagar and Borabanda (all three 29 December 2026) are one map: one road network, one ground, one save. You ride from one into the other without a loading screen. Miyapur is still a world of its own, although it now begins exactly where Hafeezpet ends.

**This is for this fork only.** Gachibowli used Google Street View as a source, which the original project does not allow. Kondapur, Hafeezpet and Erragadda were made from open data alone, see [KONDAPUR.md](KONDAPUR.md), [HAFEEZPET.md](HAFEEZPET.md) and [ERRAGADDA.md](ERRAGADDA.md).

## What is joined

| | |
| --- | --- |
| The western seam | the line x = -2230, from z = -1708 to 712. West of it everything comes from Gachibowli's data, east of it from HITEC City's |
| Roads | 59 road ends joined, 53 streets for vehicles, among them DLF Road, Old Bombay Road, the Outer Ring Road and the flyovers of Gachibowli, Shilpa Layout and PJR |
| Heights | the two maps differed by -1.0 to +1.6 m. Gachibowli's ground is bent to HITEC City's at the seam; the bend dies away over 160 m |
| Flyovers | both maps ended them at the seam, one still climbing, one already going down. Now one even curve. On HITEC City's side up to 100 m of deck are lower than before (3.5 m at most on the Gachibowli flyover, 1.9 m on the PJR) |
| The strip between | 65 m wide. Roads and ground were in both maps; 189 houses, 138 pieces of street and their crossings come from Overture Maps |
| The northern seam | the line z = -2435, from x = -2230 to 2230. North of it everything comes from Kondapur's data. 53 road ends joined, none moved by more than 1.5 m, among them the Gachibowli-Miyapur Road, Hitex Road and the road to Kukatpally. Ground, bridges and a lake that lies across the seam are bent to HITEC City's over 160 m |
| The seam at Hafeezpet | the line z = -4330, from x = -2230 to 1462, between Kondapur and Hafeezpet. All 48 road ends joined without being moved, among them the Gachibowli-Miyapur Road, the link road to Hafeezpet and the main road to Kukatpally. Hafeezpet reaches 768 m further west than Kondapur |
| The eastern seam | the line x = 2230, from z = -2656 to 332: Erragadda against HITEC City and, north of z = -2435, against Kondapur. All 31 road ends joined, moved by 2.2 m at most, among them Allapur Road and the road to Borabanda |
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
node tools/areas/join.mjs                 # about 40 s: data/areas/* -> public/, and all seams
```

It always starts from `data/areas`, so it can be run as often as you like. After a new bake of Gachibowli (`pipeline/area_bake.py gachibowli` writes to `data/areas/gachibowli`) run it again. The houses of the strip come from `tools/areas/seam_houses.py`, its streets are in `data/areas/gachibowli/seam-roads.json`.

## Adding an area

1. Write `src/districts/<name>.json` (middle, limits, `shift` in HITEC City's metres, the box to fetch, the seam) and `data/areas/<name>/area.json` (names for boards and signs, exceptions). Kondapur's two are the pattern. Its limits must touch an area that is there.
2. `node tools/fetch-osm.mjs --<name>` fetches the OpenStreetMap data, then `pipeline/area_bake.py <name>` bakes it into `data/areas/<name>`. Single stages can be named; `buildings` needs `tables`, `streets` needs `mesh` and `buildings`.
3. Join it. `tools/areas/join.mjs` does a seam with the new area in the west, `joinNorth(name, south)` in `join-north.mjs` one with the new area in the north of any other; both weld the ground with `seamAt()` in `formats.mjs`. The middle of the new area must lie whole tiles (256 m) from HITEC City's. It may reach further west than the southern one. `joinEast(name)` in `join-east.mjs` joins one in the east to both of its neighbours.
4. Add it to `AREAS` and `together()` in `src/districts/active.ts`, its places to `src/game/places.ts`, its errands to `src/game/jobs.ts`.
5. Copy `tests/seam-hafeezpet.test.ts` and add the area to `tests/north-game.test.ts`. A ride counts only if nobody falls, no step in a lane is higher than 5 cm and nothing solid stands in one.

## Checks

| | |
| --- | --- |
| `node --test tests/seam.test.ts` | ground, roads, routes, houses, trees, flyovers, traffic, people, and a rider on each of the three vehicles over all 53 streets, both ways, fast and slowly: 522 rides |
| `node --test tests/seam-kondapur.test.ts` | the same for the northern seam, 52 streets |
| `node --test tests/seam-hafeezpet.test.ts` | the same between Kondapur and Hafeezpet, 47 streets |
| `node --test tests/seam-erragadda.test.ts` | the eastern seam, 31 streets, and the point where three areas meet |
| `node --test tests/starts.test.ts` | every ride begins on a road, on the left, with nothing in the way |
| `node --test tests/north-game.test.ts` | every place and errand of Kondapur, Hafeezpet and Erragadda can be reached and left again, and there is room to stop |
| `node tools/serve-dist.mjs dist -- node tests/seam-smooth.mjs` | how smooth the ride over a seam is, in a real Chrome window with a real graphics chip (`npm run build` first). It gives no numbers when the window sleeps |
| `node tests/seam-cross.mjs --cost` | what a crossing fetches, parses and sends to the graphics chip (dev server must run) |
| `node tests/seam-cross.mjs --memory` (`--north`) | 21 times there and back: nothing may stay behind |
| `node --test tests/save-gather.test.ts` | three saves become one |

On the owner's PC (RTX 3050 Laptop, WebGPU, 29 December 2026) the seams are as smooth as the inside of an area: 99 to 113 pictures a second within 60 m of a seam, the longest picture 17 to 33 ms. The whole city gives 90 pictures a second inside HITEC City, HITEC City alone 91, the version before the join 87. It takes 2,347 MB of graphics memory instead of 2,041. All numbers: [perf-log](research/perf-log.md).

What a crossing of the western seam costs, counted on 28 December 2026 without a graphics chip:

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

- **Areas do not come and go during the ride.** All areas of a page stay loaded. With five that costs no smoothness; it will not carry a whole city. Buildings, plants and landmarks would have to accept pieces that leave again. This comes next, together with Miyapur. The map for reflections (`src/core/citymap.ts`) is only used with `?glass=map`, a trial; the normal game does not load it.
- **Miyapur is not joined.** It touches Hafeezpet at z = -5300, but its middle does not lie whole tiles from HITEC City's (-2230.5, -6308), so its tiles have to be cut anew as `join.mjs` does for Gachibowli.
- By Sarath City mall (about x -1806, z -2300) one picture takes 50 to 106 ms, only the first time one rides past. The old version stops there too, for 39 ms. The main thread is idle then; the cause is not known.
- The turning point under the Gachibowli flyover and the one at the south end of ISB Road are still there: the first is real, the second is where the map ends. The one on DLF Road is gone; its gap in the median is still drawn.
- At the seam to Hafeezpet the carriageways of the Gachibowli-Miyapur Road go from 7.4 to 4.8 m, because the two bakes judged the narrow space between them differently.
- At the seams a kerb may jog by up to 0.3 m, and small lanes by up to 1 m, because the two maps gave them different widths.
- The sheet with street names (`src/props/atlas-layout.ts`) has room for 144 names; 120 are used. A test watches it.
