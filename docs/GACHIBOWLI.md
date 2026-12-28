# Gachibowli · గచ్చిబౌలి

The western part of the city, [joined to HITEC City](ONE-CITY.md): DLF Cyber City and its food carts, the stadium of the Afro-Asian Games, IIIT, the badminton academy, Infosys, Microsoft, ISB and the restaurants of Indira Nagar.

Ride there from HITEC City, or run `npm run gachibowli`, or in the game **Pause → Ride → Travel to Gachibowli**. The address is `?district=gachibowli`. The save is that of the whole city.

**This district is for this fork only.** The looks of its best-known buildings were read from Google Street View and Google satellite view (no picture or texture was taken over). The original project accepts open sources only, so nothing from here may be sent there. The rest, streets, outlines, heights and shops, is open data.

## Size

2,420 × 2,420 m round 17.4425° N, 78.35° E (`src/districts/gachibowli.json`), 100 tiles, 96 km of roads, 2,007 buildings, 23 decks. 24 places, 16 errands, 3 courses, 12 finds.

## What is real and what is not

| | from | how sure |
| --- | --- | --- |
| Streets, one-way, names, bridges, signals, bus stops | OpenStreetMap | mapped |
| Turning points at three ends of the map | ours (`TURNS` in `pipeline/gachibowli/plain.py`) | the one under the flyover is real, the other two are not |
| Outlines of buildings | OpenStreetMap, Overture | mapped or machine-made |
| Heights | Google Open Buildings 2.5D, 2023: 1,818; tags: 36 | 153 are a guess |
| Kind and style of most buildings | rules on use and size | guess |
| Single buildings | `data/dossier/gachibowli-buildings.json`, each with its source and `from: open` or `apple/google` | read from pictures |
| Shops | 97 real names where OpenStreetMap has them, others invented | |
| Trees, lamps, carts | rules and a Sentinel-2 scene of 13 December 2026 | dressing, no inventory |
| Telugu names | by us; only IIIT and Sundarayya Vignana Kendram come from OpenStreetMap | **no native reader has checked them** |
| People and stories in the errands | invented | |

## Landmarks (`src/districts/gachibowli/landmarks`)

| folder | what | looked at |
| --- | --- | --- |
| `dlf` | DLF Cyber City: round west end, glass hall, north and south blocks, name wall at the bend | Street View Oct and Nov 2026, satellite |
| `stadium` | athletic stadium with roof all round and the gate in the east, track, pitch; indoor stadium; roofs of the pools | satellite, height raster |
| `infosys` | ribbed fan roof and the shell | satellite |
| `flyover-works` | the flyover over DLF Road and the main road, half built as in November 2026 | Street View Nov 2026 |
| `office-tower` | the dark glass tower on the main road, on no open map; it bears no name because we could not read it | one panorama |
| `campus-walls` | 20 km of walls and fences round the large grounds, made by `pipeline/gachibowli/campus.py` | outline mapped, looks partly guessed |
| `name-stones` | stones with the name where one stops | ours |

## Making it again

```sh
node tools/fetch-osm.mjs --gachibowli                       # then the other sources as in docs/MIYAPUR.md, with HYD_DISTRICT=gachibowli
data/.venv/Scripts/python pipeline/gachibowli_bake.py           # every stage, about 1.5 minutes, into data/areas/gachibowli
node tools/areas/join.mjs                                       # puts it into the city: public/gachibowli and the seam
data/.venv/Scripts/python pipeline/gachibowli_bake.py buildings campus streets maps pack    # after a change in the dossier
```

The stages are those of the main city; `pipeline/gachibowli/plain.py` switches off what they know about single places of HITEC City.

## Checks

`tests/gachibowli-game.test.ts`: every place, errand, course and find can be ridden to and back. `tests/gachibowli-solids.test.ts`: nothing solid in the lanes, room at every stop.
The scans of the whole map run on any district: `HYD_DISTRICT=gachibowli node --import ./tests/district.mjs tests/ride-scan.ts bullet` (also `ride-edges.ts cycle`, `ride-gaps.ts`, `ride-leaks.ts 300`).
