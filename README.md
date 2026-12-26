# House LEDs: Window Lights control page

A one-screen control page for the three front-window holiday lights, driven by a
Raspberry Pi B+ running Falcon Player (FPP). It replaces day-to-day use of the FPP
interface with big buttons.

- **Christmas show:** starts the `Christmas` playlist on repeat.
- **All off:** stops the playlist and switches off all seven overlay models.
- **Scenes:** Candy cane, Red & green chase, Warm twinkle, Vintage bulbs (C9), Classic (red tops, green bottoms), Flipped.
- **Color each strip:** tap strips on the window picture, then a color.
- **Playlists page:** create (from a Christmas starter, a lights-off playlist, or empty), copy, edit, reorder, play and delete playlists. Any WLED effect can be added and its settings changed.
- **Schedule page:** add, edit, reorder and turn off entries: days, sunset or clock times, dates (every year if you like). It warns when a scheduled playlist never switches the lights off, and can fix that.
- **Status:** whether FPP is reachable, what is playing, and the next scheduled playlist.

## The setup it expects

| Thing | Value |
|---|---|
| Output | PiHat DPIPixels, port 1, 114 pixels (six virtual strings of 19), GRB, 30% |
| Overlay models | `All-Windows` (1-114), `W1-Top`, `W2-Top`, `W3-Top`, `W3-Bottom`, `W2-Bottom`, `W1-Bottom` (19 each) |
| Playlist | `Christmas` |
| Layout | Facing the windows from inside: window 3 far left, window 1 far right next to the control box |

Model names, the playlist name and the scenes are at the top of the `<script>` in
`index.html`, under "Your setup".

## Running it from the PC (for now)

Needs Python 3 (`py --version` on Windows).

```
cd C:\Users\cceli\Documents\Development\House-LEDs
py serve.py <Pi IP address>
```

- On this PC, open <http://localhost:8080>.
- On a phone on the same Wi-Fi, open `http://<this PC's IP>:8080` and add it to the home screen. Windows may ask to allow Python through the firewall; allow it on private networks.

The page only works while `serve.py` is running. Moving it onto the Pi, so it works
with the PC off, is the next step (see below).

## How it talks to FPP

All calls go to FPP's REST API:

| What | Call |
|---|---|
| Status | `GET /api/fppd/status` |
| Effects and their settings | `GET /api/overlays/effects/` and `GET /api/overlays/effects/<name>` |
| Run a command (effects, colors, off, play, stop) | `POST /api/command` with `{"command": "...", "args": [...]}` |
| Playlists | `GET /api/playlists`, `GET`/`POST`/`DELETE /api/playlist/<name>` |
| Schedule | `GET`/`POST /api/schedule`, then `POST /api/schedule/reload` |

FPP keeps all the data, so its own site always shows the same playlists and schedule.
Both pages re-read FPP just before saving and refuse to overwrite a change made
somewhere else in the meantime.

**All off** runs FPP's "Stop Effects" on all seven models, which blanks them and then
disables them. **Settings and diagnostics → Check effects and palettes** lists missing
models and the exact settings each scene will send.

Checked against FPP 10.6's source code and its own playlist and schedule code, not yet
on the real Pi.

## Next steps

- [ ] First test on the real Pi; fix anything specific to this FPP version
- [ ] Host the page on the Pi itself (as an FPP plugin) so the PC isn't needed
- [ ] More holidays (Halloween, July 4th, Valentine's)
