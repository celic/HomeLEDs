// Which days a calendar page covers, and what plays on each of them.
const test = require('node:test'), assert = require('node:assert');
const K = require('../app/calendar.js'), L = require('../app/shows.js');
const day = (y, m, d) => new Date(y, m - 1, d), name = L.dayName, sunOf = () => ({ SunRise: 440, SunSet: 1000, Dawn: 410, Dusk: 1030 });
const entry = (playlist, more) => ({ ...L.newEntry(playlist), startDate: '2026-12-01', endDate: '2026-12-31', startTime: '17:00:00', endTime: '22:00:00', ...more });
const on = (list, d) => list.filter(o => o.d === d).map(o => [o.e.playlist, o.a, o.b, o.skipped]);

test('a week page runs Sunday to Saturday', () => {
  assert.deepEqual(K.page(day(2026, 12, 26), 'week').map(name), ['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26']);
  assert.equal(name(K.page(day(2026, 12, 27), 'week')[0]), '2026-12-27');
});
test('a month page is made of whole weeks that cover the month', () => {
  const dec = K.page(day(2026, 12, 26), 'month'); assert.equal(dec.length, 35); assert.equal(name(dec[0]), '2026-11-29'); assert.equal(name(dec[34]), '2027-01-02');
  assert.equal(K.page(day(2026, 2, 10), 'month').length, 28, 'February 2026 starts on a Sunday and fills four weeks');
  assert.equal(K.page(day(2026, 8, 31), 'month').length, 42, 'August 2026 needs six weeks');
});
test('every month page starts on a Sunday and holds each day once, clock changes included', () => {
  for (let n = 0; n < 48; n++) {
    const first = day(2025, 1 + n, 1), days = K.page(first, 'month'), names = days.map(name);
    assert.equal(days[0].getDay(), 0); assert.equal(days.length % 7, 0); assert.equal(new Set(names).size, days.length); assert.ok(days.every(d => d.getHours() === 0));
    assert.ok(names.includes(name(first)) && names.includes(name(new Date(first.getFullYear(), first.getMonth() + 1, 0))));
  }
});
test('the arrows move one week or one month, and never skip a short month', () => {
  const now = day(2026, 12, 26);
  assert.equal(name(K.step(day(2026, 12, 26), 'week', 1, now)), '2027-01-02');
  assert.equal(name(K.step(day(2026, 10, 31), 'month', 1, now)), '2026-11-01');
  assert.equal(name(K.step(day(2027, 1, 31), 'month', 1, now)), '2027-02-01');
  assert.equal(name(K.step(day(2027, 1, 1), 'month', -1, now)), '2026-12-26', 'back in this month, today is the day to open');
});
test('a page knows whether it shows today, and what to call itself', () => {
  const now = day(2026, 12, 26);
  assert.equal(K.isNow(day(2026, 12, 1), 'month', now), true); assert.equal(K.isNow(day(2026, 12, 1), 'week', now), false); assert.equal(K.isNow(day(2026, 12, 20), 'week', now), true);
  assert.equal(K.isNow(day(2025, 12, 26), 'month', now), false, 'same month, another year');
  assert.equal(K.title(day(2026, 12, 26), 'month'), 'December 2026'); assert.equal(K.title(day(2026, 12, 26), 'week'), 'December 20 to December 26');
});
test('shows land on their own days, with times', () => {
  const days = K.page(day(2026, 12, 26), 'month'), list = K.plan([entry('Christmas'), entry('Weekend', { day: 13, startTime: '22:00:00', endTime: '24:00:00' })], days, { sunOf });
  assert.deepEqual(on(list, 0), [], 'November 29 is before the season'); assert.deepEqual(on(list, 2), [['Christmas', 1020, 1320, false]]);
  assert.deepEqual(on(list, 5), [['Christmas', 1020, 1320, false], ['Weekend', 1320, 1440, false]]); assert.deepEqual(on(list, 34), [], 'January 2 is after it');
});
test('a show tied to sunset uses that day’s sunset', () => {
  const days = K.page(day(2026, 12, 26), 'week'), list = K.plan([entry('A', { startTime: 'SunSet', startTimeOffset: 30 })], days, { sunOf: d => ({ ...sunOf(), SunSet: 900 + d.getDate() }) });
  assert.deepEqual(list.map(o => o.a), [950, 951, 952, 953, 954, 955, 956]);
});
test('entries that are turned off are left out', () => assert.deepEqual(K.plan([entry('A', { enabled: 0 })], K.page(day(2026, 12, 26), 'week'), { sunOf }), []));
test('the show higher in the list wins, and the one that would start during it is skipped', () => {
  const days = K.page(day(2026, 12, 26), 'week'), run = (...l) => on(K.plan(l, days, { sunOf }), 1).map(o => [o[0], o[3]]), late = { startTime: '18:00:00', endTime: '20:00:00' };
  assert.deepEqual(run(entry('First'), entry('Second', late)), [['First', false], ['Second', true]]);
  assert.deepEqual(run(entry('Second', late), entry('First')), [['First', false], ['Second', false]], 'in time order, and an earlier start is not skipped');
});
test('a show that runs past midnight still covers the next morning, also from the page before', () => {
  const list = K.plan([entry('Night', { day: 6, startTime: '23:00:00', endTime: '02:00:00' }), entry('Early', { day: 0, startTime: '01:00:00', endTime: '03:00:00' })], K.page(day(2026, 12, 20), 'week'), { sunOf });
  assert.deepEqual(on(list, 0), [['Early', 60, 180, true]]); assert.deepEqual(on(list, 6), [['Night', 1380, 1560, false]]); assert.equal(list.length, 2);
});
test('what FPP says it will play is used as it is', () => {
  const days = K.page(day(2026, 12, 26), 'week'), at = (d, h) => day(2026, 12, d).setHours(h) / 1000, e = entry('A', { startDate: 'Christmas', endDate: 'Christmas' });
  assert.deepEqual(K.plan([e], days, { sunOf }), [], 'only FPP can look up a holiday');
  assert.deepEqual(on(K.plan([e], days, { sunOf, fpp: [{ id: 0, startTime: at(25, 17), endTime: at(25, 26) }] }), 5), [['A', 1020, 1560, false]]);
});
test('an entry being edited is drawn from its edits, even before it is saved', () => {
  const days = K.page(day(2026, 12, 26), 'week'), old = entry('A'), fpp = [{ id: 0, startTime: day(2026, 12, 21).setHours(17) / 1000, endTime: day(2026, 12, 21).setHours(22) / 1000 }];
  assert.deepEqual(K.plan([old], days, { sunOf, fpp, draft: { i: 0, e: { ...old, day: 3, enabled: 0 } } }).map(o => [o.id, o.d]), [[0, 3]]);
  assert.deepEqual(K.plan([old], days, { sunOf, fpp, draft: { i: -1, e: entry('B', { day: 2 }) } }).map(o => [o.id, o.d]), [[0, 1], [-1, 2]]);
});
