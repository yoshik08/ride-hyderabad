# Hafeezpet and the west of KPHB Colony · హఫీజ్‌పేట్

North of [Kondapur](KONDAPUR.md), [joined to it](ONE-CITY.md): the road to Miyapur with the first half of the Hafeezpet flyover, the railway station, the link road from HITEC City, Vasantha City, Malaysian Township and the malls of KPHB.

Ride there north on the Gachibowli-Miyapur Road past the bus depot, on the link road from HITEC City or on the main road to Kukatpally, or take **Pause → Ride → Travel to Hafeezpet**. The address is `?district=hafeezpet`. The save is that of the whole city.

## Size

4,460 × 970 m (`src/districts/hafeezpet.json`), 768 m further west than Kondapur, because the road to Miyapur bends that way. 5,898 buildings, 13 bridges. 12 places, 8 errands. No course, no finds and no handmade landmarks yet: the malls and the flats stand in the right place with the right outline, but do not look like the real ones.

## What is real and what is not

Open sources only, the same as for [Kondapur](KONDAPUR.md#what-is-real-and-what-is-not). Heights of buildings: 5,739 from Google Open Buildings 2.5D (open data), 15 from tags, 150 are a guess. 28 shop fronts and 20 boards bear real names from OpenStreetMap, 304 are invented. OpenStreetMap knows one bus stop and no traffic light here; there are surely more. The Telugu names are ours but for one, and **no native reader has checked them**. People and stories in the errands are invented.

## The northern edge

The city ends at z = -5300 for now, on the Hafeezpet flyover. Miyapur begins exactly there, but is still a world of its own.

## Making it again

```sh
node tools/fetch-osm.mjs --hafeezpet                         # then the other sources as in MIYAPUR.md, with HYD_DISTRICT=hafeezpet
data/.venv/Scripts/python pipeline/area_bake.py hafeezpet    # into data/areas/hafeezpet
node tools/areas/join.mjs                                    # into public/, with all seams
```

## Checks

`tests/seam-hafeezpet.test.ts` rides over the seam on 47 streets with every vehicle, `tests/north-game.test.ts` checks that every place and errand can be reached and left again.
