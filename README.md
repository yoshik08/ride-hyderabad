# Ride Hyderabad

Ride a bicycle, a scooter or a motorbike through HITEC City, Mindspace, Knowledge City and over the Durgam Cheruvu cable bridge. It runs in your browser, with nothing to install.

**The goal: the whole of Hyderabad.** Today the game covers about 22 square kilometres in the west of the city. No single person can build the rest, and that is why this project is open source: with everybody's effort, area by area, until one day you can ride through all of it.

**The top priority: accurate buildings.** Every building must stand where it really stands, with its real outline, height, number of floors and front. This comes before everything else here. A beautiful building that is wrong does not go in. [What that means for you](CONTRIBUTING.md#the-top-priority-accurate-buildings)

**[Play it](https://ride-hyderabad.pages.dev)** (best on a computer)

[![check](https://github.com/Saimanish123/ride-hyderabad/actions/workflows/check.yml/badge.svg)](https://github.com/Saimanish123/ride-hyderabad/actions/workflows/check.yml)

![The road past Inorbit Mall and Knowledge City by day](docs/pictures/inorbit-road.webp)

| | |
|---|---|
| ![Riding onto the cable bridge at sunset](docs/pictures/bridge-sunset.webp) | ![The cable bridge lit up over the lake at night](docs/pictures/bridge-night.webp) |

*Pictures are from the game. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).*

- About 4.5 by 4.9 km of the real city: some 16,700 buildings, 510 km of lanes and paths, and about 50 places modelled by hand.
- Traffic that drives on the left, people, metro trains, weather, and a day that passes.
- Built with [three.js](https://threejs.org) (WebGPU, with WebGL 2 as the fallback) and TypeScript. No ready-made game engine, and no server behind the game.

## Run it

You need [Node.js](https://nodejs.org) 24 and about 1 GB of disk. macOS and Linux are the intended systems. On Windows `npm run dev`, `npm run build` and `npm run play` work as they are; for the other commands use WSL. So far it has mostly been developed on a Mac.

```sh
git clone --depth 1 https://github.com/Saimanish123/ride-hyderabad.git
cd ride-hyderabad
npm ci
npm run dev        # then open http://127.0.0.1:5199
```

To just play, use `npm run play` instead of the last line: it builds the game when something has changed, which takes less than a minute, and prints the address to open, http://127.0.0.1:5190.

HITEC City, Gachibowli, Kondapur, Hafeezpet and Erragadda are one city: ride west along Old Bombay Road, DLF Road or over the Gachibowli flyover into Gachibowli, or north on the Gachibowli-Miyapur Road or Hitex Road into Kothaguda, [Kondapur](docs/KONDAPUR.md) and on to [Hafeezpet](docs/HAFEEZPET.md), or east on Allapur Road to Moti Nagar and [Erragadda](docs/ERRAGADDA.md). **Pause → Ride → Travel to …** takes you to any of them at once, and to Miyapur, which is still a map of its own. There is one save for all of them. [One city](docs/ONE-CITY.md) says how the areas are joined and how to add one. The [Miyapur guide](docs/MIYAPUR.md) covers routes, postcards, cricket, map sources and mobile tests; [Gachibowli](docs/GACHIBOWLI.md) says what is real there and how it is made.

All areas (`public/world`, `public/gachibowli`, `public/kondapur`, `public/hafeezpet`, `public/erragadda` and `public/miyapur`) are in the repository. No Python or map download is needed to play.

| Command | What it does |
|---|---|
| `npm run dev` | the game, from source. Reload the page to see a change |
| `npm run gachibowli` | start the local server and begin the ride in Gachibowli |
| `npm run miyapur` | start the local server and open Miyapur directly |
| `npm run types` | type check |
| `npm test` | unit tests, about two minutes. Two are known to fail: [open work](docs/OPEN-WORK.md) |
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
| `public/world` | the baked city. Made by `pipeline/`, never edited by hand |
| `public/assets` | models, sounds, textures, fonts |
| `data` | facts and survey data that the bake reads |
| `docs/research` | where each fact comes from |
| `credits` | author, source and licence of every third-party file |

Read [docs/CONTRACTS.md](docs/CONTRACTS.md) before changing code: coordinates, file formats, and the time budget of each system. The interface has a guide of its own: [docs/INTERFACE.md](docs/INTERFACE.md).

## Help

Whatever you build, [accurate buildings come first](CONTRIBUTING.md#the-top-priority-accurate-buildings). Most wanted:

- **More of Hyderabad:** the next area beyond HITEC City, and then the next
- **A faster game:** smoother frames, shorter loading, less memory, above all on phones
- **More side quests and fun things to do**

You do not have to write code: ideas, photos you took yourself and knowledge of the streets help too. [CONTRIBUTING.md](CONTRIBUTING.md) explains how, and [docs/OPEN-WORK.md](docs/OPEN-WORK.md) lists what is waiting.

## Licence

The code is under the [GNU AGPL](LICENSE), version 3 or later: use it and change it as you like, but whoever puts a changed version online must offer its source code too. The city data is ODbL, and third-party art keeps its own licence. [LICENSING.md](LICENSING.md) says which is which. **Read it before you reuse anything.**

Buildings, shops and offices carry their real names because the game shows a real place. The names and trademarks belong to their owners. None of them made, sponsored or approved this game. What the drivers and people in the game do and say is invented.

Inspired by [Bike NYC](https://bikenyc.netlify.app).
