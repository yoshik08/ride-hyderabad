# The interface

Everything in `src/ui`, plain TypeScript and CSS, plus the loading screen in `index.html`.

## The idea

An Indian **kilometre stone**: white, rounded at the top, a yellow cap, black letters. While riding it is the one solid thing on the picture and says which way and how far; in the menu a row of them leads to the other areas (yellow cap: here, green: ride or travel there, grey: a page of its own). Everything else is black, white and that yellow.

- **While riding nothing stands in a box.** Words and numbers lie on the picture over a soft shade at the lower edge, and at the top while there is news.
- **Screens are black and opaque.** The menu leaves the picture free at the right, so that light and weather can be judged while choosing.
- **One typeface, Anek**, by Ek Type of Mumbai, drawn for Latin and Telugu together. Titles and numbers are set wide (`font-stretch`), text normal.
- **A key looks like a key**, wherever it is named: tips, prompts, menu, loading screen. `keyboard.ts` draws the whole keyboard with every action on its key; in the menu a click on one changes it.

## Rules

- **No `backdrop-filter`**, no blur, no shadow that moves. What moves uses `transform` and `opacity`.
- Text is written only when it changes (`Txt`, `Flag` in `dom.ts`).
- A screen that opens calls `hold()` in `index.ts`. That sets `ctx.rest`, and the picture is then drawn only when something in it may have changed (`src/core/main.ts`).
- Tips for the menu stand in `tips.ts`; the ones on the loading screen in `index.html`, because nothing else is loaded then.
- Which names Hyderabad uses for quarters, junctions and roads: `local.json`, made by `tools/areas/names-fetch.mjs` and `names.mjs` from OpenStreetMap. Nothing is copied from Google Maps; bus lines are missing because the open map has two of them.

## Checks

| | |
| --- | --- |
| `node tools/serve-dist.mjs dist -- node tests/ui-look.mjs [folder] [desk or phone]` | a picture of every screen |
| `node tools/serve-dist.mjs dist -- node tests/ui-use.mjs` | uses the interface like a player |
| `node --test tests/ui-*.test.ts` | keys, names, places, day |
| `node tools/serve-dist.mjs dist -- node tests/power.mjs` | watts and load while riding, paused, on the map, in the background |
