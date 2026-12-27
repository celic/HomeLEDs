/* The Shows screen and the scenes. FPP's own playlists and schedule are the only copy: each save goes straight to FPP. */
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
  // Paints one moment of a picture; the calendar uses this to share a picture between days.
  function frame(p, now) { if (!p.moments.length) return X.paint(p.cv, BLANK); const t = Math.max(0, now - p.from), // a frame's clock can start before the picture did
       i = Math.floor(t / EACH) % p.moments.length; X.paint(p.cv, run(p, i)(WARM + t)); }
  function tick(now) {
    requestAnimationFrame(tick);
    if (document.hidden || !moving() || now - last < 80 || S.view === 'effects' || S.view === 'setup') return;
    last = now;
    for (const p of pictures.values()) if (p.on && p.moments.length && p.cv.offsetParent) frame(p, now);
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
  let turn = 0;
  async function drawShows() {
    const mine = ++turn, box = $('show-cards');
    try {
      await loadLive(); const all = (await list()).sort((a, b) => a.localeCompare(b)); if (mine !== turn) return;
      forget(box);
      if (!all.length) box.append(el('p', { className: 'soft', textContent: 'No shows yet.' }));
      for (const name of all) {
        const p = await getShow(name); if (mine !== turn) return;
        const a = about(p), act = (label, work, main) => { const b = el('button', { type: 'button', textContent: label, className: main ? 'main' : '', onclick: () => busy(b, async () => { try { await work(); } catch (x) { say('shows-note', x.message); } }) }); b.setAttribute('aria-label', label + ' ' + name); return b; };
        box.append(el('article', { className: 'panel' }, canvas(a.moments), el('div', { className: 'pad' }, el('div', {}, el('h3', { textContent: name }), el('p', { className: 'soft', textContent: a.text })),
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
  function edit(name, show, was) {
    const full = L.withEnd(show, models()), added = full !== show;
    ed = { name, show: full, was, dirty: !was || added }; say('shows-note'); say('edit-note', !was ? 'Not saved yet.' : added ? 'This show had no step that turns the lights off when it ends, so one was added. Save to keep it.' : ''); $('show-list').hidden = true; $('show-edit').hidden = false; drawEdit(); scrollTo(0, 0); }
  function closeEdit() { ed = null; forget($('edit-sections')); $('show-edit').hidden = true; $('show-list').hidden = false; drawShows(); }
  const changed = () => { ed.dirty = true; say('edit-note', 'Changes not saved yet.'); drawSave(); };
  const drawSave = () => { $('edit-save').disabled = !ed.dirty; };
  function drawEdit() {
    ed.show = L.withEnd(ed.show, models());
    const box = $('edit-sections'), at = scrollY; forget(box); $('edit-name').textContent = ed.name; drawSave();
    const now = L.player(models());
    for (const [key, title, text] of [['mainPlaylist', 'Looks', 'These play in order, then start over.'], ['leadIn', 'Before the first look', 'Plays once when the show starts.'], ['leadOut', 'When the show ends', 'This turns the lights off when the scheduled time is over. It is added for you.']]) {
      const steps = ed.show[key] = Array.isArray(ed.show[key]) ? ed.show[key] : [], rows = L.rows(steps);
      if (key === 'leadIn' && !rows.length) continue;
      const part = el('section', { className: 'part' }, el('h3', { textContent: title }), el('p', { className: 'soft', textContent: text }));
      rows.forEach((row, i) => part.append(drawRow(key, steps, rows, row, i, key === 'mainPlaylist' ? now : L.player(models()))));
      if (key === 'mainPlaylist') part.append(el('div', { className: 'row', style: 'margin-top:12px' }, el('button', { type: 'button', className: 'main', textContent: 'Add a look', onclick: () => pick(null) })));
      if (key === 'leadOut' && !rows.length) part.append(el('p', { className: 'soft', textContent: 'Nothing.' }));
      box.append(part);
    }
    scrollTo(0, at);
  }
  function drawRow(key, steps, rows, row, i, now) {
    row.entries.forEach(now.step);
    const look = L.rowLook(row, X.groups(), X.effects()), scene = look && L.SCENES.find(s => { const k = L.sceneLook(s, X.effects(), X.palettes()); return k && k.fx === look.fx && k.win === look.win && k.row === look.row && k.how === look.how && Object.keys(k.values).every(r => r === 'brightness' || String(k.values[r]) === String(look.values[r])); });
    const shown = row.entries.filter(L.isLook), raw = shown.map(e => String((e.args || [])[2] || '')).find(t => /^WLED/.test(t)), e = row.entries[0];
    const title = row.kind === 'off' ? 'Lights off' : row.kind === 'wait' ? 'Wait' : row.kind === 'other' ? (e.type === 'command' ? e.command : e.sequenceName || e.mediaName || e.name || e.type) : scene ? scene.name : look ? look.fx.label : raw ? raw.replace(/^WLED♪? - /, '') : 'Colors';
    const where = look && !look.fx.strips && !scene ? { all: 'All windows', 0: 'Left window', 1: 'Middle window', 2: 'Right window' }[look.win] + ({ both: '', t: ', top', b: ', bottom' })[look.row] : '';
    const replace = (from, count, items) => { steps.splice(from, count, ...items); changed(); drawEdit(); };
    const move = to => { ed.show[key] = L.moveRow(steps, i, to); changed(); drawEdit(); };
    const button = (text, label, work, off) => { const b = el('button', { type: 'button', textContent: text, disabled: !!off, onclick: work }); b.setAttribute('aria-label', label + ' ' + title); return b; };
    const stay = row.wait && el('label', { className: 'stay' }, row.kind === 'wait' ? 'For' : 'Stays for', el('input', { type: 'number', min: 1, step: 1, value: row.wait.duration, onchange: ev => { row.wait.duration = Math.max(1, Number(ev.target.value) || 1); ev.target.value = row.wait.duration; changed(); } }), 'seconds');
    // The step that ends the show can't be taken out, or the lights would stay on.
    const fixed = key === 'leadOut' && row.kind === 'off' && L.leavesOn({ ...ed.show, leadOut: steps.filter(s => !row.entries.includes(s)) }, models());
    const why = fixed ? 'Always here, so the lights don’t stay on after the show.' : L.whyNot(row, X.groups(), X.effects());
    const canMove = !fixed && rows.length > 1, grip = el('span', { className: 'handle', textContent: canMove ? '⠿' : '', title: canMove ? 'Drag to change the order' : '' }); grip.setAttribute('aria-hidden', 'true');
    const box = el('div', { className: 'panel look' + (canMove ? ' moves' : '') }, grip, row.kind === 'look' ? canvas([{ layers: now.layers() }]) : el('div', { className: 'blank', textContent: row.kind === 'off' ? 'Off' : row.kind === 'wait' ? 'No change' : 'No preview' }),
      el('div', {}, el('b', { textContent: title }), ...(where ? [el('p', { className: 'soft', textContent: where })] : []), ...(why ? [el('p', { className: 'soft', textContent: fixed ? why : 'Can’t be changed here: ' + why })] : []), ...(stay ? [stay] : [])),
      fixed ? el('span') : el('div', { className: 'row' }, ...(look ? [button('Change', 'Change', () => pick({ key, row, look, title }))] : []), button('↑', 'Move up', () => move(i - 1), i === 0), button('↓', 'Move down', () => move(i + 1), i === rows.length - 1), button('Remove', 'Remove', () => replace(row.from, row.to - row.from, []))));
    if (canMove) dragRow(box, grip, i, move);
    return box;
  }

  // Dragging a row to another place in its list. With a mouse, take it anywhere; with a finger, by its handle, so a swipe still scrolls the page.
  function dragRow(box, grip, from, move) {
    box.onpointerdown = down => {
      if (down.button || !down.isPrimary || down.target.closest('button,input') || (down.pointerType !== 'mouse' && down.target !== grip)) return;
      const all = [...box.parentNode.querySelectorAll(':scope>.look')], boxes = all.map(r => ({ top: r.offsetTop, height: r.offsetHeight })), gap = all.length > 1 ? boxes[1].top - boxes[0].top - boxes[0].height : 0, start = scrollY;
      let y = down.clientY, to = from, held = false, timer = 0;
      const place = () => {
        const by = Math.max(boxes[0].top - boxes[from].top, Math.min(boxes[boxes.length - 1].top + boxes[boxes.length - 1].height - boxes[from].top - boxes[from].height, y - down.clientY + scrollY - start));
        to = L.dropAt(boxes, from, by); box.style.transform = 'translateY(' + by + 'px)';
        all.forEach((r, i) => { if (r !== box) r.style.transform = i > from && i <= to ? 'translateY(' + -(boxes[from].height + gap) + 'px)' : i < from && i >= to ? 'translateY(' + (boxes[from].height + gap) + 'px)' : ''; });
      };
      // Near the top or bottom of the window the page scrolls along.
      const roll = () => { timer = requestAnimationFrame(roll); const d = y < 60 ? y - 60 : y > innerHeight - 60 ? y - innerHeight + 60 : 0; if (d) { const at = scrollY; scrollBy(0, Math.max(-14, Math.min(14, d / 4))); if (scrollY !== at) place(); } };
      const onMove = e => {
        if (e.pointerId !== down.pointerId) return;
        y = e.clientY; if (!held) { if (Math.abs(y - down.clientY) < 6) return; held = true; box.classList.add('held'); box.parentNode.classList.add('sorting'); roll(); }
        e.preventDefault(); place();
      };
      const end = keep => {
        cancelAnimationFrame(timer); for (const [n, f] of heard) removeEventListener(n, f, true);
        box.classList.remove('held'); if (box.parentNode) box.parentNode.classList.remove('sorting'); all.forEach(r => { r.style.transform = ''; });
        if (keep && held && to !== from && box.isConnected) move(to);
      };
      const heard = [['pointermove', onMove], ['pointerup', e => { if (e.pointerId === down.pointerId) end(true); }], ['pointercancel', () => end(false)], ['blur', e => { if (e.target === window) end(false); }], ['keydown', e => { if (e.key === 'Escape') end(false); }]];
      for (const [n, f] of heard) addEventListener(n, f, true);
    };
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
      ed.show = L.withEnd(ed.show, models()); ed.show.name = ed.name; await putShow(ed.name, ed.show);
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

  const schedule = window.ScheduleScreen({ ...X, C, L, copy, same, say, twice, list, getShow, about, loadLive, moments: p => about(p).moments, frame, EACH, moving, picture, unpicture: cv => { watch.unobserve(cv); pictures.delete(cv); } });

  addEventListener('beforeunload', e => { if (ed && ed.dirty) e.preventDefault(); });
  let view = '';
  const open = v => { if (v === 'shows' && !ed) drawShows(); if (v === 'schedule') schedule.open(); };
  return {
    // Called on every change of screen. Nothing here can be drawn until the effects have loaded.
    opened(v) { if (picking && v !== 'effects') endPick(); view = v; if (started) open(v); },
    ready() { started = true; buildScenes(); requestAnimationFrame(tick); open(view); }
  };
};
