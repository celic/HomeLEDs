// node tests/make-tryout.js <folder>  Builds the copy that runs anywhere, with sample shows and no player.
const fs = require('fs'), path = require('path'), C = require('../app/core.js'), L = require('../app/shows.js'), { sampleState } = require('./sample-state.js');
require('../app/engine.js');
(async () => {
  const app = path.join(__dirname, '../app/'), out = process.argv[2]; fs.mkdirSync(out, { recursive: true });
  for (const f of ['app.css', 'core.js', 'engine.js', 'shows.js', 'calendar.js', 'schedule.js', 'screens.js', 'app.js']) fs.copyFileSync(app + f, path.join(out, f));
  fs.copyFileSync(path.join(__dirname, 'sample.js'), path.join(out, 'sample.js'));
  const wasm = fs.readFileSync(app + 'effects.wasm'), state = await sampleState();
  fs.writeFileSync(path.join(out, 'effects.js'), `/* FPP 10.6 WLED effect code as WebAssembly (EUPL v1.2 or later, parts LGPL v2.1) */
(function () {
  const state = ${JSON.stringify(state)};
  window.WINDOW_LIGHTS = { demo: true, api: async (path, method, body) => window.SampleFpp(state, path, method, body),
    wasm: async () => Uint8Array.from(atob("${wasm.toString('base64')}"), c => c.charCodeAt(0)).buffer };
})();
`);
  fs.writeFileSync(path.join(out, 'index.html'), `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Window lights try-out</title>
<meta name="claude:search" content="A try-out of a light control page. Pick from about 210 WLED effects and watch each one play on a drawing of three windows with LED rows above and below, build shows from them, and schedule the shows on a calendar. Uses sample shows and is not connected to any lights.">
<link rel="stylesheet" href="app.css">
</head>
<body>
${fs.readFileSync(app + 'body.html', 'utf8')}<script src="effects.js"></script>
${['core', 'engine', 'shows', 'sample', 'calendar', 'schedule', 'screens', 'app'].map(f => `<script src="${f}.js"></script>`).join('\n')}
</body>
</html>
`);
})();
