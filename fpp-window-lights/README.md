# Window Lights for FPP

A visual page for three windows with a row of 19 LEDs above and below each (114 LEDs). Needs FPP 10.6 or later.

- **Effects**: every WLED effect plays on a drawing of the windows. Previews run in your phone or computer, not on the player. Nothing reaches the lights until you press "Play on the lights".
- **Windows**: shows what the lights are doing now, at up to 10 updates a second, only while that screen is open. Six one-tap scenes.
- **Shows**: your FPP playlists, drawn on the windows. Build one from looks picked on the Effects screen, set how long each stays, and turn the lights off at the end. Steps this page can't draw are kept exactly as they are.
- **Schedule**: FPP's own schedule as a week and a list. Warns when a show would leave the lights on.
- **Setup**: checks the LED order, then adds the live view and the light groups that FPP doesn't have yet. Groups you already made for the same LEDs are found by their channels, used as they are, and never changed. You restart FPPD yourself on the regular site.

FPP keeps all the data. The regular FPP site shows the same groups and outputs. Uninstalling removes only what Setup added.

## With a running playlist

- **Play on the lights**: a playlist made of light effects and waits is paused first, because its next step would change the lights. A playlist with a sequence file keeps running behind the look. A look stays on past a paused show's end time.
- **Return to the show**: stops this page's look and resumes the playlist at its next step.
- **All lights off**: stops the playlist and switches off every group on these LEDs. The schedule starts the playlist again at its next start.

## Status

Tested against a stand-in for FPP's web API and against FPP 10.6 source code. Not yet tried on a real player.

## For developers

- `app/core.js` holds the wiring, groups and effect settings. `app/engine.js` runs the effects. `app/app.js` is the page.
- `app/shows.js` reads and writes FPP's playlists and schedule. `app/screens.js` is the Shows and Schedule screens and the scenes.
- Tests: `node --test tests/*.test.js`. `node tests/make-tryout.js <folder>` builds the copy with sample shows.
- `app/effects.wasm` is FPP 10.6's own WLED effect code, built with `wasm-src/build.sh`. That code is WLED's, under EUPL v1.2 or later, with parts from FPP under LGPL v2.1.
