// The list of effects scrolls by itself, so the preview, the settings and the buttons stay in reach.
const test = require('node:test'), assert = require('node:assert'), { plugin, sampleHouse, until } = require('./site.js');
async function open(t, view, options) {
  const site = await plugin(await sampleHouse(), view, options); t.after(() => site.close());
  await until(async () => assert.ok(await site.count('#cards button') > 200)); return site;
}
const places = s => s.page.evaluate(() => {
  const box = q => { const r = document.querySelector(q).getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), on: r.width > 0 && r.top >= -1 && r.bottom <= innerHeight + 1 }; }, list = document.querySelector('#cards');
  return { page: Math.round(scrollY), list: Math.round(list.scrollTop), end: list.scrollTop + list.clientHeight >= list.scrollHeight - 2, tall: list.scrollHeight > list.clientHeight * 2, high: list.clientHeight, window: innerHeight, stage: box('#stage'), find: box('#find'), cards: box('#cards'), ok: box('#pick-ok') };
});
// Turns the mouse wheel over the list.
async function wheel(s, by) { await s.page.mouse.move(...await s.point('#cards', .5, .3)); await s.page.mouse.wheel({ deltaY: by }); }
// The chosen effect can be seen inside the list.
const chosenSeen = s => until(async () => assert.ok(await s.page.evaluate(() => { const l = document.querySelector('#cards').getBoundingClientRect(), c = document.querySelector('#cards [aria-pressed=true]').getBoundingClientRect(); return c.height > 0 && c.top >= l.top - 1 && c.bottom <= l.bottom + 1; }), 'the chosen effect is out of sight'));

for (const [name, size] of [['a computer', {}], ['a small laptop', { width: 1280, height: 640 }]]) test('on ' + name + ' only the list scrolls', async t => {
  const s = await open(t, 'effects', size), before = await places(s);
  assert.ok(before.tall && before.cards.on && before.high > 250, JSON.stringify(before));
  assert.ok(await s.page.$$eval('#cards button', l => l.every(b => b.scrollHeight <= b.clientHeight + 1 && b.clientHeight > 90)), 'every card shows its picture and name');
  await wheel(s, 1500); await until(async () => assert.ok((await places(s)).list > 1000));
  const after = await places(s); assert.equal(after.page, 0); assert.deepEqual([after.stage, after.find], [before.stage, before.find]); assert.ok(after.stage.on && after.find.on);
  await until(async () => { await wheel(s, 9000); const p = await places(s); assert.ok(p.end, 'at list position ' + p.list); assert.equal(p.page, 0, 'the page stays put at the end of the list'); });
  await until(async () => assert.ok(await s.page.evaluate(() => { const l = document.querySelector('#cards').getBoundingClientRect(), c = [...document.querySelectorAll('#cards button')].pop(); return c.getBoundingClientRect().bottom <= l.bottom + 1 && c.querySelector('canvas').getContext('2d').getImageData(0, 0, 380, 158).data.some(v => v); }), 'the last effect is drawn at the end of the list'));
  await s.shot('effects-' + (size.height || 900)); await s.fits('Effects');
});

test('searching starts the list at the top, and the chosen effect is in sight when you come back', async t => {
  const s = await open(t, 'effects'); await wheel(s, 3000); await until(async () => assert.ok((await places(s)).list > 1000));
  await s.set('#find', 'tw'); await until(async () => assert.equal((await places(s)).list, 0));
  await s.set('#find', ''); await s.press('Twinklefox', '#cards'); await s.click('[data-view=windows]'); await s.click('[data-view=effects]'); await chosenSeen(s);
});

test('choosing a look for a show: the button to add it stays in sight while the list scrolls', async t => {
  const s = await open(t, 'shows'); await s.press('Edit Christmas'); await s.press('Change Warm twinkle'); await until(async () => assert.ok((await places(s)).ok.on)); await chosenSeen(s);
  await wheel(s, 4000); await until(async () => assert.ok((await places(s)).list > 1000)); const p = await places(s);
  assert.equal(p.page, 0); assert.ok(p.ok.on && p.cards.on && p.stage.on, JSON.stringify(p)); await s.shot('effects-picking');
});

test('on a phone the list has its own area and the page can still be scrolled past it', async t => {
  const s = await open(t, 'effects', { phone: true }), p = await places(s);
  assert.ok(p.tall && p.high >= p.window * .4 && p.high <= p.window * .8, JSON.stringify(p)); await s.fits('Effects');
  assert.ok(await s.page.evaluate(() => document.documentElement.scrollHeight < innerHeight * 4), 'the page is short'); await s.shot('effects-phone-top');
  await s.page.evaluate(() => document.querySelector('#find').scrollIntoView());
  await until(async () => assert.ok(await s.page.$eval('#cards canvas', c => c.getContext('2d').getImageData(0, 0, 380, 158).data.some(v => v)), 'the list is drawn')); await s.shot('effects-phone-list');
  await s.press('Twinklefox', '#cards'); await until(async () => assert.ok((await places(s)).stage.on, 'the preview comes into view'));
});
