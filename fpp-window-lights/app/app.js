/* The page: draws the windows, runs previews, and sends a look to FPP only when "Play on the lights" is pressed. */
(async function () {
  'use strict';
  const $ = id => document.getElementById(id), C = window.Core, L = window.Shows, cfg = window.WINDOW_LIGHTS, demo = !!cfg.demo, PER = C.PER;
  const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('window-lights.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('window-lights.' + k, JSON.stringify(v)); } catch { /* private browsing */ } } };
  let wiring = C.parseWiring(C.DEFAULT_WIRING), startChannel = 1, led = C.ledFinder(wiring);
  let groups = C.matchGroups([], wiring, startChannel);

  // ---- FPP ----
  async function api(path, method, body) {
    if (cfg.api) return cfg.api(path, method || 'GET', body);
    // FPP only reads a playlist from a request marked as JSON.
    const r = await fetch('/api/' + path, { method: method || 'GET', cache: 'no-store', headers: body && typeof body === 'object' ? { 'Content-Type': 'application/json' } : {}, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
    const text = await r.text();
    if (!r.ok) { const e = new Error(text.slice(0, 200) || 'FPP answered ' + r.status); e.status = r.status; throw e; }
    try { return JSON.parse(text); } catch { return text; }
  }
  const command = (name, ...args) => api('command', 'POST', { command: name, args });
  const setting = (name, value) => api('plugin/' + cfg.plugin + '/settings/' + name, value === undefined ? 'GET' : 'POST', value).then(r => r[name]);

  // ---- Drawing ----
  const WX = [55, 345, 635], WW = 270, TOP = 82, BOT = 318, LIFT = Uint8Array.from({ length: 256 }, (_, v) => Math.round(255 * Math.pow(v / 255, 0.7)));
  const PLACES = [0, 1, 2].flatMap(win => ['t', 'b'].flatMap(row => Array.from({ length: PER }, (_, i) => ({ row, win, i, key: row + win + ':' + i, x: WX[win] + (i + 0.5) * WW / PER, y: row === 't' ? TOP : BOT }))));
  function paint(cv, colorAt, opts) {
    const o = opts || {}, g = cv.getContext('2d'), k = cv.width / 960, small = k < 0.5;
    g.setTransform(k, 0, 0, k, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    g.fillStyle = '#17212A'; g.fillRect(0, 0, 960, 400); g.fillStyle = '#121B23'; for (let y = 24; y < 400; y += 25) g.fillRect(0, y, 960, 2);
    for (const x of WX) {
      g.fillStyle = '#3B4954'; g.fillRect(x - 4, 94, WW + 8, 212); g.fillStyle = '#0B131B'; g.fillRect(x + 8, 106, WW - 16, 188); g.fillStyle = '#121E29'; g.fillRect(x + 8, 106, WW - 16, 60);
      g.fillStyle = '#3B4954'; g.fillRect(x + WW / 2 - 3, 106, 6, 188); g.fillRect(x + 8, 197, WW - 16, 6); g.fillStyle = '#4A5965'; g.fillRect(x - 8, 300, WW + 16, 8);
    }
    g.globalCompositeOperation = 'lighter';
    const dot = (p, r, a) => { g.globalAlpha = a; g.beginPath(); g.arc(p.x, p.y, r, 0, 7); g.fill(); };
    for (const p of PLACES) {
      const c = colorAt(p);
      if (!c || !(c[0] | c[1] | c[2])) { g.fillStyle = 'rgb(70,86,98)'; dot(p, 3, c ? 1 : 0.45); continue; }
      g.fillStyle = 'rgb(' + LIFT[c[0]] + ',' + LIFT[c[1]] + ',' + LIFT[c[2]] + ')';
      if (!small) { dot(p, 46, 0.035); dot(p, 26, 0.07); }
      dot(p, small ? 20 : 13, 0.2); dot(p, small ? 7 : 4.6, 1);
    }
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    if (o.nums) { const fs = Math.max(15, 11 * 960 / (cv.clientWidth || 960)); g.fillStyle = '#C6D2DB'; g.font = '600 ' + fs + 'px Barlow, system-ui, sans-serif';
      for (const p of PLACES) if (p.i === 0 || p.i === PER - 1) { g.textAlign = p.i ? 'right' : 'left'; g.fillText(led(p.row, p.win, p.i), p.x + (p.i ? 5 : -5), p.row === 't' ? 52 : 347 + fs); } }
  }

  // ---- Previews ----
  let effects = [], palettes = [];
  const S = { view: 'effects', fx: null, values: store.get('values', {}), win: 'all', row: 'both', how: 'across', ...store.get('region', {}) };
  const valuesOf = fx => ({ ...C.defaults(fx), ...(S.values[fx.fpp] || {}) });
  // One effect on the chosen windows: a list of running copies and where each of their pixels sits.
  function makeRunner(fx, values, at) {
    if (fx.strips) return () => p => { const n = parseInt(values[p.row + p.win].slice(1), 16); return [n >> 16, n >> 8 & 255, n & 255]; };
    const r = at || S, parts = C.groupsFor(r.win, r.row, r.how).map(id => {
      const cells = groups[id].cells, run = window.Engine.run(cells[0].length, cells.length, C.engineArgs(fx, values, palettes));
      return { run, keys: cells.flat().map(c => c.row + c.win + ':' + c.i) };
    }), colors = new Map();
    return ms => { for (const p of parts) { const px = p.run.frame(ms); p.keys.forEach((k, n) => colors.set(k, [px[n * 3], px[n * 3 + 1], px[n * 3 + 2]])); } return p => colors.get(p.key); };
  }
  let stageRun = null, cards = [], shown = new Set(), t0 = 0;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  $('motion').checked = store.get('motion', !still.matches);
  // The groups lit at one moment of a show, drawn in the order FPP lays them over each other.
  function layersRunner(layers) {
    const parts = layers.map(l => {
      const fx = l.effect && effects.find(f => f.fpp === l.effect), h = l.grid ? l.grid.length : 0, w = h ? l.grid[0].length : 0;
      if (!h || (l.effect && !fx)) return { missing: true, leds: l.grid ? l.grid.flat() : [] };
      const leds = (/^Horizontal Flipped$/.test((l.args || [])[0]) ? l.grid.map(r => r.slice().reverse()) : l.grid).flat();
      return { leds, clear: l.clear, fill: l.fill ? parseInt(l.fill.slice(1), 16) : 0, run: fx && window.Engine.run(w, h, C.engineArgs(fx, L.readArgs(fx, l.args), palettes)) };
    });
    const run = ms => {
      const colors = new Map();
      for (const p of parts) {
        const px = p.run && p.run.frame(ms);
        p.leds.forEach((n, i) => { if (p.missing) return colors.delete(n); const c = px ? [px[i * 3], px[i * 3 + 1], px[i * 3 + 2]] : [p.fill >> 16, p.fill >> 8 & 255, p.fill & 255]; if (!p.clear || c[0] | c[1] | c[2]) colors.set(n, c); });
      }
      return q => colors.get(led(q.row, q.win, q.i));
    };
    run.missing = parts.some(p => p.missing);
    return run;
  }
  const settle = run => { let c; for (let t = 1000; t <= 3000; t += 40) c = run(t); return c; };
  function drawCard(c, ms) {
    if (!c.run) { c.run = makeRunner(c.fx, valuesOf(c.fx)); c.from = ms; paint(c.cv, settle(c.run)); if (ms === undefined || !$('motion').checked) return; }
    paint(c.cv, c.run(3000 + ms - c.from));
  }
  function refreshStage() { stageRun = makeRunner(S.fx, valuesOf(S.fx)); t0 = performance.now(); if (!$('motion').checked) paint($('stage'), settle(stageRun), { nums: false }); }
  function refreshCards() { cards.forEach(c => { c.run = null; }); if (!$('motion').checked) shown.forEach(c => drawCard(c, performance.now())); }
  const seen = new IntersectionObserver(list => { for (const e of list) { const c = cards.find(x => x.cv === e.target); if (!c) continue; if (e.isIntersecting) { shown.add(c); if (!$('motion').checked) drawCard(c, performance.now()); } else { shown.delete(c); c.run = null; } } }, { root: $('cards'), rootMargin: '80px' });

  let lastStage = 0, lastCards = 0;
  function tick(now) {
    requestAnimationFrame(tick);
    if (document.hidden || S.view !== 'effects' || !$('motion').checked || !stageRun) return;
    if (now - lastStage >= 30) { lastStage = now; paint($('stage'), stageRun(1000 + Math.max(0, now - t0))); }
    if (now - lastCards >= 80) { lastCards = now; for (const c of shown) if (!c.el.hidden) drawCard(c, now); }
  }

  // ---- Effects screen ----
  const el = (tag, props, ...kids) => { const n = Object.assign(document.createElement(tag), props || {}); n.append(...kids); return n; };
  function options(id, list, key) {
    const box = $(id); box.replaceChildren(...list.map(([v, label]) => { const b = el('button', { type: 'button', textContent: label, onclick: () => { S[key] = v; regionChanged(); } }); b.dataset.v = v; return b; }));
  }
  options('win', [['all', 'All'], ['0', 'Left'], ['1', 'Middle'], ['2', 'Right']], 'win');
  options('row', [['both', 'Both'], ['t', 'Top'], ['b', 'Bottom']], 'row');
  options('how', [['across', 'Side to side'], ['loop', 'Around the loop'], ['each', 'In each window']], 'how');
  const flat = () => S.row !== 'both' || (S.win === 'all' && S.how === 'loop');
  function regionChanged() {
    if (S.how === 'loop' && S.row !== 'both') S.how = 'across';
    if (flat() && S.fx && S.fx.needsGrid) S.fx = effects.find(f => f.label === 'Chase');
    store.set('region', { win: S.win, row: S.row, how: S.how });
    for (const k of ['win', 'row', 'how']) for (const b of $(k).children) b.setAttribute('aria-pressed', String(b.dataset.v === S[k]));
    [...$('how').children].find(b => b.dataset.v === 'loop').disabled = S.row !== 'both';
    choose(S.fx); filter(); refreshCards();
  }
  const currentLook = () => ({ fx: S.fx, values: valuesOf(S.fx), win: S.win, row: S.row, how: S.how });
  function setLook(look) {
    S.values[look.fx.fpp] = { ...look.values }; store.set('values', S.values);
    Object.assign(S, { fx: look.fx, win: look.win, row: look.row, how: look.how }); regionChanged();
  }
  function note(text) { $('fx-note').textContent = text; }
  function choose(fx) {
    S.fx = fx; store.set('fx', fx.fpp);
    $('win-box').hidden = $('row-box').hidden = !!fx.strips; $('how-box').hidden = !!fx.strips || S.win !== 'all';
    $('fx-name').textContent = fx.label;
    note(fx.music ? 'Preview only. This one follows the music on your player. Here it reacts to made-up sound.' : 'Preview only. Your lights have not changed.');
    cards.forEach(c => c.el.setAttribute('aria-pressed', String(c.fx === fx)));
    const v = valuesOf(fx), changed = (role, value) => { S.values[fx.fpp] = { ...(S.values[fx.fpp] || {}), [role]: value }; store.set('values', S.values); note('Preview only. Your lights have not changed.'); refreshStage(); const c = cards.find(x => x.fx === fx); if (c) { c.run = null; if (!$('motion').checked && shown.has(c)) drawCard(c, performance.now()); } };
    const field = a => {
      if (a.kind === 'text') return [];
      const id = 'set-' + a.role;
      if (a.kind === 'check') return [el('label', { className: 'check' }, el('input', { type: 'checkbox', id, checked: !!+v[a.role], onchange: e => changed(a.role, e.target.checked ? 1 : 0) }), a.label)];
      const input = a.kind === 'list' ? el('select', { id, onchange: e => changed(a.role, e.target.value) }, ...a.list.map(n => el('option', { value: n, textContent: n.replace(/^\* /, ''), selected: n === v[a.role] })))
        : a.kind === 'color' ? el('input', { type: 'color', id, value: String(v[a.role]).toLowerCase(), oninput: e => changed(a.role, e.target.value.toUpperCase()) })
          : el('input', { type: 'range', id, min: a.min || 0, max: a.max, value: v[a.role], oninput: e => changed(a.role, +e.target.value) });
      return [el('label', {}, el('span', { className: 'label', textContent: a.label }), input)];
    };
    const bright = fx.solid || fx.strips ? [] : [{ role: 'brightness', label: 'Brightness', kind: 'range', min: 8, max: 128 }];
    $('settings').replaceChildren(...bright.concat(fx.args).flatMap(field));
    refreshStage();
  }
  function filter() {
    const q = $('find').value.trim().toLowerCase(); let n = 0;
    for (const c of cards) { c.el.hidden = !(c.fx.label.toLowerCase().includes(q) && !(flat() && c.fx.needsGrid)); if (!c.el.hidden) n++; }
    $('count').textContent = n ? n + (n === 1 ? ' effect' : ' effects') + ' on ' + regionName() : 'No effect has that name.';
  }
  const regionName = () => { const w = { all: 'all windows', 0: 'the left window', 1: 'the middle window', 2: 'the right window' }[S.win]; return S.row === 'both' ? w : 'the ' + (S.row === 't' ? 'top' : 'bottom') + ' of ' + w; };
  function buildCards() {
    cards = effects.map(fx => { const cv = el('canvas', { width: 380, height: 158 }); cv.setAttribute('aria-hidden', 'true'); return { fx, cv, el: el('button', { type: 'button', title: fx.label, onclick: () => { choose(fx); if (innerWidth <= 900) $('stage').scrollIntoView({ block: 'start' }); } }, cv, el('span', { textContent: (fx.music ? '♪ ' : '') + fx.label })) }; });
    $('cards').replaceChildren(...cards.map(c => c.el)); cards.forEach(c => seen.observe(c.cv));
  }
  // Brings the chosen effect into view inside the list, without moving the page.
  function findChosen() {
    const list = $('cards'), c = cards.find(x => x.fx === S.fx); if (!c || c.el.hidden) return;
    const l = list.getBoundingClientRect(), r = c.el.getBoundingClientRect();
    if (r.top < l.top || r.bottom > l.bottom) list.scrollTop += r.top - l.top - (l.height - r.height) / 2;
  }
  $('find').oninput = () => { filter(); $('cards').scrollTop = 0; };
  $('motion').onchange = e => { store.set('motion', e.target.checked); refreshStage(); refreshCards(); };
  $('reset').onclick = () => { delete S.values[S.fx.fpp]; store.set('values', S.values); choose(S.fx); const c = cards.find(x => x.fx === S.fx); if (c) { c.run = null; if (!$('motion').checked && shown.has(c)) drawCard(c, performance.now()); } };

  // ---- Playing on the real lights ----
  // Every group in FPP that shares LEDs with these windows. Also picks which of them this page plays on.
  async function onWindows() {
    const all = await api('overlays/models'), list = Array.isArray(all) ? all : [], before = JSON.stringify(groups);
    groups = C.matchGroups(list, wiring, startChannel);
    if (S.fx && before !== JSON.stringify(groups)) { refreshStage(); refreshCards(); }
    return list.filter(m => C.touches(m, startChannel));
  }
  const stopAll = names => names.length ? command('Overlay Model Effect', names.join(','), 'Enabled', 'Stop Effects') : null;
  // What this page last played is kept on the player, so any phone can end it: { fx, names, show, was }.
  const readPlayed = async () => { try { return JSON.parse(decodeURIComponent(await setting('played'))) || null; } catch { return null; } };
  const savePlayed = p => setting('played', p ? encodeURIComponent(JSON.stringify(p)) : '');
  // Still ours only while the same look is on: a show that has since used the group owns it.
  const stillOn = (p, live) => !p ? [] : live.filter(m => m.isActive && p.names.includes(m.Name) && (m.effectName || '') === p.fx).map(m => m.Name);
  const showOf = s => (s.current_playlist && s.current_playlist.playlist) || '';
  // A show made of light effects and waits has no sequence file. It has to be paused, or its next step would change the lights.
  const madeOfEffects = s => s.status_name === 'playing' && showOf(s) && !s.current_sequence && !s.current_song;
  const STATES = ['Disabled', 'Enabled', 'Transparent', 'TransparentRGB'];

  async function returnToShow() {
    const [live, played, s] = await Promise.all([onWindows(), readPlayed(), api('fppd/status')]), mine = stillOn(played, live);
    await stopAll(mine);
    const resume = played && played.show && s.status_name === 'paused' && showOf(s) === played.show;
    if (resume) {
      // Stopping switches a group off a moment later, so wait before switching the show's own groups back on.
      if (mine.length) await new Promise(r => setTimeout(r, 400));
      for (const [name, state] of played.was) if (live.some(m => m.Name === name)) await command('Overlay Model State', name, STATES[state]);
      await command('Resume Playlist');
      // The show's effect was stopped with ours, so go to its next step instead of waiting in the dark.
      if (+s.repeat_mode) await command('Next Playlist Item');
    }
    if (played) await savePlayed(null);
    return resume ? played.show + ' is running again.' + (+s.repeat_mode ? '' : ' Its lights come back at its next step.') : mine.length ? 'This page’s look has stopped.' : 'Nothing from this page is playing.';
  }
  async function play(look) {
    const fx = look.fx, ids = L.lookIds(look);
    const [live, played, s] = await Promise.all([onWindows(), readPlayed(), api('fppd/status')]), names = ids.map(id => groups[id].name);
    if (names.includes(null)) throw new Error('This part of your windows is not in FPP yet. Finish Setup first.');
    // Ask this player what the effect takes, so a different FPP version is never sent the wrong settings.
    const still = fx.solid || fx.strips, args = still ? [] : C.commandArgs(fx, look.values), about = still ? { args } : await api('overlays/effects/' + encodeURIComponent(fx.fpp));
    if (!about || !Array.isArray(about.args) || about.args.length !== args.length) throw new Error('This FPP version has different settings for ' + fx.label + ', so it was not played.');
    let show = '', was = [];
    if (played && played.show && s.status_name === 'paused' && showOf(s) === played.show) ({ show, was } = played);
    else if (madeOfEffects(s)) {
      await command('Pause Playlist');
      if ((await api('fppd/status')).status_name === 'paused') { show = showOf(s); was = live.filter(m => m.isActive).map(m => [m.Name, m.isActive]); }
    }
    // Saved first, so "Return to the show" works even if something below fails.
    await savePlayed({ fx: still ? '' : fx.fpp, names, show, was });
    // FPP shows the group that was switched on last, so everything else on these windows goes off first.
    await stopAll(live.filter(m => m.isActive && !names.includes(m.Name)).map(m => m.Name));
    for (const c of L.lookCommands(look, groups)) await command(...c);
    return show ? ' ' + show + ' is paused. This stays on, even past the show’s end time, until you press “Return to the show” or “All lights off”.' : madeOfEffects(s) ? ' ' + showOf(s) + ' is still running and may change the lights.' : '';
  }
  async function startShow(name) {
    await stopAll((await onWindows()).filter(m => m.isActive).map(m => m.Name));
    await savePlayed(null);
    await command('Start Playlist', name, 'true', 'false');
  }
  async function allOff() {
    const [live, s] = await Promise.all([onWindows(), api('fppd/status')]), show = showOf(s);
    if (show) await command('Stop Now');
    await stopAll((show ? await onWindows() : live).filter(m => m.isActive || m.effectRunning).map(m => m.Name));
    await savePlayed(null);
    return 'All window lights are off.' + (show ? ' ' + show + ' was stopped. Its schedule or the regular FPP site can start it again.' : '');
  }
  // One at a time, in the order they were pressed, so “All lights off” also ends a look that is still starting. A player that hangs holds up the next one for 5 seconds at most.
  let before = Promise.resolve();
  const inTurn = work => (...a) => { const mine = Promise.race([before, new Promise(r => setTimeout(r, 5000))]).catch(() => {}).then(() => work(...a)); before = mine; return mine; };
  const playNow = inTurn(play), showNow = inTurn(startShow), backNow = inTurn(returnToShow), offNow = inTurn(allOff);
  const busy = async (button, work) => { button.disabled = true; try { await work(); } finally { button.disabled = false; } };
  $('play').onclick = e => {
    if (demo) return note('This copy isn’t connected to your player, so nothing was sent.');
    return busy(e.target, async () => {
      try { const more = await playNow(currentLook()); note(S.fx.label + ' is playing on ' + (S.fx.strips ? 'all windows' : regionName()) + '.' + more); }
      catch (x) { note('Not played. ' + x.message); }
      status();
    });
  };
  const back = e => busy(e.target, async () => { let t; try { t = await backNow(); } catch (x) { t = 'FPP did not answer: ' + x.message; } note(t); $('now-sub').textContent = t; setTimeout(status, 700); });
  $('back').onclick = back; $('back2').onclick = back;
  $('off').onclick = e => busy(e.target, async () => { let t; try { t = await offNow(); } catch (x) { t = 'FPP did not answer: ' + x.message; } note(t); $('now-sub').textContent = t; setTimeout(status, 700); });

  // ---- Windows screen ----
  let frame = null, frameAt = 0, layout = null, stream = null, liveWhy = '';
  function drawLive() {
    const now = performance.now(), c = frame && now - frameAt < 2500 ? frame : null;
    paint($('live'), p => { if (!c) return [0, 0, 0]; const n = (led(p.row, p.win, p.i) - 1) * 3; return [c[n], c[n + 1], c[n + 2]]; }, { nums: $('nums').checked });
  }
  async function openLive() {
    if (demo || stream) return;
    if (!layout) try { layout = C.readLayout(await api('configfile/virtualdisplaymap'), startChannel); } catch { layout = []; }
    if (S.view !== 'windows' || document.hidden || stream) return;
    if (!C.layoutCovers(layout)) { liveWhy = layout.length ? 'The layout already in FPP doesn’t include all of these lights, so the live view can’t show them.' : 'The live view starts working after Setup.'; layout = null; return; }
    liveWhy = ''; stream = new EventSource('/api/http-virtual-display-3d/');
    stream.onmessage = e => { frame = C.readLive(e.data, layout); frameAt = performance.now(); };
    stream.onerror = () => { liveWhy = 'The live view isn’t answering. It needs FPP’s player restarted after Setup.'; };
    stream.onopen = () => { liveWhy = ''; };
  }
  const closeLive = () => { if (stream) stream.close(); stream = null; frame = null; };
  $('nums').onchange = drawLive;
  setInterval(() => { if (S.view === 'windows' && !document.hidden) drawLive(); }, 100);

  function notice(text, action, go) { $('notice').hidden = !text; $('notice-text').textContent = text || ''; $('notice-go').hidden = !action; $('notice-go').textContent = action || ''; $('notice-go').onclick = go || null; }
  async function status() {
    if (demo) return;
    try {
      const [s, live, played] = await Promise.all([api('fppd/status'), onWindows(), readPlayed()]), on = stillOn(played, live);
      const list = showOf(s), seq = s.current_sequence, theirs = live.filter(m => m.isActive).pop();
      $('player').textContent = 'Player online';
      const coming = s.next_playlist || {}, next = coming.playlist && !/^no playlist/i.test(coming.playlist) ? 'Next: ' + coming.playlist + (coming.start_time ? ', ' + coming.start_time : '') + '.' : '';
      const look = fx => (fx || 'A solid color').replace(/^WLED♪? - /, ''), title = on.length ? look(played.fx) + ' from this page' : list || seq || (theirs ? look(theirs.effectName) : 'Nothing playing');
      $('now').textContent = title;
      $('now-sub').textContent = [on.length && (list || seq) ? (list || seq) + (s.status_name === 'paused' ? ' is paused.' : ' is still running behind it.') : '', next, liveWhy].filter(Boolean).join(' ');
      if (Object.values(groups).some(g => !g.name)) notice(added && !stale ? 'Restart FPPD on the regular FPP site to finish adding your windows.' : 'Previews work now. To play on the lights, add your windows to FPP.', added && !stale ? '' : 'Open Setup', () => show('setup'));
      else notice('');
    } catch { $('player').textContent = 'Player not answering'; }
  }
  setInterval(() => { if (!document.hidden) status(); }, 10000);

  // ---- Setup ----
  let added = false, stale = false, step = -1, taps = [], checking = false;
  const range = n => { const a = startChannel + (n - 1) * 3; return a + '-' + (a + 2); }, whole = () => startChannel + '-' + (startChannel + C.TOTAL * 3 - 1);
  const put = (r, v) => api('overlays/range/' + r + '/' + v, 'PUT', '');
  const ends = [0, 1, 2].flatMap(win => ['t', 'b'].flatMap(row => ['left', 'right'].map(end => ({ win, row, end }))));
  $('ends').replaceChildren(...ends.map(p => { const b = el('button', { type: 'button', ariaLabel: ['Left', 'Middle', 'Right'][p.win] + ' window, ' + (p.row === 't' ? 'top' : 'bottom') + ' row, ' + p.end + ' end', onclick: () => tap(p) }); b.style.left = (WX[p.win] + WW * (p.end === 'left' ? 0.24 : 0.76)) / 9.6 + '%'; b.style.top = (p.row === 't' ? TOP : BOT) / 4 + '%'; return b; }));
  const drawCheck = () => paint($('check'), p => { const k = taps.findIndex(t => t.row === p.row && t.win === p.win && p.i === (t.end === 'left' ? 0 : PER - 1)); return k >= 0 ? [90, 220, 130] : [0, 0, 0]; }, { nums: step < 0 });
  const say = t => { $('check-text').textContent = t; };
  function checkUi(on) { checking = on; $('ends').hidden = !on; $('check-stop').hidden = !on; $('check-go').hidden = on; $('start').disabled = on; $('install').disabled = on; drawCheck(); }
  async function light(n) {
    if (n > 0) await put(range((n - 1) * PER + 1), 'delete');
    await put(range(n * PER + 1), 255);
    say('Light ' + (n + 1) + ' of 6. One LED is white. Tap where it is on the drawing.');
  }
  const dark = () => put([whole()].concat([0, 1, 2, 3, 4, 5].map(n => range(n * PER + 1))).join(','), 'delete');
  async function endCheck(text) { step = -1; taps = []; checkUi(false); if (text) say(text); try { await dark(); } catch { say('FPP did not answer, so a test light may still be on. Try “Start the check” then “Stop the check”.'); } }
  $('check-go').onclick = e => busy(e.target, async () => {
    try { if (!readStart()) return; await put(whole(), 0); step = 0; taps = []; checkUi(true); await light(0); } catch (x) { await endCheck('The check could not start: ' + x.message); }
  });
  $('check-stop').onclick = () => endCheck('Check stopped. Nothing was changed.');
  async function tap(p) {
    if (!checking || step < 0) return;
    if (taps.some(t => t.row === p.row && t.win === p.win)) return say('You already marked that row. Each light should be in a different row. Look again, or stop the check and start over.');
    taps.push(p); step++; drawCheck();
    if (step < 6) { try { await light(step); } catch (x) { await endCheck('The check stopped: ' + x.message); } return; }
    const found = C.wiringFromTaps(taps), same = C.formatWiring(found) === C.formatWiring(wiring);
    wiring = found; led = C.ledFinder(wiring); layout = null; if (!same) stale = true;
    try { await setting('wiring', C.formatWiring(wiring)); await endCheck(same ? 'The LED order matches the drawing.' : 'Saved the order you tapped. The numbers on the drawing now match your lights.' + (added ? ' Press “Update the windows” to use it.' : '')); }
    catch (x) { await endCheck('The order could not be saved: ' + x.message); }
  }
  addEventListener('pagehide', () => { if (checking) fetch('/api/overlays/range/' + [whole()].concat([0, 1, 2, 3, 4, 5].map(n => range(n * PER + 1))).join(',') + '/delete', { method: 'PUT', keepalive: true }); });
  function readStart() {
    const n = Number($('start').value);
    if (!Number.isInteger(n) || n < 1 || n > 8388608 - C.TOTAL * 3) { $('start-note').textContent = 'Enter a whole number, 1 or higher.'; return false; }
    if (n !== startChannel) stale = true;
    startChannel = n; layout = null; return true;
  }
  $('start').onchange = async () => { if (readStart()) { $('start-note').textContent = added ? 'Saved. Press “Update the windows” to use it.' : 'Saved.'; try { await setting('startChannel', String(startChannel)); } catch (x) { $('start-note').textContent = 'Not saved: ' + x.message; } } };
  const fileOr = async (path, empty) => { try { return await api(path); } catch (x) { if (x.status === 404) return empty; throw x; } };
  $('install').onclick = e => busy(e.target, async () => {
    const out = $('install-note');
    try {
      if (!readStart()) return;
      out.textContent = 'Adding your windows…';
      const models = await fileOr('configfile/model-overlays.json', {}), outputs = await fileOr('channel/output/co-other', {}), map = await fileOr('configfile/virtualdisplaymap', '');
      if (typeof models !== 'object' || typeof outputs !== 'object') throw new Error('FPP’s settings could not be read, so nothing was changed.');
      let live = '';
      if (!map || String(map).startsWith(C.MAP_MARK)) await api('configfile/virtualdisplaymap', 'POST', C.layoutMap(wiring, startChannel));
      else if (!C.layoutCovers(C.readLayout(map, startChannel))) live = ' The layout already in FPP was kept. It doesn’t include all of these lights, so the live view won’t show them.';
      const o = C.mergeOutputs(outputs);
      if (o.change !== 'none') { await setting('liveOutput', o.change); await api('channel/output/co-other', 'POST', o.file); }
      const next = C.mergeModels(models, wiring, startChannel), kept = Object.values(C.matchGroups(next.models, wiring, startChannel)).filter(g => g.theirs).length;
      await api('models', 'POST', next);
      await setting('startChannel', String(startChannel)); await setting('wiring', C.formatWiring(wiring)); await setting('added', '1');
      added = true; stale = false; layout = null; $('install').textContent = 'Update the windows';
      out.textContent = 'Added.' + (kept ? ' ' + kept + ' groups you already had are used as they are.' : '') + ' Now open the regular FPP site and press “Restart FPPD” there. That interrupts a running show for a moment.' + live;
    } catch (x) { out.textContent = 'Not finished: ' + x.message; }
    status();
  });
  async function findString() {
    try {
      const f = await api('channel/output/co-pixelStrings'), v = [];
      for (const o of f.channelOutputs || []) for (const p of o.outputs || []) for (const s of p.virtualStrings || []) v.push(s);
      const at = C.findStart(v);
      if (at) $('start-note').textContent = 'FPP has 114 LEDs in a row starting at channel ' + at + '.';
    } catch { /* only a hint */ }
  }

  // ---- Moving between screens ----
  const VIEWS = ['windows', 'effects', 'shows', 'schedule', 'setup'];
  function show(view) {
    if (checking && view !== 'setup') endCheck('Check stopped. Nothing was changed.');
    S.view = view;
    for (const v of VIEWS) $(v).hidden = v !== view;
    for (const b of document.querySelectorAll('nav button')) b.setAttribute('aria-pressed', String(b.dataset.view === view));
    document.body.classList.toggle('fixed', view === 'effects'); if (view === 'effects') findChosen();
    if (view === 'windows') { drawLive(); openLive().then(status); } else closeLive();
    if (view === 'setup') { drawCheck(); findString(); }
    screens.opened(view);
    if (location.hash.slice(1) !== view) history.replaceState(null, '', '#' + view);
  }
  for (const b of document.querySelectorAll('nav button')) b.onclick = () => show(b.dataset.view);
  addEventListener('hashchange', () => { const v = location.hash.slice(1); if (VIEWS.includes(v) && !(demo && v === 'setup')) show(v); });
  document.addEventListener('visibilitychange', () => { if (S.view !== 'windows') return; if (document.hidden) closeLive(); else openLive(); });

  if (demo) {
    document.querySelectorAll('[data-fpp]').forEach(n => { n.hidden = true; });
    $('player').textContent = 'Try-out copy, not connected to your player'; $('now').textContent = 'Live view';
    $('shows-about').textContent = 'These are sample shows. On your player, this lists your FPP playlists.'; $('sched-about').hidden = false;
    $('now-sub').textContent = 'On your player, this shows what the lights are doing now.';
  } else {
    try {
      const [w, s, a] = await Promise.all(['wiring', 'startChannel', 'added'].map(n => setting(n)));
      wiring = C.parseWiring(w) || wiring; led = C.ledFinder(wiring); if (+s >= 1) startChannel = +s; added = String(a) === '1';
      $('start').value = startChannel; if (added) $('install').textContent = 'Update the windows';
    } catch { $('player').textContent = 'Player not answering'; }
  }
  const screens = window.WindowScreens({ $, el, api, S, store, demo, busy, paint, settle, makeRunner, layersRunner, setLook, currentLook, play: playNow, startShow: showNow, onWindows, notice, status, command,
    show: v => show(v), groups: () => groups, startChannel: () => startChannel, effects: () => effects, palettes: () => palettes });
  const first = location.hash.slice(1);
  show(VIEWS.includes(first) && !(demo && first === 'setup') ? first : 'effects');
  status();

  try {
    const got = await window.Engine.load(cfg.wasm());
    palettes = got.palettes;
    effects = [L.SOLID, L.STRIPS]
      .concat(got.info.map((t, id) => id > 1 && id !== 77 ? C.readEffect(id, t, palettes) : null).filter(f => f && !f.args.some(a => a.kind === 'text')).sort((a, b) => a.label.localeCompare(b.label)));
    S.fx = effects.find(f => f.fpp === store.get('fx')) || effects.find(f => f.label === 'Chase');
    buildCards(); regionChanged(); requestAnimationFrame(tick); screens.ready();
  } catch (x) { $('fx-name').textContent = 'Previews could not start'; note('This browser could not load the effects: ' + x.message); $('play').disabled = true; }
})();
