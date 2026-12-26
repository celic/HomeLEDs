/* Shared code for the Window Lights pages: your setup, the FPP API, effect lookup, and the page frame. */

/* ---------- Your setup ---------- */
const PLAYLIST = 'Christmas';
// Chain order: W1 top (far right) -> W2 -> W3 top, drop, W3 -> W2 -> W1 bottom. 19 LEDs each, 114 total.
const STRIPS = [
  { id: 'W3-Top',    win: 3, pos: 'top' },    { id: 'W2-Top',    win: 2, pos: 'top' },    { id: 'W1-Top',    win: 1, pos: 'top' },
  { id: 'W3-Bottom', win: 3, pos: 'bottom' }, { id: 'W2-Bottom', win: 2, pos: 'bottom' }, { id: 'W1-Bottom', win: 1, pos: 'bottom' },
];
const ALL = 'All-Windows';
const MODELS = [ALL, ...STRIPS.map(s => s.id)];

// Effect scenes run on All-Windows. Each lists fallbacks in case a name differs on your FPP version.
const SCENES = [
  { key: 'candy', name: 'Candy cane', note: 'Red and white blocks drifting', bar: 'repeating-linear-gradient(90deg,#e0453a 0 12px,#fff 12px 24px)',
    effect: ['Railway', 'Theater', 'Running'], speed: 100, intensity: 128, colors: ['#FF0000', '#FFFFFF', '#000000'], palette: ['Colors 1&2', 'Color 1'] },
  { key: 'chase', name: 'Red & green chase', note: 'Lit LEDs running along', bar: 'repeating-linear-gradient(90deg,#e0453a 0 8px,#2fa660 8px 24px)',
    effect: ['Theater', 'Running', 'Chase 2'], speed: 80, intensity: 60, colors: ['#FF0000', '#00FF00', '#000000'], palette: ['Color 1'] },
  { key: 'warm', name: 'Warm twinkle', note: 'Soft white sparkle', bar: 'linear-gradient(90deg,#3a2a14,#ffb060,#3a2a14,#ffd9a0,#3a2a14)',
    effect: ['Twinkle', 'Twinklefox', 'Sparkle'], speed: 80, intensity: 150, colors: ['#FFB060', '#000000', '#000000'], palette: ['Color 1'] },
  { key: 'c9', name: 'Vintage bulbs', note: 'Old-fashioned C9 colors', bar: 'linear-gradient(90deg,#e0453a,#f08a24,#2fa660,#2f6fd6,#e0453a)',
    effect: ['Twinklefox', 'Twinkle'], speed: 60, intensity: 180, colors: ['#FF0000', '#000000', '#000000'], palette: ['C9', 'C9 New', 'C9 2', 'Jul'] },
  { key: 'classic', name: 'Classic', note: 'Red tops, green bottoms', bar: 'linear-gradient(180deg,#e0453a 0 50%,#2fa660 50%)',
    fills: { top: '#FF0000', bottom: '#00FF00' } },
  { key: 'flipped', name: 'Flipped', note: 'Green tops, red bottoms', bar: 'linear-gradient(180deg,#2fa660 0 50%,#e0453a 50%)',
    fills: { top: '#00FF00', bottom: '#FF0000' } },
];

const SWATCHES = [
  ['Red', '#FF0000'], ['Green', '#00FF00'], ['White', '#FFFFFF'], ['Warm white', '#FFB060'],
  ['Gold', '#FFA000'], ['Blue', '#0040FF'], ['Off', '#000000'],
];

/* ---------- FPP connection ---------- */
const store = {
  get(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
};
let host = store.get('fppHost');
const base = () => !host ? '' : (/^https?:\/\//.test(host) ? host.replace(/\/$/, '') : 'http://' + host);

function log(line) {
  const el = document.getElementById('log'); if (!el) return;
  el.textContent = `[${new Date().toLocaleTimeString()}] ${line}\n` + el.textContent.slice(0, 8000);
}

async function api(path, method = 'GET', body) {
  const opts = { method, headers: {} };
  if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
  const r = await fetch(base() + path, opts);
  const text = await r.text();
  if (!/fppd\/status/.test(path)) log(`${method} ${path} -> ${r.status} ${text.slice(0, 200)}`);
  if (!r.ok) throw new Error(r.status === 502 ? 'Can’t reach FPP' : `FPP said no: ${(/^\s*</.test(text) ? '' : text.replace(/^\{.*"Message"\s*:\s*"([^"]*)".*$/s, '$1').slice(0, 160)) || path} (${r.status})`);
  let data; try { data = JSON.parse(text); } catch (e) { data = text; }
  if (data && typeof data === 'object' && !Array.isArray(data) && /error|fail/i.test(String(data.Status || data.status || '')))
    throw new Error(data.Message || data.message || `FPP reported an error for ${path}`);
  return data;
}
const enc = encodeURIComponent;
const command = (name, args) => api('/api/command', 'POST', { command: name, args: args.map(String) });
const fillArgs = (models, hex) => [models.join(','), 'Enabled', hex];
const fill = (model, hex) => command('Overlay Model Fill', fillArgs([model], hex));

/* ---------- Effect lookup ----------
   FPP lists its effects at /api/overlays/effects/ and describes each one's settings, in order, at
   /api/overlays/effects/<name>. FPP 10 puts "WLED - " in front of WLED effect names. */
let effectList = null;
const effectDefs = {};
async function loadEffects(force) {
  if (force) { effectList = null; for (const k in effectDefs) delete effectDefs[k]; }
  if (!effectList) {
    const list = await api('/api/overlays/effects/');
    if (!Array.isArray(list) || !list.length) throw new Error('FPP didn’t return its list of effects. Is FPPD running?');
    effectList = list;
  }
  return effectList;
}
async function effectArgs(effect) {
  if (!effectDefs[effect]) {
    const d = await api(`/api/overlays/effects/${enc(effect)}`);
    if (!d || typeof d !== 'object') throw new Error(`FPP has no effect called ${effect}`);
    effectDefs[effect] = d.args || [];
  }
  return effectDefs[effect];
}
// "WLED - Railway" and "Railway" are the same effect; "* Color 1" and "Color 1" the same palette.
const plain = x => String(x).replace(/^WLED[^-]*- /, '').replace(/^\* /, '').trim().toLowerCase();
function pickName(wanted, available) {
  for (const w of wanted) { const hit = available.find(a => plain(a) === plain(w)); if (hit !== undefined) return hit; }
  return null;
}
// Many effects rename their settings ("Gap size" is Theater's intensity), so go by type and order:
// the first slider after Brightness and Speed is the intensity, and colors come in order 1, 2, 3.
function fillSettings(defs, scene) {
  let sliders = 0, colors = 0;
  return defs.map(d => {
    const name = String(d.name || '').toLowerCase();
    if (name === 'brightness') return 255;   // the 30% cap on FPP's output page still applies
    if (name === 'speed') return scene.speed;
    if (name === 'palette') return pickName(scene.palette, d.contents || []) ?? d.default ?? 'Default';
    if (d.type === 'range' && sliders++ === 0) return scene.intensity;
    if (d.type === 'color') return scene.colors[colors++] || '#000000';
    return d.default ?? (Array.isArray(d.contents) ? d.contents[0] : '');
  }).map(String);
}
// Returns the full argument list for an "Overlay Model Effect" command running this scene on a model.
async function sceneEffectArgs(scene, model = ALL) {
  const effect = pickName(scene.effect, await loadEffects());
  if (!effect) throw new Error(`None of these effects exist on your FPP: ${scene.effect.join(', ')}`);
  return { effect, args: [model, 'Enabled', effect, ...fillSettings(await effectArgs(effect), scene)] };
}

/* ---------- Shared actions ---------- */
// "Stop Effects" ends whatever is running on the models, blanks them, then disables them.
// Setting them to Disabled as well would cancel the blanking, so this is the whole job.
const offArgs = models => [models.join(','), 'Enabled', 'Stop Effects'];
const modelsOff = models => command('Overlay Model Effect', offArgs(models));
const allModelsOff = () => modelsOff(MODELS);
async function stopPlaylist() {
  await command('Stop Now', []);
}
async function startPlaylist(name, repeat = true) {
  await stopPlaylist();
  await allModelsOff();
  await command('Start Playlist', [name, repeat ? 'true' : 'false', 'false']);
}

/* ---------- Page frame: header, nav, status, toast, settings ---------- */
const PAGES = [['index.html', 'Lights'], ['playlists.html', 'Playlists'], ['schedule.html', 'Schedule']];
function frame(pageFile, title) {
  const main = document.querySelector('main');
  const top = document.createElement('div');
  top.innerHTML = `<header><h1></h1><div class="status"><span class="dot" id="dot"></span><span id="statusText">Connecting…</span></div></header>
    <nav>${PAGES.map(([f, n]) => `<a href="${f}"${f === pageFile ? ' class="here" aria-current="page"' : ''}>${n}</a>`).join('')}</nav>`;
  top.querySelector('h1').textContent = title;
  main.prepend(top);
  const bottom = document.createElement('div');
  bottom.innerHTML = `<details><summary>Settings and diagnostics</summary>
      <label for="host">FPP address (leave blank when this page is served by the Pi or by serve.py)</label>
      <input type="text" id="host" placeholder="e.g. 192.168.1.50 or fpp.local" autocomplete="off">
      <div class="row" style="margin-top:10px"><button id="btnSaveHost">Save address</button><button id="btnCheck">Check effects and palettes</button></div>
      <pre id="log"></pre></details>
    <div class="toast" id="toast" role="status"></div>`;
  main.append(bottom);
  const hostEl = document.getElementById('host'); hostEl.value = host;
  document.getElementById('btnSaveHost').onclick = () => { host = hostEl.value.trim(); store.set('fppHost', host); effectList = null; toast('Address saved'); refreshStatus(); };
  document.getElementById('btnCheck').onclick = () => act('Checked, see the log below', async () => {
    const names = await loadEffects(true);
    const have = (await api('/api/overlays/models')).map(m => m.Name);
    const missing = MODELS.filter(m => !have.includes(m));
    const out = { modelsMissing: missing, effectsFound: names.length };
    for (const s of SCENES.filter(s => s.effect)) { try { out[s.name] = (await sceneEffectArgs(s)).args.join(' | '); } catch (e) { out[s.name] = e.message; } }
    log(JSON.stringify(out, null, 1));
  });
  refreshStatus(); setInterval(refreshStatus, 5000);
}

let lastStatus = null;
async function refreshStatus() {
  const dot = document.getElementById('dot'), txt = document.getElementById('statusText');
  try {
    const r = await fetch(base() + '/api/fppd/status'); if (!r.ok) throw new Error(r.status);
    const s = await r.json(); lastStatus = s;
    dot.className = 'dot ok';
    const name = (s.current_playlist && s.current_playlist.playlist) || '';
    const playing = (s.status_name || '').toLowerCase() === 'playing';
    txt.textContent = playing && name ? `Playing ${name}` : (s.status_name ? cap(s.status_name) : 'Connected');
    document.dispatchEvent(new CustomEvent('fppstatus', { detail: s }));
  } catch (e) { dot.className = 'dot bad'; txt.textContent = 'Can’t reach FPP'; }
}
const cap = s => String(s).charAt(0).toUpperCase() + String(s).slice(1);

let toastTimer;
function toast(msg, err) {
  const t = document.getElementById('toast'); if (!t) return;
  t.textContent = msg; t.className = 'toast show' + (err ? ' err' : '');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.className = 'toast', err ? 7000 : 2500);
}
let busy = false;
async function act(label, fn) {
  if (busy) return; busy = true;
  const btns = [...document.querySelectorAll('button:not(:disabled)')]; btns.forEach(b => b.disabled = true);
  let ok = false;
  try { const msg = await fn(); toast(typeof msg === 'string' ? msg : label); ok = true; }
  catch (e) { toast(e.message || String(e), true); log('ERROR ' + (e.message || e)); }
  finally { busy = false; btns.forEach(b => b.disabled = false); refreshStatus(); }
  return ok;
}
function h(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const k in attrs) {
    if (k === 'class') n.className = attrs[k];
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), attrs[k]);
    else if (k === 'text') n.textContent = attrs[k];
    else if (attrs[k] !== false && attrs[k] != null) n.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
  }
  for (const c of kids.flat()) if (c != null) n.append(c.nodeType ? c : document.createTextNode(String(c)));
  return n;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* ---------- Playlist entries (used by the Playlists and Schedule pages) ---------- */
const cmdEntry = (cmd, args) => ({ type: 'command', enabled: 1, playOnce: 0, command: cmd, args: args.map(String), multisyncCommand: false, multisyncHosts: '' });
const offEntries = (models = MODELS) => [cmdEntry('Overlay Model Effect', offArgs(models))];
const modelsOf = e => String((e.args || [])[0] || '').split(',');
const isStop = e => e.command === 'Overlay Model Effect' && (e.args || [])[2] === 'Stop Effects';
const isDisable = e => e.command === 'Overlay Model State' && /^(disabled|false|0)$/i.test(String((e.args || [])[1]));
const isOff = e => e.type === 'command' && (isStop(e) || isDisable(e));
const coversAll = models => MODELS.every(m => models.includes(m));
const isEffect = e => e.type === 'command' && e.command === 'Overlay Model Effect' && !isStop(e);
const isFill = e => e.type === 'command' && e.command === 'Overlay Model Fill';
// True if this playlist puts something on the lights and never switches it all off as it ends.
const leavesLightsOn = p => [...(p.leadIn || []), ...(p.mainPlaylist || [])].some(e => isEffect(e) || isFill(e)) &&
  !coversAll((p.leadOut || []).filter(isOff).flatMap(modelsOf)) ;
