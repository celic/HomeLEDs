// node --test tests/*.test.js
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
