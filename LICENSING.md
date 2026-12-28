# What is under which licence

Copyright (C) 2026 Sai Manish Gudivada and the contributors of Ride Hyderabad.

The code is free software: you can redistribute it and change it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, version 3 or, if you prefer, any later version. It comes without any warranty; see the [licence](LICENSE) for details.

| What | Licence | You must |
|---|---|---|
| Code: `src/`, `tools/`, `pipeline/`, `tests/`, `live/`, `index.html` | [AGPL 3.0 or later](LICENSE) | keep the copyright notice; if you pass on or **put online** a changed version, give its users your source code under the same licence |
| City data: `public/world/`, `public/miyapur/`, `data/`, `public/assets/ui/map.json`, `public/assets/ui/footprints.bin`, and the small city map embedded in `index.html` | [ODbL 1.0](LICENSES/ODbL-1.0.txt) | credit OpenStreetMap contributors and the sources below; publish a changed database under ODbL too |
| Our own art and writing: `public/assets/veg/`, vehicles marked `project` in `credits/vehicles.json`, `docs/` | [CC BY 4.0](LICENSES/CC-BY-4.0.txt) | credit "Ride Hyderabad contributors" |
| Third-party models, sounds, textures, motion and fonts in `public/assets/` | each its own: [`credits/`](credits/) | follow the entry, most often: name the author |

A copy of the game that you publish must keep the Credits page in its menu. That page is how the CC BY authors and OpenStreetMap are credited.

## The code licence in simple words

- Play it, read it, change it, use it at home, at school or at work: yes, without asking.
- Put your changed version on a website: yes, but its visitors must be able to get your changed code, free of charge. The "Source code" link on the Credits page is there for that: point it to your own code (`SOURCE` in `src/ui/menu.ts`).
- Earn money with it, by advertising or otherwise: yes, on the same condition.
- Take the code into a product whose source you keep to yourself: no.

This is a summary. What counts is the text of the [licence](LICENSE).

## Sources of the city data

The [Miyapur credits](credits/miyapur.json) record the sources used for the local district and its sign lettering.

- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0.
- Building outlines and heights: Overture Maps Foundation, Google Open Buildings (CC BY 4.0), Microsoft building footprints.
- Terrain: produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA; all rights reserved.
- Contains modified Copernicus Sentinel data 2026. Laser heights: NASA ICESat-2.
- Tree heights: World Resources Institute and Meta, CC BY 4.0.

The complete list, with links and changes, is in [`credits/`](credits/).

## Fonts and libraries

Fonts are under the [SIL Open Font License](LICENSES/OFL-1.1.txt). The Basis Universal transcoder is under [Apache 2.0](LICENSES/Apache-2.0.txt). three.js and meshoptimizer are under the MIT licence.

## Known doubts

We would rather say this than let you find out.

- **Shapes of some landmarks.** The facts files name their sources. For a number of places these include screenshots of Apple Maps' 3D view, and for a few places Google Street View. No picture or mesh from them is in this repository, but storeys, proportions and positions were read from them, and the terms of those services restrict that. Look for `apple` and `Street View` in `docs/research/landmarks/` and `data/dossier/`. We want to replace these with our own photos: see [open work](docs/OPEN-WORK.md). New contributions may not use such sources.
- **Three source models whose page can no longer confirm the licence.** "Low Poly City Sedan Stylized" by Bandit.545 (`sedan_city`, `sedan_cab`) and "Backhoe Loader" by Newton Games (`loader`) are gone from Sketchfab, and the page of "Bicycle" by Klaas Nienhuis (`player_cycle`) names no licence any more. All three were recorded as CC BY 4.0 in the Objaverse 1.0 dataset, where we downloaded them, and a CC BY licence cannot be withdrawn. The other Sketchfab models still said CC BY on 27 December 2026.

Is something of yours here that should not be? Open an issue and we will look at it first.
