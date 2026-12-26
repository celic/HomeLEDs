// A stand-in for FPP 10.6's web API, for tests only. Behaves as the source code reads; it is not a real player.
const http = require('http'), fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..'), PLUGIN = path.basename(ROOT), C = require('../app/core.js'), sample = require('./sample.js');
const TYPES = { js: 'text/javascript', css: 'text/css' };
module.exports = function (state) {
  Object.assign(state, { files: state.files || {}, playlists: state.playlists || {}, schedule: state.schedule || [], settings: {}, log: [], running: {}, ranges: [], live: {}, restart: false, streams: 0, show: state.show || { name: 'Main show', status: 'playing', seq: 'icy.fseq', repeat: 1 } });
  // "restart" loads the saved groups, as fppd does at startup. Mirrors PixelOverlayModel.cpp's dense custom layout.
  state.doRestart = () => { state.running = {}; state.live = {}; state.restart = false;
    for (const m of (JSON.parse(state.files['model-overlays.json'] || '{}').models || [])) { const g = m.data ? m.data.split(';').map(r => r.split(',').map(Number)) : [Array.from({ length: m.ChannelCount / 3 }, (_, i) => i + 1)]; state.live[m.Name] = { m, w: g[0].length, h: g.length, map: g.flat().map(n => m.StartChannel - 1 + (n - 1) * m.ChannelCountPerNode) }; } };
  return http.createServer(async (q, r) => {
    let body = ''; for await (const c of q) body += c;
    const u = new URL(q.url, 'http://x'), p = decodeURIComponent(u.pathname), send = (code, b, type) => { r.writeHead(code, { 'Content-Type': type || 'application/json' }); r.end(typeof b === 'string' || Buffer.isBuffer(b) ? b : JSON.stringify(b)); };
    if (p === '/plugin.php') { const f = u.searchParams.get('file'); if (!f) return send(200, execFileSync('php', [path.join(ROOT, 'index.php')]), 'text/html'); return send(200, fs.readFileSync(path.join(ROOT, '..', f)), TYPES[f.split('.').pop()] || 'text/plain'); }
    if (!p.startsWith('/api/')) return send(404, 'no');
    const a = p.slice(5); if (q.method !== 'GET') state.log.push([q.method, a, body]);
    let m;
    if ((m = /^configfile\/(.+)$/.exec(a))) { if (q.method === 'POST') { state.files[m[1]] = body; return send(200, { Status: 'OK' }); } if (q.method === 'DELETE') { delete state.files[m[1]]; return send(200, { Status: 'OK' }); } return m[1] in state.files ? send(200, state.files[m[1]], 'text/plain') : send(404, 'Not found'); }
    if ((m = /^channel\/output\/(.+)$/.exec(a))) { const f = m[1] + '.json'; if (q.method === 'POST') state.files[f] = body; return send(200, state.files[f] || '{"channelOutputs":[]}'); }
    if (a === 'models' && q.method === 'POST') { const j = JSON.parse(body); if (!Array.isArray(j.models)) return send(400, 'bad'); state.files['model-overlays.json'] = body; state.restart = true; return send(200, { Status: 'OK' }); }
    if ((m = /^plugin\/([^/]+)\/settings\/(\w+)$/.exec(a))) { if (q.method === 'POST') state.settings[m[2]] = body; return send(200, { status: 'OK', [m[2]]: state.settings[m[2]] ?? false }); }
    if (a === 'overlays/models') return send(200, Object.values(state.live).map(l => ({ ...l.m, isActive: state.running[l.m.Name] ? 1 : 0, effectRunning: !!(state.running[l.m.Name] || {}).effect, ...(state.running[l.m.Name] || {}).effect && { effectName: state.running[l.m.Name].effect } })));
    if ((m = /^overlays\/effects\/(.+)$/.exec(a))) { const e = state.effects[m[1]]; return send(200, e ? { name: m[1], args: e } : 'null'); }
    if ((m = /^overlays\/range\/([\d,-]+)\/(\w+)$/.exec(a)) && q.method === 'PUT') { for (const s of m[1].split(',')) { const i = state.ranges.findIndex(x => x[0] === s); if (m[2] === 'delete') { if (i >= 0) state.ranges.splice(i, 1); } else if (i >= 0) state.ranges[i][1] = +m[2]; else state.ranges.push([s, +m[2]]); } return send(200, { Status: 'OK' }); }
    if (a === 'command' && q.method === 'POST') { const { command, args } = JSON.parse(body), sh = state.show;
      // A show of light effects: each step turns one effect on. Pausing keeps the step; "Next" runs the following one.
      if (command === 'Pause Playlist') { if (sh.status === 'playing') sh.status = 'paused'; return send(200, 'OK', 'text/plain'); }
      if (command === 'Resume Playlist') { if (sh.status === 'paused') sh.status = 'playing'; return send(200, 'OK', 'text/plain'); }
      if (command === 'Next Playlist Item') { if (sh.status === 'playing' && sh.next) sh.next(); return send(200, 'OK', 'text/plain'); }
      if (command === 'Start Playlist') { sh.name = args[0]; sh.status = 'playing'; sh.seq = ''; return send(200, 'OK', 'text/plain'); }
      if (command === 'Stop Now') { sh.status = 'idle'; return send(200, 'OK', 'text/plain'); }
      for (const n of args[0].split(',')) if (!state.live[n]) return send(500, 'No model found: ' + n);
      for (const n of args[0].split(',')) if (command === 'Overlay Model State') state.running[n] = { ...state.running[n] }; else if (command === 'Overlay Model Fill') state.running[n] = { fill: args[2] }; else if (args[2] === 'Stop Effects') delete state.running[n]; else { if (!state.effects[args[2]] || args.length - 3 < state.effects[args[2]].length) return send(500, 'Could not start effect'); state.running[n] = { effect: args[2], args: args.slice(3) }; } return send(200, 'OK', 'text/plain'); }
    if (/^(playlists?|schedule)(\/|$)|^fppd\/schedule|^settings\//.test(a)) {
      // FPP reads a playlist only from a request marked as JSON (limonade.php).
      if (/^playlist\//.test(a) && q.method === 'POST' && !/^application\/json/.test(q.headers['content-type'] || '')) return send(400, { Status: 'Error', Message: 'The request did not contain a playlist.' });
      try { return send(200, sample(state, a + u.search, q.method, body ? JSON.parse(body) : undefined)); } catch (e) { return send(e.status || 500, e.message, 'text/plain'); }
    }
    if (a === 'fppd/status') { const sh = state.show, on = sh.status !== 'idle'; return send(200, { status_name: sh.status, repeat_mode: on ? sh.repeat : '0', current_playlist: { playlist: on ? sh.name : '' }, current_sequence: on ? sh.seq : '', current_song: '' }); }
    if (a === 'http-virtual-display-3d/') { state.streams++; r.writeHead(200, { 'Content-Type': 'text/event-stream' }); const t = setInterval(() => r.write('id: 1\nevent: message\ndata: z00:0;1;2|0z0:57\n\n'), 100); r.on('close', () => { clearInterval(t); state.streams--; }); return; }
    send(404, 'Not found ' + a);
  });
};
