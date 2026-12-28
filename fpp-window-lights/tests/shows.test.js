// npm run unit
const test = require('node:test'), assert = require('node:assert');
const C = require('../app/core.js'), L = require('../app/shows.js'), { full } = require('./sample-state.js');
const wiring = C.parseWiring(C.DEFAULT_WIRING), copy = v => JSON.parse(JSON.stringify(v));
let S, groups, models, names;
test.before(async () => { S = await full(); groups = C.matchGroups(S.models, wiring, 1); models = S.models.map(m => ({ name: m.Name, grid: C.gridOf(m, 1) })); names = S.models.map(m => m.Name); });

test('every scene exists, survives saving and reading back, and is recognized', () => {
  for (const s of L.SCENES) {
    const look = L.sceneLook(s, S.effects, S.palettes); assert.ok(look, s.name);
    const rows = L.rows(L.lookEntries(look, groups, names, 60)); assert.equal(rows.length, 1, s.name);
    assert.deepEqual(L.rowLook(rows[0], groups, S.effects), look, s.name); assert.equal(rows[0].wait.duration, 60);
  }
  const candy = L.sceneLook(L.SCENES[0], S.effects, S.palettes); assert.equal(candy.values.palette, S.palettes.find(p => /Colors 1&2/.test(p)));
  assert.equal(L.lookCommands(candy, groups)[0][1], 'All-Windows');
});
test('every effect in every region survives saving and reading back', () => {
  for (const fx of S.effects.filter(f => !f.args.some(a => a.kind === 'text'))) for (const [win, row, how] of [['all', 'both', 'across'], ['all', 't', 'each'], ['1', 'b', 'across']]) {
    const look = { fx, values: C.defaults(fx), win, row, how }; assert.deepEqual(L.rowLook(L.rows(L.lookEntries(look, groups, names, 5))[0], groups, S.effects), look, fx.fpp);
  }
});
test('grouping steps never loses or reorders anything', () => {
  const odd = [L.wait(3), { type: 'both', sequenceName: 'a.fseq' }, L.offStep(names), ...S.playlists.Christmas.mainPlaylist, L.cmd('Overlay Model State', 'All-Windows', 'Enabled'), { type: 'command', command: 'Volume Set', args: ['5'] }, L.offStep(['W1-Top'])];
  assert.deepEqual(L.rows(odd).flatMap(r => r.entries), odd);
  assert.deepEqual(L.rows(odd).map(r => r.kind), ['wait', 'other', 'look', 'look', 'look', 'look', 'look', 'look', 'look', 'other', 'off']);
  assert.equal(L.rowLook(L.rows(odd)[8], groups, S.effects), null);
});
test('the moments of a show: only the current look is lit', () => {
  const f = L.frames(S.playlists.Christmas, models);
  assert.equal(f.length, 6); assert.deepEqual(f.map(m => m.layers.length), [1, 1, 1, 1, 6, 6]); assert.equal(f[0].layers[0].effect, 'WLED - Railway'); assert.equal(f[0].secs, 60);
  assert.deepEqual(f[4].layers.map(l => l.fill), ['#FF0000', '#FF0000', '#FF0000', '#00FF00', '#00FF00', '#00FF00']);
  // A show made by hand: enabled once, effects without auto enable.
  const hand = { leadIn: [L.cmd('Overlay Model State', 'W1-Top', 'Enabled')], mainPlaylist: [L.cmd('Overlay Model Fill', 'W1-Top', "Don't Set", '#0000FF'), L.cmd('Overlay Model Effect', 'W2-Top', 'False', 'WLED - Chase')] };
  assert.deepEqual(L.frames(hand, models).map(m => m.layers.map(l => [l.name, l.fill])), [[['W1-Top', '#0000FF']]]);
});
test('a show that leaves lights on is found, and one that turns them off is not', () => {
  const { Christmas, 'Quiet evening': quiet } = S.playlists; assert.equal(L.leavesOn(Christmas, models), false); assert.equal(L.leavesOn(quiet, models), true);
  const p = copy(quiet); p.leadOut = [L.offStep(['W1-Top'])]; assert.equal(L.leavesOn(p, models), true);
  p.leadOut = [L.cmd('Overlay Model State', 'All-Windows', 'Disabled')]; assert.equal(L.leavesOn(p, models), false); // only All-Windows was ever lit
  p.leadOut = [{ ...L.offStep(names), enabled: 0 }]; assert.equal(L.leavesOn(p, models), true);
  assert.equal(L.leavesOn({ mainPlaylist: [L.offStep(names)] }, models), false); assert.equal(L.leavesOn({ mainPlaylist: [{ type: 'sequence' }] }, models), false);
});
test('day codes both ways', () => {
  for (let n = 1; n < 128; n++) { const days = [0, 1, 2, 3, 4, 5, 6].filter(i => n >> i & 1); assert.deepEqual(L.daysOf(L.dayCode(days)), days); }
  assert.deepEqual([[0, 1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5], [0, 6], [5, 6], [3]].map(L.dayCode), [7, 8, 9, 13, 3]); assert.equal(L.dayCode([1, 2]), 65536 + 0x2000 + 0x1000); assert.equal(L.daysOf(14), null);
});
test('schedule entries in words, and what is wrong with them', () => {
  const e = L.newEntry('Christmas'); assert.equal(L.sentence(e), 'Christmas plays every day, sunset to 11:00 PM.'); assert.equal(L.dateText(e), 'December 1 to January 6, every year'); assert.equal(L.entryProblem(e), '');
  assert.equal(L.timeText('SunSet', -30), '30 min before sunset'); assert.equal(L.timeText('24:00:00'), 'midnight'); assert.equal(L.timeText('26:00:00', 0), 'sunset');
  assert.match(L.entryProblem({ ...e, day: 65536 }), /one day/); assert.match(L.entryProblem({ ...e, endTime: 'SunSet' }), /same/); assert.match(L.entryProblem({ ...e, startDate: '2026-12-01', endDate: '2026-01-06' }), /before/); assert.match(L.entryProblem({ ...e, startTimeOffset: 500 }), /120/);
  assert.ok(L.over({ ...e, startDate: '2025-12-01', endDate: '2026-01-06' }, '2026-12-26')); assert.ok(!L.over(e, '2026-12-26'));
});
test('sunset is within two minutes of published times', () => {
  // US Naval Observatory style values, in UTC minutes: New York 2026-12-21 sunset 21:32, 2026-06-21 sunset 00:31 next day; London 2026-03-20 sunset 18:14.
  const utc = (y, m, d, lat, lon) => { const day = new Date(y, m - 1, d), t = L.sunTimes(day, lat, lon).SunSet; return (t + day.getTimezoneOffset() + 1440) % 1440; };
  assert.ok(Math.abs(utc(2026, 12, 21, 40.71, -74.01) - (21 * 60 + 32)) <= 2); assert.ok(Math.abs(utc(2026, 6, 21, 40.71, -74.01) - 31) <= 2); assert.ok(Math.abs(utc(2026, 3, 20, 51.51, -0.13) - (18 * 60 + 14)) <= 2);
  assert.equal(L.sunTimes(new Date(2026, 11, 21), 80, 0).SunSet, 1200);
});
test('moving an entry on the calendar', () => {
  const e = L.newEntry('Christmas'), sun = { SunSet: 1000, Dusk: 1030, SunRise: 440, Dawn: 410 };
  assert.deepEqual(L.span(e, sun), { a: 1000, b: 1380 }); assert.deepEqual([L.moved(e, 'startTime', 1045, sun).startTime, L.moved(e, 'startTime', 1045, sun).startTimeOffset], ['SunSet', 45]); assert.equal(L.moved(e, 'startTime', 400, sun).startTimeOffset, -120);
  assert.equal(L.moved(e, 'endTime', 1440, sun).endTime, '24:00:00'); const late = L.moved(e, 'endTime', 1500, sun); assert.equal(late.endTime, '01:00:00'); assert.equal(L.span(late, sun).b, 1500);
});
test('seasons across New Year, and days that play', () => {
  const e = L.newEntry('Christmas'), nov = new Date(2026, 10, 1); assert.deepEqual(L.seasons(e, nov, 365), [{ from: 30, to: 67 }]); assert.equal(L.seasons({ ...e, startDate: 'Thanksgiving' }, nov, 365), null);
  assert.ok(L.plays({ ...e, day: 5 }, new Date(2026, 11, 25))); assert.ok(!L.plays({ ...e, day: 5 }, new Date(2026, 11, 26))); assert.ok(!L.plays(e, new Date(2026, 6, 1))); assert.ok(L.plays({ ...e, day: 14 }, new Date(2026, 11, 25)));
});
test('the step that ends a show is added once, last, and only where something is lit', () => {
  const quiet = S.playlists['Quiet evening'], done = L.withEnd(quiet, models); assert.equal(done.leadOut.length, 1); assert.deepEqual(done.leadOut[0], L.offStep(names)); assert.equal(quiet.leadOut.length, 0);
  assert.equal(L.withEnd(done, models), done); assert.equal(L.withEnd(S.playlists.Christmas, models), S.playlists.Christmas); const seq = { mainPlaylist: [{ type: 'sequence' }] }; assert.equal(L.withEnd(seq, models), seq);
});

test('a row moves to its new place with everything that belongs to it', () => {
  const steps = L.SCENES.slice(0, 4).flatMap((s, n) => L.lookEntries(L.sceneLook(s, S.effects, S.palettes), groups, names, 10 + n)), rows = L.rows(steps), before = copy(steps); assert.equal(rows.length, 4);
  const stays = list => L.rows(list).map(r => r.wait.duration);
  assert.deepEqual(stays(L.moveRow(steps, 0, 2)), [11, 12, 10, 13]); assert.deepEqual(stays(L.moveRow(steps, 3, 0)), [13, 10, 11, 12]); assert.deepEqual(L.moveRow(steps, 1, 1), before);
  assert.deepEqual(L.rows(L.moveRow(steps, 0, 3))[3].entries, rows[0].entries); assert.deepEqual(steps, before, 'the list it was given is not changed');
});

test('a dragged row lands where its leading edge passes the middle of another row', () => {
  const boxes = [[0, 100], [110, 100], [220, 40], [270, 100]].map(([top, height]) => ({ top, height }));
  assert.equal(L.dropAt(boxes, 0, 0), 0); assert.equal(L.dropAt(boxes, 0, 55), 0); assert.equal(L.dropAt(boxes, 0, 65), 1); assert.equal(L.dropAt(boxes, 0, 145), 2); assert.equal(L.dropAt(boxes, 0, 9999), 3);
  assert.equal(L.dropAt(boxes, 3, -25), 3); assert.equal(L.dropAt(boxes, 3, -35), 2); assert.equal(L.dropAt(boxes, 3, -9999), 0); assert.equal(L.dropAt([boxes[0]], 0, 500), 0);
});

test('a step that cannot be changed here says why, and one that can says nothing', () => {
  const E = 'Overlay Model Effect', F = 'Overlay Model Fill', fx = S.effects.find(f => f.label === 'Chase'), args = C.commandArgs(fx, C.defaults(fx)), why = (...steps) => { const r = L.rows(steps)[0], text = L.whyNot(r, groups, S.effects); assert.equal(!text, r.kind === 'wait' || !!L.rowLook(r, groups, S.effects), text || r.kind); return text; };
  const effect = (on, state = 'Enabled', name = fx.fpp, dir = 'Horizontal') => L.cmd(E, on, state, name, dir, ...args.slice(1));
  assert.equal(why(effect('All-Windows'), L.wait(5)), ''); assert.equal(why(L.wait(5)), '');
  for (const r of L.rows(S.playlists.Christmas.mainPlaylist)) assert.equal(L.whyNot(r, groups, S.effects), '');
  assert.match(why({ ...effect('All-Windows'), enabled: 0 }), /switched off in FPP/);
  assert.match(why(effect('W1-Top'), effect('W2-Top')), /2 light commands/);
  assert.match(why(effect('Tree')), /“Tree”/); assert.match(why(effect('W1-Top,W2-Top')), /W1-Top and W2-Top/);
  assert.match(why(effect('All-Windows', 'Enabled', 'WLED - Nonsense')), /“Nonsense”/);
  assert.match(why(effect('All-Windows', 'Transparent')), /“Transparent”/); assert.match(why(effect('All-Windows', 'Enabled', fx.fpp, 'Vertical')), /“Vertical”/);
  assert.match(why(L.cmd('Overlay Model State', 'All-Windows', 'Enabled')), /“Overlay Model State”/);
  assert.match(why(L.cmd(F, 'W1-Top', 'Enabled', '#FF0000'), L.cmd(F, 'W2-Top', 'Enabled', '#00FF00')), /only some of the rows/);
  assert.match(why({ type: 'command', command: 'Volume Set', args: ['5'] }), /“Volume Set”/); assert.match(why({ type: 'both', sequenceName: 'a.fseq', mediaName: 'a.mp3' }), /sequence/); assert.match(why({ type: 'media', mediaName: 'a.mp3' }), /music or video/);
  assert.match(why(L.offStep(names)), /only turns lights off/);
});

// One schedule entry per show.
const planned = (playlist, more) => ({ ...L.newEntry(playlist), ...more });
test('a second entry for the same show is noticed, commands and sequences are not', () => {
  const list = [planned('Christmas'), planned('New Years'), planned('Christmas', { enabled: 0 }), planned('Christmas', { sequence: 1 }), { playlist: '', command: 'Volume Set', args: [] }, { playlist: '', command: 'Volume Set', args: [] }];
  assert.deepEqual(L.others(list, 'Christmas', 0), [2]); assert.deepEqual(L.others(list, 'Christmas', -1), [0, 2]); assert.deepEqual(L.others(list, 'New Years', 1), []); assert.deepEqual(L.others(list, 'Easter', -1), []);
});
test('only a turned-off entry whose show has another one that is on counts as a leftover', () => {
  const off = { enabled: 0 }; assert.deepEqual(L.leftovers([planned('A', off), planned('B', off), planned('B'), planned('A'), planned('C', off), planned('C', off), planned('D'), planned('D')]), [0, 1]); assert.deepEqual(L.leftovers([]), []);
});
test('the year has one row per show, with the entry that is on in front', () => {
  const list = [planned('A', { enabled: 0 }), planned('B'), planned('A'), { playlist: '', command: 'X' }, { playlist: '', command: 'X' }].map((e, i) => ({ e, i }));
  assert.deepEqual(L.lanes(list).map(l => l.map(x => x.i)), [[2, 0], [1], [3], [4]]);
  assert.deepEqual(L.lanes([...list, { e: planned('A'), i: -1 }]).map(l => l.map(x => x.i)), [[2, 0], [1], [3], [4], [-1]], 'one being made has its own row');
});
test('a copy gets a free name that FPP can use', () => {
  assert.equal(L.copyName('Christmas', ['Christmas']), 'Christmas 2'); assert.equal(L.copyName('Christmas', ['Christmas', 'christmas 2']), 'Christmas 3'); assert.equal(L.copyName('Christmas 2', ['Christmas', 'Christmas 2']), 'Christmas 3');
  assert.equal(L.nameProblem('Christmas 2', ['Christmas']), ''); assert.match(L.nameProblem('', []), /name/); assert.match(L.nameProblem('a/b', []), /letters/); assert.match(L.nameProblem('christmas', ['Christmas']), /already have/);
});
