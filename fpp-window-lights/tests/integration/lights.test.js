// Setup, playing a look, giving the lights back, and uninstalling.
const test = require('node:test'), assert = require('node:assert'), path = require('path'), { execFile } = require('child_process'), { plugin, until, copy } = require('./site.js'), { seven } = require('../sample-state.js');
const strings = '{"channelOutputs":[{"outputs":[{"virtualStrings":[{"startChannel":0,"pixelCount":114}]}]}]}', tree = { Name: 'Tree', Type: 'Channel', StartChannel: 900, ChannelCount: 3, meta: {} };
const uninstall = site => new Promise((r, no) => execFile('bash', [path.join(__dirname, '../../../scripts/fpp_uninstall.sh')], { env: { ...process.env, WINDOW_LIGHTS_API: site.api, no_proxy: '*' } }, e => e ? no(e) : r()));
async function open(t, files, show) {
  const state = { files: { 'co-pixelStrings.json': strings, ...files }, effects: require('../fpp-effects.json'), ...(show && { show }) }, site = await plugin(state, 'effects'); t.after(() => site.close());
  await until(async () => assert.ok(await site.count('#cards button') > 200)); return Object.assign(site, { state });
}
// Setup writes several files, one after the other. It says so when all of them are saved.
const setUp = async s => { await s.click('#install'); await until(async () => { assert.equal(JSON.parse(s.state.files['model-overlays.json']).models.length, 14); assert.match(await s.text('#install-note'), /^Added/); }); };
const running = s => Object.keys(s.state.running).sort();

test('on a new player: previews touch nothing, Setup adds the groups, uninstalling takes them back', async t => {
  const files = { 'model-overlays.json': JSON.stringify({ models: [tree], other: {} }), 'co-other.json': '{"channelOutputs":[{"type":"LOR","enabled":1}]}' }, s = await open(t, files);
  await s.press('Twinklefox', '#cards'); await s.set('#set-color1', '#00ff88'); assert.deepEqual(s.state.log, [], 'a preview sends nothing');
  await s.click('#play'); await s.says('#fx-note', /Setup/); assert.deepEqual(running(s), []);
  await s.click('[data-view=setup]'); await s.click('#check-go');
  for (const [i, spot] of ['Left window, top row, left end', 'Middle window, top row, left end', 'Right window, top row, left end', 'Right window, bottom row, right end', 'Middle window, bottom row, right end', 'Left window, bottom row, right end'].entries()) {
    const first = i * 57 + 1; await until(() => assert.deepEqual(s.state.ranges, [['1-342', 0], [first + '-' + (first + 2), 255]], 'only the first light of row ' + (i + 1) + ' is on')); await s.press(spot, '#ends');
  }
  await until(() => assert.equal(s.state.ranges.length, 0, 'the check lets go of the lights')); await setUp(s);
  s.state.doRestart(); await s.click('[data-view=effects]'); await s.click('#how [data-v=each]'); await s.click('#row [data-v=t]');
  await until(async () => { await s.click('#play'); assert.deepEqual(running(s), ['Windows Left Top', 'Windows Middle Top', 'Windows Right Top']); });
  await s.click('[data-view=windows]'); await until(() => assert.equal(s.state.streams, 1, 'the live view is open')); await s.click('#off'); await until(() => assert.deepEqual(running(s), []));
  await s.click('[data-view=effects]'); await until(() => assert.equal(s.state.streams, 0, 'the live view closes when you leave'));
  await uninstall(s); await uninstall(s); for (const f in files) assert.deepEqual(JSON.parse(s.state.files[f]), JSON.parse(files[f]), f); assert.ok(!('virtualdisplaymap' in s.state.files));
});

test('with the seven groups made by hand: they are used, never changed, and a running show is paused and given back', async t => {
  const mine = { models: [...seven(), tree] }, show = { name: 'Christmas', status: 'playing', seq: '', repeat: 1 }, s = await open(t, { 'model-overlays.json': JSON.stringify(mine) }, show);
  show.next = () => { delete s.state.running['All-Windows']; s.state.running['W1-Top'] = { effect: 'WLED - Twinkle' }; }; s.state.running = { 'All-Windows': { effect: 'WLED - Railway' }, Tree: { fill: '#FFFFFF' } };
  await s.click('#how [data-v=loop]'); await s.click('#play'); await until(() => { assert.equal(show.status, 'paused'); assert.equal(s.state.running['All-Windows'].effect, 'WLED - Chase'); }); assert.ok(s.state.running.Tree, 'other lights are left alone');
  await s.click('#back2'); await until(() => { assert.equal(show.status, 'playing'); assert.deepEqual(running(s), ['Tree', 'W1-Top']); });
  await s.click('#play'); await until(() => assert.equal(show.status, 'paused')); await s.click('#off'); await until(() => { assert.equal(show.status, 'idle'); assert.deepEqual(running(s), ['Tree']); });
  await s.click('[data-view=setup]'); await setUp(s); assert.deepEqual(JSON.parse(s.state.files['model-overlays.json']).models.slice(0, 8), copy(mine.models));
  await uninstall(s); assert.deepEqual(JSON.parse(s.state.files['model-overlays.json']), copy(mine));
});

test('“All lights off” wins when it is pressed while a look is still starting', async t => {
  const s = await open(t, { 'model-overlays.json': JSON.stringify({ models: seven() }) });
  await s.page.evaluate(() => { const real = window.fetch; window.fetch = async (u, o) => { if (o && /Overlay Model Effect/.test(o.body) && !/Stop Effects/.test(o.body)) await new Promise(r => setTimeout(r, 600)); return real(u, o); }; }); // a player that is slow to start a look
  await s.click('#how [data-v=loop]'); await s.click('#play'); await s.click('#off'); await s.says('#fx-note', /are off/);
  await new Promise(r => setTimeout(r, 1500)); assert.deepEqual(running(s), []); assert.match(await s.text('#fx-note'), /are off/);
});
