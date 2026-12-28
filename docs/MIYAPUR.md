# Miyapur · మియాపూర్

| Miyapur X Roads | Miyapur Metro |
| --- | --- |
| ![The junction at Miyapur X Roads](pictures/miyapur-x-roads.webp) | ![Miyapur Metro from the street](pictures/miyapur-metro.webp) |

*Game images by Ride Hyderabad contributors. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).*

## Ride in Miyapur

The district runs locally in a browser with the same renderer and shared assets as HITEC City. From the repository root, use Node 24 and run `npm ci` once if dependencies are missing. Then run the following command.

```sh
npm run miyapur
```

It opens [Miyapur on this computer](http://127.0.0.1:5199/?district=miyapur). Leave the terminal open while you ride. Stop with **Control-C**. The server listens on loopback. The link works on the host computer, including browser device emulation. The district switch is under **Pause → Ride**. A plain `npm run dev` at the root still opens HITEC City.

### Explore the district

1. **Choose a destination.** Open **Pause → Stamps** and pick a stop. Choose **Show me the way** for directions or **Go there now** for a shortcut. Try Miyapur X Roads, the metro station or either lake.
2. **Take a ride.** Hold a thumb on the road, slide sideways to steer and release to coast. On a keyboard, use W or ↑ to ride, A/D or ←/→ to steer and S or ↓ to brake. Stop at the community book exchange to pick up a job.
3. **Save a postcard.** Open the local views at a stop to collect its stamp. Swipe to change the view, pinch or double-tap to zoom and drag to frame the shot. On a keyboard use the arrows, plus, minus and 0. **Save postcard** downloads a PNG. Collect all ten stamps to save the full sheet.
4. **Play an over.** Search the map for `cricket` or `క్రికెట్`. Stop at the colony park and choose **Play cricket**. Tap or press Space as the ball indicator reaches the gold line. Six deliveries make an over. Look for a paper kite on the park’s west lane to unlock **Kite Season**.

If you wedge the bike against a wall, **R** puts you back on a nearby road. On a phone, trying to ride while stationary for a few seconds brings up a recovery button.

### Local progress

Rupees, jobs and awards are in the save of the whole city, `hyd3d.city` ([one city](ONE-CITY.md)). Miyapur’s stamps and cricket keep `hyd3d.ride.miyapur.stamps` and `.cricket`. Save data belongs to the browser origin, including the port. The stamp book holds stop IDs. Downloaded photos stay in the browser's downloads folder. For a throwaway run use [a ride without saving](http://127.0.0.1:5199/?district=miyapur&nosave). The district switch carries this setting and any explicit rendering options. For a first practice lap with light traffic, try [Miyapur with four traffic slots](http://127.0.0.1:5199/?district=miyapur&cars=4&hour=8.25&nosave).

## What was modelled

The ride area is 3,456 × 2,016 m, about 6.97 km². Its local origin is 17.495° N, 78.362° E with x east and z south. There are 112 terrain tiles, 132.5 km of road centre lines in the road scan, 9,641 building records, seven water levels, two metro decks, roughly 13,200 street props and 57,800 plants. Some road geometry extends past the riding area to connect traffic at the edges. The menu switches between two separate scenes. There is no road linking them.

There are 21 map destinations, 19 job locations, 19 jobs, four trials, twelve hidden finds and ten photo stops with 33 starting compositions. The first delivery adds two. Finding the paper kite adds one more. The jobs, shop stories, cinema posters, painted walls, stamps and cricket are original game content. The scene uses a mixture of open geographic data, measured references and artistic estimates.

### Neighbourhood references

- [L&T Metro's Miyapur station information](https://ltmetro.com/stations/miyapur/) and [the station outline](https://www.openstreetmap.org/way/635386172) informed the Red Line terminus. Platform scenes, train timing, the depot movement and signs are composed for the game. They are unsuitable for travel planning.
- The worksite near X Roads is an interpretation of [reported flyover excavation](https://telanganatoday.com/excavation-begins-for-allwyn-miyapur-flyover). It represents a moment in construction.
- [Vertex Viraat](https://vertexhomes.com/vertex-projects/vertex-viraat), [Vijay RV Sai Vanamali](https://rvnirmaan.com/properties/vijay-rv-sai-vanamali-phase-1) and its [project listing](https://housing.com/in/buy/projects/page/265102-vijay-rvs-sai-vanamali-by-r-v-nirmaan-private-limited-in-miyapur) informed the larger tower groups. Individual locations, current construction progress, heights without surveyed records and some tower counts are estimates.
- The [landmark notes](research/landmarks/) include `matrusri-gate`, `matrusri-park`, `mrwa`, `miyapur-metro`, `metro-yard`, `miyapur-x`, `highway`, `cine-town`, `sai-ranga`, `lakes` and `calvary`. Many smaller shops and facades are procedural. A handbuilt detail should not be read as a claim about a business or its current operation.

## Working on Miyapur

The prepared world in [public/miyapur](../public/miyapur/) is ready to load. A normal TypeScript change needs neither Python nor a city build.

| Change | Start here |
| --- | --- |
| District and world selection | [Projection](../src/districts/miyapur.json), [page and worker selection](../src/districts/active.ts) |
| Jobs and pickups | [Jobs](../src/districts/miyapur/jobs.ts), [curbs](../src/districts/miyapur/curbs.ts), [locations](../src/districts/miyapur/places.json), [trials and finds](../src/districts/miyapur/routes.ts) |
| A postcard stop | [Views](../src/districts/miyapur/views.ts), [stamp designs](../src/districts/miyapur/postmarks.ts), [map arrival](../src/ui/map/arrival.ts) |
| Park | [Site](../src/districts/miyapur/landmarks/matrusri-park/site.json), [geometry](../src/districts/miyapur/landmarks/matrusri-park/), [cricket](../src/districts/miyapur/cricket/) |
| Land, water and the road graph | [Bake stages](../pipeline/miyapur_bake.py) and [district recipes](../pipeline/miyapur/) |

Keep a shared ID across the place, pickup, map record, stamp and album. Check the actual point where the map puts the bike. A large building may have a centre more than 100 m from its nearest road. Include the landmark's distant mesh, collision walls and close details in a change. The Miyapur tests enforce 3,000 distant, 45,000 near and 25,000 extra close triangles per landmark, including its parts. Add a source and an uncertainty note to the [research directory](research/landmarks/).

### Verify a change

```sh
node --test tests/miyapur*.test.ts
npm run check
npm run build
```

For an optional packed-build touch test, install the Playwright Chromium browser once in a local cache. The script uses a temporary browser profile and a short-lived loopback server. It visits all ten photo stops through the game UI, exports two PNGs, opens cricket, turns the phone and switches to HITEC City and back. The second tour exercises the lower WebGL 2 settings.

```sh
export PLAYWRIGHT_BROWSERS_PATH="$PWD/.run/playwright"
# First time on a machine only
npx playwright install chromium
node tools/heavy.mjs gpu -- node tools/serve-dist.mjs dist -- node tests/miyapur-browser.mjs
node tools/heavy.mjs gpu -- node tools/serve-dist.mjs dist -- node tests/miyapur-browser.mjs --lean
```

Use the existing road test drivers with the Miyapur worker projection selected before imports.

```sh
mkdir -p .run/miyapur
node --import ./tests/miyapur-world.ts tests/ride-scan.ts bullet
node --import ./tests/miyapur-world.ts tests/ride-solids.ts 0.005 .run/miyapur/solids.json
for vehicle in cycle scooter bullet
do
  node tools/heavy.mjs cpu -- node --import ./tests/miyapur-world.ts tests/ride-roads.ts "$vehicle" 0 1 1 > ".run/miyapur/$vehicle.json"
done
```

### Check a landmark

Download the Miyapur building outlines once, then run the same checks used for the original district.

```sh
node tools/fetch-osm.mjs --miyapur buildings
npm run accuracy -- miyapur-metro
npm run accuracy -- --miyapur
```

An individual name selects the district. With no arguments, the default remains HITEC City. Keep districts in separate runs because the coordinate origins differ. Each scan writes an overlay under `shots/accuracy/`. Green marks the intersection, red the model alone and blue the mapped footprint alone.

The Metro check includes the elevated track slab drawn by the ground system under the gap between the two canopy halves. The facts files explain the height cutoffs. Some models currently report mesh budgets only. The outlines cannot establish the appearance of an elevation. Street-facing bays, colours and signs still need comparison with freely licensed photographs.

To compare frame times from the same local server, use `npm run perf -- --route start,miyapur --rides 3`. The default performance routes are unchanged.

### Rebuild the district only

The local raw data cache is ignored by Git. With it in place, run `data/.venv/bin/python pipeline/miyapur_bake.py` from the repository root. This regenerates `public/miyapur/` and uses `data/build/miyapur/` for intermediate data. Run the full sequence when editing streets or ground. For a place label alone, run `data/.venv/bin/python pipeline/miyapur_bake.py maps`. Run `streets` before `plants` to rebuild the exclusion list and finish world changes with `pack` to refresh checksums. A full bake runs the following stages.

```text
level surfaces paint tables mesh buildings streets plants maps neighbourhood far pack
```

For a new source cache, the commands below download public datasets. They are unnecessary for playing, building the browser app, editing TypeScript or running the tests. The scripts use Python 3.13. The Overture extract pins release 2026-12-16.0. The live Overpass queries can change, so archive the cache locally for like-for-like comparisons.

```sh
uv venv --python 3.13 data/.venv
py=data/.venv/bin/python
uv pip install --python "$py" -r pipeline/requirements.txt
mkdir -p data/raw/miyapur
node tools/fetch-osm.mjs --miyapur roads buildings land lines nodes
"$py" tools/fetch-overture.py building --miyapur
"$py" tools/fetch-overture.py place --miyapur
tile=Copernicus_DSM_COG_10_N17_00_E078_00_DEM
curl -fsSL "https://copernicus-dem-30m.s3.amazonaws.com/$tile/$tile.tif" -o data/raw/miyapur/cop30.tif
(
  export HYD_DISTRICT=miyapur
  export SSL_CERT_FILE=$("$py" -m certifi)
  "$py" pipeline/buildings_fetch_heights.py
  "$py" pipeline/terrain_sat.py
  for layer in osm overture heights
  do
    "$py" src/ground/bake/ring_fetch.py "$layer"
  done
)
"$py" pipeline/miyapur_bake.py
```

Only when changing three-dimensional lettering, install the shaping tools and rebuild [the sign outlines](../src/districts/miyapur/signs.json).

```sh
uv pip install --python data/.venv/bin/python fonttools==4.69.1 brotli==1.2.1 uharfbuzz==0.57.0
mkdir -p data/raw/miyapur
curl -fsSL 'https://raw.githubusercontent.com/google/fonts/main/ofl/notosansdevanagari/NotoSansDevanagari%5Bwdth,wght%5D.ttf' -o data/raw/miyapur/NotoSansDevanagari.ttf
data/.venv/bin/python pipeline/miyapur/signs.py
```

### Scope of verification

The local road harness ran 1,632 routes per vehicle, about 776 km in total. It reported zero route failures and some contacts. It tests a simulated rider on dry roads without live traffic. The static clearance scan found no road fully blocked in Miyapur. Driving into walls off-road can still require recovery. Browser touch emulation on a Mac gives useful coverage of input and framing. Physical Android and iOS performance, thermal throttling, browser download behaviour and low-memory tab recovery still need device testing.

The original game's [licensing notes](../LICENSING.md) also apply to shared assets. City data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), with [Overture Maps](https://docs.overturemaps.org/attribution/), [Google Open Buildings](https://sites.research.google/gr/open-buildings/temporal/), [Copernicus DEM](https://registry.opendata.aws/copernicus-dem/) and [Sentinel-2](https://registry.opendata.aws/sentinel-2-l2a-cogs/). See [Miyapur credits](../credits/miyapur.json) for modifications, source links, lettering and licence information. Landmark references are external evidence. No source photographs ship with this district.
