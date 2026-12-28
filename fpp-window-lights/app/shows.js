/* Playlists, scenes and schedule entries: reading and writing FPP's own formats. No page or network code here. */
(function (root) {
  'use strict';
  const C = typeof module !== 'undefined' && module.exports ? require('./core.js') : root.Core;
  const EFFECT = 'Overlay Model Effect', FILL = 'Overlay Model Fill', STATE = 'Overlay Model State', CLEAR = 'Overlay Model Clear', STOP = 'Stop Effects', ALL = '--All Models--';
  const ROWS = ['t0', 't1', 't2', 'b0', 'b1', 'b2'], rowId = r => r[1] + ':' + r[0];
  const rowNames = { t0: 'Left top', t1: 'Middle top', t2: 'Right top', b0: 'Left bottom', b1: 'Middle bottom', b2: 'Right bottom' };
  const SOLID = { id: 0, label: 'Solid', fpp: 'solid', solid: true, music: false, needsGrid: false, args: [{ role: 'color1', label: 'Color', kind: 'color', value: '#FFBE6E' }] };
  const STRIPS = { id: 0, label: 'Color each row', fpp: 'rows', strips: true, music: false, needsGrid: false, args: ROWS.map(r => ({ role: r, label: rowNames[r], kind: 'color', value: r[0] === 't' ? '#FF0000' : '#00FF00' })) };

  // ---- Looks: { fx, values, win, row, how } ----
  const loop = { win: 'all', row: 'both', how: 'loop' };
  const SCENES = [
    { name: 'Candy cane', effect: 'Railway', speed: 100, second: 128, colors: ['#FF0000', '#FFFFFF'], palette: 'Colors 1&2' },
    { name: 'Red and green chase', effect: 'Theater', speed: 80, second: 60, colors: ['#FF0000', '#00FF00'], palette: 'Color 1' },
    { name: 'Warm twinkle', effect: 'Twinkle', speed: 80, second: 150, colors: ['#FFB060', '#000000'], palette: 'Color 1' },
    { name: 'Vintage bulbs', effect: 'Twinklefox', speed: 60, second: 180, colors: ['#FF0000', '#000000'], palette: 'C9' },
    { name: 'Classic', rows: ['#FF0000', '#00FF00'] },
    { name: 'Flipped', rows: ['#00FF00', '#FF0000'] }
  ];
  const plain = s => String(s).replace(/^\* /, '').trim().toLowerCase();
  function sceneLook(scene, effects, palettes) {
    if (scene.rows) return { fx: STRIPS, values: Object.fromEntries(ROWS.map(r => [r, scene.rows[r[0] === 't' ? 0 : 1]])), win: 'all', row: 'both', how: 'across' };
    const fx = effects.find(f => f.label === scene.effect);
    if (!fx) return null;
    const values = C.defaults(fx), second = fx.args.find(a => a.kind === 'range' && a.role !== 'speed');
    values.speed = scene.speed;
    if (second) values[second.role] = scene.second;
    fx.args.filter(a => a.kind === 'color').forEach((a, i) => { values[a.role] = scene.colors[i] || '#000000'; });
    if ('palette' in values) values.palette = palettes.find(p => plain(p) === plain(scene.palette)) || values.palette;
    return { fx, values, ...loop };
  }
  // The groups a look uses, and the FPP commands that play it.
  const lookIds = look => look.fx.strips ? ROWS.map(rowId) : C.groupsFor(look.win, look.row, look.how);
  function lookCommands(look, groups) {
    const names = lookIds(look).map(id => groups[id].name), v = look.values;
    if (look.fx.strips) {
      const by = new Map();
      for (const r of ROWS) by.set(v[r], (by.get(v[r]) || []).concat(groups[rowId(r)].name));
      return [...by].map(([color, list]) => [FILL, list.join(','), 'Enabled', color]);
    }
    if (look.fx.solid) return [[FILL, names.join(','), 'Enabled', v.color1]];
    return [[EFFECT, names.join(','), 'Enabled', look.fx.fpp, ...C.commandArgs(look.fx, v)]];
  }

  // ---- Playlist steps ----
  const cmd = (command, ...args) => ({ type: 'command', enabled: 1, playOnce: 0, command, args: args.map(String), multisyncCommand: false, multisyncHosts: '' });
  const wait = secs => ({ type: 'pause', enabled: 1, playOnce: 0, duration: Number(secs) || 0 });
  // FPP blanks a group and then switches it off for this. Switching it off again right after would leave the lights lit.
  const offStep = names => cmd(EFFECT, names.join(','), 'Enabled', STOP);
  // Groups on the same LEDs hide each other, so each look first switches off the ones it doesn't use. Any order then works.
  function lookEntries(look, groups, allNames, secs) {
    const used = lookIds(look).map(id => groups[id].name), rest = allNames.filter(n => !used.includes(n));
    return [...(rest.length ? [offStep(rest)] : []), ...lookCommands(look, groups).map(c => cmd(...c)), ...(secs ? [wait(secs)] : [])];
  }
  const isOn = e => !(e.enabled === 0 || e.enabled === false || e.enabled === '0'), argsOf = e => Array.isArray(e.args) ? e.args.map(String) : [];
  const isOff = e => e.type === 'command' && ((e.command === EFFECT && argsOf(e)[2] === STOP) || (e.command === STATE && /^(disabled|false|0)$/i.test(argsOf(e)[1])));
  const isLook = e => e.type === 'command' && !isOff(e) && [EFFECT, FILL, STATE, CLEAR].includes(e.command);
  const lights = e => e.type === 'command' && !isOff(e) && (e.command === EFFECT || e.command === FILL);

  // What each group holds, step by step. models: [{ name, grid }] for the groups on these LEDs.
  function player(models) {
    const known = new Map(models.map(m => [m.name, m])), on = new Map(), held = new Map();
    const names = text => text === ALL ? [...known.keys()] : String(text || '').split(',').filter(n => known.has(n));
    const enable = (n, state) => { if (/^(false|disabled|0|don't set)$/i.test(state)) return; if (!on.has(n)) on.set(n, ''); on.set(n, state); };
    return {
      step(e) {
        if (!isOn(e) || e.type !== 'command') return;
        const a = argsOf(e);
        for (const n of names(a[0])) {
          if (isOff(e)) { if (e.command === STATE || !/^false$/i.test(a[1])) on.delete(n); if (e.command === EFFECT) held.delete(n); }
          else if (e.command === EFFECT) { held.set(n, { effect: a[2], args: a.slice(3) }); enable(n, a[1]); }
          else if (e.command === FILL) { held.set(n, { fill: a[a.length - 1] }); if (a.length > 2) enable(n, a[1]); }
          else if (e.command === STATE) enable(n, a[1]);
          else if (e.command === CLEAR) held.delete(n);
        }
      },
      // Later ones cover earlier ones, as in FPP.
      layers: () => [...on].map(([n, state]) => ({ name: n, grid: known.get(n).grid, clear: /^transparent/i.test(state), ...held.get(n) })),
      lit: () => [...on.keys()]
    };
  }
  const sectionsOf = p => ['leadIn', 'mainPlaylist', 'leadOut'].map(k => Array.isArray(p[k]) ? p[k] : []);

  // The show as a list of moments: { secs, layers } or, for steps this page can't draw, { secs, other }.
  function frames(p, models) {
    const now = player(models), out = [], [lead, main] = sectionsOf(p);
    let changed = false;
    for (const e of lead.concat(main)) {
      if (!isOn(e)) continue;
      if (e.type === 'command') { now.step(e); changed = changed || isLook(e) || isOff(e); }
      else if (e.type === 'pause') { if (+e.duration > 0) { out.push({ secs: +e.duration, layers: now.layers() }); changed = false; } }
      else out.push({ secs: +e.duration || 0, other: e.sequenceName || e.mediaName || e.name || e.type || 'step' });
    }
    if (changed && now.lit().length) out.push({ secs: 0, layers: now.layers() });
    return out;
  }
  // True if the show can end with lights still on: something it lights is never switched off in its Lead out.
  function leavesOn(p, models) {
    const now = player(models), [lead, main, end] = sectionsOf(p), lit = new Set();
    for (const e of lead.concat(main)) if (isOn(e)) { now.step(e); now.lit().forEach(n => lit.add(n)); }
    if (![...lead, ...main].some(e => isOn(e) && lights(e))) return false;
    const after = player(models);
    lit.forEach(n => after.step(cmd(STATE, n, 'Enabled')));
    end.forEach(after.step);
    return after.lit().length > 0;
  }

  // Steps that belong together become one row: switching other groups off, the look itself, and how long it stays.
  function rows(list) {
    const out = [];
    for (let i = 0; i < list.length;) {
      const from = i; let kind = 'other';
      while (i < list.length && isOff(list[i])) i++;
      if (i < list.length && isLook(list[i])) { kind = 'look'; while (i < list.length && isLook(list[i])) i++; }
      else if (i > from) kind = 'off';
      else if (list[i].type === 'pause') kind = 'wait';
      else i++;
      let pause = null;
      if (kind !== 'other' && i < list.length && list[i].type === 'pause') pause = list[i++];
      out.push({ kind, from, to: i, wait: pause, entries: list.slice(from, i) });
    }
    return out;
  }

  // The settings in a saved effect command, as numbers and names this page uses.
  function readArgs(fx, args) {
    const v = C.defaults(fx);
    if (args[1] !== undefined) v.brightness = +args[1];
    fx.args.forEach((a, i) => { const t = args[i + 2]; if (t === undefined || t === '') return; v[a.role] = a.kind === 'range' ? +t : a.kind === 'check' ? (/^(1|true)$/i.test(t) ? 1 : 0) : a.kind === 'color' ? t.toUpperCase() : t; });
    return v;
  }
  // The look a row holds, if this page can edit it. Otherwise null, and the row is kept exactly as it is.
  function rowLook(row, groups, effects) {
    const parts = row.entries.filter(isLook);
    if (row.kind !== 'look' || !parts.length || !row.entries.every(isOn)) return null;
    const same = (a, b) => a.length === b.length && a.every(n => b.includes(n));
    const region = names => { for (const win of ['all', '0', '1', '2']) for (const r of ['both', 't', 'b']) for (const how of ['across', 'loop', 'each']) if (!(how !== 'across' && win !== 'all') && !(how === 'loop' && r !== 'both') && same(names, C.groupsFor(win, r, how).map(id => groups[id].name))) return { win, row: r, how }; return null; };
    const a = argsOf(parts[0]), at = parts.length === 1 && region(a[0] ? a[0].split(',') : []);
    if (parts[0].command === EFFECT) {
      const fx = effects.find(f => f.fpp === a[2]);
      return at && fx && a[1] === 'Enabled' && (a[3] || 'Horizontal') === 'Horizontal' ? { fx, values: readArgs(fx, a.slice(3)), ...at } : null;
    }
    if (!parts.every(e => e.command === FILL && argsOf(e).length === 3 && /^#[0-9a-f]{6}$/i.test(argsOf(e)[2]))) return null;
    if (at) return { fx: SOLID, values: { color1: a[2].toUpperCase() }, ...at };
    const values = {};
    for (const e of parts) for (const n of argsOf(e)[0].split(',')) { const r = ROWS.find(x => groups[rowId(x)].name === n); if (!r) return null; values[r] = argsOf(e)[2].toUpperCase(); }
    return ROWS.every(r => values[r]) ? { fx: STRIPS, values, win: 'all', row: 'both', how: 'across' } : null;
  }

  // Why a row can't be changed on this page, in plain words. Empty when it can. A wait has its own field.
  function whyNot(row, groups, effects) {
    if (row.kind === 'wait' || rowLook(row, groups, effects)) return '';
    const e = row.entries[0], q = t => '“' + t + '”';
    if (row.kind === 'off') return 'it only turns lights off, so there is nothing to choose.';
    if (row.kind === 'other') return (e.type === 'command' ? 'it runs the FPP command ' + q(e.command) : e.sequenceName ? 'it plays a recorded light sequence' : e.mediaName ? 'it plays music or video' : 'it is an FPP step of the kind ' + q(e.type)) + ', and this page only changes light effects and colors. Use the regular FPP site.';
    if (!row.entries.every(isOn)) return 'part of it is switched off in FPP. Switch that on in the regular FPP site first.';
    const parts = row.entries.filter(isLook), extra = parts.find(p => p.command === STATE || p.command === CLEAR), a = argsOf(parts[0]);
    if (extra) return 'it uses the FPP command ' + q(extra.command) + ', which this page has no controls for. Use the regular FPP site.';
    if (parts.length > 1 && parts.some(p => p.command === EFFECT)) return 'it runs ' + parts.length + ' light commands at the same time, and this page changes one effect at a time.';
    if (parts[0].command === EFFECT) {
      const fpp = a[2] || '';
      if (!effects.some(f => f.fpp === fpp)) return 'this page has no effect called ' + q(fpp.replace(/^WLED♪? - /, '')) + '.';
      if (a[1] !== 'Enabled') return 'it is set to ' + q(a[1]) + ' in FPP, so it mixes with other lights. This page only makes looks set to “Enabled”.';
      if ((a[3] || 'Horizontal') !== 'Horizontal') return 'its direction is set to ' + q(a[3]) + ' in FPP. This page only uses “Horizontal”.';
    } else if (parts.some(p => argsOf(p).length !== 3 || !/^#[0-9a-f]{6}$/i.test(argsOf(p)[2]))) return 'its color is saved in a form this page can’t read.';
    const used = parts.flatMap(p => (argsOf(p)[0] || '').split(',')), known = Object.values(groups).map(g => g.name), other = used.find(n => !known.includes(n));
    if (other !== undefined) return 'it plays on ' + q(other) + ', which is not one of the light groups this page uses.';
    if (parts[0].command === FILL && parts.length > 1) return 'it colors only some of the rows, or some of them twice. This page colors all six.';
    return 'it plays on ' + used.join(', ').replace(/, ([^,]*)$/, ' and $1') + ' together. This page plays on one window or all of them, with one row or both.';
  }

  // The steps with one row moved to another place, together with everything that belongs to it.
  function moveRow(steps, from, to) { const list = rows(steps); list.splice(to, 0, ...list.splice(from, 1)); return list.flatMap(r => r.entries); }
  // Where a row lands when it is dragged by this many pixels. boxes: the top and height of every row, before the drag.
  function dropAt(boxes, from, by) {
    const top = boxes[from].top + by, bottom = top + boxes[from].height, middle = b => b.top + b.height / 2;
    return from + boxes.filter((b, i) => i > from && bottom > middle(b)).length - boxes.filter((b, i) => i < from && top < middle(b)).length;
  }

  // ---- Schedule ----
  const MASK = 65536, BIT = [0x4000, 0x2000, 0x1000, 0x800, 0x400, 0x200, 0x100], DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const CODES = { 7: [0, 1, 2, 3, 4, 5, 6], 8: [1, 2, 3, 4, 5], 9: [0, 6], 10: [1, 3, 5], 11: [2, 4], 12: [0, 1, 2, 3, 4], 13: [5, 6] };
  // FPP's day code as a list of weekdays (Sunday is 0), or null for odd and even dates.
  function daysOf(code) {
    const d = Number(code);
    if (d >= MASK) return [0, 1, 2, 3, 4, 5, 6].filter(i => d & BIT[i]);
    return d >= 0 && d <= 6 ? [d] : CODES[d] ? CODES[d].slice() : null;
  }
  function dayCode(days) {
    const s = [...days].sort(), hit = Object.keys(CODES).find(k => CODES[k].join() === s.join());
    return s.length === 1 ? s[0] : hit ? +hit : s.reduce((n, i) => n + BIT[i], MASK);
  }
  function dayText(code) {
    const d = Number(code), s = daysOf(d);
    if (!s) return d === 14 ? 'on odd dates' : d === 15 ? 'on even dates' : 'on FPP day code ' + code;
    if (!s.length) return 'on no days yet';
    if (d === 7 || s.length === 7) return 'every day';
    if (s.join() === '1,2,3,4,5') return 'on weekdays';
    if (s.join() === '0,6') return 'on weekends';
    const n = s.map(i => s.length > 2 ? DAY[i].slice(0, 3) : DAY[i]);
    return 'on ' + (n.length > 1 ? n.slice(0, -1).join(', ') + ' and ' : '') + n[n.length - 1];
  }
  const SUN = { SunSet: 'sunset', Dusk: 'dusk', SunRise: 'sunrise', Dawn: 'dawn' };
  const normTime = t => ({ '25:00:00': 'SunRise', '26:00:00': 'SunSet' })[t] || String(t || '');
  const clock = min => { const h = Math.floor(min / 60) % 24, m = Math.floor(min % 60); return ((h + 11) % 12 + 1) + ':' + String(m).padStart(2, '0') + (h < 12 ? ' AM' : ' PM'); };
  function timeText(t, offset) {
    t = normTime(t);
    if (SUN[t]) { const o = Number(offset) || 0; return o ? Math.abs(o) + ' min ' + (o < 0 ? 'before ' : 'after ') + SUN[t] : SUN[t]; }
    if (/^(24:|00:00)/.test(t)) return 'midnight';
    const m = /^(\d{1,2}):(\d{2})/.exec(t);
    return m ? clock(+m[1] * 60 + +m[2]) : t || '?';
  }
  const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || ''), yearly = e => [e.startDate, e.endDate].some(s => /^0000-/.test(s || '') || (s && !isDate(s)));
  function dateText(e) {
    const y = yearly(e), one = s => { if (!isDate(s)) return s || '?'; const [a, m, d] = s.split('-').map(Number); return new Date(y ? 2024 : a, m - 1, d).toLocaleDateString('en-US', { month: 'long', day: 'numeric', ...(y ? {} : { year: 'numeric' }) }); };
    return one(e.startDate) + ' to ' + one(e.endDate) + (y ? ', every year' : '');
  }
  const isShow = e => !e.command && !!e.playlist;
  const over = (e, today) => !yearly(e) && isDate(e.endDate) && e.endDate < today;
  const sentence = e => (e.playlist || 'A show') + ' plays ' + dayText(e.day) + ', ' + timeText(e.startTime, e.startTimeOffset) + ' to ' + timeText(e.endTime, e.endTimeOffset) + '.';
  const newEntry = playlist => ({ enabled: 1, sequence: 0, playlist, day: 7, startTime: 'SunSet', startTimeOffset: 0, endTime: '23:00:00', endTimeOffset: 0, repeat: 1, startDate: '0000-12-01', startDateOffset: 0, endDate: '0000-01-06', endDateOffset: 0, stopType: 0 });

  // Every show has one entry in the schedule. FPP allows more, so these find the extra ones. A recorded sequence is not a show made here.
  const same = (e, name) => isShow(e) && !Number(e.sequence) && e.playlist === name;
  // The other entries of a show, next to the one at i (-1 for one that is not saved yet).
  const others = (list, name, i) => list.flatMap((e, n) => n !== i && same(e, name) ? [n] : []);
  // Turned-off entries of shows that have another one that is on.
  const leftovers = list => list.flatMap((e, i) => isShow(e) && !Number(e.enabled) && others(list, e.playlist, i).some(n => Number(list[n].enabled)) ? [i] : []);
  // Rows for the year, one per show: [{ e, i }] with the entry that is on first. Commands and an entry being made have their own.
  function lanes(list) {
    const rows = [], by = new Map();
    for (const x of list) {
      const key = x.i >= 0 && same(x.e, x.e.playlist) ? x.e.playlist : null;
      if (key !== null && by.has(key)) by.get(key).push(x); else { const row = [x]; rows.push(row); if (key !== null) by.set(key, row); }
    }
    return rows.map(r => r.sort((a, b) => !!Number(b.e.enabled) - !!Number(a.e.enabled) || a.i - b.i));
  }
  const taken = (name, used) => used.some(n => n.toLowerCase() === name.toLowerCase());
  function copyName(name, used) { const base = name.replace(/ \d+$/, ''); let k = 2; while (taken(base + ' ' + k, used)) k++; return base + ' ' + k; }
  const nameProblem = (name, used) => !name ? 'Give the show a name.' : !/^[\w][\w .,'()&!-]*$/.test(name) ? 'Use letters, numbers, spaces and dashes in the name.' : taken(name, used) ? 'You already have a show called ' + name + '.' : '';

  // Sun times for a day in minutes after midnight, worked out as FPP does: 90.8 degrees for sunrise and sunset, 96 for dawn and dusk.
  function sunTimes(date, lat, lon) {
    const noon = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12), rad = Math.PI / 180, n = Math.floor(noon / 864e5 + 2440587.5 - 2451545 + 0.0008 + 0.5 - lon / 360) + 0.0009 - lon / 360;
    const M = (357.5291 + 0.98560028 * n) % 360, Q = 1.9148 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad) + 0.0003 * Math.sin(3 * M * rad), l = (M + Q + 282.9372) % 360;
    const transit = 2451545 + n + 0.0053 * Math.sin(M * rad) - 0.0069 * Math.sin(2 * l * rad), dec = Math.asin(Math.sin(l * rad) * Math.sin(23.44 * rad));
    const at = (zenith, side, none) => {
      const c = (Math.cos(zenith * rad) - Math.sin(lat * rad) * Math.sin(dec)) / (Math.cos(lat * rad) * Math.cos(dec));
      if (!(Math.abs(c) <= 1)) return none;
      const t = new Date((transit + side * Math.acos(c) / rad / 360 - 2440587.5) * 864e5);
      return t.getHours() * 60 + t.getMinutes();
    };
    return { SunRise: at(90.833, -1, 480), SunSet: at(90.833, 1, 1200), Dawn: at(96, -1, 480), Dusk: at(96, 1, 1200) };
  }
  const minuteOf = (t, offset, sun) => { t = normTime(t); if (SUN[t]) return sun[t] + (Number(offset) || 0); const m = /^(\d{1,2}):(\d{2})/.exec(t); return m ? +m[1] * 60 + +m[2] : 0; };
  // Start and end on one day, in minutes after that day's midnight. An end before the start is on the next day.
  function span(e, sun) { const a = minuteOf(e.startTime, e.startTimeOffset, sun); let b = minuteOf(e.endTime, e.endTimeOffset, sun); if (b < a) b += 1440; return { a, b }; }
  // The same entry with its start or end moved to a minute of the day. A time tied to the sun stays tied to it.
  function moved(e, which, minute, sun) {
    const t = normTime(e[which]), out = { ...e }, m = Math.round(minute);
    if (SUN[t]) { out[which + 'Offset'] = Math.max(-120, Math.min(120, m - sun[t])); return out; }
    const day = m === 1440 && which === 'endTime' ? 1440 : ((m % 1440) + 1440) % 1440, p = n => String(n).padStart(2, '0');
    out[which] = p(Math.floor(day / 60)) + ':' + p(day % 60) + ':00'; return out;
  }
  const dayName = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  // Is this date between the entry's first and last day? Null for holidays, which only FPP can look up.
  function inSeason(e, date) {
    if (!isDate(e.startDate) || !isDate(e.endDate)) return null;
    const full = dayName(date);
    if (!yearly(e)) return full >= e.startDate && full <= e.endDate;
    const md = full.slice(5), a = e.startDate.slice(5), b = e.endDate.slice(5);
    return a <= b ? md >= a && md <= b : md >= a || md <= b;
  }
  function plays(e, date) { const d = daysOf(e.day); return !!inSeason(e, date) && (d ? d.includes(date.getDay()) : +e.day === 14 ? date.getDate() % 2 === 1 : +e.day === 15 ? date.getDate() % 2 === 0 : false); }
  // The stretches of its season inside a window of days: [{ from, to }] as day numbers, or null for holidays.
  function seasons(e, start, count) {
    const out = [];
    for (let n = 0; n < count; n++) {
      const inside = inSeason(e, new Date(start.getFullYear(), start.getMonth(), start.getDate() + n)); if (inside === null) return null;
      const last = out[out.length - 1]; if (inside) { if (last && last.to === n) last.to = n + 1; else out.push({ from: n, to: n + 1 }); }
    }
    return out;
  }
  // A show that lights anything always ends by turning it off, or FPP leaves it lit. Added once, at the very end.
  function withEnd(p, models) { return leavesOn(p, models) ? { ...p, leadOut: [...(Array.isArray(p.leadOut) ? p.leadOut : []), offStep(models.map(m => m.name))] } : p; }

  // What is wrong with an entry, in words, or ''.
  function entryProblem(e) {
    if (!e.playlist) return 'Pick a show.';
    const d = daysOf(e.day); if (d && !d.length) return 'Pick at least one day.';
    for (const [t, o, w] of [[e.startTime, e.startTimeOffset, 'start'], [e.endTime, e.endTimeOffset, 'end']]) {
      if (!SUN[normTime(t)] && !/^\d{2}:\d{2}:\d{2}$/.test(t)) return 'Set the ' + w + ' time.';
      if (SUN[normTime(t)] && !(Math.abs(Number(o) || 0) <= 120)) return 'Keep the minutes before or after within 120.';
    }
    if (normTime(e.startTime) === normTime(e.endTime) && (+e.startTimeOffset || 0) === (+e.endTimeOffset || 0)) return 'The start and end are the same, so it would never play.';
    if (!e.startDate || !e.endDate) return 'Set the first and last day.';
    if (!yearly(e) && isDate(e.startDate) && isDate(e.endDate) && e.startDate > e.endDate) return 'The last day is before the first day.';
    return '';
  }

  const api = { ROWS, SOLID, STRIPS, SCENES, SUN, DAY, STOP, sceneLook, lookIds, lookCommands, cmd, wait, offStep, lookEntries, isLook, isOff, isOn, player, frames, leavesOn, rows, readArgs, rowLook, whyNot, moveRow, dropAt,
    daysOf, dayCode, dayText, normTime, clock, timeText, isDate, yearly, dateText, isShow, others, leftovers, lanes, copyName, nameProblem, over, sentence, newEntry, entryProblem, sunTimes, span, moved, dayName, inSeason, plays, seasons, withEnd };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Shows = api;
})(this);
