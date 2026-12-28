/* The Schedule screen: FPP's own schedule as a calendar you can drag, and as a year. Nothing changes in FPP until "Save to FPP". */
window.ScheduleScreen = function (H) {
  'use strict';
  const { $, el, api, S, busy, C, L, copy, same, say, twice, demo } = H, K = window.Calendar, SNAP = 15, HEIGHT = 480;
  let sched = null, was = null, playlists = [], shows = {}, item = null, view = 'week', at = new Date(), place = null, fromFpp = [], loaded = 0; // item: { i, e } while editing, i = -1 for a new one
  const COLORS = ['#FFC867', '#8FBCF2', '#8ED1A4', '#F2A7A0', '#C9B2F0', '#7FD3D6', '#E8D58A'], colorOf = name => COLORS[Math.max(0, playlists.indexOf(name)) % COLORS.length];
  const phone = () => innerWidth <= 700, midnight = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + (n || 0)), round = m => Math.round(m / SNAP) * SNAP;
  const page = () => K.page(at, view), sunday = () => K.page(at, 'week')[0], sun = d => L.sunTimes(d, place.lat, place.lon);

  // ---- Loading and saving ----
  async function open() {
    const mine = ++loaded;
    try {
      await H.loadLive(); const names = await H.list(), s = await api('schedule');
      if (!Array.isArray(s)) throw new Error('FPP didn’t send its schedule.');
      if (!place) { const one = async (n, d) => { try { const r = await api('settings/' + n), v = parseFloat(r.value ?? r.default); return Number.isFinite(v) ? v : d; } catch { return d; } }; place = { lat: await one('Latitude', 38.938524), lon: await one('Longitude', -104.600945) }; }
      if (mine !== loaded) return;
      playlists = names.sort((a, b) => a.localeCompare(b)); sched = s; was = copy(s); shows = {}; pics.clear();
      await fetchPage(); draw();
      for (const n of playlists) { try { shows[n] = await H.getShow(n); } catch { shows[n] = null; } if (mine !== loaded) return; paintAll(n); }
      if (!drag) draw(); if (item) preview();
    } catch (x) { if (mine === loaded) { sched = null; say('sched-note', 'The schedule could not be loaded: ' + x.message); } }
  }
  // FPP works out what it will really play. Only an entry that is being edited is worked out here.
  async function fetchPage() {
    const days = page(), here = () => { const now = page(); return now.length === days.length && +now[0] === +days[0]; };
    // A day more on both sides, for what is skipped on the first day and the early morning after the last.
    try { const r = await api('fppd/schedule/range?start=' + midnight(days[0], -1) / 1000 + '&end=' + midnight(days[days.length - 1], 2) / 1000); if (here()) fromFpp = (r.schedule || {}).items || []; }
    catch { if (here()) fromFpp = null; }
  }
  async function save(next) {
    if (!sched) throw new Error('The schedule hasn’t loaded.');
    if (!same(await api('schedule'), was)) { item = null; await open(); throw new Error('The schedule was changed on the regular FPP site in the meantime. It is up to date here now, so please make your change again.'); }
    await api('schedule', 'POST', next); sched = await api('schedule'); was = copy(sched); fromFpp = null; // drawn from the entries until FPP has read them
    let late = ''; try { await api('schedule/reload', 'POST', ''); } catch { late = ' FPP did not pick it up yet. Restart FPPD on the regular FPP site.'; }
    setTimeout(async () => { await fetchPage(); if (sched) draw(); }, demo ? 0 : 1500);
    return late;
  }

  // ---- One small picture per show, copied onto every day it plays ----
  const pics = new Map();
  function pic(name) {
    if (!pics.has(name)) { const p = shows[name]; if (!p) return null; const now = performance.now(), q = { cv: el('canvas', { width: 480, height: 200 }), moments: H.moments(p), runs: [], from: now }; pics.set(name, q); H.frame(q, now); }
    return pics.get(name);
  }
  const onto = (cv, q) => { const g = cv.getContext('2d'); if (q) g.drawImage(q.cv, 0, 0, cv.width, cv.height); else { g.fillStyle = '#17212A'; g.fillRect(0, 0, cv.width, cv.height); } };
  const mini = name => { const cv = el('canvas', { width: 240, height: 100 }); cv.dataset.show = name; cv.setAttribute('aria-hidden', 'true'); onto(cv, pic(name)); return cv; };
  function paintAll(only) { for (const cv of document.querySelectorAll('#schedule canvas[data-show]')) if (!only || cv.dataset.show === only) onto(cv, pic(cv.dataset.show)); }
  let last = 0;
  function tick(now) {
    requestAnimationFrame(tick);
    if (document.hidden || S.view !== 'schedule' || !H.moving() || now - last < 100) return;
    last = now; const seen = new Set([...document.querySelectorAll('#schedule canvas[data-show]')].map(c => c.dataset.show));
    for (const n of seen) { const q = pics.get(n); if (q) H.frame(q, now); } paintAll();
  }
  requestAnimationFrame(tick);

  // ---- The week ----
  const blocks = () => K.plan(sched, page(), { sunOf: sun, fpp: fromFpp, draft: item });
  // The week is drawn from the late afternoon until 2 AM, or longer when a show needs it.
  let scale = null; // { lo, hi, px } of what is on screen, so a drag doesn't make the hours jump
  function draw() {
    if (!sched) return;
    const month = view === 'month', now = new Date();
    $('cal-name').textContent = K.title(at, view); $('cal-now').hidden = K.isNow(at, view, now); $('cal-now').textContent = month ? 'This month' : 'This week';
    $('cal-back').setAttribute('aria-label', month ? 'Earlier month' : 'Earlier week'); $('cal-next').setAttribute('aria-label', month ? 'Later month' : 'Later week');
    for (const b of $('cal-view').children) b.setAttribute('aria-pressed', String(b.dataset.v === view));
    $('week').hidden = $('day-pills').hidden = month; $('month').hidden = !month;
    if (month) { $('week').replaceChildren(); $('day-pills').replaceChildren(); drawMonth(); } else { $('month').replaceChildren(); drawWeek(); }
    $('cal-note').textContent = !playlists.length ? 'Make a show first, on the Shows screen.' : Math.abs(place.lat - 38.938524) < 1e-4 && Math.abs(place.lon + 104.600945) < 1e-4 ? 'Sunset here is for Falcon, Colorado, which is FPP’s standard setting. Set your own location on the regular FPP site to get your sunset.'
      : month ? (phone() ? 'Tap a day to open it.' : 'Click a day to open its week, or drag a show onto a day.') : phone() ? 'Tap a show to change it. Tap an empty time to add one.' : 'Drag a show onto a day, or drag its edges to change the times.';
    drawTray(); drawSeason();
  }
  function drawWeek() {
    const start = sunday(), today = L.dayName(new Date()), all = blocks(), wide = !phone(), suns = [0, 1, 2, 3, 4, 5, 6].map(d => sun(midnight(start, d)));
    if (!drag) { const lo = Math.floor((Math.min(16 * 60, suns[0].SunSet - 60, ...all.map(b => b.a))) / 60), hi = Math.min(lo + 24, Math.ceil(Math.max(26 * 60, ...all.map(b => b.b)) / 60)); scale = { lo, hi, px: HEIGHT / ((hi - lo) * 60) }; }
    const { lo, hi, px } = scale, y = m => (m - lo * 60) * px, box = $('week'), days = wide ? [0, 1, 2, 3, 4, 5, 6] : [at.getDay()], every = hi - lo > 14 ? 3 : hi - lo > 9 ? 2 : 1, set = suns[days[0]].SunSet;
    box.style.gridTemplateColumns = '58px repeat(' + days.length + ',minmax(0,1fr))';
    const hours = Array.from({ length: hi - lo + 1 }, (_, n) => lo + n).filter(h => !(h % every)), gut = el('div', { className: 'gut' }, ...hours.filter(h => h > lo && h < hi && Math.abs(y(h * 60) - y(set)) > 24).map(h => { const s = el('span', { textContent: L.clock(h * 60).replace(':00', '') }); s.style.top = y(h * 60) + 'px'; return s; }));
    if (set > lo * 60 && set < hi * 60) { const s = el('span', { className: 'sun' }, 'Sunset', el('br'), L.clock(set).replace(' PM', '')); s.style.top = y(set) + 'px'; gut.append(s); }
    gut.style.height = HEIGHT + 'px';
    const cols = days.map(d => {
      const col = el('div', { className: 'col' }), at = v => Math.max(0, Math.min(100, y(v) / HEIGHT * 100)).toFixed(1) + '%';
      col.dataset.d = d; col.style.cssText = 'height:' + HEIGHT + 'px;background:linear-gradient(#2F5877 ' + at(suns[d].SunRise + 60) + ',#2F5877 ' + at(suns[d].SunSet - 90) + ',#5B4A63 ' + at(suns[d].SunSet) + ',#142433 ' + at(suns[d].Dusk + 25) + ',#0B131B ' + at(1440) + ',#0B131B ' + at(suns[d].SunRise + 1380) + ',#5B4A63 ' + at(suns[d].SunRise + 1440) + ',#2F5877 ' + at(suns[d].SunRise + 1500) + ')';
      for (const h of hours) { const i = el('i'); i.style.top = y(h * 60) + 'px'; col.append(i); }
      const mid = el('i', { className: 'midnight' }); mid.style.top = y(1440) + 'px'; col.append(mid);
      const line = el('i', { className: 'set' }); line.style.top = y(suns[d].SunSet) + 'px'; col.append(line);
      const n = new Date(), m = (n.getHours() * 60 + n.getMinutes() + 720) % 1440 + 720; // the early morning is still last night
      if (L.dayName(midnight(start, d + (m >= 1440 ? 1 : 0))) === today) { const i = el('i', { className: 'now' }); if (m > lo * 60 && m < hi * 60) { i.style.top = y(m) + 'px'; col.append(i); } }
      all.filter(b => b.d === d).forEach(b => col.append(block(b, y))); return col;
    });
    const keep = document.activeElement && document.activeElement.closest('.show'), focus = keep && [keep.dataset.id, keep.parentNode.dataset.d];
    box.replaceChildren(el('div'), ...days.map(d => { const n = midnight(start, d); return el('div', { className: 'day' + (L.dayName(n) === today ? ' today' : ''), textContent: n.toLocaleDateString('en-US', wide ? { weekday: 'short' } : { weekday: 'long' }) + ' ' + n.getDate() }); }), gut, ...cols);
    if (focus) { const b = box.querySelector('.col[data-d="' + focus[1] + '"] .show[data-id="' + focus[0] + '"] button'); if (b) b.focus({ preventScroll: true }); }
    $('day-pills').replaceChildren(...[0, 1, 2, 3, 4, 5, 6].map(d => {
      const n = midnight(start, d), m = el('span', { className: 'mini' }, ...all.filter(b => b.d === d && !b.skipped).map(b => { const i = el('i'); i.style.cssText = '--c:' + colorOf(b.e.playlist) + ';top:' + y(b.a) / HEIGHT * 100 + '%;height:' + Math.max(4, (b.b - b.a) * px / HEIGHT * 100) + '%'; return i; }));
      const p = el('button', { type: 'button', onclick: () => { at = n; draw(); } }, el('span', { className: L.dayName(n) === today ? 'today' : '', textContent: n.toLocaleDateString('en-US', { weekday: 'short' }) }), el('span', { textContent: n.getDate() }), m); p.setAttribute('aria-pressed', String(d === at.getDay())); p.setAttribute('aria-label', L.DAY[d] + ' ' + n.getDate()); return p;
    }));
  }
  // AM and PM are left out for an evening, where they are clear.
  const brief = b => b.a >= 720 && b.b <= 1440 ? times(b).replace(/ .M/g, '') : times(b);
  // The picture under the name, as large as the block allows.
  function picture(name, h) {
    const wide = Math.min(300, ($('week').clientWidth - 58) / (phone() ? 1 : 7) - 32), free = h - (phone() ? 58 : 50), cv = mini(name);
    if (free < 30) return []; if (free < wide * 5 / 12) cv.style.width = free * 12 / 5 + 'px'; return [cv];
  }
  // ---- The month ----
  function drawMonth() {
    const days = page(), all = blocks(), today = L.dayName(new Date()), small = phone(), held = document.activeElement && document.activeElement.closest('#month .cell'), focus = held && held.dataset.d;
    const cells = days.map((n, d) => {
      const list = all.filter(b => b.d === d), name = b => L.isShow(b.e) ? b.e.playlist : b.e.command, main = K.lead(list), more = list.filter(b => b !== main);
      const cell = el('button', { type: 'button', className: 'cell' + (n.getMonth() === at.getMonth() ? '' : ' other') + (L.dayName(n) === today ? ' today' : ''), onclick: () => { if (!dragged) go(n, 'week'); } }, el('b', { textContent: n.getDate() }));
      cell.dataset.d = d; cell.setAttribute('aria-label', n.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }) + ': ' + (list.map(b => name(b) + ' ' + times(b) + (b.skipped ? ', skipped' : '')).join('; ') || 'nothing scheduled'));
      const color = b => L.isShow(b.e) ? colorOf(b.e.playlist) : '#A9B8C4';
      // A phone has no room for words, so each show is a bar from noon to noon, in its color.
      if (small) cell.append(el('span', { className: 'mini' }, ...list.filter(b => !b.skipped).map(b => { const i = el('i'), y = m => Math.max(0, Math.min(100, (m - 720) / 14.4)); i.style.cssText = '--c:' + color(b) + ';top:' + y(b.a) + '%;height:' + Math.max(8, y(b.b) - y(b.a)) + '%'; return i; })));
      // There is rarely more than one show on a day, so one is drawn large. Any other is named below it.
      else if (main) {
        const c = el('span', { className: 'chip' + (main.skipped ? ' skipped' : '') + (item && item.i === main.id ? ' picked' : '') }, ...(L.isShow(main.e) ? [mini(main.e.playlist)] : []), el('b', { textContent: name(main) }), el('small', { textContent: main.skipped ? 'Skipped' : brief(main) }));
        c.style.setProperty('--c', color(main)); cell.append(c, ...(more.length ? [el('small', { textContent: '+ ' + (more.length > 1 ? more.length + ' more' : name(more[0])) })] : []));
      }
      return cell;
    });
    $('month').replaceChildren(...days.slice(0, 7).map(n => el('div', { className: 'day', textContent: n.toLocaleDateString('en-US', { weekday: small ? 'narrow' : 'short' }) })), ...cells);
    if (focus) { const c = cells[focus]; if (c) c.focus({ preventScroll: true }); }
  }
  const times = b => L.clock(b.a) + (b.b > b.a ? ' to ' + L.clock(b.b) : '');
  function block(b, y) {
    const { e, id } = b, show = L.isShow(e), h = Math.max(20, (b.b - b.a) * scale.px - 2), name = show ? e.playlist : e.command, gone = show && !Number(e.sequence) && !playlists.includes(e.playlist), picked = item && item.i === id;
    const face = el('button', { type: 'button' }, el('b', { textContent: name }), ...(h > 36 ? [el('small', { textContent: b.skipped ? 'Skipped' : gone ? 'Show missing' : brief(b) })] : []), ...(show ? picture(name, h) : []));
    face.setAttribute('aria-label', name + ', ' + L.DAY[b.day % 7] + ', ' + times(b) + (b.skipped ? ', skipped because another show is playing' : '') + (gone ? ', this show no longer exists' : ''));
    face.onclick = () => { if (dragged) return; if (show) { if (!picked) pick(id); } else say('sched-note', name + ' is an FPP command. Change it on the regular FPP site.'); };
    face.onkeydown = ev => { const d = { ArrowUp: -SNAP, ArrowDown: SNAP }[ev.key]; if (!d || !show) return; ev.preventDefault(); if (!picked) pick(id); shift('move', copy(item.e), d, b.day); draw(); drawForm(); };
    const box = el('div', { className: 'show' + (b.skipped ? ' skipped' : '') + (picked ? ' picked' : '') + (show ? '' : ' command') }, face, ...(show ? [el('div', { className: 'grip a' }), el('div', { className: 'grip b' })] : []));
    box.dataset.id = id; box.dataset.day = b.day; box.style.cssText = '--c:' + (gone ? '#C9584E' : show ? colorOf(name) : '#A9B8C4') + ';top:' + y(b.a) + 'px;height:' + h + 'px;z-index:' + (40 - (id < 0 ? sched.length : id)); return box;
  }
  function shift(how, base, by, d) {
    const s = sun(midnight(sunday(), d)), at = L.span(base, s); let e = base;
    if (how !== 'b') { const a = how === 'a' ? Math.min(at.a + by, at.b - SNAP) : at.a + by; if (a < 0 || a >= 1440) return; e = L.moved(e, 'startTime', a, s); }
    if (how !== 'a') e = L.moved(e, 'endTime', how === 'b' ? Math.max(at.b + by, at.a + SNAP) : at.b + by, s);
    Object.assign(item.e, e);
  }

  // ---- Dragging ----
  let drag = null, dragged = false;
  function follow(move, done) {
    const end = ev => { removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); const d = drag; drag = null; if (d) done(ev, d); setTimeout(() => { dragged = false; }); };
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  }
  // Measured on the calendar itself, because a drag redraws the columns.
  // A place in a column as a weekday in FPP and a minute of it. After midnight that is the next day.
  const spot = (col, m) => { const d = +col.dataset.d + (m >= 1440 ? 1 : 0); return { day: midnight(sunday(), d), m: Math.max(0, m % 1440), past: m >= 1440 ? 1440 : 0 }; };
  const minuteAt = ev => scale.lo * 60 + (ev.clientY - $('week').querySelector('.col').getBoundingClientRect().top) / scale.px;
  $('week').addEventListener('pointerdown', ev => {
    const col = ev.target.closest('.col'); if (!col || ev.button || !sched) return;
    const box = ev.target.closest('.show'), y0 = ev.clientY; dragged = false;
    if (box) {
      const id = +box.dataset.id, day = +box.dataset.day, held = box.classList.contains('picked'); if (box.classList.contains('command') || (ev.pointerType !== 'mouse' && !held)) return;
      const how = ev.target.classList.contains('grip') ? (ev.target.classList.contains('a') ? 'a' : 'b') : 'move'; let base = null; drag = {};
      follow(m => { const by = round((m.clientY - y0) / scale.px); if (!base) { if (Math.abs(m.clientY - y0) < 5) return; if (!item || item.i !== id) pick(id, true); base = copy(item.e); dragged = true; } if (by !== drag.by) { drag.by = by; shift(how, base, by, day); draw(); drawForm(); } }, () => { if (base) { draw(); drawForm(); } });
    } else if (ev.pointerType === 'mouse') {
      const p = spot(col, Math.floor(minuteAt(ev) / SNAP) * SNAP), from = p.m; let made = false; drag = {};
      follow(m => { if (Math.abs(m.clientY - y0) < 8 && !made) return; const to = Math.max(0, round(minuteAt(m)) - p.past), a = Math.min(from, to), b = Math.max(from, to, a + SNAP); if (!made) { made = true; dragged = true; create(p.day, a, b, null, true); } if (item) { const s = sun(p.day); Object.assign(item.e, L.moved(L.moved(item.e, 'startTime', Math.min(a, 1425), s), 'endTime', b, s)); draw(); drawForm(); } }, () => { if (made) draw(); });
    }
  });
  $('week').addEventListener('click', ev => { const col = ev.target.closest('.col'); if (!col || dragged || ev.target.closest('.show') || !sched) return; const p = spot(col, Math.floor(minuteAt(ev) / 30) * 30); create(p.day, p.m, p.m + 120); });
  // A show that is in the schedule already has its entry opened, never a second one made.
  function reopen(name) { const l = L.others(sched, name, -1), i = l.find(n => Number(sched[n].enabled)) ?? l[0]; pick(i); say('sched-note', name + ' is already in the schedule, so this is its entry.'); }
  // A new entry on one weekday. Over Christmas it follows the season each year, otherwise it runs for a month.
  // The show for a new entry: one that has none yet, if there is one.
  const free = () => { const l = playlists.filter(n => !L.others(sched, n, -1).length), from = l.length ? l : playlists; return from.includes('Christmas') ? 'Christmas' : from[0]; };
  function create(day, a, b, name, quiet) {
    if (!playlists.length) return say('sched-note', 'Make a show first, on the Shows screen.');
    const e = L.newEntry(name || (item && item.i < 0 && item.e.playlist) || free()), s = sun(day);
    e.day = day.getDay(); if (!L.inSeason(e, day)) { e.startDate = L.dayName(day); e.endDate = L.dayName(midnight(day, 30)); }
    if (a === null) return begin(-1, e, quiet); // the usual sunset to bedtime
    e.startTime = '17:00:00'; begin(-1, L.moved(L.moved(e, 'startTime', a, s), 'endTime', b, s), quiet);
  }
  function drawTray() {
    if (drag) return;
    $('tray').replaceChildren(...playlists.map(n => {
      const b = el('button', { type: 'button', onclick: () => { if (dragged || !sched) return; if (L.others(sched, n, -1).length) return reopen(n); const days = page(), day = view === 'month' ? at : days[0], e = L.newEntry(n); if (!days.some(d => L.inSeason(e, d))) { e.startDate = L.dayName(day); e.endDate = L.dayName(midnight(day, 30)); } begin(-1, e); } }, mini(n), el('span', { textContent: n }));
      b.style.setProperty('--c', colorOf(n)); b.setAttribute('aria-label', 'Schedule ' + n);
      b.addEventListener('pointerdown', ev => {
        if (ev.button || ev.pointerType !== 'mouse') return; ev.preventDefault(); const x0 = ev.clientX, y0 = ev.clientY; let ghost = null; drag = {};
        follow(m => { if (!ghost) { if (Math.hypot(m.clientX - x0, m.clientY - y0) < 6) return; dragged = true; ghost = el('div', { className: 'ghost' }, mini(n)); document.body.append(ghost); } ghost.style.left = m.clientX - 66 + 'px'; ghost.style.top = m.clientY - 10 + 'px'; },
          m => { if (!ghost) return; ghost.remove(); const under = document.elementFromPoint(m.clientX, m.clientY), col = under && under.closest('#week .col'), cell = under && under.closest('#month .cell'); if (col) { const p = spot(col, round(minuteAt(m))); create(p.day, p.m, p.m + 120, n); } else if (cell) create(page()[+cell.dataset.d], null, null, n); });
      });
      return b;
    }));
  }

  // ---- The year ----
  function drawSeason() {
    const now = new Date(), first = new Date(now.getFullYear(), now.getMonth() - 1, 1), months = Array.from({ length: 13 }, (_, n) => new Date(first.getFullYear(), first.getMonth() + n, 1)), total = Math.round((months[12] - first) / 864e5), pct = n => n / total * 100 + '%';
    const shown = view === 'month' ? new Date(at.getFullYear(), at.getMonth(), 1) : sunday(), wide = view === 'month' ? new Date(at.getFullYear(), at.getMonth() + 1, 0).getDate() : 7, here = Math.round((shown - first) / 864e5), list = sched.map((e, i) => ({ e: item && item.i === i ? item.e : e, i })).concat(item && item.i < 0 ? [{ e: item.e, i: -1 }] : []);
    const head = el('div', { className: 'months' }, ...months.slice(0, 12).map(m => el('span', { textContent: m.toLocaleDateString('en-US', { month: phone() ? 'narrow' : 'short' }) }))); head.style.gridTemplateColumns = months.slice(0, 12).map((m, n) => Math.round((months[n + 1] - m) / 864e5) + 'fr').join(' ');
    drawLeftovers();
    $('season').replaceChildren(el('div', { className: 'corner' }), head, ...L.lanes(list).map(row => {
      // One row per show. Only the entries that are on have bars, or the first one if none is.
      const more = row.length - 1, bars = row.filter((x, n) => !n || Number(x.e.enabled)).map(({ e, i }) => {
      const show = L.isShow(e), on = !!Number(e.enabled), runs = L.seasons(e, first, total), name = show ? e.playlist : e.command, go = () => { if (dragged) return; if (show) { if (!item || item.i !== i) pick(i); } else say('sched-note', name + ' is an FPP command. Change it on the regular FPP site.'); };
      const label = el('button', { type: 'button', className: 'lane-name', onclick: go }, el('b', { textContent: name }), el('small', { textContent: !on ? 'Turned off' : show ? cap(L.timeText(e.startTime, e.startTimeOffset)) + ' to ' + L.timeText(e.endTime, e.endTimeOffset) : L.timeText(e.startTime, e.startTimeOffset) }));
      label.setAttribute('aria-label', (show ? L.sentence(e) : name) + ' ' + L.dateText(e) + (on ? '' : ', turned off'));
      if (more) label.append(el('small', { className: 'say', textContent: 'Listed ' + (more > 1 ? more + 1 + ' times' : 'twice') }));
      const lane = [...(runs || [{ from: 0, to: total }]).map(r => {
        const bar = el('div', { className: 'bar' + (on && runs ? '' : ' off'), title: L.dateText(e), onclick: go }); bar.style.left = pct(r.from); bar.style.width = pct(r.to - r.from);
        if (show && runs) for (const [side, which] of [['a', 'startDate'], ['b', 'endDate']]) {
          if ((side === 'a' && r.from === 0) || (side === 'b' && r.to === total)) continue;
          const grip = el('u', { className: side });
          grip.addEventListener('pointerdown', ev => {
            if (ev.button) return; ev.preventDefault(); ev.stopPropagation(); const box = bar.parentNode.getBoundingClientRect(); drag = {}; let started = false; const x0 = ev.clientX;
            follow(m => {
              if (!started) { if (Math.abs(m.clientX - x0) < 4) return; started = dragged = true; if (!item || item.i !== i) pick(i, true); }
              const n = Math.max(0, Math.min(total - 1, side === 'a' ? Math.round((m.clientX - box.left) / box.width * total) : Math.round((m.clientX - box.left) / box.width * total) - 1)), limit = side === 'a' ? Math.min(n, r.to - 1) : Math.max(n, r.from), day = L.dayName(midnight(first, limit));
              item.e[which] = L.yearly(item.e) ? '0000' + day.slice(4) : day; draw(); drawForm();
            }, () => { if (started) { draw(); drawForm(); } });
          });
          bar.append(grip);
        }
        return bar;
      }), ...(runs && runs.length ? [] : [el('em', { textContent: runs ? (L.over(e, L.dayName(now)) ? 'Over since ' : 'Runs ') + L.dateText(e) : L.dateText(e) })])];
      return { label, lane, color: show ? colorOf(name) : '#A9B8C4' };
      });
      const { label, color } = bars[0], lane = el('div', { className: 'lane' }, ...bars.flatMap(b => b.lane));
      if (here > -wide && here < total) { const w = el('span', { className: 'here' }); w.style.left = pct(Math.max(0, here)); w.style.width = pct(wide); lane.append(w); }
      for (const n of [label, lane]) n.style.setProperty('--c', color);
      return [label, lane];
    }).flat(), ...(list.length ? [] : [el('p', { className: 'soft', textContent: 'Nothing is scheduled yet.' })]));
  }
  // Turned-off copies of a show that is also on only make the schedule harder to read, so they can go in one step.
  function drawLeftovers() {
    const extra = L.leftovers(sched), box = $('season-note'); box.hidden = !extra.length || !!item; if (box.hidden) return box.replaceChildren();
    const names = [...new Set(extra.map(i => sched[i].playlist))].join(' and '), one = extra.length === 1, gone = el('button', { type: 'button', textContent: one ? 'Remove it' : 'Remove these ' + extra.length });
    twice(gone, () => true, 'Really remove ' + (one ? 'it?' : 'them?'), async () => { try { await save(sched.filter((_, i) => !extra.includes(i))); draw(); say('sched-note', 'Removed. ' + names + (one ? ' has' : ' keep') + ' the entry that is turned on.'); } catch (x) { say('sched-note', 'Not removed. ' + x.message); } });
    box.replaceChildren(el('span', { textContent: (one ? 'There is a turned-off extra entry for ' : 'There are ' + extra.length + ' turned-off extra entries for ') + names + '. ' + (one ? 'It never plays.' : 'They never play.') }), gone);
  }
  const cap = s => s[0].toUpperCase() + s.slice(1);

  // ---- Editing one entry ----
  function pick(i, quiet) { if (sched && L.isShow(sched[i] || {})) begin(i, copy(sched[i]), quiet); }
  function begin(i, e, quiet) { item = { i, e, wins: '' }; drawn = ''; say('sched-note'); $('sched-edit').hidden = false; drawForm(); if (!drag) draw(); if (!quiet && innerWidth <= 900) $('sched-edit').scrollIntoView({ block: 'start', behavior: 'smooth' }); }
  function close() { item = null; drawn = ''; $('sched-edit').hidden = true; H.unpicture($('ed-preview')); draw(); }
  function preview() { const p = item && shows[item.e.playlist]; H.picture($('ed-preview'), p ? H.moments(p) : []); }
  let drawn = '';
  function drawForm() {
    const e = item.e, box = $('ed-form'), select = (value, options, work) => el('select', { onchange: ev => work(ev.target.value) }, ...options.map(([v, t]) => el('option', { value: v, textContent: t, selected: String(v) === String(value) })));
    const label = (t, ...kids) => el('label', {}, el('span', { className: 'label', textContent: t }), ...kids), days = L.daysOf(e.day), set = (k, v) => { e[k] = v; redraw(); };
    const twins = L.others(sched, e.playlist, item.i), mine = item.i >= 0 && L.isShow(sched[item.i]) && sched[item.i].playlist === e.playlist, split = twins.length > 0 && (!mine || !!item.split);
    const line = el('p', { style: 'font-size:18px;font-weight:600', textContent: L.sentence(e) }), note = el('p', { className: 'say', id: 'ed-note' }); note.setAttribute('aria-live', 'polite');
    const refresh = () => { line.textContent = L.sentence(e); draw(); if (drawn !== e.playlist) { drawn = e.playlist; preview(); } }, redraw = () => { drawForm(); draw(); };
    const time = (which, title) => {
      const t = L.normTime(e[which]), tied = !!L.SUN[t], off = which + 'Offset', put = v => { e[which] = v; refresh(); };
      const kind = select(tied ? t : 'time', [['time', 'At a set time'], ...Object.entries(L.SUN).map(([k, v]) => [k, cap(v)])], v => { e[which] = v === 'time' ? (which === 'startTime' ? '17:00:00' : '23:00:00') : v; e[off] = 0; redraw(); });
      const value = tied ? el('input', { type: 'number', min: -120, max: 120, step: 5, value: Number(e[off]) || 0, onchange: ev => { e[off] = Math.round(Number(ev.target.value) || 0); refresh(); } })
        : el('input', { type: 'time', value: /^24:/.test(t) ? '00:00' : t.slice(0, 5), onchange: ev => { const v = ev.target.value; if (v) put(which === 'endTime' && v === '00:00' ? '24:00:00' : v + ':00'); } });
      return el('div', { className: 'two' }, label(title, kind), label(tied ? 'Minutes after' : 'Time', value));
    };
    const date = (which, title) => { const v = e[which], fixed = !L.isDate(v); return label(title, fixed && v ? el('div', { className: 'row' }, el('b', { textContent: v }), el('button', { type: 'button', textContent: 'Use a date', onclick: () => { const d = L.dayName(new Date()); e[which + 'Offset'] = 0; set(which, L.yearly(e) ? '0000' + d.slice(4) : d); } })) : el('input', { type: 'date', value: String(v || '').replace(/^0000/, new Date().getFullYear()), onchange: ev => { const d = ev.target.value; if (d) { e[which] = every.checked ? '0000' + d.slice(4) : d; refresh(); } } })); };
    const every = el('input', { type: 'checkbox', checked: L.yearly(e), onchange: ev => { const y = new Date().getFullYear(), wrap = e.startDate.slice(5) > e.endDate.slice(5), early = wrap && L.dayName(new Date()).slice(5) <= e.endDate.slice(5); for (const k of ['startDate', 'endDate']) e[k] = (ev.target.checked ? '0000' : String(y - (early ? 1 : 0) + (wrap && k === 'endDate' ? 1 : 0))) + e[k].slice(4); redraw(); } });
    const names = playlists.includes(e.playlist) || !e.playlist ? playlists : [e.playlist, ...playlists];
    const dayBox = days ? el('div', { className: 'days' }, ...L.DAY.map((n, d) => { const b = el('button', { type: 'button', textContent: n.slice(0, 2), onclick: () => set('day', L.dayCode(days.includes(d) ? days.filter(x => x !== d) : [...days, d])) }); b.setAttribute('aria-label', n); b.setAttribute('aria-pressed', String(days.includes(d))); return b; }))
      : el('div', { className: 'row' }, el('span', { textContent: 'Plays ' + L.dayText(e.day) }), el('button', { type: 'button', textContent: 'Pick weekdays', onclick: () => set('day', 7) }));
    const saveIt = el('button', { type: 'button', className: 'main grow', textContent: split ? 'Copy the show and save' : 'Save to FPP', onclick: () => busy(saveIt, async () => {
      const bad = L.entryProblem(e); if (bad) { note.textContent = bad; return; }
      if (split) try { await makeCopy(e); } catch (x) { note.textContent = 'Not saved. ' + x.message; return; }
      const next = copy(sched); if (item.i < 0) next.push(e); else next[item.i] = e;
      if (item.wins) { const at = next.indexOf(e); next.splice(at, 1); if (item.wins === 'yes') next.unshift(e); else next.push(e); }
      try { const late = await save(next); say('sched-note', 'Saved. ' + L.sentence(e) + late); close(); } catch (x) { if (item) note.textContent = 'Not saved. ' + x.message; else { say('sched-note', 'Not saved. ' + x.message); close(); } }
    }) });
    const gone = el('button', { type: 'button', textContent: 'Remove' }), cancel = el('button', { type: 'button', textContent: 'Cancel', onclick: close });
    twice(gone, () => true, 'Really remove it?', async () => { try { const next = copy(sched); next.splice(item.i, 1); await save(next); close(); say('sched-note', 'Removed from the schedule. The show itself is still there.'); } catch (x) { say('sched-note', 'Not removed. ' + x.message); if (!item) close(); } });
    // Stopping right away would skip the show's last step, so it is only offered where it is already set.
    const stops = [[0, 'Finish the current look'], [2, 'Finish the whole show'], ...(Number(e.stopType) === 1 ? [[1, 'Stop right away']] : [])];
    const more = el('details', { open: !!item.more, ontoggle: ev => { item && (item.more = ev.target.open); } }, el('summary', { textContent: 'More' }), el('div', { className: 'pad', style: 'padding:12px 0 0' },
      label('When time is up', select(Number(e.stopType) || 0, stops, v => { e.stopType = +v; })),
      label('While it’s on', select(Number(e.repeat) || 0, [[1, 'Repeat until the end time'], [0, 'Play once'], ...(Number(e.repeat) > 1 ? [[e.repeat, 'Start again every ' + Number(e.repeat) / 100 + ' minutes']] : [])], v => { e.repeat = +v; })),
      ...(sched.length + (item.i < 0 ? 1 : 0) > 1 ? [label('If it overlaps another show', select(item.wins, [['', 'Keep FPP’s order'], ['yes', 'This one plays'], ['no', 'The other one plays']], v => { item.wins = v; }))] : []),
      el('label', { className: 'check' }, el('input', { type: 'checkbox', checked: !!Number(e.enabled), onchange: ev => { e.enabled = ev.target.checked ? 1 : 0; draw(); } }), 'Turned on')));
    box.replaceChildren(line, label('Show', select(e.playlist, names.map(n => [n, n]), v => { e.playlist = v; e.sequence = 0; item.copy = ''; redraw(); })), ...(twins.length ? [twinBox(e, twins, mine, split)] : []), el('div', {}, el('span', { className: 'label', textContent: 'Days' }), dayBox), time('startTime', 'Starts'), time('endTime', 'Ends'),
      el('div', { className: 'two' }, date('startDate', 'First day'), date('endDate', 'Last day')), ...(L.isDate(e.startDate) && L.isDate(e.endDate) ? [el('label', { className: 'check' }, every, 'Every year')] : []), more, note, el('div', { className: 'row' }, saveIt, cancel, ...(item.i < 0 ? [] : [gone])));
    if (drawn !== e.playlist) { drawn = e.playlist; preview(); }
  }

  // What to do about a show that has another entry: open that one, remove it, or give this one its own copy of the show.
  function twinBox(e, twins, mine, split) {
    if (!item.copy) item.copy = L.copyName(e.playlist, playlists);
    const about = t => cap(L.sentence(t).replace(e.playlist + ' plays ', '').replace(/\.$/, '')) + ', ' + L.dateText(t) + (Number(t.enabled) ? '' : ', turned off');
    const named = el('label', {}, el('span', { className: 'label', textContent: 'Name of the copy' }), el('input', { type: 'text', id: 'copy-name', maxLength: 60, value: item.copy, oninput: ev => { item.copy = ev.target.value; } }));
    const box = el('div', { className: 'tip twins' }, el('b', { textContent: mine ? e.playlist + ' is in the schedule more than once' : e.playlist + ' is already in the schedule' }), ...twins.map(n => {
      const gone = el('button', { type: 'button', textContent: 'Remove' });
      twice(gone, () => true, 'Really remove it?', async () => { try { await save(sched.filter((_, k) => k !== n)); if (n < item.i) item.i--; drawForm(); draw(); } catch (x) { if (item) $('ed-note').textContent = 'Not removed. ' + x.message; else say('sched-note', 'Not removed. ' + x.message); } });
      return el('div', {}, el('p', { textContent: about(sched[n]) }), el('div', { className: 'row' }, el('button', { type: 'button', textContent: 'Open that one', onclick: () => pick(n) }), ...(mine ? [gone] : [])));
    }), ...(mine ? [el('label', { className: 'check' }, el('input', { type: 'checkbox', id: 'split', checked: split, onchange: ev => { item.split = ev.target.checked; drawForm(); } }), 'Give this one its own copy of the show')] : [el('p', { className: 'soft', textContent: 'Each show has one schedule. To play it at other times too, this makes a separate copy that you can change on its own.' })]), ...(split ? [named] : []));
    return box;
  }
  // The copy is a full show of its own in FPP. From then on the entry belongs to it.
  async function makeCopy(e) {
    const name = item.copy.trim(), used = await H.list(), bad = L.nameProblem(name, used); if (bad) throw new Error(bad);
    if (!same(await api('schedule'), was)) throw new Error('The schedule was changed on the regular FPP site in the meantime. Cancel, then open this page again.');
    const p = copy(await H.getShow(e.playlist)); p.name = name; await H.putShow(name, p); shows[name] = await H.getShow(name);
    playlists = [...used, name].sort((a, b) => a.localeCompare(b)); e.playlist = name; item.copy = ''; item.split = false; drawForm(); draw();
  }

  // Another page, or the same page the other way. The date stays, so a week opens in its month and a day in its week.
  async function go(date, how) { at = date; view = how || view; fromFpp = null; draw(); await fetchPage(); if (sched) draw(); }
  $('cal-back').onclick = () => go(K.step(at, view, -1, new Date())); $('cal-next').onclick = () => go(K.step(at, view, 1, new Date())); $('cal-now').onclick = () => go(new Date());
  for (const b of $('cal-view').children) b.onclick = () => { if (b.dataset.v !== view) go(at, b.dataset.v); };
  let size = phone(); addEventListener('resize', () => { if (size !== phone()) { size = phone(); if (S.view === 'schedule') draw(); } });
  return { open };
};
