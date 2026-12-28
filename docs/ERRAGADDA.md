# Erragadda, Moti Nagar and Borabanda · ఎర్రగడ్డ, మోతీ నగర్, బోరబండ

East of HITEC City, [joined to it](ONE-CITY.md) and to the south-eastern corner of [Kondapur](KONDAPUR.md): the highway to Mumbai under the Red Line of the metro, the farmers' market, the dense lanes of Moti Nagar and Borabanda, Krishnakanth Park and the Blue Line at Yousufguda.

Ride there east on Allapur Road or on the road from Madhapur to Borabanda, or take **Pause → Ride → Travel to Erragadda**. The address is `?district=erragadda`. The save is that of the whole city.

## Size

Longitude 78.404 to 78.437, latitude 17.435 to 17.462: 3,505 × 2,988 m (`src/districts/erragadda.json`). 22,556 buildings, more than any other area. 15 places, 8 errands. No course, no finds and no handmade landmarks yet: hospitals, cinemas and stations stand in the right place with the right outline, but do not look like the real ones.

## What is real and what is not

Open sources only, the same as for [Kondapur](KONDAPUR.md#what-is-real-and-what-is-not). Besides:

| | from | how sure |
| --- | --- | --- |
| Line of the metro viaducts (Red Line over the highway, Blue Line at Yousufguda) | the two tracks in OpenStreetMap; the deck lies between them (`pipeline/area/metro.py`) | mapped |
| Height of the viaducts, place and form of the piers | at least 9.5 m over the street | guess |
| Metro stations and trains here | | **missing**: the viaduct runs through without them |
| Telugu names | Erragadda, Yousufguda and Krishnakanth Park from OpenStreetMap, the others by us | **no native reader has checked them** |
| People and stories in the errands | invented | |

At the seam eight houses that stood across it end there now, because they stood in a street of the other side. The ground is bent to the west's by -2.0 to +4.4 m over 160 m: HITEC City's heights come from laser tracks, those here from the radar model alone.

## Making it again

```sh
node tools/fetch-osm.mjs --erragadda                         # then the other sources as in MIYAPUR.md, with HYD_DISTRICT=erragadda
data/.venv/Scripts/python pipeline/area_bake.py erragadda    # into data/areas/erragadda, about six minutes
node tools/areas/join.mjs                                    # into public/, with all seams
```

## Checks

`tests/seam-erragadda.test.ts` rides over the seam on 31 streets with every vehicle and looks at the point where three areas meet, `tests/north-game.test.ts` checks that every place and errand can be reached and left again.
