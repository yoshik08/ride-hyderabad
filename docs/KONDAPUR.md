# Kondapur and Kothaguda · కొండాపూర్, కొత్తగూడ

The north of the city, [joined to HITEC City](ONE-CITY.md): the Kothaguda junction with its flyover and underpass, HITEX and the convention centre, Kondapur's main road with the bus depot, HITEC City railway station and the edge of KPHB Colony.

Ride there north on the Gachibowli-Miyapur Road, on Hitex Road or on the road to Kukatpally, or take **Pause → Ride → Travel to Kondapur**. The address is `?district=kondapur`. The save is that of the whole city.

## Size

4,460 × 1,895 m (`src/districts/kondapur.json`), 175 km of roads counted lane by lane, 5,137 buildings, 15 bridges and underpasses. 14 places, 7 errands. No course, no finds and no handmade landmarks yet: every house follows the general rules, so HITEX and the convention centre stand in the right place with the right outline but do not look like the real ones.

## What is real and what is not

Open sources only. No Google Street View or satellite picture was used here.

| | from | how sure |
| --- | --- | --- |
| Streets, one-way, names, bridges, bus stops, railway | OpenStreetMap | mapped |
| Outlines of buildings | OpenStreetMap, Overture | mapped or machine-made |
| Heights of buildings | Google Open Buildings 2.5D (open data): 4,914; tags: 19 | 204 are a guess |
| Kind, style and colour of buildings | rules on use and size | guess |
| Heights of bridges, depth of underpasses | rules | guess |
| Shops | 56 buildings bear real names from OpenStreetMap | 280 have invented ones |
| Trees, lamps, carts | rules and a Sentinel-2 scene | dressing, no inventory |
| Telugu names | OpenStreetMap where it has them, others by us | **no native reader has checked them** |
| People and stories in the errands | invented | |

At the seam one compound wall (`w1413617252`) got a new outline, because the old one stood across a street, and ground, bridges and a lake were bent to HITEC City's heights over 160 m.

## Making it again

```sh
node tools/fetch-osm.mjs --kondapur
data/.venv/Scripts/python pipeline/area_bake.py kondapur     # into data/areas/kondapur
node tools/areas/join.mjs                                    # into public/, with both seams
```

## Checks

`tests/seam-north.test.ts` rides over the seam on 52 streets with every vehicle, `tests/kondapur-game.test.ts` checks that every place and errand can be reached and left again.
