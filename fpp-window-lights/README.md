# Window Lights for FPP

A visual page for three windows with a row of 19 LEDs above and below each (114 LEDs). Needs FPP 10.6 or later.

- **Effects**: every WLED effect plays on a drawing of the windows. Previews run in your phone or computer, not on the player. Nothing reaches the lights until you press "Play on the lights". The Brightness slider only dims an effect below the limit set for each string in FPP's Channel Outputs; it can't go above it.
- **Windows**: shows what the lights are doing now, at up to 10 updates a second, only while that screen is open. Six one-tap scenes.
- **Shows**: your FPP playlists, drawn on the windows. Build one from looks picked on the Effects screen, set how long each stays, and save. A last step that turns the lights off is added for you and shows only inside the show. Drag looks into a new order (on a phone, by the dots). A step this page can't change says why and is kept exactly as it is.
- **Schedule**: FPP's own schedule as a week or month calendar that draws each show on the windows. A day runs from noon to noon, so an overnight show is one block. Click a day in the month to open its week. Drag a show onto a day. In the week, drag a block to move it, or drag its edges to change the times. Each show has one entry in the schedule: adding it again opens that entry, or makes a separate copy of the show. Extra entries that are already in FPP are kept until you remove them. Sunset is marked, and a year view shows which dates each show runs.
- **Setup**: checks the LED order, then adds the live view and the light groups that FPP doesn't have yet. Groups you already made for the same LEDs are found by their channels, used as they are, and never changed. You restart FPPD yourself on the regular site.

FPP keeps all the data. The regular FPP site shows the same groups and outputs. Uninstalling removes only what Setup added.

## Install

1. On the FPP site, open the Plugin Manager. Pasting an address needs FPP's User Interface Level set to Developer.
2. Paste `https://github.com/celic/HomeLEDs` in the "Find a Plugin" box and install Window Lights.
3. Open Status/Control, then Window lights, then Setup.

FPP copies the whole repository and reads `pluginInfo.json`, `menu.inc` and `scripts/` from its top folder. Everything else in the plugin is in this folder.

## With a running playlist

- **Play on the lights**: a playlist made of light effects and waits is paused first, because its next step would change the lights. A playlist with a sequence file keeps running behind the look. A look stays on past a paused show's end time.
- **Return to the show**: stops this page's look and resumes the playlist at its next step.
- **All lights off**: stops the playlist and switches off every group on these LEDs. The schedule starts the playlist again at its next start.

## Status

Tested against a stand-in for FPP's web API and against FPP 10.6 source code. Not yet tried on a real player.

## For developers

- `app/core.js` holds the wiring, groups and effect settings. `app/engine.js` runs the effects. `app/app.js` is the page.
- `app/shows.js` reads and writes FPP's playlists and schedule. `app/schedule.js` is the Schedule screen. `app/screens.js` is the Shows screen and the scenes.
- `app/calendar.js` works out which days a week or month shows and what plays on each.
- Tests: `npm ci` once, then `npm run unit` and `npm run integration`. The integration tests open the plugin in Chrome on a stand-in for FPP that runs on the same computer. They block every other address, so they can't reach a real player.
- Every push to `main` runs all tests on GitHub (`.github/workflows/test.yml`). When they pass, the plugin's files go to the `release` branch. FPP installs and updates from `release`, so a build that fails its tests never reaches the player.
- `node tests/make-tryout.js <folder>` builds the copy with sample shows.
- `app/effects.wasm` is FPP 10.6's own WLED effect code, built with `wasm-src/build.sh`. That code is WLED's, under EUPL v1.2 or later, with parts from FPP under LGPL v2.1.
