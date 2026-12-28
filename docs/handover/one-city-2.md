You continue work on this game. HITEC City and Gachibowli are already joined into one city, tested and pushed. Go on from there as if there had been no break. Work on the branch `claude/intelligent-goodall-xyqhu1`.

## Read first

1. `docs/ONE-CITY.md`: what is joined, how it works, what is a guess, what is open.
2. `docs/handover/one-city.md`: the owner's full brief. **All its rules still hold.** In short: smoothness first; the controls stay exactly as they are; HITEC City's published world changes only at its edges; nothing goes to the original project `Saimanish123/ride-hyderabad`, only to the fork `yoshik08/ride-hyderabad`; open data only, guesses are marked; no file over 50 MB; push after every finished step.

The owner is not a programmer. Write to them in simple words, and say plainly what you could not check.

## Where things stand (28 December 2026)

| Step of the brief | State |
| --- | --- |
| 1 One coordinate system and tile grid | done for HITEC City and Gachibowli. Miyapur still has its own |
| 2 Areas as a list, loaded by distance | **half**: a list of areas, each with its own files, and a missing neighbour does not end the ride. But all areas of a page are loaded at the start; they do not come and go. Gachibowli costs 3 MB and about 32 MB of memory that way |
| 3 The 65 m strip | done |
| 4 One game on top | done for these two; one save for all three; "Travel to" in the menu. Miyapur opens as a page of its own |
| 5 Kondapur, Kothaguda, Hafeezpet, then Miyapur | not begun |
| 6 New areas | not begun |

Never checked, because the cloud machine had no graphics chip: **real frame rates, stutter at the seam, and WebGPU at all.** Everything was looked at with `?gl=1`.

## What to do now, in this order

1. **Run the checks** (below) and repair what fails.
2. **Measure on a real graphics chip, if this computer has one.** The owner's PC has an RTX 3050 at 180 Hz; before the join it had about 100 fps and a longest frame of 24 to 30 ms while riding. Measure `seam-west` and `seam-east` against `start` and `stadium`, and against the same with `--extra areas=hitec` where that makes sense. Ride over the seam yourself with WebGPU (no `?gl=1`), take pictures, and look for a stop, a flash or a line at x = -2230. If the seam is worse than the inside of an area, that comes before everything else.
3. **Test the map servers**: the four Overpass addresses in `tools/fetch-osm.mjs`. In the cloud all four were blocked; Overture and Copernicus (S3) and Google Storage could be reached. If Overpass is blocked again, tell the owner at once. `tools/areas/overture.py` reads Overture without it, roads with their crossings included, and may be enough to bake a new area.
4. **Teach `tools/areas/join.mjs` other seams.** It knows one: north-south, the new area in the west. See "Adding an area" in `docs/ONE-CITY.md`.
5. **Kondapur, Kothaguda and Hafeezpet**, touching HITEC City in the north, one finished area at a time, and then Miyapur on the same coordinates. Miyapur's handmade things keep their own metres and are moved by `shift` like Gachibowli's (`src/landmarks/shift.ts`). Its postcards, cricket and school lesson must go on working.
6. **Let areas come and go during the ride** before the page gets too heavy, after four or five areas at the latest. A suggestion: keep roads, places, jobs and the map of the whole city in memory, for navigation needs them anyway, and let buildings, plants, landmarks, furniture and decks come and go.

## Checks

```sh
npm ci
npm run types
node --test tests/seam.test.ts tests/save-gather.test.ts      # the seam: about a minute
npm test                                                      # everything
npm run dev                                                   # in a second window, for the next lines
node tests/seam-cross.mjs --cost
node tests/seam-cross.mjs --memory
npm run perf -- --route start,stadium,seam-west,seam-east --rides 3
```

On Windows set `CHROME` to the browser that Playwright installed before `seam-cross.mjs`; its default path is that of the cloud machine. `seam-cross.mjs` draws with the processor on purpose: it counts, it does not time. `tests/first-minute.mjs` fails six of its lines on a machine without a graphics chip, in the old version just the same; on a real one all must pass.

## Worth knowing

- `node tools/areas/join.mjs` makes `public/gachibowli` and the seam in `public/world` anew, always from `data/areas`. Never edit its results by hand. Do not cut its output off with `head`: that stops it half way.
- `tools/areas/seam_houses.py` needs a file from `tools/areas/overture.py` (the call for it stands at its top) and a folder for the height raster. Its result is in git, so it is needed only if the strip changes. Run `join.mjs` before and after it.
- Any mesh that goes for good goes through `letGo()` in `src/core/upload.ts`. Without it everything that was ever near stays in memory.
- Places in 16-bit numbers reach only 3 to 4 km from the middle. Ghosts of the time trials and the outlines on the map already broke on that and are repaired; look for others when the city grows.
- `src/people/world.ts`, `src/build/plan.ts` and `src/ground/far.ts` work out their grids from the list of areas. Do not put fixed sizes back.
- `?areas=hitec` loads HITEC City alone, `?district=gachibowli` begins in Gachibowli.
- At the start of a session check that the branch is up to date: `git fetch origin && git status`.
