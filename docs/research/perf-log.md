# Performance log

What was tried, what it gave, what did not help. Newest part last. Mac M4, 1512x893 at pixel ratio 1.5 (2268x1339), quality 2, in a perf slot unless a line says otherwise.
Many agents change the city at the same time, so numbers from different hours do not compare. A/B runs here use a frozen copy of the sources and alternate A, B, B, A.

## 24 December 2026: where the frame goes

**The "5.7 ms of render" was mostly waiting for the GPU.** Chrome trace, route knowledge, flat out: 6.5 ms a frame on the main thread, of which 4.1 ms is
`CommandBufferProxyImpl::WaitForToken`. A CPU profile books that wait under `writeBuffer` (45 %) and `writeTexture` (32 %), because those calls need transfer memory first.
(That route turned out to stand still, see below; the finding is about waiting and does not depend on it.)
Capped (the runs were set to 100 and 60 frames a second, but the clock gave about 47 to 55, see below) the wait is 0 and `render` costs 2.0 ms for 190 draws: about 10 microseconds a draw, not 20 to 25.
My first reading ("uploads cost 77 %") was wrong; the uploads themselves cost about 0.1 ms. `npm run perf` now measures the main thread in a capped stretch and prints the wait apart.

**GPU time of each pass** (timestamps in every pass; passes overlap on this GPU, so the cost of one is its end minus the end of the one before). Plants were missing in this run.

| ms a frame | start | bridge | knowledge |
|---|---|---|---|
| main pass, 4 samples | 3.73 | 4.17 | 4.42 |
| near shadow map, every frame | 0.91 | 0.76 | 3.31 |
| lake mirror, 907x536 | 1.48 | 1.60 | 0 |
| glow (9 passes) and film curve | 0.52 | 0.52 | 0.58 |
| middle shadow map, averaged | 0.00 | 0.01 | 0.15 |

**Switching parts off** (flat-out frame time, one or two rounds each; differences under 0.3 ms are noise):

| | start | bridge | knowledge |
|---|---|---|---|
| all | 6.72 | 5.88 | 6.43 |
| no sun shadows at all | 5.45 | 4.85 | 4.71 |
| no soft edge in the near map | 6.58 | 5.75 | 5.83 |
| no haze | 6.50 | 5.59 | 6.11 |

On knowledge, standing: ground 2.2 ms, towers 1.6 ms, 2 samples instead of 4 1.5 ms, pixel ratio 1.0 instead of 1.5 1.4 ms, glow 0.5 ms.

**Heap**: 533 MB after a collection (630 before), 436 MB of it typed arrays. Nearly all are copies of data that is already on the GPU: plants 131 MB of texture
sources (`Veg.d.col`, `impCol`, `dat`, `impDat`, `verts`), mesh geometry about 100 MB that has been drawn, ground lookup texture 17 to 34 MB, surface tiles 12.6 MB (needed by physics).

## Tried

| change | result | kept |
|---|---|---|
| Let go of the main-memory copy of static geometry 4 s after its upload (`Engine.lean`) | 87 and 113 MB let go during the proof pictures; start, air and bridge, day and night, equal within a control pair. A geometry that is disposed and drawn again gets no draw call and is named in `engine.lost`; tested by force, 0 GPU errors. | yes, d84c169 |
| Keep the still casters of the near shadow map in a map of their own, redrawn every 1.5 m | The pass fell from 3.12 to 1.02 ms at Knowledge City and from 1.23 to 1.06 at the start, pictures equal, but the frame did not get faster. Two runs by turns, mean ms: 7.06/7.10, 8.10/8.21, 6.93/7.07, then 6.96/6.96, 7.13/7.14, 8.18/8.20. Probably the pass overlaps the pixel work of the frame before; not tested. | no |
| Discard the 4-sample colour and depth after the resolve (`storeMultisampledColorBuffer`, `...DepthBuffer: false`; three.js stores them by default) | Two runs of A/B/B/A: 7.36/7.38, 6.92/6.69, 7.72/7.57 and 5.75/5.70, 6.04/6.08, 6.65/6.58 ms. The gain of the first run did not repeat. | no |

## Three faults in the measuring itself

1. **Route knowledge stood still** until 24 December 2026, 04:38 UTC: no road within 120 m of its start, and the tool said nothing. Every "ride" there before that is a standing view.
   The tool now stops with an error, prints the metres ridden, and starts on Knowledge City Road.
2. **Frames cannot be paced by skipping callbacks.** A flat-out headless Chrome that skips a frame falls back to 16.7 ms callbacks, so "at most 120" gave about 55 a second, and
   "missed 61 %" on every route was the clock. The browser's own display clock is 60 Hz. A timer on a fixed grid does reach 120 (empty page: median 8.3 ms, p99 10.0).
3. **The heap reading includes garbage.** At the start view 521 MB fell to 303 after a forced collection. The game makes about 0.5 MB of garbage a frame, most of it in `traffic/sim.ts` `think` (83 KB).

## Hitches: every frame over 33 ms, one 9 s ride per route (profiler on, machine load 37)

First use of a material is the cause of most, and most come in the first 1.2 s: bridge 94, 40 and 168 ms, hitec 54, 46 and 39, mindspace eleven, among them 501 ms (27 new materials in one
frame) and 314 ms right after it, outside JavaScript. No landmark was built and no reflection face drawn in any of them.
The plain `renderer.compileAsync(scene, camera)` prepared for the canvas and not for the 4-sample target of the scene pass; `src/core/warm.ts` replaced it.

## Far shadow map out of date after a jump (332343a)

The far map was drawn on arrival, before the plants' shadow list was filled, and then kept until the rider had gone 45 m. At the bridge 2,857 and 4,176 pixels were too bright against a
forced redraw. It is now drawn again when its casters change, looked at every 30 frames. Five stops: 0 pixels. A 12 s ride draws it as often as before (7 times in 83 m, 7 in 84 m).
The first version only counted the children of the scene and missed the trees, which are one mesh whose number of instances changes. Pictures taken right after a jump before this commit can
lack distant shade.

## Landmarks in pieces, and `Engine.prepare`

What is proven by counting (no timing): every mesh of near() and close() of all landmarks has the same hash with the old loader, the new one, and with the cable bridge, Cyber Towers,
knowledge-city-west and mindspace-south cut into pieces. After a landmark has come in, nothing is compiled for the picture any more; before, the rails of the bridge and the pictures of
Inorbit stopped a frame. The glass can show an old reflection after a jump while the rider stands still: the reflection cube is renewed after 12 m or 900 frames (`mats.ts`, mirrorStep).

## The "before" of 24 December, 15:44 to 15:53 (mains, machine load 2, 8, 19; three runs, medians; world of 12:12, loader c0527ce)

| flat out, 1512x893 at 1.5 | p50 | p95 | p99 | longest of each run | GPU | main thread | draws | triangles | heap kept / highest |
|---|---|---|---|---|---|---|---|---|---|
| start | 5.8 | 16.5 | 24.7 | 46, 69, **579** | 7.9 | 3.2 | 256 | 2.90 M | 368 / 704 MB |
| bridge | 5.0 | 14.3 | 21.8 | 26, **889**, 47 | 7.2 | 2.4 | 263 | 2.76 M | 384 / 680 MB |
| lake | 5.0 | 16.4 | 23.3 | 32, 40, 29 | 8.0 | 2.7 | 176 | 2.33 M | 394 / 935 MB |

Paced at 120 Hz the share of missed ticks was 3.9, 1.3 and 1.2 %; the clock alone misses 0 to 1.7. The two giant frames came in runs where "ready" took 6.9 s instead of 5.3 to 5.7 s: see "Cold start".
Battery and mains do not compare: the 7.3 ms (battery, load 28) and the 5.9 ms (mains, load 7) of noon are the same game.

## Flat-out p95 and p99 are not what a player sees

Flat out, the browser sends off two or three frames and then waits for the GPU, so the callbacks of the main thread come in bursts. Time stamps at the end of the pass that fills the canvas, on the
same ride from the start: callbacks p50 5.6, p95 16.6, p99 22.1 ms; finished pictures p50 7.3, p95 10.3, p99 11.6, one of 1,058 over 16.7 ms. An earlier claim of mine, p99 "18.9 to 21.1 before,
13.9 after", compared two tools and two power sources and proves nothing.

## The ten longest frames of the ride start, Inorbit, bridge (mains, load 4, flat out)

0 to 600 m: 35, 26, 26, 25 ms and six of 24; 560 to 1,200 m: 36, 30, 29, 29 and six of 27 to 28. In every one the main thread waited for the GPU, inside `writeBuffer`, `setPipeline` or the draw of a shadow map. No new material,
one ground tile (1 MB) in one of them, one block of buildings in another, no garbage collection. So with warm shaders there is no hitch left to remove on this ride; what is left is GPU load. A profile cannot say more
than that the wait was for the GPU.

## Cold start: what a first visitor meets

No shader is compiled yet, neither by the browser nor by macOS. Tested with a fresh profile and one number in every shader changed by a millionth; no cache was deleted.

| start, mains, one ride each | ready | longest frames after it |
|---|---|---|
| warm | 6.8, 6.4 s | 55, 53 ms |
| cold | 26.9, 26.3 s | 1505, 714, 514 and 1484, 839, 682 ms |
| cold, the finished build of 15:47 | 26.7 s, 21.4 of it one frozen first frame | not measured |
| cold, all pipelines beside each other | 15.9, 17.6 s | 62, 62 ms |
| cold, first view first, the rest after ready (load 58) | 12.6, 14.9 s | 63, 63 ms |

- 113 pipelines, 95 of them made at once in the first frame, one after another. Such a call returns immediately, but the GPU process does nothing else until it is done, and the picture stops a little later.
- Each costs 0.06 to 0.82 s by itself, 36.6 s in sequence, 6.8 s side by side, 10.0 s four at a time (load 34). Picture 63 pipelines and 23.6 s, lake mirror 21 and 8.5 s, sun shadows 14 and 2.7 s, the rest sky and screen.
- The main thread idles 2.0 to 2.3 s while the systems load and 0.6 to 0.8 s during the tiles, and nothing is compiled in the first 6 s.
- The frame of 53 to 63 ms at 0.78 s after ready, warm or cold, was the end of the loading screen's map worker: with `terminate()` made to do nothing it was gone, with the cover left in the page it was not.
- What is put off shows: grass and overhead cables came 4 to 5 s after ready, and at 5.5 s two building blocks were missing for 0.3 to 0.4 s, because their fading material was first made when the fade began.
- Dropped: one material for the far buildings and their fading twins. It would save about 0.3 s once and put a discard into every far building for good.

## Tried since noon and dropped

| change | result |
|---|---|
| Keep pipelines of a landmark that has gone | Mindspace, mains: 102 and 140 ms without, 136 and 139 with |
| Shadow and mirror pipelines beside the ride, with a warm cache | no gain; with a cold one it is the remedy above |
| Shadow maps turn with the sun in steps of an angle | trades crawling edges for flicker |
| Far shadow map redrawn faster while the clock is skipped | no gain, 4.5 times the redraws |

## Cold start, second round (24 December, 20:42 to 21:40, mains, machine load 4 to 24)

What it does now: all pipelines are asked for together, and the loading screen waits for everything solid and its shadow; grass, cables and what is only in the lake's mirror follow in the ride.
`?beside=0` is the old way.

| "ready" in s, by turns in both orders | old way | beside |
|---|---|---|
| start | 25.7, 25.2, 25.0 | 13.4, 12.9, 13.7 |
| bridge | 27.6, 26.0, 24.8 | 13.3, 13.3, 15.2 |

The last of each is with the picture boards of landmarks behind the loading screen too. Longest frame after "ready": beside 32 ms at the start and 43 ms on the bridge in that state;
old way 480 to 744 ms and more: until 21:45 the tool ended a ride in the middle of a stop and did not count it, and at load 45 one callback of the old way took 3.5 s right after "ready".

- **The cold test itself was wrong until 20:52.** It changed one number in every shader by 1 to 10 millionths. A shader counts with 32-bit numbers, which have only about a hundred values in that
  range, so after two dozen runs some "cold" starts met shaders of an earlier one: the bridge read 9.3 s where 25 to 28 is right. Now three numbers change, each by its own amount.
- **Shadows were late in every trial before 17:00**, up to 9.7 s, and I had not reported it: a shadow map has an empty list of colour textures, not none, and my rule took that for "not in the picture".
- Small shadow casters were never compiled ahead: the key for "one of every kind" left out where an attribute lies in a shared buffer. Riders first appear in the last frame before "ready".
- The stop of 70 to 80 ms at the first picture on the bridge was **not** the put-off pipelines (beginning them one by one changed nothing: 78 and 76 ms). A profile showed work done once: where people walk
  (28 to 37 ms) and the picture boards of a landmark (16 ms and 10 ms of upload). Behind the loading screen it is gone: 39 and 36 ms.
- That waiting cost 0.7 s on a warm start, where nothing needs it. So a browser that knows the shaders gets 0.4 s of play without drawing instead. Warm, two rides each: share of missed ticks start 8.0 and 7.5 %
  the old way, 7.3 and 9.0 beside; bridge 7.2 and 7.4 against 6.4 and 6.5; longest frame 45, 37 against 34, 43 and 91, 108 against 43, 52 ms.
- "systems" took 20 s in the afternoon only because the machine was busy (load 42 to 145); at load 4 to 16 it is 3.4 to 4.0 s either way.
- No list of missing shaders shows what has not been *built* yet. Pictures held exactly at "ready" did: a sign, a wall and a railing within 60 m came in during the next 5 s, the old way also the hedges and
  the real trees. Landmarks within 60 m are now built first and waited for.
- That change made the glass beside the bridge black at "ready" for one version: what glass mirrors is drawn once behind the loading screen, before its own shader was there. It now waits. And a name pattern
  with "cable" in it, meant for the overhead wires, let parts of the cable bridge come late; now a list of whole names. Bridge, "ready" against 5 s later: 35.9 % of the picture the old way, then 3.7, 1.2 and
  0.0 % (largest difference 6 of 255). At the start 6.5 %, looked at: people changing places (the old way too), grass, a facade far away.
- **The tool had a second hole until 22:10**: time stamps give the time between pictures, so the stop between "ready" and the first finished picture was in no number. It showed because rides the old way were
  56 to 73 m long instead of 84. "Longest" now counts from "ready"; every value for it above this line is a lower limit, for both ways. What it is on a cold start beside is not measured yet with this tool.
- Warm, bridge, two pairs by turns (beside, old, old, beside), 22:12, load 14 to 19, one state of the world, `beside=1` on by default since: missed ticks 5.9, 6.0 against 12.2, 9.7 %; longest 33, 57 against
  281, 275 ms, both at the first picture; p99 21.8, 18.2 against 27.8, 30.7; "ready" 7.8, 11.5 against 6.9, 5.9 s (the last ride beside had to make 24 shaders anew). One pair at the start, 21:59: missed 5.0 and 5.0 %.
- A single bridge ride beside at 22:00 missed 16.4 % (old way 9.4 %); not seen again in the two pairs above. Cause unknown; buildings were being baked at that time.
- **The cold run with the corrected tool** (24 December, 22:30, load 16 and 17): "ready" 17.4 s at the start and 16.2 s on the bridge; first finished picture 57 and 40 ms after "ready", nothing later than that,
  85 and 84 m ridden of 84, nothing missing in the list. So the goal of 50 ms is missed by 7 ms at the start, once, at the first picture. 102 and 104 pipelines.
- **A second visit is fast as long as no shader has changed.** The same visitor three times (bridge, 24 December, late evening): from "asked" to "compiled" 21.9 s, then 1.0 and 1.1 s. All other times of that run
  are worthless, the machine was slow ("asked" after 12 to 15 s instead of 7). It fits the warm start of 11.5 s at 22:13: src/sky/dome.ts, whose fog is in every shader of the picture, had been saved 16 s before.
- **Dropped:** the ride by stretches of 25 m and the start picture of the same evening (38 % missed, GPU 16 to 24 ms, 7.6 % of the picture different). A facade shader was broken in the tree at that time
  (`dFdx is not defined`, src/build/facade.ts), so they say nothing. To be repeated.
- My slip: for about a minute at 22:24 src/core/main.ts had a name twice and no page could start. Since then changes to shared files are written into a copy, checked, and moved in.

## Without a browser (25 December, on battery)

**Sixteen new landmarks.** Counted offline: every place built in node by its own code, every street walked in steps of 15 m (37,050 points). The new ones are guessed as the buildings in the owner's pictures, each at the
ceilings of src/landmarks/README.md (45k near, 25k close, 3 and 3 draws).

| landmarks alone, triangles / draws / buffers in detail | today | 16 more | 16 more with `?lmplan=1` |
|---|---|---|---|
| start | 399k / 53 / 22 MB | 699k / 81 / 38 MB | 433k / 70 / 21 MB |
| Main Road at Mindspace | 256k / 50 / 13 MB | 388k / 70 / 18 MB | 388k / 70 / 18 MB |
| worst point of all streets with 16 more, (-274, 473) | 301k / 47 / 16 MB | 878k / 90 / 49 MB | 422k / 69 / 21 MB |

- The budget is 400k and 60 draws. It is used up at the start today. With sixteen more it would be broken at 9.6 % of all points and everywhere on the first 1.2 km from the start.
- Building a place for the first time takes 3 to 4 times as long as when the code is warm: 20 to 82 ms for the large ones. Today each place that comes in works 2 ms a frame **of its own**, so several at once add up;
  after a jump that would be up to 14. One single piece is too long: the first of Mindspace south's close parts ("12A path 0"), 10 to 13 ms; the next longest are at 5 ms.
- `?lmplan=1` (src/landmarks/plan.ts, off until it has been looked at): one place at a time, what the rider sees best first, a limit on all triangles together, each mesh uploaded in a frame of its own. For today's 29 places
  the limit changes nothing at any point. With 16 more it holds something back at 8.3 % of the points: in half of them the nearest is over 318 m away, in one of ten under 186 m, never under 60 m.
  tests/landmark-plan.test.ts rides 260 km at 14 and 25 m/s: at most 470k triangles, nothing comes back within 5 s of having gone.
- Tried and dropped: always in detail within 130 m (591k round RMZ Spire, at 90 m still 483k); ranking by size over distance squared alone (large towers at 100 m pushed out a foot bridge at 70 m); without a rest
  after giving way, places at the limit came and went 27 times in 74 rides.
- Not known: what 300k triangles cost the GPU here, and how a place looks when it changes from massing to detail at 200 m instead of 450. Draws are not limited: the massings of 40 places are 40 draws. One mesh for all
  massings would make about 3 of them (they share material and layout); not begun.

**The most expensive pipelines**, each built by itself, ms (24 December, 21:58, before `cloth=1` became the default; 36.2 s in all for 108): facade 814, facade-fade 756, ground 676, ground-deck 639, props 606 and 603,
people-far 574, cable-bridge paint 568, props-cut 562 and 560. By kind: picture 23.6 s, lake mirror 9.3, shadows 2.3, screen 1.1.
- Made twice for no reason of the picture: props and props-cut (each draw reads another column of one shared buffer, and every offset is a pipeline of its own), five transparent two-sided materials (three.js draws back
  faces first, with two draws as well), city-solid (the cranes on the towers are the only instanced mesh with it; again in the mirror).
- Seven materials are only for cross-fades, 3.6 s: nothing fades behind the loading screen.
- `?few=1` (off until it has been looked at) takes on the first two and lets the cross-fades come after "ready". Expected from the list: 7 to 8 pipelines fewer, and about 5.5 s of building less before "ready", which at the
  3.7 at a time seen until now would be about 1.5 s of waiting. Expected, not measured.
- Left alone: ground and ground-deck are two shaders on purpose (what one never shows is left out of it, for the GPU).

**Landmarks: 400k kept, with two rules above the limit** (25 December, counted in node, not in the game; not in src yet). 51 places: the 31 that have a model today, and 20 of the owner's places still without one, at the
ceilings (45k near, 25k close), centres and radii from the outlines (guess: which buildings each takes over). The rules: no plain massing within 120 m; none turns from massing to detail or back in the picture within 150 m.
- Rides through all streets (74 rides, 93 km at 14 m/s and 167 km at 25 m/s, one place built at a time, a machine twice as slow): both rules hold, but for one place in 260 km that comes at 138 m (iLabs, at 25 m/s).
- What cannot be kept under 400k is one area, the crossing beside RMZ Spire (17.4330 to 17.4340, 78.3845 to 78.3855): up to 517k at 14 m/s and 539k at 25; over 400k in 0.8 and 0.7 % of the time. The 120 m rule alone makes 455k
  at (177, 449): Mindspace south 70k, Vega 45k, ITC Kohenur 45k, Knowledge City west 44k and east 43k, Inorbit 39k, Spire and Abhra 31k, tube bridge 24k, Tech Park 23k and its data centre 14k.
- With 470k the peaks are the same (the rules make them), but the rides are over 400k for 20 % of the time.
- Close parts still come in the picture at the distance their builder chose, 100 to 163 times in those rides. The rule is read as massing against detail; close parts are not held to it.
- First try, dropped: a place that had just been built had a narrower right to stay than the one that called for it, and up to 175 places came and went within 5 s. Now 13 and 38, still to be looked at.
- Trial and scripts: .run/perf-lm/ (plan2.ts, ride2.ts, floor.ts; git-ignored). src/landmarks/plan.ts is still the older plan with 470k and without the rules.

**Landmarks: the plan is in the game, 400k, on by default** (25 December, 12:35, counted in node on battery: no frame time and no picture yet). `?lmplan=0` is the way back, `?lmplan=470` another limit. 70 places.

| rides, 93 km at 14 m/s | triangles p50 / p95 / most | over 400k | draws p50 / p95 / most | builds a second |
|---|---|---|---|---|
| without a plan (`lmplan=0`) | 150k / 714k / 976k | 26.9 % of the time | 122 / 138 / 149 | 0.06, up to 3 places at once |
| new, 400k | 150k / 391k / 459k | 0.8 % | 8 / 30 / 38 | 0.06, one at a time |

- At noon, with 46 places: without 123k / 586k / 788k; the plan of the morning (470k, no rules) 434k / 469k, a massing in the picture as near as 67 m; new 375k / 418k; new with 470k 432k / 473k and over 400k for 14 % of the time.
- At the start 762k and 141 draws become 369k and 27; Knowledge City Road 763k / 142 and 367k / 28; beside RMZ Spire 843k / 145 and 370k / 32. All draws are counted, also those behind the camera, which `lmplan=0` does not send.
- What made 400k possible: the rules count metres from the 16 m squares that a massing covers, no longer from the circle round the site. The circles of large sites lie over each other and over the roads; counted from them
  the rules alone needed 516k beside RMZ Spire, counted from the buildings 395k at most (46 places).
- Both rules hold in 260 km at 14 and 25 m/s: nothing turns from massing to detail or back in the picture within 150 m, and what is within 20 m is complete. The rule goes above a place's own shorter `reach`.
- **Not kept:** 400k at a few crossings, where the rules alone ask for more (0.28 % of all points, 0.7 % of the riding time): 456k on Knowledge City Road beside the start, 443k between Vega and the tube bridge, 434k on Mindspace's
  main road, 415k beside Inorbit; 471k at most while riding at 25 m/s. Mindspace south (69k), Mindspace (59k) and Knowledge City (56k) are over their own 45k; Bhooja has 91k.
- The price: at 10.4 % of all points something in the picture stays a massing although it is within its reach, the nearest at 170 m, in half of those points over 301 m. Places that go and come back within 5 s: 16 in 93 km, 39 in
  167 km, all beyond 150 m or outside the picture; each is a build of 2 ms a frame. Outside the picture counts half: at 0.3 it was 46, and one place came in late.
- `massing.ts`: the massings of all places in one mesh per material, 3 draws (the cable bridge paints its own and stays apart). A place in detail has its triangles there folded to nothing, some 36 KB sent when it changes.
  The price: all 109k triangles of the massings go through the vertex stage in every pass, also those behind the camera. To be timed.
- Behind the loading screen the landmarks' own work fell from 1.4 s to 0.4 s in node (47 places), and the screen now waits for everything within 150 m, not only 60.
- Dropped: seconds in hand counted from the speed alone (585k at 25 m/s; now from how fast the rider nears the place); keeping by rule for 6 s what has left the picture; margins only for what is in the picture (a gate came at 149 m
  after a turn).
- Caught while reading three.js: an index marked DynamicDrawUsage is sent again whole in every pass, 0.9 MB each time. It is a plain one with a version instead; the test holds that now.
- On phones (quality 0 and 1) the rules need up to about 450k against limits of 150k and 260k, which are guesses.

## 25 December 2026, light and surfaces (start, 1512x893 at pixel ratio 1.5, quality 2, on battery, one ride each way, new look first)
Old look: `?ao=0&soft=0&shade=0&cut=fabric`. New parts: light from around by direction (`core/around.ts`), soft shadow edges, matt cloth and hair (`people/fabric.ts`), patch under the bike, contact shading (`core/ao.ts`).

| all new parts, with contact shading | gpu ms new / old | flat ms new / old | p50 ms new / old |
|---|---|---|---|
| full form, six steps | 11.85 / 9.31 | 8.61 / 8.37 | 9.27 / 8.69 |
| cheaper form | 16.67 / 8.75 | 9.83 / 9.21 | 15.11 / 8.54 |
| cheaper form, same build again | 9.06 / 9.52 | 8.42 / 7.89 | 9.12 / 8.67 |

- The second ride is doubtful: its main thread was slower too (traffic 0.59 against 0.40 ms). In the third the old look had the slower main thread. The runs scatter more than the 0.6 ms allowed.
- Contact shading was not shown to fit, so it is off at quality 1 and 2 (`?ao=1`), on at 3, which nobody gets by itself and whose frame time was not measured.
- **Not measured: the default as committed (all parts without contact shading).** The third run was meant for it, but the build before it had failed and the server still showed the older copy.
- Look at the build's answer before a run: a failed build leaves the old copy in place without a word.

## 25 December 2026, 12:47 to 13:07: where triangles and uploads go (quality 2, on battery, builders at work); nothing on by default
Counted in the page (`.run/perf-final/who.mjs`, `up.mjs`, git-ignored; counts hold, their times do not, they ran in a gpu slot):
- A picture at the start: main 1156k triangles, near shadow map 395k in every frame, middle map 159k on average (every third frame), glass reflection 25k. At hitec 982k, 413k, 197k. Largest: massings of all places 115k in the
  main pass, plants in the near map 79k at the start and 234k at hitec, whole landmark sites in the near map (Mindspace south 66k, Knowledge City 51k and west 39k, Tech Park 33k).
- Uploads: 2.4 MB of buffers in every frame (budget 2 MB): props 1.0, props' shadow list 0.38, grass 0.25, plants 0.22, far plants 0.19, plants' shadow list 0.17, cables 0.15. three.js sends a buffer marked DynamicDrawUsage whole
  in every pass, changed or not. Long frames often stand in `writeBuffer` (up to 15 ms), which is also where waiting for the GPU shows, so that alone proves nothing.
- Trials: `?once=1` (core/engine.ts) sends such a buffer only when its version has risen; `?veg=cull` leaves plants out of the near map that it cannot see (node count: 90k to 44k at the start, 240k to 96k at the bridge).

| start, 5 s, one ride each, both trials together | p50 | p95 | p99 | longest | flat | gpu | triangles, most |
|---|---|---|---|---|---|---|---|
| with | 8.15 | 9.48 | 23.7 | 37.9 | 7.79 | 7.60 | 2.95 M |
| without | 8.35 | 10.0 | 20.9 | 31.3 | 7.55 | 7.59 | 2.99 M |

- So no gain beyond the noise, p99 rather worse, and no pictures were taken: both stay off. Not measured: hitec (234k plants in the near map, where `cull` should count most), knowledge, bridge, and each trial by itself.
- Measured again 25 December, 13:17; **both stay off**, as lit spots at dusk differ and the cause is not found. One ride of 4 s each, battery, machine load 17:

| both trials together | p50 | p95 | p99 | longest | missed % | gpu | render on the main thread |
|---|---|---|---|---|---|---|---|
| start, without | 8.37 | 10.41 | 17.1 | 31.8 | 3.29 | 8.43 | 2.74 |
| start, with | 8.40 | 11.01 | 15.1 | 24.7 | 2.52 | 7.85 | 2.11 |
| hitec, without | 8.93 | 12.21 | 17.7 | 40.1 | 5.42 | 8.09 | 2.04 |
| hitec, with | 8.94 | 10.43 | 14.3 | 36.7 | 1.68 | 8.29 | 1.52 |

- One ride each, and the earlier run at the start had p99 the other way round, so the gain in p99 is not proven; the time in render is lower both times. The goal, p99 below 12, is not reached.
- Pictures (start, hitec, Bhooja at 16:24, hitec 17:30, Bhooja 18:36, one page without reload, traffic and people off), mean difference of 255 with both flags, in brackets between two pictures without: 0.01 (0.07), 3.9 (5.9), 0.2 (2.1),
  6.0 (3.0), 1.7 (0.5). So at 17:30 and at dusk it is more than between the two without. The difference pictures of these two show it on leaves and grass (wind), none on the shaded ground, and at dusk on a few small lit spots: the mean of
  seven such spots lies at most 8.8 outside the two without flags (4 allowed). Looked at side by side: Bhooja 16:24 and hitec 17:30, nothing missing; the others by numbers only.
- Not pictured: things knocked over, grass at a rolling wheel, plants coming in during a ride. For them only the code was read: the writers found set `needsUpdate`.
- A box test instead of three.js' sphere for casters: 240k to 227k in the near map at the start, 156k to 103k at hitec. Not built.
- **Open: tests/landmark-plan.test.ts fails** (489k standing at 17.4349,78.3834, 505k riding, allowed 480k). Tried in a copy: shorter head start, none for what is out of the picture, giving way above 470k. All reach 466k standing and
  most 466k at 14 m/s, but at 25 m/s places then turn to detail in the picture at 125 to 149 m, against the 150 m rule. plan.ts is unchanged. The cause is there: Mindspace south has 69k and Knowledge City 56k against a share of 45k.

## 28 December 2026: uploads and plants in the near shadow map (cloud machine without a graphics card: counts only, **no frame times yet**)
Counted on the WebGL 2 path with the draw calls left out, quality 2, free camera riding.

- **`once` is on by default** (src/core/upload.ts; `?once=0` is the old way). Every dynamic buffer in use was compared with what had been sent, some 500 frames each by day and through dusk: none changed without a new version. Of 722 sends of
  the plants' shadow list 22 were needed. So the lit spots of 25 December did not come from here. Only the scorched ground wrote without saying so (src/blast/scorch.ts, repaired).
- **`veg=cull` is on by default** (`?veg=all` is the old way), after a repair: it took the size of a plant from its height alone and left out the turning sun. On the bridge at 17:18 it lost 13 plants in 792 frames, up to 1.9 m inside
  the near map; now none in 772. Pieces of plants in the near map: 3,301 to 1,148.
- **Open, for a real card:** frame times of both (`npm run perf -- --route hitec --ab "once=0&veg=all"`), pictures side by side, the start quality (it asks only for the number of processor cores, never for the graphics chip), and Chrome on
  Windows taking the weaker of two chips.

## 28 December 2026, evening: an RTX 3050 Laptop (4 GB) with a Ryzen 7 7435HS, Windows 11, Chrome 156, 1920x953 on a 1920x1080 screen of 180 Hz
The first numbers from another chip than the M4. Quality 2 draws 2880x1429 there (pixel ratio 1.5 on a screen of 1.0).

- **`once=0&veg=all` against both on**, a ride by turns A, B, B, A: bridge, ticks missed at 120 a second 17.6 and 16.1 % before, 9.0 and 8.7 after; p99 17.9 and 17.3 before, 14.2 and 15.1 ms after; main thread 6.6 and 6.4 before, 5.6 and 5.2 ms
  after. The mean time of a picture flat out did not change (10.5 and 10.7 against 10.3 and 10.3): there the graphics chip is the limit. At hitec no gain in the pictures (12.95 against 12.93 and 13.24).
- **Where the chip's time goes**, standing, one part hidden at a time: hitec 28.0 ms, without the near plants 8.8. Every other part was within 2 ms. Bridge 13.2, without the near plants 9.8, without the near shadow map 11.7, at pixel ratio 1.0 8.8.
- **Shapes of the leaves first** (`leavesDepth` in src/veg/material.ts; `?vegoff=pre` is the old way): hitec 28.0 to 18.0 ms. With **near plants before far ones** (`sort`) as well 17.1. `sort` alone, without the shapes: 24.1. Bridge, both: 13.4 to 11.2.
  What is left of the near plants at hitec: about 3.2 ms for the shapes and 5.2 for the light.
- Frozen pictures, old against new, largest difference of 255 and share of values off by more than 16: hitec 16:24 2 and 0 % (shapes only), bridge 18:18 7 and 0 %, start 16:24 3 and 0 %. Two pictures the old way differ by 1.
- Read in three.js: `context({ invariant: true })` as a material's `contextNode` puts `@invariant` on the position, without which two shaders with the same positions may differ in the last bit and `EqualDepth` leaves holes.

**The ride as a player has it** (28 December, 20:00): a Chrome window tied to the screen of 180 Hz, the bike from the start at 0.8 throttle, interface on, resolution free to adapt, 12 to 13 s from the moment the loading screen goes.
Times between the callbacks of the browser.

| | pictures a second | p99 | longest | pictures over 20 ms in the first 3 s |
|---|---|---|---|---|
| before (db04809), one ride | 81 | 23.9 | 101 | 13 |
| now, three rides | 90, 89, 89 | 18.0, 19.0, 16.9 | 30, 29, 26 | 4, 6, 4 |

- Free camera, one ride each: hitec 76 before, 97 after; start 80 before, 96 and 93 after. These were taken before the last three changes to the loading screen.
- What stopped the ride, each always at the same moment: the look whether the picture is black (95 ms, 1 s into the ride), the interface painted for the first time when it came in from opacity 0 (75 ms, 1.6 s), the picture boards of
  the tube bridge (40 and 75 ms, 11 s). In all three the main thread was idle: the time went by in the browser's GPU process, so a CPU profile shows nothing. A log of what was sent there just before did.
- The price: "ready" 14.5 to 14.8 s instead of 12.7 (warm).
- Frozen pictures against db04809, traffic and people off: start 16:24 0.001 % of the values off by more than 16, bridge 18:18 0.006 %.
- **Tried and dropped:** sending geometry to the chip a little each frame before it is first seen (start: longest 63 ms with it, 49 and 44 without); discarding the samples after the resolve (11.2 against 11.2 ms, bridge); near
  ground tiles first (`gsort`, no difference). Pass times at the bridge: main pass 7.45 of 7.94 ms.
- **Not done:** the main thread takes 6.8 ms a picture here, spread over many small things, so 180 a second is out of reach on this processor; 90 is what the resolution aims for. Loading: branch with a fourth building worker, no gain in "ready" shown.

## 29 December 2026: over the seam between HITEC City and Gachibowli, on the RTX 3050 Laptop (Windows 11, WebGPU, 1920x953, screen of 180 Hz)
`tests/seam-smooth.mjs`: a real Chrome window, the bike itself, interface, traffic and people on, resolution free to adapt, 24 s a ride, processor at 5 % before. `at the seam`: within 60 m of it.

| ride | pictures a second | p99 | longest | over 20 ms | at the seam: pictures a second, longest, over 20 ms |
|---|---|---|---|---|---|
| Gachibowli flyover, west (first ride after the start, and once more) | 99, 106 | 16.7, 16.7 | 39, 22 | 6, 4 | 99, 22, 2 and 108, 22, 2 |
| Old Bombay Road, east | 96 | 16.7 | 33 | 4 | 96, 22, 3 |
| DLF Road, west | 98 | 16.8 | 33 | 14 | 103, 33, 12 |
| inside Gachibowli | 103 | 16.7 | 22 | 3 | |
| inside HITEC City, two rides | 96, 93 | 16.8 | 23, 22 | 9, 14 | |
| before the join (c11e337), inside HITEC City, three rides | 92, 99, 98 | 16.7 to 16.8 | 44, 28, 33 | 10, 7, 11 | |

- "ready" 17.9 s, before the join 17.3 s, both with a fresh window and the shaders known.
- **With other work on the machine the same rides stop for 100 to 167 ms**, on DLF Road just behind the seam three times. Five and two rides on a quiet machine had none over 39 ms. A Gradle build on all cores makes Chrome draw one picture a second; the test then refuses to give numbers.

## 29 December 2026, later: over the seam between HITEC City and Kondapur, same machine and test

| ride | pictures a second | longest | at the seam: pictures a second, longest |
|---|---|---|---|
| Gachibowli-Miyapur Road, north | 102 to 105 | 50 to 106 on the first pass (Sarath City mall, 130 m before the seam) | 107 to 113, 17 to 22 |
| road to Kukatpally, north | 104 | 28 | |
| inside Kondapur | 96 | 44 (one) | |

Inside HITEC City, one after the other: whole city 90 pictures a second, `areas=hitec` 91, before the join (c11e337) 87. Graphics memory of the machine 2,347 MB with the whole city, 2,041 with HITEC City alone, of 4,096; the engine counts 959 and 872 MB.

- **Open:** the long picture by the mall. It comes on the first pass only; `areas=hitec` and the old version have one of 39 ms there. The main thread is idle, no special upload just before it.

## 29 December 2026, night: over the seam between Kondapur and Hafeezpet, same machine and test, four areas loaded

| ride | pictures a second | p99 | longest | at the seam: pictures a second, longest |
|---|---|---|---|---|
| road to Miyapur, north, first pass (two starts) | 119, 118 | 16.6 | 56, 44 | 123, 28 and 121, 17 |
| the same again without loading anew | 111, 110 | 16.7 | 22, 28 | 112, 22 and 112, 28 |
| link road, north | 99 | 16.7 | 28 | 101, 22 |
| inside Hafeezpet | 91 | 16.8 | 22 | |
| inside HITEC City | 95 | 16.7 | 45 | |

"ready" 18.5 to 20.0 s; with two areas it was 17.9. 21 crossings of the western and of the northern seam leave nothing behind: 533 to 534 MB and 538 to 537 MB of memory in the page (after 6 and after 21, `GPU=1`).

## 29 December 2026, 04:00: Erragadda joined in the east (22,556 more houses), same machine and test, five areas loaded

| ride | pictures a second | p99 | longest | at the seam: pictures a second, longest |
|---|---|---|---|---|
| Allapur Road, east, three rides | 112, 112, 103 | 16.6, 16.6, 16.7 | 78, 33, 28 | 107, 78; 107, 33; 98, 28 |
| road to Borabanda, east | 106 | 16.7 | 28 | 105, 22 |
| highway under the Red Line | 107 | 16.6 | 17 | |
| Moti Nagar Main Road | 110 | 16.7 | 28 | |
| inside HITEC City, three rides | 91, 91, 92 | 16.8, 16.8, 16.7 | 128, 44, 28 | |

The 78 and 128 ms came once each and not again in two more rides; the cause is not known.

**The start.** With the new area "ready" went from 18.5 to 20.0 s up to 25.2 s. Three things held it up, and all of them were there before:
- The third building worker drew the sheet of all shop names (2.5 s) before its houses, and everything waited for that worker. The sheet comes after the houses now.
- `Stream.pump` took two tiles a picture, also those far away, for which nothing is fetched or drawn. 692 of them waited when the houses were up (284 with HITEC City alone), and the loading screen gave up after 4 s with half of them left. Far new tiles go through 96 at a time now.
- The stop lines of all junctions were worked out twice, with exact distances throughout: 1.0 s, now 0.65 s in Node, the same result to the last bit.

"ready" now: 18.0 to 18.3 s in the window, 18.4 s without one (21.9 before); HITEC City alone 15.3 s (16.4 before).

21 crossings of the eastern seam: 701 MB in the page after 6, 702 after 21, geometries 345 and 343 (`GPU=1 ... seam-cross.mjs --memory --east`).

## 29 December 2026, 04:30: what the game asks of the computer (same machine, `tests/power.mjs`)

| | watts of the graphics chip | its load | processor (16 threads) |
|---|---|---|---|
| an empty browser window | 5 | 0 % | 5 % |
| riding, before | 74 | 100 % | |
| riding, now | 57 to 60 | 65 to 67 % | 14 % |
| paused, before | 72 | 99 % | |
| paused, now | 7 | 6 % | 7 % |
| on the map, now | 6 | 0 % | 8 % |
| behind another window, now | 18 | 33 % | 8 % |

- **The screen's own pixels.** Quality 2 drew 2880 x 1429 for a screen of 1920 x 953. Enlarged side by side the picture is no sharper for it, leaves and lettering look crisper without (mean difference 1.9 of 255). Chip at the start 11.5 to 7.1 ms, at hitec 11.9 to 8.9. `?extra=1` or "Draw more pixels than the screen has" brings it back.
- **An even pace.** On a screen of 180 Hz 90 pictures a second are drawn, every second beat, and the chip rests in between (`Quality.pace`). `prefs.frames`: 60, 0 (that), 999 (no limit).
- **Nothing is drawn that nobody sees**: `ctx.rest` while a screen is open, 30 a second behind another window.
- **Trial, off: things that stand still take three.js' short way** (`restStill` in `src/core/upload.ts`; `?rest=1` with it). Of four places compared with `tests/ui-same.mjs` two differed by 1.5 and 3.2 % of the values in one run and by nothing in the next; until the reason is known it stays off. The watts above were measured with it on. `NodeMaterialObserver` refuses it to every material with nodes. Now a mesh marked `static` is worked out anew when it is new, has moved, and every twelfth picture; what all share goes up once per material and pass. Drawing on the main thread 4.63 to 4.25 ms at the start, 4.99 to 4.28 at hitec.
- Left at hitec, of 9.0 ms: plants 2.75, shadows 1.9, glow 0.26, people and traffic 0.26.
- Tried and not needed: the interface itself costs nothing measurable (84 pictures a second with it, 83 without), so its two blurred chips were no brake here. They are gone all the same.
