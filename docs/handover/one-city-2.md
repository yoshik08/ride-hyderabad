You continue work on this game. HITEC City, Gachibowli, Kondapur and Hafeezpet are already joined into one city, tested and pushed. Go on from there as if there had been no break. Work on the branch `claude/intelligent-goodall-xyqhu1`.

## Read first

1. `docs/ONE-CITY.md`: what is joined, how it works, what is a guess, what is open.
2. `docs/handover/one-city.md`: the owner's full brief. **All its rules still hold.** In short: smoothness first; the controls stay exactly as they are; HITEC City's published world changes only at its edges; nothing goes to the original project `Saimanish123/ride-hyderabad`, only to the fork `yoshik08/ride-hyderabad`; open data only, guesses are marked; no file over 50 MB; push after every finished step.

The owner is not a programmer. Write to them in simple words, and say plainly what you could not check.

## Where things stand (29 December 2026)

| Step of the brief | State |
| --- | --- |
| 1 One coordinate system and tile grid | done for HITEC City, Gachibowli, Kondapur and Hafeezpet. Miyapur still has its own |
| 2 Areas as a list, loaded by distance | **half**: all areas of a page are loaded at the start; they do not come and go |
| 3 The 65 m strip | done |
| 4 One game on top | done for the four; one save for all; Miyapur opens as a page of its own |
| 5 Kondapur with Kothaguda, Hafeezpet, then Miyapur | the first two done, Miyapur not begun |
| 6 New areas | not begun |

Measured on the owner's RTX 3050 with WebGPU: both new seams and the western one are as smooth as the inside of an area (`docs/research/perf-log.md`). The map servers can be reached from that computer.

## What to do now, in this order

1. **Let areas come and go during the ride.** Four are loaded now, and that was the limit of the brief. Keep roads, heights, places, errands and the map of the whole city; let buildings, plants, landmarks, furniture and decks come and go. Measure before and after with `tests/seam-smooth.mjs` and `tests/seam-cross.mjs --memory`.
2. **The map for reflections** (`src/core/citymap.ts`) is 3474 x 3868 and may not pass 4096. With Miyapur it would be about 4900 high: it has to follow the rider, or become coarser far away.
3. **The sheet of street names** (`src/props/atlas-layout.ts`) is full at 112 names.
4. **Miyapur** on the common coordinates. Its middle lies at about (-2230.5, -6308), not whole tiles from HITEC City's, so its tiles have to be cut anew as `join.mjs` does for Gachibowli. It touches Hafeezpet at z = -5300. `MIYAPUR` in the code means "this page is Miyapur"; every use has to be looked at. Its postcards, cricket and school lesson must go on working.
5. Then new areas, one finished area at a time.

## Checks

```sh
npm ci
npm run types
npm test                                                      # everything; quicker in three or four groups side by side, but bike-cost.test.ts alone
npm run build
node tools/serve-dist.mjs dist -- node tests/seam-smooth.mjs  # real Chrome window, real graphics chip, nothing else running
GPU=1 node tools/serve-dist.mjs dist -- node tests/seam-cross.mjs --memory --north
FLAGS="?district=hafeezpet" node tools/serve-dist.mjs dist -- node tests/first-minute.mjs   # for every start
```

On Windows set `HYD_CHANNEL=chrome` and `CHROME="C:/Program Files/Google/Chrome/Application/chrome.exe"`, for Python `PYTHONUTF8=1`. `tests/first-minute.mjs` rides blind: from the start in HITEC City it may run into two people who cross the street 18 m ahead.

## Worth knowing

- `node tools/areas/join.mjs` makes `public/gachibowli`, `public/kondapur`, `public/hafeezpet` and the seams in `public/world` anew, always from `data/areas`. Never edit its results by hand. Do not cut its output off with `head`: that stops it half way.
- `tools/areas/seam_houses.py` needs a file from `tools/areas/overture.py` (the call for it stands at its top) and a folder for the height raster. Its result is in git, so it is needed only if the strip changes. Run `join.mjs` before and after it.
- Any mesh that goes for good goes through `letGo()` in `src/core/upload.ts`. Without it everything that was ever near stays in memory.
- Places in 16-bit numbers reach only 3 to 4 km from the middle. Ghosts of the time trials and the outlines on the map already broke on that and are repaired; look for others when the city grows.
- `src/people/world.ts`, `src/build/plan.ts` and `src/ground/far.ts` work out their grids from the list of areas. Do not put fixed sizes back.
- `?areas=hitec` loads HITEC City alone, `?district=gachibowli` begins in Gachibowli.
- At the start of a session check that the branch is up to date: `git fetch origin && git status`.
