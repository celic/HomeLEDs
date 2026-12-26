/* Wiring, light groups and effect settings. No page or network code here, so tests can run it in Node. */
(function (root) {
  'use strict';
  const PER = 19, WINDOWS = 3, TOTAL = PER * WINDOWS * 2;
  const DEFAULT_WIRING = 't0,t1,t2,b2r,b1r,b0r';
  const OUTPUT = 'HTTPVirtualDisplay3D', MAP_MARK = '# Made by fpp-window-lights';

  // Wiring: six rows in wire order. "t0" = top row, left window, running left to right
  // as seen from outside. A trailing "r" means that row runs right to left.
  function parseWiring(text) {
    const rows = String(text || '').split(',').map(s => {
      const m = /^([tb])([0-2])(r?)$/.exec(s.trim());
      return m && { row: m[1], win: +m[2], rev: !!m[3] };
    });
    const ok = rows.length === 6 && rows.every(Boolean) && new Set(rows.map(r => r.row + r.win)).size === 6;
    return ok ? rows : null;
  }
  const formatWiring = rows => rows.map(r => r.row + r.win + (r.rev ? 'r' : '')).join(',');

  // led('t', 0, 0) = the wire number of the LED at the left end of the left window's top row.
  function ledFinder(wiring) {
    const at = {};
    wiring.forEach((r, n) => { at[r.row + r.win] = { first: n * PER + 1, rev: r.rev }; });
    return (row, win, i) => { const r = at[row + win]; return r.first + (r.rev ? PER - 1 - i : i); };
  }

  // Every light group, as a grid of positions {row, win, i}, before any wire numbers.
  const GROUPS = (() => {
    const out = {}, wins = { all: [0, 1, 2], 0: [0], 1: [1], 2: [2] }, rows = { both: ['t', 'b'], t: ['t'], b: ['b'] };
    const winName = { all: 'All', 0: 'Left', 1: 'Middle', 2: 'Right' }, rowName = { both: '', t: ' Top', b: ' Bottom' };
    for (const w of Object.keys(wins)) for (const r of Object.keys(rows)) {
      out[w + ':' + r] = { name: 'Windows ' + winName[w] + rowName[r],
        cells: rows[r].map(row => wins[w].flatMap(win => Array.from({ length: PER }, (_, i) => ({ row, win, i })))) };
    }
    const all = out['all:both'].cells;
    out.loop = { name: 'Windows Loop', cells: [all[0].concat(all[1].slice().reverse())] };
    return out;
  })();
  const GROUP_NAMES = Object.values(GROUPS).map(g => g.name);

  // Which groups an effect plays on. how: 'across', 'loop' or 'each'.
  function groupsFor(win, row, how) {
    win = String(win);
    if (win === 'all' && how === 'each') return ['0', '1', '2'].map(w => w + ':' + row);
    if (win === 'all' && row === 'both' && how === 'loop') return ['loop'];
    return [win + ':' + row];
  }

  function modelsFor(wiring, startChannel) {
    const led = ledFinder(wiring);
    return Object.values(GROUPS).map(g => ({
      Name: g.name, Type: 'Channel', StartChannel: startChannel, ChannelCount: TOTAL * 3, ChannelCountPerNode: 3,
      StringCount: 1, StrandsPerString: 1, Orientation: 'custom', StartCorner: 'TL',
      data: g.cells.map(r => r.map(c => led(c.row, c.win, c.i)).join(',')).join(';')
    }));
  }

  // The LEDs of one of FPP's own groups, as a grid of our wire numbers. Null for shapes this page doesn't use.
  function gridOf(m, startChannel) {
    const type = m.Type || 'Channel', per = +(m.ChannelCountPerNode || 3), first = (+m.StartChannel - startChannel) / 3;
    if (type !== 'Channel' || per !== 3 || !Number.isInteger(first)) return null;
    const how = String(m.Orientation || 'horizontal');
    if (how === 'custom' || how === 'C') return m.data ? String(m.data).split(';').map(r => r.split(',').map(n => +n + first)) : null;
    if (/^v/i.test(how) || +(m.StringCount || 1) !== 1 || +(m.StrandsPerString || 1) !== 1 || !(+m.ChannelCount >= 3 && +m.ChannelCount <= TOTAL * 3)) return null;
    const row = Array.from({ length: Math.floor(+m.ChannelCount / 3) }, (_, i) => first + i + 1);
    return [String(m.StartCorner || 'TL')[1] === 'R' ? row.reverse() : row];
  }

  // Which of FPP's groups to use for each of ours. Matched by the LEDs they hold, never by name, and a group
  // that isn't ours wins. A single row may run the other way; its cells then follow the group already there.
  function matchGroups(models, wiring, startChannel) {
    const led = ledFinder(wiring), key = grid => grid.map(r => r.join(',')).join(';'), byLeds = new Map();
    const list = (Array.isArray(models) ? models : []).filter(m => m && m.Name);
    for (const m of list.filter(x => !GROUP_NAMES.includes(x.Name)).concat(list.filter(x => GROUP_NAMES.includes(x.Name)))) {
      const grid = gridOf(m, startChannel);
      if (grid && !byLeds.has(key(grid))) byLeds.set(key(grid), m.Name);
    }
    const out = {};
    for (const [id, g] of Object.entries(GROUPS)) {
      const leds = cells => key(cells.map(r => r.map(c => led(c.row, c.win, c.i)))), back = [g.cells[0].slice().reverse()];
      const oneRow = /^[012]:[tb]$/.test(id), same = byLeds.get(leds(g.cells)), other = oneRow ? byLeds.get(leds(back)) : undefined;
      const flip = other && (!same || GROUP_NAMES.includes(same));
      const name = flip ? other : same;
      out[id] = { name: name || null, cells: flip ? back : g.cells, theirs: !!name && !GROUP_NAMES.includes(name) };
    }
    return out;
  }
  // Does a group in FPP share any channel with our LEDs?
  const touches = (m, startChannel) => +m.StartChannel < startChannel + TOTAL * 3 && +m.StartChannel + +m.ChannelCount > startChannel;

  // FPP's layout file: a size line, then x,y,z,first channel (from 0),channels,color order.
  function layoutMap(wiring, startChannel) {
    const led = ledFinder(wiring), lines = [];
    for (const row of ['t', 'b']) for (let win = 0; win < WINDOWS; win++) for (let i = 0; i < PER; i++) {
      const n = led(row, win, i);
      lines[n - 1] = [20 + win * 220 + i * 10, row === 't' ? 220 : 40, 0, startChannel - 1 + (n - 1) * 3, 3, 'RGB'].join(',');
    }
    return [MAP_MARK, '680,260'].concat(lines).join('\n') + '\n';
  }

  // For the live view: which wire number each line of a layout file is (0 if it isn't one of ours).
  function readLayout(text, startChannel) {
    const lines = String(text).split('\n').map(s => s.trim()).filter(s => s && s[0] !== '#').slice(1);
    const leds = [];
    for (const line of lines) {
      const p = line.split(',');
      if (p.length < 5) continue;
      const n = (parseInt(p.length >= 6 ? p[3] : p[2], 10) - (startChannel - 1)) / 3 + 1;
      leds.push(Number.isInteger(n) && n >= 1 && n <= TOTAL ? n : 0);
    }
    return leds;
  }
  const layoutCovers = leds => new Set(leds.filter(Boolean)).size === TOTAL;

  const B64 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz+/';
  // One live message: "RGB:3;4;9|RGB:7", each color as three characters of 6 bits.
  function readLive(data, leds) {
    const out = new Uint8Array(TOTAL * 3);
    for (const part of String(data).split('|')) {
      const colon = part.indexOf(':');
      if (colon !== 3) continue;
      const c = [0, 1, 2].map(k => { const v = B64.indexOf(part[k]); return v < 0 ? 0 : Math.round(v * 255 / 63); });
      for (const s of part.slice(4).split(';')) { const n = leds[+s]; if (n) out.set(c, (n - 1) * 3); }
    }
    return out;
  }

  // Merge our entries into what FPP already has. Everything else is passed through untouched.
  function mergeModels(current, wiring, startChannel) {
    const file = current && typeof current === 'object' && !Array.isArray(current) ? current : {};
    const keep = (Array.isArray(file.models) ? file.models : []).filter(m => !GROUP_NAMES.includes(m.Name));
    const have = matchGroups(keep, wiring, startChannel), need = new Set(Object.keys(GROUPS).filter(id => !have[id].name).map(id => GROUPS[id].name));
    return { ...file, models: keep.concat(modelsFor(wiring, startChannel).filter(m => need.has(m.Name))) };
  }
  function mergeOutputs(current) {
    const file = current && typeof current === 'object' && !Array.isArray(current) ? current : {};
    const list = Array.isArray(file.channelOutputs) ? file.channelOutputs : [];
    const found = list.find(o => o.type === OUTPUT);
    if (found && +found.enabled) return { change: 'none', file };
    if (found) return { change: 'enabled', file: { ...file, channelOutputs: list.map(o => o === found ? { ...o, enabled: 1 } : o) } };
    const add = { enabled: 1, type: OUTPUT, startChannel: 1, channelCount: TOTAL * 3, port: 32329, updateInterval: 100 };
    return { change: 'added', file: { ...file, channelOutputs: list.concat(add) } };
  }

  // The first channel of 114 LEDs in a row, given FPP's strings: one long string or several that follow on. 0 if none.
  function findStart(strings) {
    const list = strings.filter(s => +s.pixelCount > 0).sort((a, b) => a.startChannel - b.startChannel);
    for (let i = 0; i < list.length; i++) for (let j = i, count = 0; j < list.length && +list[j].startChannel === +list[i].startChannel + count * 3; j++) {
      count += +list[j].pixelCount;
      if (count === TOTAL) return +list[i].startChannel + 1;
    }
    return 0;
  }

  // Wiring check: the person taps which end of which row lit up for the first LED of each row.
  function wiringFromTaps(taps) {
    const text = taps.map(t => t.row + t.win + (t.end === 'right' ? 'r' : '')).join(',');
    return parseWiring(text);
  }

  // ---- Effects: read WLED's effect description the way FPP 10.6 does (WLEDEffects.cpp) ----
  const ROLES = ['speed', 'intensity', 'custom1', 'custom2', 'custom3', 'check1', 'check2', 'check3'];
  const SLIDER_NAMES = ['Speed', 'Intensity', 'Custom 1', 'Custom 2', 'Custom 3', 'Check 1', 'Check 2', 'Check 3'];
  const DEFAULT_KEY = { speed: 'sx', intensity: 'ix', custom1: 'c1', custom2: 'c2', custom3: 'c3', check1: 'o1', check2: 'o2', check3: 'o3' };
  const COLORS = ['#FF0000', '#0000FF', '#000000'];

  function modeDefault(info, key) {
    const s = info.slice(0, 255), semi = s.lastIndexOf(';');
    if (semi < 0) return -1;
    const at = s.indexOf(key, semi);
    if (at < 0) return -1;
    const v = parseInt(s.slice(at + key.length + 1), 10);
    return Number.isNaN(v) ? 0 : v;
  }

  function readEffect(id, info, palettes) {
    if (info === 'RSVD') return null;
    const music = info.includes('si=0'), text = info.replace(/\+/g, '-Plus'), at = text.indexOf('@');
    const label = at < 0 ? text : text.slice(0, at);
    const args = [], parts = at < 0 ? [] : text.slice(at + 1).split(';');
    // FPP's own reading: a part that is missing repeats the one before it.
    const sliders = parts[0], colors = parts.length > 1 ? parts[1] : sliders, usesPalette = parts.length > 2 ? parts[2] : colors;
    const names = list => { // "!" = default name, "" = not used
      const out = []; let s = list || '';
      while (s) { if (s[0] === '!') { out.push('!'); s = s.slice(1); if (s[0] === ',') s = s.slice(1); } else { const c = s.indexOf(','); out.push(c < 0 ? s : s.slice(0, c)); s = c < 0 ? '' : s.slice(c + 1); } }
      return out;
    };
    const palette = () => { let i = at < 0 ? 0 : modeDefault(info, 'pal'); if (i < 0 || i >= palettes.length) i = 0; args.push({ role: 'palette', label: 'Palette', kind: 'list', list: palettes, value: palettes[i] }); };
    const color = (i, name) => args.push({ role: 'color' + (i + 1), label: name, kind: 'color', value: COLORS[Math.min(i, 2)] });
    if (at < 0) {
      args.push({ role: 'speed', label: 'Speed', kind: 'range', max: 255, value: 128 }, { role: 'intensity', label: 'Intensity', kind: 'range', max: 255, value: 128 });
      palette(); [0, 1, 2].forEach(i => color(i, 'Color ' + (i + 1)));
    } else {
      names(sliders).forEach((n, i) => {
        if (n === '') return;
        const role = ROLES[i] || 'custom1', name = n === '!' ? SLIDER_NAMES[i] || 'Custom' : n, d = modeDefault(info, DEFAULT_KEY[role]);
        if (role.startsWith('check')) args.push({ role, label: name, kind: 'check', value: d > 0 ? 1 : 0 });
        else if (role === 'custom3') args.push({ role, label: name, kind: 'range', max: 31, value: d < 0 ? 16 : d });
        else args.push({ role, label: name, kind: 'range', max: 255, value: d < 0 ? 128 : d });
      });
      if (usesPalette === '!') palette();
      if (colors) names(colors).forEach((n, i) => { if (n !== '') color(i, n === '!' ? 'Color ' + (i + 1) : n); });
      else [0, 1, 2].forEach(i => color(i, 'Color ' + (i + 1)));
    }
    if (label.includes('Text')) args.push({ role: 'text', label: 'Text', kind: 'text', value: '' });
    const flags = parts[3] || '';
    return { id, label, music, args, needsGrid: flags.includes('2') && !/[01]/.test(flags), fpp: (music ? 'WLED♪ - ' : 'WLED - ') + label };
  }

  const defaults = fx => { const v = { brightness: 128 }; fx.args.forEach(a => { v[a.role] = a.value; }); return v; };
  // The words after "Overlay Model Effect, <groups>, Enabled, <effect>" in an FPP command.
  const commandArgs = (fx, v) => ['Horizontal', String(v.brightness)].concat(fx.args.map(a => String(v[a.role])));
  // The same settings as numbers for the browser engine, with FPP's stand-ins for unused ones.
  function engineArgs(fx, v, palettes) {
    const has = r => fx.args.some(a => a.role === r), num = (r, d) => has(r) ? +v[r] : d, col = (r, d) => has(r) ? parseInt(String(v[r]).slice(1), 16) : d;
    const c1 = col('color1', 0xFF0000);
    return [fx.id, +v.brightness, num('speed', 128), num('intensity', 128), num('custom1', 128), num('custom2', 128), num('custom3', 128),
      num('check1', 0), num('check2', 0), num('check3', 0), Math.max(0, has('palette') ? palettes.indexOf(v.palette) : 0), c1, col('color2', 0x0000FF), col('color3', c1)];
  }

  const api = { PER, WINDOWS, TOTAL, DEFAULT_WIRING, OUTPUT, MAP_MARK, GROUPS, GROUP_NAMES, parseWiring, formatWiring, ledFinder, groupsFor,
    modelsFor, gridOf, matchGroups, touches, findStart, layoutMap, readLayout, layoutCovers, readLive, mergeModels, mergeOutputs, wiringFromTaps, readEffect, defaults, commandArgs, engineArgs };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Core = api;
})(this);
