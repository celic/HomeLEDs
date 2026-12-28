// The Schedule screen, used the way a person would, with every save checked in the stand-in for FPP.
const test = require('node:test'), assert = require('node:assert'), { plugin, sampleHouse, until, copy } = require('./site.js');
const blocks = s => s.page.$$eval('#week .show', l => l.map(e => e.parentNode.dataset.d + ' ' + e.innerText.trim().replace(/\s*\n+\s*/g, ' ') + (e.classList.contains('skipped') ? ' (skipped)' : '')));
const cell = (s, label) => s.page.evaluate(label => { const c = document.querySelector('#month .cell[aria-label*="' + label + ':"]'); return c && c.getAttribute('aria-label'); }, label);
async function open(t, options, change) {
  const state = await sampleHouse(); if (change) change(state);
  const site = await plugin(state, 'schedule', options); t.after(() => site.close());
  await until(async () => assert.ok(await site.count('#week .show'))); return Object.assign(site, { state });
}
// How many pixels one minute is, read from the hour lines on the page.
const minute = s => s.page.$$eval('#week .gut span:not(.sun)', l => { const h = e => { const m = /(\d+) (AM|PM)/.exec(e.textContent); return (m[1] % 12 + (m[2] === 'PM' ? 12 : 24)) * 60; }, a = l[0], b = l[l.length - 1]; return (parseFloat(b.style.top) - parseFloat(a.style.top)) / (h(b) - h(a)); });

test('the week shows every scheduled show, and opening it changes nothing in FPP', async t => {
  const s = await open(t); assert.equal(await s.text('#cal-name'), 'December 20 to December 26');
  assert.deepEqual((await blocks(s)).filter(b => /^[05]/.test(b)), ['0 Christmas 4:45 to 10:00', '5 Christmas 4:45 to 10:00', '5 Quiet evening 10:00 to 12:00']);
  assert.equal((await blocks(s)).length, 9); assert.deepEqual(s.state.log, []); assert.ok(await s.page.$$eval('#week .show', l => l.every(b => b.querySelectorAll('canvas').length === 1)), 'one picture per show'); await s.shot('week');
});

test('the month shows each day’s shows with their times, and switches back to the week', async t => {
  const s = await open(t); await s.press('Month');
  assert.equal(await s.text('#cal-name'), 'December 2026'); assert.equal(await s.count('#month .cell'), 35);
  assert.equal(await s.page.$eval('#week', e => e.offsetParent), null, 'one calendar at a time');
  await until(async () => assert.equal(await cell(s, 'December 25'), 'Friday, December 25: Christmas 4:45 PM to 10:00 PM; Quiet evening 10:00 PM to 12:00 AM'));
  assert.equal(await cell(s, 'November 30'), 'Monday, November 30: nothing scheduled', 'before the season');
  assert.equal(await s.text('#month .cell.today b'), '25'); assert.ok(await s.count('#month .chip canvas') > 30, 'each show has its picture');
  assert.deepEqual(s.state.log, []); await s.shot('month');
  await s.press('Week'); assert.equal(await s.text('#cal-name'), 'December 20 to December 26'); await until(async () => assert.equal((await blocks(s)).length, 9));
});

test('clicking a day in the month opens the week it is in', async t => {
  const s = await open(t); await s.press('Month'); await s.click('#month .cell[aria-label*="December 9:"]');
  assert.equal(await s.text('#cal-name'), 'December 6 to December 12'); assert.equal(await s.page.$eval('#cal-view [data-v=week]', e => e.getAttribute('aria-pressed')), 'true');
  await until(async () => assert.equal((await blocks(s)).length, 9)); await s.press('This week'); assert.equal(await s.text('#cal-name'), 'December 20 to December 26');
});

test('the arrows page through months, and the season ends where it should', async t => {
  const s = await open(t); await s.press('Month'); await s.press('Later month'); assert.equal(await s.text('#cal-name'), 'January 2027');
  await until(async () => assert.match(await cell(s, 'January 6'), /Christmas/)); assert.equal(await cell(s, 'January 7'), 'Thursday, January 7: nothing scheduled');
  await s.press('Later month'); assert.equal(await s.text('#cal-name'), 'February 2027'); await until(async () => assert.equal(await s.count('#month .chip'), 0));
  await s.press('This month'); assert.equal(await s.text('#cal-name'), 'December 2026');
});

test('dropping a show on a day in the month schedules it for that weekday', async t => {
  const s = await open(t, {}, st => { st.schedule.pop(); }); await s.press('Month'); const to = await s.point('#month .cell[aria-label*="December 8:"]');
  await s.drag(await s.point('#tray button[aria-label="Schedule Quiet evening"]'), to); await s.says('#ed-form p', /Quiet evening plays on Tuesday, sunset to 11:00 PM/);
  assert.equal(await s.text('#cal-name'), 'December 2026', 'still the month'); assert.equal(s.state.schedule.length, 1, 'nothing is saved yet'); await s.shot('month-edit');
  await s.press('Save to FPP'); await s.says('#sched-note', /^Saved/); assert.equal(s.state.schedule.length, 2); assert.equal(s.state.schedule[1].day, 2); assert.equal(s.state.reloads, 1);
});

test('dragging a show moves it or changes its times, and only Save sends it to FPP', async t => {
  const s = await open(t), px = await minute(s), before = copy(s.state.schedule), edge = await s.point('.col[data-d="1"] .show .grip.b');
  await s.drag(edge, [edge[0], edge[1] - 60 * px]); await s.says('#ed-form p', /Christmas plays every day, sunset to 9:00 PM/);
  const body = await s.point('.col[data-d="1"] .show', .5, .85); await s.drag(body, [body[0], body[1] + 30 * px]); await s.says('#ed-form p', /30 min after sunset to 9:30 PM/);
  assert.deepEqual(s.state.schedule, before); await s.press('Monday', '.days'); await s.press('Save to FPP'); await s.says('#sched-note', /^Saved/);
  const e = s.state.schedule[0]; assert.deepEqual([e.startTime, e.startTimeOffset, e.endTime, e.startDate], ['SunSet', 30, '21:30:00', '0000-12-01']); assert.deepEqual(s.state.schedule[1], before[1]);
  await until(async () => assert.deepEqual((await blocks(s)).filter(b => /^1/.test(b)), [], 'Monday is empty now'));
});

test('dropping a show on the week: an overlap is marked, and can be made to win', async t => {
  const s = await open(t, {}, st => { st.schedule.pop(); }); await s.drag(await s.point('#tray button[aria-label="Schedule Quiet evening"]'), await s.point('.col[data-d="2"]', .5, .45));
  await until(async () => assert.ok((await blocks(s)).some(b => /^2 Quiet.*skipped/.test(b)))); await s.page.$eval('#ed-form details', e => { e.open = true; });
  await s.page.$$eval('#ed-form details select', l => { const x = l.find(e => [...e.options].some(o => o.value === 'yes')); x.value = 'yes'; x.dispatchEvent(new Event('change')); });
  await s.press('Save to FPP'); await s.says('#sched-note', /^Saved/); assert.equal(s.state.schedule[0].playlist, 'Quiet evening'); assert.equal(s.state.schedule[0].day, 2);
  await until(async () => assert.ok(!(await blocks(s)).some(b => /skipped/.test(b))));
});

test('drawing on an empty day makes a new entry, and Cancel leaves nothing behind', async t => {
  const s = await open(t, {}, st => { st.schedule[0].day = 0; }), top = await s.point('.col[data-d="1"]', .5, .5); await s.drag(top, [top[0], top[1] + 120]);
  await s.says('#ed-form p', /plays on Monday/); await s.press('Cancel'); assert.equal((await blocks(s)).filter(b => /^1/.test(b)).length, 0); assert.equal(s.state.schedule.length, 2);
});

test('the year view moves a show’s last day', async t => {
  const s = await open(t); await s.page.$eval('#season', e => e.scrollIntoView({ block: 'center' })); const grip = await s.point('#season .lane .bar:nth-child(1) u.b');
  await s.drag(grip, [grip[0] + 40, grip[1]]); await s.press('Save to FPP'); await s.says('#sched-note', /^Saved/); assert.match(s.state.schedule[0].endDate, /^0000-01-(0[7-9]|[12]\d|3[01])$/);
});

test('removing an entry asks first and keeps the show', async t => {
  const s = await open(t); await s.click('.col[data-d="0"] .show button'); await s.press('Remove', '#ed-form'); assert.equal(s.state.schedule.length, 2);
  await s.press('Really remove it?'); await until(() => assert.equal(s.state.schedule.length, 1)); assert.ok(s.state.playlists.Christmas);
});

test('a change made on the regular FPP site is never overwritten', async t => {
  const s = await open(t); await s.click('.col[data-d="0"] .show button'); s.state.schedule[1].enabled = 0; await s.press('Save to FPP');
  await s.says('#sched-note', /Not saved.*changed on the regular FPP site/); assert.equal(s.state.schedule[1].enabled, 0); await until(async () => assert.equal((await blocks(s)).length, 7));
});

test('on a phone both calendars fit, and a day in the month opens that day', async t => {
  const s = await open(t, { phone: true }); await s.fits('The week'); assert.equal(await s.count('#week .col'), 1); await s.shot('phone-week');
  await s.press('Month'); await s.fits('The month'); await until(async () => assert.ok(await s.count('#month .mini i') > 20)); await s.shot('phone-month');
  await s.click('#month .cell[aria-label*="December 9:"]'); await s.says('#week .day', /Wednesday 9/); await s.fits('The day');
});

// An overnight show, and the hours the week is drawn for.
const late = st => { Object.assign(st.schedule[0], { startTime: '18:00:00', endTime: '02:00:00' }); st.schedule[1].enabled = 0; };
test('the week is about the night: an overnight show is one block, with midnight inside the day', async t => {
  const s = await open(t, {}, late), all = await blocks(s); assert.equal(all.length, 7); assert.equal(all[0], '0 Christmas 6:00 PM to 2:00 AM');
  const box = await s.page.evaluate(() => { const c = document.querySelector('.col[data-d="1"]').getBoundingClientRect(), b = document.querySelector('.col[data-d="1"] .show').getBoundingClientRect(), m = document.querySelector('.col[data-d="1"] .midnight').getBoundingClientRect(); return { cut: b.top < c.top || b.bottom > c.bottom, share: (b.bottom - b.top) / (c.bottom - c.top), midnight: m.top > b.top && m.top < b.bottom }; });
  assert.ok(!box.cut && box.midnight && box.share > .6, JSON.stringify(box)); assert.ok(!(await s.all('#week .gut span')).some(h => /^(6|7|8|9|10|11) AM|^1 PM/.test(h)), 'no daytime hours'); await s.shot('week-night');
  await s.press('Month'); await until(async () => assert.equal(await cell(s, 'December 25'), 'Friday, December 25: Christmas 6:00 PM to 2:00 AM')); await s.shot('month-night');
});

test('an evening and its early morning as two entries meet at midnight, and the morning one is still changed on its own day', async t => {
  const s = await open(t, {}, st => { Object.assign(st.schedule[0], { startTime: '18:00:00', endTime: '24:00:00' }); st.schedule[1] = { ...copy(st.schedule[0]), day: 2, startTime: '00:00:00', endTime: '02:00:00' }; });
  assert.deepEqual((await blocks(s)).filter(b => /^[12]/.test(b)), ['1 Christmas 6:00 to 12:00', '1 Christmas 12:00 AM to 2:00 AM', '2 Christmas 6:00 to 12:00']);
  const px = await minute(s), b = await s.point('.col[data-d="1"] .show[data-id="1"] .grip.b'); await s.drag(b, [b[0], b[1] - 60 * px]); await s.says('#ed-form p', /plays on Tuesday, midnight to 1:00 AM/);
  await s.press('Save to FPP'); await s.says('#sched-note', /^Saved/); assert.deepEqual([s.state.schedule[1].day, s.state.schedule[1].startTime, s.state.schedule[1].endTime], [2, '00:00:00', '01:00:00']);
});

test('drawing past midnight makes one overnight entry, and drawing after midnight uses the next day', async t => {
  const s = await open(t, {}, st => { st.schedule[0].day = 0; }), px = await minute(s), at = async (d, m) => { const [x, y] = await s.point('.col[data-d="' + d + '"] .midnight'); return [x, y + m * px]; };
  await s.drag(await at(1, -180), await at(1, 60)); await s.says('#ed-form p', /plays on Monday, 9:00 PM to 1:00 AM/); await s.press('Cancel');
  await s.drag(await at(1, 15), await at(1, 75)); await s.says('#ed-form p', /plays on Tuesday, 12:15 AM to 1:15 AM/);
  await until(async () => assert.ok((await blocks(s)).some(b => /^1 .*12:15 AM/.test(b)), 'it is drawn where it was made')); await s.press('Cancel');
});

test('a day in the month shows one show with its times, and says when there is another', async t => {
  const s = await open(t); await s.press('Month'); await until(async () => assert.equal(await s.count('#month .cell:not(.other) .chip'), 31));
  const text = d => s.page.$eval('#month .cell[aria-label*="December ' + d + ':"]', e => e.innerText.trim().replace(/\s*\n+\s*/g, ' ')); assert.equal(await text(24), '24 Christmas 4:45 to 10:00'); assert.match(await text(25), /^25 Christmas 4:45 to 10:00 \+ Quiet evening$/);
});

// One entry per show.
const lanes = s => s.all('#season .lane-name');
test('a show that is scheduled already is opened, never added twice', async t => {
  const s = await open(t); await s.click('#tray button[aria-label="Schedule Christmas"]'); await s.says('#ed-form p', /Christmas plays every day, 15 min after sunset|Christmas plays every day, sunset to 10:00 PM/); await s.says('#sched-note', /already in the schedule/);
  await s.press('Save to FPP'); await s.says('#sched-note', /^Saved/); assert.equal(s.state.schedule.length, 2); assert.equal((await lanes(s)).length, 2);
});

test('a second time for the same show makes a separate copy, or opens the first', async t => {
  const s = await open(t), before = copy(s.state.playlists.Christmas), was = copy(s.state.schedule);
  const drop = async () => s.drag(await s.point('#tray button[aria-label="Schedule Christmas"]'), await s.point('.col[data-d="2"]', .5, .1)); await drop();
  await s.says('.twins', /already in the schedule/); await s.shot('schedule-copy'); await s.press('Open that one'); await until(async () => assert.equal(await s.count('.twins'), 0)); await s.press('Cancel');
  await drop(); assert.equal(await s.page.$eval('#copy-name', e => e.value), 'Christmas 2'); await s.set('#copy-name', 'Quiet evening'); await s.press('Copy the show and save'); await s.says('#ed-note', /already have a show/); assert.deepEqual(s.state.schedule, was);
  await s.set('#copy-name', 'Christmas morning'); await s.press('Copy the show and save'); await s.says('#sched-note', /^Saved/);
  assert.deepEqual(s.state.schedule.map(e => e.playlist), ['Christmas', 'Quiet evening', 'Christmas morning']); assert.deepEqual(s.state.schedule.slice(0, 2), was);
  const p = s.state.playlists['Christmas morning']; assert.equal(p.name, 'Christmas morning'); assert.deepEqual(p.mainPlaylist, before.mainPlaylist); assert.deepEqual(p.leadOut, before.leadOut); assert.deepEqual(s.state.playlists.Christmas, before);
  await until(async () => assert.equal((await lanes(s)).length, 3));
});

test('picking a scheduled show in another entry asks for a copy too', async t => {
  const s = await open(t); await s.click('.col[data-d="5"] .show[data-id="1"] button'); await s.set('#ed-form select', 'Christmas'); await s.says('.twins', /already in the schedule/);
  await s.press('Copy the show and save'); await s.says('#sched-note', /^Saved/); assert.deepEqual(s.state.schedule.map(e => e.playlist), ['Christmas', 'Christmas 2']);
});

const doubled = st => { const [a, b] = st.schedule; st.schedule = [{ ...copy(a), enabled: 0, startDate: '0000-12-20' }, { ...copy(b), enabled: 0 }, b, a]; };
test('doubles that are already in FPP share one row, and the turned-off ones can go in one step', async t => {
  const s = await open(t, {}, doubled), keep = copy(s.state.schedule.slice(2)); assert.equal(await s.count('#season .lane'), 2); const rows = await lanes(s); assert.match(rows[0], /^Christmas .*Sunset to 10:00 PM.*twice/); assert.ok(!rows.some(r => /Turned off/.test(r)));
  await s.says('#season-note', /2 turned-off extra entries for Christmas and Quiet evening/); await s.page.$eval('#season', e => e.scrollIntoView({ block: 'end' })); await s.shot('year-doubles'); assert.equal(s.state.schedule.length, 4, 'nothing goes by itself');
  await s.press('Remove these 2'); await s.press('Really remove them?'); await until(() => assert.deepEqual(s.state.schedule, keep)); await until(async () => assert.ok(!(await s.count('#season-note button')))); assert.ok(!(await lanes(s)).some(r => /twice/.test(r)));
});

test('one double can be removed, or given its own copy, from its entry', async t => {
  const s = await open(t, {}, doubled); await s.click('.col[data-d="1"] .show button'); await s.says('.twins', /more than once/); await s.press('Remove', '.twins'); await s.press('Really remove it?');
  await until(() => assert.deepEqual(s.state.schedule.map(e => [e.playlist, e.enabled]), [['Quiet evening', 0], ['Quiet evening', 1], ['Christmas', 1]])); await until(async () => assert.equal(await s.count('.twins'), 0));
  await s.press('Save to FPP'); await s.says('#sched-note', /^Saved/); assert.equal(s.state.schedule.length, 3);
  await s.click('.col[data-d="5"] .show[data-id="1"] button'); await s.click('#split'); await s.press('Copy the show and save'); await s.says('#sched-note', /^Saved/);
  assert.deepEqual(s.state.schedule.map(e => e.playlist), ['Quiet evening', 'Quiet evening 2', 'Christmas']); assert.ok(s.state.playlists['Quiet evening 2']);
});
