/* The Shows and Schedule screens and the scenes. FPP's own playlists and schedule are the only copy: each save goes straight to FPP. */
window.WindowScreens = function (X) {
  'use strict';
  const { $, el, api, S, busy } = X, C = window.Core, L = window.Shows, enc = encodeURIComponent, copy = v => JSON.parse(JSON.stringify(v)), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  let started = false, live = [];
  const models = () => live.filter(m => C.touches(m, X.startChannel())).map(m => ({ name: m.Name, grid: C.gridOf(m, X.startChannel()) }));
  const names = () => live.map(m => m.Name);
  const loadLive = async () => { live = await X.onWindows(); };
  const moving = () => $('motion').checked;
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  const length = s => s < 90 ? plural(Math.round(s), 'second') : plural(Math.round(s / 60), 'minute');

  // A button that asks once more before doing something that can't be undone.
  function twice(button, ask, sure, work) {
    let armed = null; const text = button.textContent;
    const reset = () => { clearTimeout(armed); armed = null; button.textContent = text; button.classList.remove('warn'); };
    button.onclick = () => { if (!armed && ask()) { button.textContent = sure; button.classList.add('warn'); armed = setTimeout(reset, 5000); return; } reset(); work(); };
  }

  // ---- Small moving pictures. Each has a list of moments; only the ones on screen run. ----
  const pictures = new Map();
  const watch = new IntersectionObserver(list => { for (const e of list) { const p = pictures.get(e.target); if (!p) continue; p.on = e.isIntersecting; if (p.on) first(p); else p.runs = []; } }, { rootMargin: '60px' });
  const BLANK = () => null;
  // Twinkling effects start almost dark, so each look runs for a few seconds before it is shown.
  const WARM = 8000;
  function run(p, i) {
    if (!p.runs[i]) { const m = p.moments[i], r = m.make ? m.make() : X.layersRunner(m.layers); p.runs[i] = r; for (let t = 1000; t < WARM; t += 40) r(t); }
    return p.runs[i];
  }
  function first(p) { p.from = performance.now(); const at = Math.max(0, p.moments.findIndex(m => m.make || (m.layers && m.layers.some(l => l.effect || (l.fill && l.fill !== '#000000'))))); X.paint(p.cv, p.moments.length ? run(p, at)(WARM) : BLANK); }
  function picture(cv, moments) { pictures.set(cv, { cv, moments, runs: [], on: false, from: 0 }); watch.unobserve(cv); watch.observe(cv); return cv; }
  const canvas = moments => { const cv = el('canvas', { width: 480, height: 200 }); cv.setAttribute('aria-hidden', 'true'); return picture(cv, moments); };
  function forget(box) { for (const cv of box.querySelectorAll('canvas')) { watch.unobserve(cv); pictures.delete(cv); } box.replaceChildren(); }
  const EACH = 3500; let last = 0;
  function tick(now) {
    requestAnimationFrame(tick);
    if (document.hidden || !moving() || now - last < 80 || S.view === 'effects' || S.view === 'setup') return;
    last = now;
    for (const p of pictures.values()) if (p.on && p.moments.length && p.cv.offsetParent) { const t = now - p.from, i = Math.floor(t / EACH) % p.moments.length; X.paint(p.cv, run(p, i)(WARM + t)); }
  }

  // ---- Scenes ----
  function buildScenes() {
    forget($('scenes'));
    if (X.demo) $('scenes-note').textContent = 'On your player, tapping one plays it on the lights.';
    for (const s of L.SCENES) {
      const look = L.sceneLook(s, X.effects(), X.palettes()); if (!look) continue;
      const b = el('button', { type: 'button', onclick: () => busy(b, async () => {
        const note = $('scenes-note');
        if (X.demo) { note.textContent = 'This copy isn’t connected to your player, so nothing was sent.'; return; }
        try { note.textContent = s.name + ' is playing.' + await X.play(look); } catch (x) { note.textContent = 'Not played. ' + x.message; }
        X.status();
      }) }, canvas([{ make: () => X.makeRunner(look.fx, look.values, look) }]), el('span', { textContent: s.name }));
      $('scenes').append(b);
    }
  }

  // ---- Shows: the list ----
  const list = async () => { const r = await api('playlists'); if (!Array.isArray(r)) throw new Error('FPP didn’t send its playlists.'); return r; };
  const getShow = async name => { const p = await api('playlist/' + enc(name)); if (!p || typeof p !== 'object' || Array.isArray(p)) throw new Error('FPP didn’t send ' + name + '.'); return p; };
  const putShow = (name, p) => api('playlist/' + enc(name), 'POST', p);
  const say = (id, text) => { $(id).textContent = text || ''; };
  function about(p) {
    const f = L.frames(p, models()), looks = f.filter(m => m.layers && m.layers.length).length, secs = f.reduce((n, m) => n + m.secs, 0), other = f.some(m => m.other);
    return { moments: f.filter(m => m.layers), text: (looks ? plural(looks, 'look') + (secs ? ', ' + length(secs) + ' in all' : '') : other ? '' : 'Turns the lights off, or is empty') + (other ? (looks ? '. ' : '') + 'Has sequences or other steps this page can’t draw' : '') + '.' };
  }
  // Adds the missing "lights off" to the end of a show, on FPP.
  async function addOff(name) { const p = await getShow(name); p.leadOut = [...(p.leadOut || []), L.offStep(names())]; await putShow(name, p); }
  let turn = 0;
  async function drawShows() {
    const mine = ++turn, box = $('show-cards');
    try {
      await loadLive(); const all = (await list()).sort((a, b) => a.localeCompare(b)); if (mine !== turn) return;
      forget(box);
      if (!all.length) box.append(el('p', { className: 'soft', textContent: 'No shows yet.' }));
      for (const name of all) {
        const p = await getShow(name); if (mine !== turn) return;
        const a = about(p), left = L.leavesOn(p, models()), act = (label, work, main) => { const b = el('button', { type: 'button', textContent: label, className: main ? 'main' : '', onclick: () => busy(b, async () => { try { await work(); } catch (x) { say('shows-note', x.message); } }) }); b.setAttribute('aria-label', label + ' ' + name); return b; };
        const tip = left && el('div', { className: 'tip' }, el('span', { textContent: 'The lights stay on after this show ends.' }), act('Turn them off at the end', async () => { await addOff(name); say('shows-note', name + ' now turns the lights off when it ends.'); await drawShows(); }));
        box.append(el('article', { className: 'panel' }, canvas(a.moments), el('div', { className: 'pad' }, el('div', {}, el('h3', { textContent: name }), el('p', { className: 'soft', textContent: a.text })), ...(tip ? [tip] : []),
          el('div', { className: 'row' }, act('Play', async () => {
            if (X.demo) return say('shows-note', 'This copy isn’t connected to your player, so nothing was sent.');
            await X.startShow(name); say('shows-note', name + ' is playing. It repeats until you stop it or the schedule changes it.'); X.status();
          }, true), act('Edit', () => openShow(name)), act('Copy', async () => { const used = await list(); let n = name + ' copy', k = 2; while (used.includes(n)) n = name + ' copy ' + k++; edit(n, await getShow(name), null); })))));
      }
    } catch (x) { if (mine === turn) { forget(box); box.append(el('p', { textContent: 'Your shows could not be loaded: ' + x.message })); } }
  }
  $('show-new').onclick = () => { $('new-box').hidden = false; $('new-name').focus(); };
  $('new-cancel').onclick = () => { $('new-box').hidden = true; };
  $('new-box').onsubmit = async e => {
    e.preventDefault(); const name = $('new-name').value.trim();
    try {
      if (!name) throw new Error('Give the show a name.');
      if (!/^[\w][\w .,'()&!-]*$/.test(name)) throw new Error('Use letters, numbers, spaces and dashes in the name.');
      if ((await list()).some(n => n.toLowerCase() === name.toLowerCase())) throw new Error('You already have a show called ' + name + '.');
      await loadLive();
      const p = { name, desc: '', version: 3, repeat: 0, loopCount: 0, leadIn: [], mainPlaylist: [], leadOut: [] }, off = names().length ? [L.offStep(names())] : [], from = $('new-from').value;
      if (from === 'off') p.mainPlaylist = off; else p.leadOut = off;
      if (from === 'starter') for (const s of L.SCENES) { const look = L.sceneLook(s, X.effects(), X.palettes()); if (look) p.mainPlaylist.push(...entriesOf(look, 60)); }
      $('new-box').hidden = true; $('new-name').value = ''; edit(name, p, null);
    } catch (x) { say('shows-note', x.message); }
  };

  // ---- Shows: the editor ----
  let ed = null; // { name, show, was: what FPP had, or null for a new one, dirty }
  function entriesOf(look, secs) {
    const g = X.groups(); if (L.lookIds(look).some(id => !g[id].name)) throw new Error('This part of your windows is not in FPP yet. Finish Setup first.');
    return L.lookEntries(look, g, names(), secs);
  }
  async function openShow(name) { await loadLive(); const p = await getShow(name); edit(name, p, copy(p)); }
  function edit(name, show, was) { ed = { name, show, was, dirty: !was }; say('shows-note'); say('edit-note', was ? '' : 'Not saved yet.'); $('show-list').hidden = true; $('show-edit').hidden = false; drawEdit(); scrollTo(0, 0); }
  function closeEdit() { ed = null; forget($('edit-sections')); $('show-edit').hidden = true; $('show-list').hidden = false; drawShows(); }
  const changed = () => { ed.dirty = true; say('edit-note', 'Changes not saved yet.'); drawSave(); };
  const drawSave = () => { $('edit-save').disabled = !ed.dirty; };
  function drawEdit() {
    const box = $('edit-sections'), at = scrollY; forget(box); $('edit-name').textContent = ed.name; drawSave();
    const now = L.player(models());
    for (const [key, title, text] of [['mainPlaylist', 'Looks', 'These play in order, then start over.'], ['leadIn', 'Before the first look', 'Plays once when the show starts.'], ['leadOut', 'When the show ends', 'Plays once when the schedule stops the show.']]) {
      const steps = ed.show[key] = Array.isArray(ed.show[key]) ? ed.show[key] : [], rows = L.rows(steps);
      if (key === 'leadIn' && !rows.length) continue;
      const part = el('section', { className: 'part' }, el('h3', { textContent: title }), el('p', { className: 'soft', textContent: text }));
      rows.forEach((row, i) => part.append(drawRow(key, steps, rows, row, i, key === 'mainPlaylist' ? now : L.player(models()))));
      if (key === 'mainPlaylist') part.append(el('div', { className: 'row', style: 'margin-top:12px' }, el('button', { type: 'button', className: 'main', textContent: 'Add a look', onclick: () => pick(null) })));
      if (key === 'leadOut' && L.leavesOn(ed.show, models())) part.append(el('div', { className: 'tip', style: 'margin-top:8px' }, el('span', { textContent: 'The lights stay on after this show ends.' }), el('button', { type: 'button', textContent: 'Turn them off at the end', onclick: () => { steps.push(L.offStep(names())); changed(); drawEdit(); } })));
      else if (key === 'leadOut' && !rows.length) part.append(el('p', { className: 'soft', textContent: 'Nothing.' }));
      box.append(part);
    }
    scrollTo(0, at);
  }
  function drawRow(key, steps, rows, row, i, now) {
    row.entries.forEach(now.step);
    const look = L.rowLook(row, X.groups(), X.effects()), scene = look && L.SCENES.find(s => { const k = L.sceneLook(s, X.effects(), X.palettes()); return k && k.fx === look.fx && k.win === look.win && k.row === look.row && k.how === look.how && Object.keys(k.values).every(r => r === 'brightness' || String(k.values[r]) === String(look.values[r])); });
    const shown = row.entries.filter(L.isLook), raw = shown.map(e => String((e.args || [])[2] || '')).find(t => /^WLED/.test(t)), e = row.entries[0];
    const title = row.kind === 'off' ? 'Lights off' : row.kind === 'wait' ? 'Wait' : row.kind === 'other' ? (e.type === 'command' ? e.command : e.sequenceName || e.mediaName || e.name || e.type) : scene ? scene.name : look ? look.fx.label : raw ? raw.replace(/^WLED♪? - /, '') : 'Colors';
    const where = look && !look.fx.strips && !scene ? { all: 'All windows', 0: 'Left window', 1: 'Middle window', 2: 'Right window' }[look.win] + ({ both: '', t: ', top', b: ', bottom' })[look.row] : row.kind === 'other' ? 'Kept as it is. Change it on the regular FPP site.' : row.entries.every(L.isOn) ? '' : 'Partly switched off in FPP';
    const replace = (from, count, items) => { steps.splice(from, count, ...items); changed(); drawEdit(); };
    const swap = d => { const a = rows[Math.min(i, i + d)], b = rows[Math.max(i, i + d)]; replace(a.from, b.to - a.from, [...b.entries, ...a.entries]); };
    const button = (text, label, work, off) => { const b = el('button', { type: 'button', textContent: text, disabled: !!off, onclick: work }); b.setAttribute('aria-label', label + ' ' + title); return b; };
    const stay = row.wait && el('label', { className: 'stay' }, row.kind === 'wait' ? 'For' : 'Stays for', el('input', { type: 'number', min: 1, step: 1, value: row.wait.duration, onchange: ev => { row.wait.duration = Math.max(1, Number(ev.target.value) || 1); ev.target.value = row.wait.duration; changed(); } }), 'seconds');
    return el('div', { className: 'panel look' }, row.kind === 'look' ? canvas([{ layers: now.layers() }]) : el('div', { className: 'blank', textContent: row.kind === 'off' ? 'Off' : row.kind === 'wait' ? 'No change' : 'No preview' }),
      el('div', {}, el('b', { textContent: title }), ...(where ? [el('p', { className: 'soft', textContent: where })] : []), ...(stay ? [stay] : [])),
      el('div', { className: 'row' }, ...(look ? [button('Change', 'Change', () => pick({ key, row, look, title }))] : []), button('↑', 'Move up', () => swap(-1), i === 0), button('↓', 'Move down', () => swap(1), i === rows.length - 1), button('Remove', 'Remove', () => replace(row.from, row.to - row.from, []))));
  }
  // Choosing a look happens on the Effects screen, with its previews and settings.
  let picking = null;
  function pick(at) {
    picking = at || {};
    $('picking-text').textContent = (at ? 'Changing ' + at.title : 'Choosing a look') + ' for ' + ed.name + '.'; $('pick-ok').textContent = at ? 'Use this look' : 'Add this look'; $('picking').hidden = false;
    if (at) X.setLook(at.look);
    X.show('effects'); scrollTo(0, 0);
  }
  const endPick = () => { picking = null; $('picking').hidden = true; };
  $('pick-cancel').onclick = () => { endPick(); X.show('shows'); };
  $('pick-ok').onclick = () => {
    try {
      const at = picking.row, items = entriesOf(X.currentLook(), 0);
      if (at) ed.show[picking.key].splice(at.from, at.to - at.from, ...items, ...(at.wait ? [at.wait] : [])); else ed.show.mainPlaylist.push(...items, L.wait(60));
      endPick(); X.show('shows'); changed(); drawEdit();
    } catch (x) { $('picking-text').textContent = x.message; }
  };
  $('edit-save').onclick = e => busy(e.target, async () => {
    try {
      // FPP saves whatever it is sent, so make sure nothing changed there in the meantime.
      if (!ed.was) { if ((await list()).includes(ed.name)) throw new Error('FPP already has a show called ' + ed.name + '.'); }
      else if (!same(await getShow(ed.name), ed.was)) throw new Error('This show was changed on the regular FPP site after you opened it. Go back and open it again.');
      ed.show.name = ed.name; await putShow(ed.name, ed.show);
      ed.show = await getShow(ed.name); ed.was = copy(ed.show); ed.dirty = false; drawEdit(); say('edit-note', 'Saved to FPP.' + (X.demo ? '' : ' If it is playing now, the change shows the next time it starts.'));
    } catch (x) { say('edit-note', 'Not saved. ' + x.message); }
  }).finally(() => { if (ed) drawSave(); });
  twice($('edit-back'), () => ed.dirty, 'Leave without saving?', closeEdit);
  twice($('edit-delete'), () => true, 'Really delete it?', async () => {
    try {
      const used = (await api('schedule')).filter(s => s.playlist === ed.name).length;
      if (used) throw new Error('The schedule uses this show. Remove it from the schedule first.');
      if (ed.was) await api('playlist/' + enc(ed.name), 'DELETE');
      const gone = ed.name; closeEdit(); say('shows-note', gone + ' was deleted.');
    } catch (x) { say('edit-note', 'Not deleted. ' + x.message); }
  });

  // ---- Schedule ----
  let sched = null, was = null, playlists = [], shows = {}, item = null, week = 0; // item: { i, e } while editing, i = -1 for a new one
  const COLORS = ['#FFC867', '#8FBCF2', '#8ED1A4', '#F2A7A0', '#C9B2F0', '#7FD3D6', '#E8D58A'], colorOf = name => COLORS[Math.max(0, playlists.indexOf(name)) % COLORS.length];
  const day = d => { const p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };
  async function openSchedule() {
    try {
      await loadLive(); const names = await list(), s = await api('schedule');
      if (!Array.isArray(s)) throw new Error('FPP didn’t send its schedule.');
      playlists = names.sort((a, b) => a.localeCompare(b)); sched = s; was = copy(s); shows = {};
      drawList(); await drawWeek();
      for (const n of new Set(s.filter(L.isShow).map(e => e.playlist))) if (playlists.includes(n)) shows[n] = await getShow(n);
      drawList(); if (item) drawForm();
    } catch (x) { sched = null; say('sched-note', 'The schedule could not be loaded: ' + x.message); }
    $('sched-add').disabled = !sched;
  }
  // FPP works out every start and end itself, so sunset, holidays and overlaps match what will really happen.
  let skipped = new Map();
  async function drawWeek() {
    const from = new Date(); from.setHours(0, 0, 0, 0); from.setDate(from.getDate() - from.getDay() + week * 7);
    const dates = [0, 1, 2, 3, 4, 5, 6, 7].map(n => new Date(from.getFullYear(), from.getMonth(), from.getDate() + n)), secs = d => Math.floor(d / 1000), short = d => d.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
    $('week-name').textContent = short(dates[0]) + ' to ' + short(dates[6]);
    let items = []; skipped = new Map();
    try { const r = await api('fppd/schedule/range?start=' + secs(dates[0]) + '&end=' + secs(dates[7])); items = ((r.schedule || {}).items || []).filter(t => t.playlist); say('week-note', items.length ? '' : 'Nothing is scheduled this week.'); }
    catch { say('week-note', 'The calendar needs FPP’s player running. The list below still works.'); }
    const blocks = [];
    for (const t of items) for (let d = 0; d < 7; d++) { const a = Math.max(t.startTime, secs(dates[d])), b = Math.min(t.endTime, secs(dates[d + 1])); if (b > a) blocks.push({ t, d, a: (a - secs(dates[d])) / 60, b: (b - secs(dates[d])) / 60 }); }
    for (const t of items) if (t.overridden) skipped.set(t.id, (skipped.get(t.id) || 0) + 1);
    const lo = Math.floor(Math.min(16 * 60, ...blocks.map(b => b.a)) / 60), hi = Math.ceil(Math.max(23 * 60, ...blocks.map(b => b.b)) / 60), px = 420 / ((hi - lo) * 60), box = $('week'), step = hi - lo > 10 ? 3 : hi - lo > 6 ? 2 : 1;
    box.replaceChildren(el('div'), ...dates.slice(0, 7).map(d => el('div', { className: 'day' + (day(d) === day(new Date()) ? ' today' : ''), textContent: d.toLocaleDateString('en-US', { weekday: 'short' }) + ' ' + d.getDate() })),
      el('div', { className: 'col hours' }, ...Array.from({ length: Math.ceil((hi - lo) / step) }, (_, n) => el('span', { textContent: L.clock((lo + n * step) * 60).replace(':00', ''), style: 'top:' + (n * step * 60 * px + 2) + 'px' }))),
      ...dates.slice(0, 7).map((_, d) => el('div', { className: 'col' }, ...blocks.filter(b => b.d === d).sort((x, y) => y.t.id - x.t.id).map(b => {
        const min = t => { const x = new Date(t * 1000); return x.getHours() * 60 + x.getMinutes(); };
        const n = el('button', { type: 'button', className: b.t.overridden ? 'skipped' : '', onclick: () => openItem(b.t.id) }, b.t.playlist, el('small', { textContent: b.t.overridden ? 'Skipped' : L.clock(min(b.t.startTime)) }));
        n.style.cssText = 'top:' + (b.a - lo * 60) * px + 'px;height:' + Math.max(18, (b.b - b.a) * px - 2) + 'px;background:' + colorOf(b.t.playlist); n.setAttribute('aria-label', b.t.playlist + ', ' + L.DAY[d] + ', ' + L.clock(min(b.t.startTime)) + ' to ' + L.clock(min(b.t.endTime)) + (b.t.overridden ? ', skipped' : '')); return n;
      }))));
  }
  $('week-back').onclick = () => { week--; drawWeek(); }; $('week-next').onclick = () => { week++; drawWeek(); };
  // Why the lights would stay on after this entry, or ''.
  function staysOn(e) {
    const p = shows[e.playlist]; if (!p) return '';
    if (L.leavesOn(p, models())) return 'The lights stay on after ' + e.playlist + ' ends.';
    return +e.stopType === 1 && L.leavesOn({ ...p, leadOut: [] }, models()) ? '“Stop right away” skips the step that turns the lights off, so they stay on.' : '';
  }
  function offTip(e, after) {
    const why = staysOn(e); if (!why) return [];
    const b = el('button', { type: 'button', textContent: 'Fix it', onclick: () => busy(b, async () => {
      try {
        if (L.leavesOn(shows[e.playlist], models())) { await addOff(e.playlist); shows[e.playlist] = await getShow(e.playlist); }
        say('sched-note', e.playlist + ' now turns the lights off when it ends.' + (+e.stopType === 1 ? ' Set “When time is up” to “Finish the current look” too.' : '')); after();
      } catch (x) { say('sched-note', x.message); }
    }) });
    return [el('div', { className: 'tip' }, el('span', { textContent: why + (L.leavesOn(shows[e.playlist], models()) ? '' : ' Change “When time is up”.') }), ...(L.leavesOn(shows[e.playlist], models()) ? [b] : []))];
  }
  function drawList() {
    $('sched-list').replaceChildren(...sched.map((e, i) => {
      const on = !!Number(e.enabled), show = L.isShow(e), extra = [];
      if (!on) extra.push('Turned off.'); if (on && show && L.over(e, day(new Date()))) extra.push('The last day has passed, so this won’t play again.');
      if (show && !Number(e.sequence) && !playlists.includes(e.playlist)) extra.push('FPP has no show called ' + e.playlist + '.');
      if (on && skipped.get(i)) extra.push('Skipped ' + (skipped.get(i) === 1 ? 'once' : skipped.get(i) + ' times') + ' this week, because a show higher in this list is playing.');
      if (!show) extra.push('This runs an FPP command. Change it on the regular FPP site.');
      const text = show ? L.sentence(e) : e.command + ' runs ' + L.dayText(e.day) + ', ' + L.timeText(e.startTime, e.startTimeOffset) + '.';
      const b = (t, label, work, off) => { const n = el('button', { type: 'button', textContent: t, disabled: !!off, onclick: () => busy(n, work) }); n.setAttribute('aria-label', label + ' ' + (e.playlist || e.command)); return n; };
      return el('div', { className: 'panel entry' + (on ? '' : ' off') }, el('b', { textContent: text }), el('p', { className: 'soft', textContent: L.dateText(e) + '. ' + extra.join(' ') }), ...(on && show ? offTip(e, drawList) : []),
        el('div', { className: 'row' }, ...(show ? [b('Edit', 'Edit', async () => openItem(i))] : []), ...(sched.length > 1 ? [b('↑', 'Give priority to', () => move(i, -1), i === 0), b('↓', 'Give less priority to', () => move(i, 1), i === sched.length - 1)] : [])));
    }), ...(sched.length ? [] : [el('p', { className: 'soft', textContent: 'Nothing is scheduled yet.' })]), ...(sched.length > 1 ? [el('p', { className: 'soft', style: 'margin-top:10px', textContent: 'When two shows overlap, the higher one in this list plays.' })] : []));
  }
  async function move(i, d) { const next = copy(sched); [next[i], next[i + d]] = [next[i + d], next[i]]; closeItem(); try { await save(next); say('sched-note', 'Order saved to FPP.'); } catch (x) { say('sched-note', 'Not saved. ' + x.message); } }
  async function save(next) {
    if (!sched) throw new Error('The schedule hasn’t loaded.');
    if (!same(await api('schedule'), was)) { await openSchedule(); throw new Error('The schedule was changed on the regular FPP site in the meantime. It is up to date here now, so please make your change again.'); }
    await api('schedule', 'POST', next); sched = await api('schedule'); was = copy(sched);
    let late = ''; try { await api('schedule/reload', 'POST', ''); } catch { late = ' FPP did not pick it up yet. Restart FPPD on the regular FPP site.'; }
    drawList(); setTimeout(async () => { await drawWeek(); if (sched) drawList(); }, X.demo ? 0 : 1500);
    return late;
  }
  function openItem(i) { if (!sched || (i >= 0 && !L.isShow(sched[i] || {}))) return; item = { i, e: i < 0 ? L.newEntry(playlists.includes('Christmas') ? 'Christmas' : playlists[0] || '') : copy(sched[i]) }; say('sched-note'); $('sched-edit').hidden = false; drawForm(); if (innerWidth <= 900) $('sched-edit').scrollIntoView({ block: 'start' }); }
  function closeItem() { item = null; $('sched-edit').hidden = true; const p = pictures.get($('ed-preview')); if (p) { watch.unobserve(p.cv); pictures.delete(p.cv); } }
  $('sched-add').onclick = () => { if (!playlists.length) return say('sched-note', 'Make a show first, on the Shows screen.'); openItem(-1); };
  async function preview() {
    const n = item.e.playlist;
    try { if (!shows[n] && playlists.includes(n)) shows[n] = await getShow(n); } catch { /* the picture stays empty */ }
    if (!item || item.e.playlist !== n) return;
    picture($('ed-preview'), shows[n] ? about(shows[n]).moments : []);
  }
  let drawn = '';
  function drawForm() {
    const e = item.e, box = $('ed-form'), set = (k, v) => { e[k] = v; redraw(); }, select = (value, options, work) => el('select', { onchange: ev => work(ev.target.value) }, ...options.map(([v, t]) => el('option', { value: v, textContent: t, selected: String(v) === String(value) })));
    const label = (t, ...kids) => el('label', {}, el('span', { className: 'label', textContent: t }), ...kids), days = L.daysOf(e.day);
    const line = el('p', { style: 'font-size:18px;font-weight:600' }), warn = el('div'), note = el('p', { className: 'say', id: 'ed-note' }); note.setAttribute('aria-live', 'polite');
    const refresh = () => { line.textContent = L.sentence(e); warn.replaceChildren(...offTip(e, refresh)); if (drawn !== e.playlist) { drawn = e.playlist; preview(); } };
    const redraw = () => { const at = scrollY; drawForm(); scrollTo(0, at); };
    const time = (which, title) => {
      const t = L.normTime(e[which]), sun = !!L.SUN[t], off = which + 'Offset', put = v => { e[which] = v; refresh(); };
      const kind = select(sun ? t : 'time', [['time', 'At a set time'], ...Object.entries(L.SUN).map(([k, v]) => [k, v[0].toUpperCase() + v.slice(1)])], v => { e[which] = v === 'time' ? (which === 'startTime' ? '17:00:00' : '23:00:00') : v; e[off] = 0; redraw(); });
      const value = sun ? el('input', { type: 'number', min: -120, max: 120, step: 5, value: Number(e[off]) || 0, onchange: ev => { e[off] = Math.round(Number(ev.target.value) || 0); refresh(); } })
        : el('input', { type: 'time', value: /^24:/.test(t) ? '00:00' : t.slice(0, 5), onchange: ev => { const v = ev.target.value; put(!v ? '' : which === 'endTime' && v === '00:00' ? '24:00:00' : v + ':00'); } });
      return el('div', { className: 'two' }, label(title, kind), label(sun ? 'Minutes after (− for before)' : 'Time', value));
    };
    const date = (which, title) => { const v = e[which], fixed = !L.isDate(v); return label(title, fixed && v ? el('div', { className: 'row' }, el('b', { textContent: v }), el('button', { type: 'button', textContent: 'Use a date', onclick: () => { e[which + 'Offset'] = 0; set(which, L.yearly(e) ? '0000' + day(new Date()).slice(4) : day(new Date())); } })) : el('input', { type: 'date', value: String(v || '').replace(/^0000/, new Date().getFullYear()), onchange: ev => { const d = ev.target.value; e[which] = d && every.checked ? '0000' + d.slice(4) : d; refresh(); } })); };
    const every = el('input', { type: 'checkbox', checked: L.yearly(e), onchange: ev => { const y = String(new Date().getFullYear()); for (const k of ['startDate', 'endDate']) if (L.isDate(e[k])) e[k] = (ev.target.checked ? '0000' : k === 'endDate' && e.startDate.slice(5) > e.endDate.slice(5) ? String(+y + 1) : y) + e[k].slice(4); redraw(); } });
    const names = playlists.includes(e.playlist) || !e.playlist ? playlists : [e.playlist, ...playlists];
    const dayBox = days ? el('div', { className: 'days' }, ...L.DAY.map((n, d) => { const b = el('button', { type: 'button', textContent: n.slice(0, 2), onclick: () => set('day', L.dayCode(days.includes(d) ? days.filter(x => x !== d) : [...days, d])) }); b.setAttribute('aria-label', n); b.setAttribute('aria-pressed', String(days.includes(d))); return b; }))
      : el('div', { className: 'row' }, el('span', { textContent: 'Plays ' + L.dayText(e.day) }), el('button', { type: 'button', textContent: 'Pick weekdays', onclick: () => set('day', 7) }));
    const saveIt = el('button', { type: 'button', className: 'main grow', textContent: 'Save to FPP', onclick: () => busy(saveIt, async () => {
      const bad = L.entryProblem(e); if (bad) { note.textContent = bad; return; }
      const next = copy(sched); if (item.i < 0) next.push(e); else next[item.i] = e;
      try { const late = await save(next); say('sched-note', 'Saved. ' + L.sentence(e) + late); closeItem(); drawn = ''; } catch (x) { note.textContent = 'Not saved. ' + x.message; }
    }) });
    const gone = el('button', { type: 'button', textContent: 'Remove' }), cancel = el('button', { type: 'button', textContent: 'Cancel', onclick: () => { closeItem(); drawn = ''; } });
    twice(gone, () => true, 'Really remove it?', async () => { try { const next = copy(sched); next.splice(item.i, 1); await save(next); closeItem(); drawn = ''; say('sched-note', 'Removed from the schedule. The show itself is still there.'); } catch (x) { note.textContent = 'Not removed. ' + x.message; } });
    box.replaceChildren(line, warn, label('Show', select(e.playlist, names.map(n => [n, n]), v => { e.playlist = v; e.sequence = 0; refresh(); })), el('div', {}, el('span', { className: 'label', textContent: 'Days' }), dayBox), time('startTime', 'Starts'), time('endTime', 'Ends'),
      el('div', { className: 'two' }, date('startDate', 'First day'), date('endDate', 'Last day')), ...(L.isDate(e.startDate) && L.isDate(e.endDate) ? [el('label', { className: 'check' }, every, 'Every year')] : []),
      label('When time is up', select(Number(e.stopType) || 0, [[0, 'Finish the current look'], [2, 'Finish the whole show'], [1, 'Stop right away']], v => { e.stopType = +v; refresh(); })),
      label('While it’s on', select(Number(e.repeat) || 0, [[1, 'Repeat until the end time'], [0, 'Play once'], ...(Number(e.repeat) > 1 ? [[e.repeat, 'Start again every ' + Number(e.repeat) / 100 + ' minutes']] : [])], v => { e.repeat = +v; })),
      el('label', { className: 'check' }, el('input', { type: 'checkbox', checked: !!Number(e.enabled), onchange: ev => { e.enabled = ev.target.checked ? 1 : 0; } }), 'Turned on'), note, el('div', { className: 'row' }, saveIt, cancel, ...(item.i < 0 ? [] : [gone])),
      el('p', { className: 'soft', textContent: 'This is FPP’s own schedule, so the regular FPP site shows the same thing.' }));
    refresh();
  }

  addEventListener('beforeunload', e => { if (ed && ed.dirty) e.preventDefault(); });
  let view = '';
  const open = v => { if (v === 'shows' && !ed) drawShows(); if (v === 'schedule') openSchedule(); };
  return {
    // Called on every change of screen. Nothing here can be drawn until the effects have loaded.
    opened(v) { if (picking && v !== 'effects') endPick(); view = v; if (started) open(v); },
    ready() { started = true; buildScenes(); requestAnimationFrame(tick); open(view); }
  };
};
