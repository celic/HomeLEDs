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
