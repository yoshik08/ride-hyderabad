Join the three districts of this game into one continuous city, then add new areas to it. Work on a new branch made from `hyderabad`.

## The goal

A player starts in HITEC City, rides west along Old Bombay Road or over the Gachibowli flyover, and is in Gachibowli without noticing anything: no loading screen, no stop, no jump in height, no wall, no road that ends, no traffic that vanishes at a line. The same later between any two areas. There is no "edge" the player can see except the outer edge of everything we have.

This is a browser game (three.js WebGPU, TypeScript, Vite; data baked with Python). Read `README.md`, `docs/CONTRACTS.md`, `docs/GACHIBOWLI.md`, `docs/MIYAPUR.md` and `docs/ACCURACY.md` first.

## What must stay as it is

- **Smoothness comes first.** Measured on the owner's PC (RTX 3050, 180 Hz): about 100 fps, longest frame during the ride 24 to 30 ms. Crossing a border may not add a stutter: no parsing of whole-map files, no large uploads and no shader compilation on the main thread while riding. Do not lower the picture quality to get there.
- **The controls are approved. Do not change them:** like GTA, raw locked mouse without a cursor, no browser menu on right click, the camera and bike handling as they are.
- **HITEC City's published world stays as it is.** Its raw data and intermediate bake are not available, so it cannot be baked again. Only change what is needed at its edges, by patching the published files.
- **Everything stays on this fork** (`yoshik08/ride-hyderabad`). Gachibowli used Google Street View as a source and the original project does not allow that. No pull request to, or push to, `Saimanish123/ride-hyderabad`.
- Old saves must not be lost. Each district has its own save key today (`keyEnd` in `src/districts/active.ts`).

## Where things are now

`?district=` picks one of three separate worlds. `src/districts/active.ts` decides once per page load, and about 30 files branch on `MIYAPUR`, `GACHIBOWLI`, `SECTION` or `DISTRICT`. All use the same scale (106212 m per degree of longitude, 110668 of latitude, heights relative to 560 m) but each has its own origin and its own 256 m tile grid. In HITEC City's coordinates (x east, z south, metres):

| district | origin (lat, lon) | shift | x | z | data |
| --- | --- | --- | --- | --- | --- |
| HITEC City | 17.438, 78.383 | 0, 0 | -2230 to 2230 | -2435 to 2435 | `public/world` |
| Gachibowli | 17.4425, 78.35 | -3505.0, -498.0 | -4715 to -2295 | -1708 to 712 | `public/gachibowli` |
| Miyapur | 17.495, 78.362 | -2230.5, -6308.1 | -3958 to -502 | -7316 to -5300 | `public/miyapur` |

- **Gachibowli and HITEC City are only 65 m apart** (x -2295 to -2230). The same roads leave one and enter the other: DLF Road, Old Bombay Road (both directions), the Gachibowli flyover and the Outer Ring Road. Heights agree to about 1 or 2 m, not exactly.
- **Miyapur lies 2.9 km north of HITEC City**; Kondapur, Kothaguda and Hafeezpet are missing in between.
- The shifts are not multiples of 256 m, so the tiles of the districts do not line up.
- Loaded whole at the start today: `roads.json`, `height.bin`, `decks.json`, `water.json`, `bumps.json`, `buildings/all.json`, `towers.json`, `scatter/plants_all.bin`, `scatter/props.bin`, `crowd.json`, `map.json`, `footprints.bin`, the sound grid and `far/`. Only ground, paint and surf come tile by tile. This cannot grow to a whole city.
- `BOUNDS` in `src/core/geo.ts` is used by bike/edge, stream, main, game, people/net, ground/far, citymap and fullmap. `NODE.WORLD_EDGE` marks road ends at the edge of the map (roads, game, traffic).
- `pipeline/gachibowli/plain.py` has `TURNS`: invented U-turns at the ends of Old Bombay Road, DLF Road and ISB Road. Remove each one once its road really goes on.
- Handmade content (landmarks, places, jobs, trials, finds) is written in each district's own metres: `src/landmarks` for HITEC City, `src/districts/<name>` for the others.

## How I suggest doing it

Change this plan if you find something better, and say why.

1. **One coordinate system and one tile grid:** HITEC City's. Bake Gachibowli and Miyapur again on that grid. Shift handmade local coordinates in one place, not by editing hundreds of numbers.
2. **Areas as a list, loaded by distance.** Cut every whole-map file into pieces that are fetched, parsed in a worker and dropped again. The road graph, traffic, people, navigation, map, sound and solids must accept pieces that come and go while others stay. An area that fails to load must not end the ride.
3. **Close the 65 m strip** between Gachibowli and HITEC City with real data, blend the heights over it, and join the roads node to node so that navigation, traffic and pedestrians cross. No doubled buildings, trees or lamps in the strip.
4. **One game on top:** a single save (merge the three old ones), one map, jobs and places from every area, and the switch in the menu becomes "travel to". Old `?district=` links should open the one city at that place. Miyapur's own features (postcards, cricket, the school lesson) must go on working when you get there.
5. **Then fill the gap to Miyapur** (Kondapur, Kothaguda, Hafeezpet), so that all three connect by road.
6. **Then new areas**, always touching what exists: the Financial District and Nanakramguda, Madhapur to Jubilee Hills and Banjara Hills, then Hussain Sagar and Tank Bund, Golconda, and Charminar and the old city. Ordinary streets come from the automatic bake; model by hand only the few places everybody knows. Finish and check one area before you begin the next. Three good ones are worth more than eight broken ones.

Steps 1 to 4 for HITEC City and Gachibowli are the real task. If time runs out, stop after a finished step, not in the middle of one.

## Data and tools

- Only baked data is in git. The raw data must be fetched again; `docs/MIYAPUR.md` lists the commands, `HYD_DISTRICT=<name>` selects the area, and `src/districts/<name>.json` holds its limits. Gachibowli bakes in about 1.5 minutes with `pipeline/gachibowli_bake.py`.
- Hosts needed: the Overpass mirrors in `tools/fetch-osm.mjs`, `overturemaps-us-west-2`, `copernicus-dem-30m` and `sentinel-cogs` on S3, `storage.googleapis.com`. **Test them first.** If they are blocked, tell me which ones and go on with the engine work, using the baked files.
- `pipeline/gachibowli/` is the best model for a new area. `plain.py` switches off what the shared stages know only about HITEC City. Make this general instead of copying the folder each time.
- For new areas use open data only. Never invent facts about real places: mark guesses with `guess:` as the project does, and say where a fact comes from.
- Keep an eye on size. HITEC City is 428 MB in `public/world`; the packed districts are about 11 MB each. No file over 50 MB in git.

## Checking it

You probably have no graphics chip. In an earlier cloud session WebGPU crashed on the software renderer. Try `?gl=1` for pictures, but do not report frame rates from it. If you cannot look at something, say so plainly.

What you can and must check:

- `npm run types`, and the whole test suite, split into groups that run side by side.
- The road scans on the joined world (`tests/ride-scan.ts`, `ride-edges.ts`, `ride-gaps.ts`, `ride-leaks.ts`; `tests/district.mjs` shows how they select a district).
- **New tests for the borders:** a virtual rider crosses every joining road in both directions, at full speed and slowly, on all three vehicles. No step above 5 cm, nothing solid in a lane, no fall. A car, a pedestrian and a navigation route cross too. Riding back and forth 20 times does not make memory grow.
- A count of what is fetched, parsed and uploaded per second while crossing, compared with riding inside one area.
- `tests/first-minute.mjs`: play like somebody who has never seen the game. The owner has already had to reject one version that no one had really played.

## Handing over

Commit in small steps with clear messages, and push your branch after every finished step. Keep `docs/ONE-CITY.md` up to date: what is joined, how to add an area in a few commands, what is a guess, what is open. At the end tell me in simple words, without jargon: what a player can do now that was not possible before, what you could not check, and what I should try first on my PC, with exact roads to ride. I will measure the smoothness there.
