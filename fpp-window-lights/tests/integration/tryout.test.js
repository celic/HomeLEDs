// The try-out copy with sample shows, which has no player behind it at all.
const test = require('node:test'), assert = require('node:assert'), { tryout, until } = require('./site.js');
test('on a phone, every screen opens and a schedule change is saved to the sample', async t => {
  const s = await tryout({ phone: true }); t.after(() => s.close());
  for (const v of ['windows', 'effects', 'shows', 'schedule']) { await s.click('[data-view=' + v + ']'); await until(async () => assert.equal(await s.page.$eval('#' + v, e => e.hidden), false)); await s.fits(v); }
  await s.click('#week .show button'); await s.press('Save to FPP'); await s.says('#sched-note', /^Saved. Christmas plays every day/);
  await s.press('Month'); await until(async () => assert.ok(await s.count('#month .mini i') > 20)); await s.fits('The month');
});
test('every effect opens with a moving preview', async t => {
  const s = await tryout(); t.after(() => s.close()); await s.click('[data-view=effects]'); await until(async () => assert.ok(await s.count('#cards button') > 200));
  const names = await s.page.evaluate(async () => { const out = []; for (const b of document.querySelectorAll('#cards button')) { b.click(); await new Promise(requestAnimationFrame); out.push(document.querySelector('#fx-name').textContent); } return out; });
  assert.equal(new Set(names).size, names.length); await s.click('#play'); await s.says('#fx-note', /isn’t connected to your player/);
});
