// node --test tests/core.test.js
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const C = require('../app/core.js'); require('../app/engine.js');
const wiring = C.parseWiring(C.DEFAULT_WIRING), led = C.ledFinder(wiring);

test('wiring matches the four corners given: 1 top left, 57 top right, 58 bottom right, 114 bottom left', () => {
  assert.deepEqual([led('t', 0, 0), led('t', 2, 18), led('b', 2, 18), led('b', 0, 0)], [1, 57, 58, 114]);
  assert.deepEqual([led('b', 2, 0), led('b', 1, 18), led('b', 0, 18)], [76, 77, 96]);
});
test('every group holds the right LEDs, each once', () => {
  const m = Object.fromEntries(C.modelsFor(wiring, 1).map(x => [x.Name, x.data.split(';').map(r => r.split(',').map(Number))]));
  assert.equal(Object.keys(m).length, 13);
  assert.deepEqual(m['Windows Loop'][0], Array.from({ length: 114 }, (_, i) => i + 1));
  assert.deepEqual([m['Windows All'].length, m['Windows All'][0].length], [2, 57]);
  for (const [n, rows] of Object.entries(m)) assert.equal(new Set(rows.flat()).size, rows.flat().length, n);
  assert.deepEqual(m['Windows Left'], [Array.from({ length: 19 }, (_, i) => i + 1), Array.from({ length: 19 }, (_, i) => 114 - i)]);
});
test('any wiring survives a round trip, and bad wiring is refused', () => {
  const taps = [['b', 1, 'right'], ['t', 0, 'left'], ['t', 2, 'right'], ['b', 0, 'left'], ['t', 1, 'left'], ['b', 2, 'right']].map(([row, win, end]) => ({ row, win, end }));
  const w = C.wiringFromTaps(taps), l = C.ledFinder(w);
  taps.forEach((t, n) => assert.equal(l(t.row, t.win, t.end === 'left' ? 0 : 18), n * 19 + 1));
  assert.equal(C.parseWiring('t0,t0,t1,b0,b1,b2'), null); assert.equal(C.parseWiring(''), null);
});
test('layout file and live view agree, at any first channel', () => {
  for (const start of [1, 40, 1000]) { const leds = C.readLayout(C.layoutMap(wiring, start), start); assert.deepEqual(leds, Array.from({ length: 114 }, (_, i) => i + 1)); assert.ok(C.layoutCovers(leds)); }
  assert.ok(!C.layoutCovers(C.readLayout(C.layoutMap(wiring, 1), 500)));
  const f = C.readLive('z00:0;2|0V+:113', C.readLayout(C.layoutMap(wiring, 1), 1));
  assert.deepEqual([...f.slice(0, 9)], [247, 0, 0, 0, 0, 0, 247, 0, 0]); assert.equal(f[339], 0);
});
test('merging keeps everything else in FPP and is safe to repeat', () => {
  const mine = { models: [{ Name: 'Tree', x: 1 }], extra: 5 }, once = C.mergeModels(mine, wiring, 1), twice = C.mergeModels(once, wiring, 1);
  assert.deepEqual(once.models[0], { Name: 'Tree', x: 1 }); assert.equal(once.extra, 5); assert.deepEqual(once, twice);
  const o = C.mergeOutputs({ channelOutputs: [{ type: 'Other', enabled: 1 }] }); assert.equal(o.change, 'added'); assert.equal(o.file.channelOutputs.length, 2); assert.equal(C.mergeOutputs(o.file).change, 'none');
  assert.equal(C.mergeOutputs({ channelOutputs: [{ type: C.OUTPUT, enabled: 0 }] }).change, 'enabled');
});
test('groups already in FPP are reused, whatever they are called, and never changed', () => {
  const row = (Name, first, leds, more) => ({ Name, Type: 'Channel', StartChannel: first, ChannelCount: leds * 3, ChannelCountPerNode: 3, StringCount: 1, StrandsPerString: 1, Orientation: 'horizontal', StartCorner: 'TL', ...more });
  const seven = [row('All-Windows', 1, 114), row('W1-Top', 1, 19), row('W2-Top', 58, 19), row('W3-Top', 115, 19), row('W3-Bottom', 172, 19), row('W2-Bottom', 229, 19), row('W1-Bottom', 286, 19)];
  const file = C.mergeModels({ models: seven }, wiring, 1), g = C.matchGroups(file.models, wiring, 1);
  assert.deepEqual(file.models.slice(0, 7), seven);
  assert.deepEqual(file.models.slice(7).map(m => m.Name).sort(), ['Windows All', 'Windows All Bottom', 'Windows All Top', 'Windows Left', 'Windows Middle', 'Windows Right']);
  assert.deepEqual(C.mergeModels(file, wiring, 1), file);
  assert.deepEqual(['loop', '0:t', '1:t', '2:t', '2:b', '1:b', '0:b'].map(id => g[id].name), seven.map(m => m.Name));
  assert.ok(Object.values(g).every(x => x.name)); assert.equal(g['0:b'].cells[0][0].i, 18); assert.equal(g['0:t'].cells[0][0].i, 0);
  // The preview's cells must be the group's own LEDs, in its own order.
  for (const x of Object.values(g)) assert.deepEqual(x.cells.map(r => r.map(c => led(c.row, c.win, c.i))), C.gridOf(file.models.find(m => m.Name === x.name), 1));
  // Near misses are left alone and not used.
  for (const odd of [row('Short', 1, 18), row('Tall', 1, 114, { StringCount: 6 }), row('Up', 1, 19, { Orientation: 'vertical' }), row('Other', 2, 19)]) assert.equal(C.matchGroups([odd], wiring, 1)['0:t'].name, null);
  assert.ok(!C.touches(row('Tree', 343, 1), 1)); assert.ok(C.touches(seven[6], 1));
});
test('the first channel is found from one string or six', () => {
  const s = (startChannel, pixelCount) => ({ startChannel, pixelCount });
  assert.equal(C.findStart([s(0, 114)]), 1); assert.equal(C.findStart([5, 0, 1, 2, 3, 4].map(n => s(n * 57, 19))), 1);
  assert.equal(C.findStart([s(0, 50), s(150, 114)]), 151); assert.equal(C.findStart([s(0, 19), s(60, 95)]), 0);
});
test('every effect runs in all group shapes, and settings match FPP 10.6', async () => {
  const got = await Engine.load(fs.readFileSync(path.join(__dirname, '../app/effects.wasm'))), spec = require('./fpp-effects.json');
  let n = 0;
  for (let id = 2; id < got.info.length; id++) {
    const fx = id === 77 ? null : C.readEffect(id, got.info[id], got.palettes); if (!fx) continue; n++;
    assert.ok(spec[fx.fpp], fx.fpp); assert.equal(C.commandArgs(fx, C.defaults(fx)).length, spec[fx.fpp].length, fx.fpp);
    for (const g of ['all:both', 'loop', '0:both', 'all:t', '2:b']) { const c = C.GROUPS[g].cells, r = Engine.run(c[0].length, c.length, C.engineArgs(fx, C.defaults(fx), got.palettes)); for (let t = 0; t < 25; t++) r.frame(1000 + t * 40); }
  }
  assert.equal(n, 212);
});
