/* Playlists, schedule and calendar in memory, answering like FPP's web API. Used by the tests and by the try-out copy. */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports, L = node ? require('../app/shows.js') : root.Shows;
  // state: { playlists: { name: playlist }, schedule: [], models: [] }
  function answer(state, path, method, body) {
    let m; const [p, query] = path.split('?'), fail = (status, text) => { throw Object.assign(new Error(text), { status }); }, copy = v => JSON.parse(JSON.stringify(v));
    if (p === 'playlists') return Object.keys(state.playlists);
    if ((m = /^playlist\/([^/]+)$/.exec(p))) {
      const n = decodeURIComponent(m[1]);
      if (method === 'POST') { state.playlists[n] = { ...copy(body), version: 4, playlistInfo: { total_items: (body.mainPlaylist || []).length } }; return copy(state.playlists[n]); }
      if (!state.playlists[n]) fail(404, 'Playlist not found: ' + n);
      if (method === 'DELETE') { delete state.playlists[n]; return { Status: 'OK' }; }
      return copy(state.playlists[n]);
    }
    if (p === 'schedule') { if (method === 'POST') state.schedule = copy(body); return copy(state.schedule); }
    if (p === 'schedule/reload') { state.reloads = (state.reloads || 0) + 1; return { Status: 'OK', Message: '' }; }
    if (p === 'fppd/schedule/range') {
      const q = new URLSearchParams(query), from = +q.get('start'), to = +q.get('end'), items = [];
      const at = (d, t, o) => { t = L.normTime(t); const x = { SunSet: 1005, Dusk: 1035, SunRise: 440, Dawn: 410 }[t], h = t.split(':'); return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, x ? x + (+o || 0) : +h[0] * 60 + +h[1]) / 1000; };
      for (let d = new Date(from * 1000 - 864e5); d / 1000 < to; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) state.schedule.forEach((e, id) => {
        if (!Number(e.enabled) || e.command) return;
        const md = String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'), full = d.getFullYear() + '-' + md, a = e.startDate, b = e.endDate, days = L.daysOf(e.day);
        const inside = L.yearly(e) ? (a.slice(5) <= b.slice(5) ? md >= a.slice(5) && md <= b.slice(5) : md >= a.slice(5) || md <= b.slice(5)) : full >= a && full <= b;
        if (!inside || !(days ? days.includes(d.getDay()) : d.getDate() % 2 === (e.day === 14 ? 1 : 0))) return;
        const start = at(d, e.startTime, e.startTimeOffset); let end = at(d, e.endTime, e.endTimeOffset); if (end <= start) end += 86400;
        items.push({ id, playlist: e.playlist, type: 'playlist', startTime: start, endTime: end, overridden: false });
      });
      for (const t of items) t.overridden = items.some(o => o.id < t.id && o.startTime <= t.startTime && o.endTime > t.startTime);
      return { schedule: { enabled: 1, items: items.filter(t => t.endTime > from && t.startTime < to) }, Status: 'OK' };
    }
    if ((m = /^settings\/(Latitude|Longitude)$/.exec(p))) return { name: m[1], value: (state.place || { Latitude: '40.7', Longitude: '-74' })[m[1]] };
    if (p === 'overlays/models') return state.models;
    if (p === 'fppd/status') return { status_name: 'idle' };
    return undefined;
  }
  if (node) module.exports = answer; else root.SampleFpp = answer;
})(this);
