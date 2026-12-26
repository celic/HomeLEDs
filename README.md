# House LEDs: Window Lights control page

A one-screen control page for the three front-window holiday lights, driven by a
Raspberry Pi B+ running Falcon Player (FPP). It replaces day-to-day use of the FPP
interface with big buttons.

- **Christmas show:** starts the `Christmas` playlist on repeat.
- **All off:** stops the playlist and switches off all seven overlay models.
- **Scenes:** Candy cane, Red & green chase, Warm twinkle, Vintage bulbs (C9), Classic (red tops, green bottoms), Flipped.
- **Color each strip:** tap strips on the window picture, then a color.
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
| Command list (effect and palette names, effect arguments) | `GET /api/commands` |
| Run a command | `POST /api/command` with `{"command": "...", "args": [...]}` |
| Model on/off | `PUT /api/overlays/model/<name>/state` with `{"State": 1}` or `0` |
| Model color | `PUT /api/overlays/model/<name>/fill` with `{"RGB": [r, g, b]}` |

Effect names and arguments differ between FPP versions, so the page reads them from
`/api/commands` and fills Speed, Intensity, Palette and Color 1-3 by name. Anything
else is left at FPP's default. **Settings and diagnostics → Check effects and
palettes** shows what was found.

## Next steps

- [ ] First test on the real Pi; fix anything specific to this FPP version
- [ ] Host the page on the Pi itself (as an FPP plugin) so the PC isn't needed
- [ ] More holidays (Halloween, July 4th, Valentine's)
