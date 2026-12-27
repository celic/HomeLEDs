// The Shows screen and the one-tap scenes.
const test = require('node:test'), assert = require('node:assert'), { plugin, sampleHouse, until, copy } = require('./site.js');
async function open(t, view, options) {
  const state = await sampleHouse(), site = await plugin(state, view, options); t.after(() => site.close());
  await until(async () => assert.ok(await site.count(view === 'shows' ? '#show-cards article' : '#scenes button'))); return Object.assign(site, { state });
}
const saved = s => s.says('#edit-note', /^Saved/), pauses = p => p.mainPlaylist.filter(e => e.type === 'pause');

test('every show is drawn, and opening the screen changes nothing', async t => {
  const s = await open(t, 'shows'); assert.equal(await s.count('#show-cards article'), 2); assert.deepEqual(s.state.log, []);
  await until(async () => { for (const n of await s.page.$$eval('#show-cards canvas', l => l.map(c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.reduce((n, v) => n + (v > 200 && v < 255), 0)))) assert.ok(n > 3, 'a preview is dark'); });
});
test('the step that turns the lights off is added once, and shows only inside the show', async t => {
  const s = await open(t, 'shows'); assert.doesNotMatch(await s.text('#show-cards'), /lights off|stay on/i); assert.equal(s.state.playlists['Quiet evening'].leadOut.length, 0);
  await s.press('Edit Quiet evening'); const looks = await until(async () => { const l = await s.all('.look'); assert.equal(l.length, 3); return l; }); assert.match(looks[2], /Lights off/); assert.doesNotMatch(looks[2], /Remove/);
  await s.click('#edit-save'); await saved(s); assert.equal(s.state.playlists['Quiet evening'].leadOut.length, 1);
  await s.press('All shows'); await s.press('Edit Quiet evening'); await until(async () => assert.equal(await s.count('.look'), 3)); assert.equal(await s.page.$eval('#edit-save', e => e.disabled), true, 'nothing left to add');
});
test('a new show can be made, and ends by turning the lights off', async t => {
  const s = await open(t, 'shows'); await s.click('#show-new'); await s.set('#new-name', 'New Year'); await s.press('Create'); await s.click('#edit-save'); await saved(s);
  const p = s.state.playlists['New Year']; assert.equal(pauses(p).length, 6); assert.equal(p.leadOut.length, 1); assert.equal(p.leadOut[0].command, 'Overlay Model Effect'); assert.ok(p.leadOut[0].args.includes('Stop Effects'));
});
test('a look can be changed with a preview, moved and removed, and nothing is saved early', async t => {
  const s = await open(t, 'shows'), before = copy(s.state.playlists.Christmas); await s.press('Edit Christmas'); await s.press('Change Warm twinkle'); await until(async () => assert.equal(await s.text('#fx-name'), 'Twinkle'));
  await s.set('#set-color1', '#3366ff'); await s.click('#pick-ok'); await s.press('Move up Twinkle'); await s.press('Remove Candy cane'); assert.deepEqual(s.state.playlists.Christmas, before);
  await s.click('#edit-save'); await saved(s); const p = s.state.playlists.Christmas; assert.equal(pauses(p).length, 5); assert.ok(p.mainPlaylist.some(e => e.args && e.args.includes('#3366FF'))); assert.equal(p.leadOut.length, 1);
});
test('a show changed on the regular FPP site is never overwritten', async t => {
  const s = await open(t, 'shows'); await s.press('Edit Christmas'); await until(async () => assert.ok(await s.count('.look input'))); s.state.playlists.Christmas.desc = 'changed there';
  await s.set('.look input', '45'); await s.click('#edit-save'); await s.says('#edit-note', /Not saved.*regular FPP site/); assert.equal(pauses(s.state.playlists.Christmas)[0].duration, 60);
});
test('a show the schedule uses cannot be deleted', async t => {
  const s = await open(t, 'shows'); await s.press('Edit Christmas'); await s.click('#edit-delete'); await s.click('#edit-delete'); await s.says('#edit-note', /schedule uses this show/); assert.ok(s.state.playlists.Christmas);
});
test('a show and the scenes play on the right light groups', async t => {
  const s = await open(t, 'windows'); await s.press('Classic', '#scenes');
  await until(() => assert.deepEqual(s.state.running, Object.fromEntries([1, 2, 3].flatMap(n => [['W' + n + '-Top', { fill: '#FF0000' }], ['W' + n + '-Bottom', { fill: '#00FF00' }]]))));
  await s.press('Candy cane', '#scenes'); await until(() => { assert.deepEqual(Object.keys(s.state.running), ['All-Windows']); assert.equal(s.state.running['All-Windows'].effect, 'WLED - Railway'); });
  await s.click('[data-view=shows]'); await s.press('Play Christmas'); await until(() => assert.deepEqual([s.state.show.name, s.state.show.status], ['Christmas', 'playing']));
});
test('every screen fits a phone', async t => {
  const s = await open(t, 'windows', { phone: true });
  for (const v of ['windows', 'effects', 'shows', 'schedule', 'setup']) { await s.click('[data-view=' + v + ']'); await until(async () => assert.equal(await s.page.$eval('#' + v, e => e.hidden), false)); await s.fits(v); }
});

// Dragging looks into a new order.
const titles = s => s.page.$$eval('#edit-sections .part:first-child .look b', l => l.map(b => b.innerText)), rowAt = n => '#edit-sections .part:first-child .look:nth-of-type(' + n + ')';
async function edit(t, options) { const s = await open(t, 'shows', options); await s.press('Edit Christmas'); const before = await until(async () => { const l = await titles(s); assert.ok(l.length > 3); return l; }); return Object.assign(s, { before }); }
const moved = (list, from, to) => { const l = [...list]; l.splice(to, 0, ...l.splice(from, 1)); return l; };

test('looks can be dragged into a new order, and it is saved in FPP', async t => {
  const s = await edit(t), was = copy(s.state.playlists.Christmas), [x, y] = await s.point(rowAt(1), .5, .5), to = await s.point(rowAt(3), .5, .8);
  await s.page.mouse.move(x, y); await s.page.mouse.down(); await s.page.mouse.move(x, y + 20); await s.page.mouse.move(to[0], to[1]); await s.shot('shows-drag'); assert.equal(await s.count('.look.held'), 1); await s.page.mouse.up();
  await until(async () => assert.deepEqual(await titles(s), moved(s.before, 0, 2))); assert.match(await s.text('#edit-note'), /not saved/i); assert.deepEqual(s.state.playlists.Christmas, was, 'nothing is saved early');
  await s.click('#edit-save'); await saved(s); const p = s.state.playlists.Christmas; assert.equal(p.mainPlaylist.length, was.mainPlaylist.length); assert.notDeepEqual(p.mainPlaylist, was.mainPlaylist);
  await s.press('All shows'); await s.press('Edit Christmas'); await until(async () => assert.deepEqual(await titles(s), moved(s.before, 0, 2)));
  await s.drag(await s.point(rowAt(3)), await s.point(rowAt(1), .5, .2)); await until(async () => assert.deepEqual(await titles(s), s.before));
});

test('a click, a small slip or Escape moves nothing, and the fields and buttons still work', async t => {
  const s = await edit(t), [x, y] = await s.point(rowAt(1)); await s.page.mouse.click(x, y); await s.drag([x, y], [x + 2, y + 2]);
  await s.page.mouse.move(x, y); await s.page.mouse.down(); await s.page.mouse.move(x, y + 250, { steps: 5 }); assert.equal(await s.count('.look.held'), 1); await s.page.keyboard.press('Escape'); assert.equal(await s.count('.look.held'), 0); await s.page.mouse.up();
  assert.deepEqual(await titles(s), s.before); assert.equal(await s.page.$eval('#edit-save', e => e.disabled), !/not saved|added/i.test(await s.text('#edit-note')));
  const input = await s.point(rowAt(1) + ' input'); await s.drag(input, [input[0], input[1] + 250]); assert.deepEqual(await titles(s), s.before, 'a drag that starts in the seconds field moves nothing');
  await s.press('Move down ' + s.before[0]); await until(async () => assert.deepEqual(await titles(s), moved(s.before, 0, 1)));
});

test('a long show scrolls while you drag to its edge', async t => {
  const s = await edit(t, { height: 520 }), [x, y] = await s.point(rowAt(1)), last = s.before.length - 1;
  await s.page.mouse.move(x, y); await s.page.mouse.down(); await s.page.mouse.move(x, y + 30); await s.page.mouse.move(x, 512);
  await until(async () => assert.ok(await s.page.evaluate(n => document.querySelectorAll('#edit-sections .part:first-child .look')[n].getBoundingClientRect().bottom < innerHeight - 20, last), 'still scrolling')); await s.page.mouse.up();
  await until(async () => assert.deepEqual(await titles(s), moved(s.before, 0, last)));
});

test('on a phone, looks are dragged by the handle, and swiping a look still scrolls the page', async t => {
  const s = await edit(t, { phone: true }), touch = await s.page.createCDPSession(), send = (type, at) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ x: at[0], y: at[1] }] : [] });
  const swipe = async (from, by) => { await send('touchStart', from); for (let i = 1; i <= 8; i++) await send('touchMove', [from[0], from[1] + by * i / 8]); await send('touchEnd'); };
  await s.fits('A show'); assert.ok(await s.page.$eval('.look input', e => e.offsetWidth) > 60, 'the seconds can be read'); await swipe(await s.point(rowAt(2) + ' b'), -200); await until(async () => assert.ok(await s.page.evaluate(() => scrollY) > 50)); assert.deepEqual(await titles(s), s.before);
  await s.page.evaluate(() => scrollTo(0, 0)); await s.shot('shows-phone'); const a = await s.point(rowAt(1) + ' .handle'), b = await s.point(rowAt(2) + ' .handle'); await swipe(a, b[1] - a[1] + 10); await until(async () => assert.deepEqual(await titles(s), moved(s.before, 0, 1)));
});

test('a step this page cannot change says why, and is saved exactly as it was', async t => {
  const s = await open(t, 'shows'), list = s.state.playlists.Christmas.mainPlaylist, odd = { type: 'command', enabled: 1, playOnce: 0, command: 'Volume Set', args: ['5'] }, layered = { ...copy(list.find(e => (e.args || [])[2] === 'WLED - Railway')) }; layered.args[1] = 'Transparent'; list.unshift(odd, layered);
  await s.press('Edit Christmas'); const rows = await until(async () => { const l = await s.all('.look'); assert.ok(l.length > 7); return l; });
  assert.match(rows[0], /Can’t be changed here: .*“Volume Set”/); assert.match(rows[1], /Can’t be changed here: .*“Transparent”/); assert.doesNotMatch(rows[2], /Can’t be changed/); assert.match(rows[rows.length - 1], /Lights off .* Always here/);
  assert.equal(await s.page.$$eval('.look', l => l.every(r => /Can’t be changed|Always/.test(r.innerText) !== [...r.querySelectorAll('button')].some(b => b.innerText === 'Change'))), true); await s.shot('shows-why');
  await s.set('.look:nth-of-type(3) input', '33'); await s.click('#edit-save'); await saved(s); const kept = s.state.playlists.Christmas.mainPlaylist; assert.deepEqual(kept[0], odd); assert.deepEqual(kept[1].args, layered.args);
});
