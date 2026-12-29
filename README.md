# Ride Hyderabad

Ride a bicycle, a scooter or a motorbike through the west of Hyderabad: HITEC City, Gachibowli, Kondapur, Hafeezpet and Erragadda, one after the other, without a loading screen in between. It runs in your browser, with nothing to install.

**The goal: the whole of Hyderabad.** Today five areas are joined into one city of 51 square kilometres, and Miyapur (7 more) can be ridden as a map of its own. The next areas follow one at a time.

**The top priority: accurate buildings.** Every building must stand where it really stands, with its real outline, height, number of floors and front. This comes before everything else here. A beautiful building that is wrong does not go in. [What that means for you](CONTRIBUTING.md#the-top-priority-accurate-buildings)

This is [yoshik08](https://github.com/yoshik08)'s version of [Saimanish123/ride-hyderabad](https://github.com/Saimanish123/ride-hyderabad), which began the game with HITEC City. The joined city, the new areas and the new interface are only here. The original can be [played online](https://ride-hyderabad.pages.dev); this version runs on your own computer, see [Run it](#run-it).

[![check](https://github.com/yoshik08/ride-hyderabad/actions/workflows/check.yml/badge.svg)](https://github.com/yoshik08/ride-hyderabad/actions/workflows/check.yml)

![The road past Inorbit Mall and Knowledge City by day](docs/pictures/inorbit-road.webp)

| | |
|---|---|
| ![DLF Road, where HITEC City goes over into Gachibowli](docs/pictures/dlf-road.webp) | ![The Gachibowli junction with its flyovers, from above](docs/pictures/gachibowli-from-above.webp) |
| ![Riding onto the cable bridge at sunset](docs/pictures/bridge-sunset.webp) | ![The cable bridge lit up over the lake at night](docs/pictures/bridge-night.webp) |

*Pictures are from the game. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).*

- 51 km² of the real city: about 52,500 buildings, 1,200 km of roads and lanes, and more than 50 places modelled by hand.
- 67 errands, 7 time trials, 127 places to find, 24 hidden things and 38 awards, all in one save.
- Traffic that drives on the left, people, metro trains, weather, and a day that passes.
- Built with [three.js](https://threejs.org) (WebGPU, with WebGL 2 as the fallback) and TypeScript. No ready-made game engine, and no server behind the game.

## What is new

- **One city.** Five areas share one ground, one road network, one map and one save. Traffic, people and directions go from one into the next. Old saves are added together and kept.

  | Area | Size | Buildings | What is there |
  |---|---|---|---|
  | HITEC City | 21.7 km² | 16,686 | Mindspace, Knowledge City, Inorbit, the cable bridge |
  | [Gachibowli](docs/GACHIBOWLI.md) | 6.0 km² | 2,197 | DLF and its food carts, the stadium, IIIT, Infosys, ISB |
  | [Kondapur](docs/KONDAPUR.md) | 8.5 km² | 5,132 | Kothaguda, HITEX, the railway station, the edge of KPHB |
  | [Hafeezpet](docs/HAFEEZPET.md) | 4.3 km² | 5,898 | Hafeezpet and the west of KPHB Colony |
  | [Erragadda](docs/ERRAGADDA.md) | 10.5 km² | 22,556 | Moti Nagar, Borabanda and the metro viaducts |

- **Smooth where areas meet.** On a laptop with an RTX 3050 it runs at 99 to 113 pictures a second beside the seams, as inside an area. A virtual rider crosses every joining street on all three vehicles, both ways, before anything goes in.
- **Memory stays level on long rides.** It used to grow by about 80 MB for every 1.2 km there and back.
- **A new interface** after the Indian kilometre stone: a clear riding display, a new menu, map and photo mode, and [the names people really use](docs/INTERFACE.md).
- **It starts faster** and needs next to nothing while paused or in the background.

## Run it

You need [Node.js](https://nodejs.org) 24 and about 1.5 GB of disk. Windows, macOS and Linux work. A few helper scripts (`npm run bake`, `tools/*.sh`) need a Unix shell; on Windows use WSL for those.

```sh
git clone --depth 1 https://github.com/yoshik08/ride-hyderabad.git
cd ride-hyderabad
npm ci
npm run dev        # then open http://127.0.0.1:5199
```

To just play, use `npm run play` instead of the last line: it builds the game when something has changed, which takes less than a minute, and prints the address to open, http://127.0.0.1:5190.

**How to get from one area into the next:**

| From HITEC City to | Take |
|---|---|
| Gachibowli, in the west | Old Bombay Road, DLF Road or the Gachibowli flyover |
| Kothaguda, Kondapur and on to Hafeezpet, in the north | Gachibowli-Miyapur Road or Hitex Road |
| Moti Nagar and Erragadda, in the east | Allapur Road |

**Pause → Ride → Travel to …** takes you to any of them at once, and to [Miyapur](docs/MIYAPUR.md) with its postcards and cricket, which is not joined yet. [One city](docs/ONE-CITY.md) says how the areas are joined and how to add one.

All areas (`public/world`, `public/gachibowli`, `public/kondapur`, `public/hafeezpet`, `public/erragadda` and `public/miyapur`) are in the repository. No Python or map download is needed to play.

| Command | What it does |
|---|---|
| `npm run dev` | the game, from source. Reload the page to see a change |
| `npm run gachibowli` | start the local server and begin the ride in Gachibowli |
| `npm run miyapur` | start the local server and open Miyapur directly |
| `npm run types` | type check |
| `npm test` | the tests, some minutes |
| `npm run build` | finished build in `dist/` |
| `npm run shot -- --ll 17.4305,78.3900,90 --out x.png` | picture at latitude, longitude, heading (dev server must run) |
| `npm run perf -- --route bridge` | frame times along a route (dev server must run) |

`shot` and `perf` need a browser once: `npx playwright install chromium`.

**Controls:** the mouse looks round (click once and the cursor is gone, Esc brings it back and pauses) · W, A, S, D ride and walk · Space handbrake, on foot jump · Shift run · left button hit · F gets off and on · V first or third person · C looks back · B changes the vehicle · E takes a job · R back on the road · M map · T time of day · O photo mode. The menu lists the rest, and every key can be changed there.

**Go anywhere:** add `?ll=17.4305,78.3900,90&hour=18` to the address (latitude, longitude, heading, hour).

## Where things are

| Folder | |
|---|---|
| `src/core` | engine, streaming, ground, shared types |
| `src/landmarks` | one folder for each modelled place ([how to make one](src/landmarks/README.md)) |
| `src/bike`, `src/traffic`, `src/people`, … | one folder for each system |
| `src/districts` | the list of areas, and what is made by hand for each |
| `public/world`, `public/<area>` | the baked city. Made by `pipeline/` and `tools/areas/`, never edited by hand |
| `data/areas` | each area as it was baked, before it is joined |
| `public/assets` | models, sounds, textures, fonts |
| `data` | facts and survey data that the bake reads |
| `docs/research` | where each fact comes from |
| `credits` | author, source and licence of every third-party file |

Read [docs/CONTRACTS.md](docs/CONTRACTS.md) before changing code: coordinates, file formats, and the time budget of each system. The interface has a guide of its own: [docs/INTERFACE.md](docs/INTERFACE.md).

## Help

Whatever you build, [accurate buildings come first](CONTRIBUTING.md#the-top-priority-accurate-buildings). Most wanted:

- **More of Hyderabad:** join Miyapur, then the Financial District, Jubilee Hills and the old city
- **Areas that come and go during the ride.** Today all five are loaded at the start, which will not carry a whole city
- **A faster game:** shorter loading and less memory, above all on phones
- **More side quests and fun things to do**

You do not have to write code: ideas, photos you took yourself and knowledge of the streets help too. [CONTRIBUTING.md](CONTRIBUTING.md) explains how, and [docs/OPEN-WORK.md](docs/OPEN-WORK.md) lists what is waiting.

## Licence

The code is under the [GNU AGPL](LICENSE), version 3 or later: use it and change it as you like, but whoever puts a changed version online must offer its source code too. The city data is ODbL, and third-party art keeps its own licence. [LICENSING.md](LICENSING.md) says which is which. **Read it before you reuse anything.** Gachibowli's best-known buildings were shaped after Google Street View, so that area must not go into the original project ([why](docs/ONE-CITY.md)).

Buildings, shops and offices carry their real names because the game shows a real place. The names and trademarks belong to their owners. None of them made, sponsored or approved this game. What the drivers and people in the game do and say is invented.

Inspired by [Bike NYC](https://bikenyc.netlify.app).
