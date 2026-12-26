// Opens the plugin in a real browser against the stand-in for FPP. Nothing here can reach a real player:
// the site runs on this computer, and the browser is not allowed to load anything from anywhere else.
process.env.TZ = 'America/New_York'; // sunset and week edges must not depend on where the tests run
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), assert = require('node:assert'), puppeteer = require('puppeteer-core');
const fakeFpp = require('../fake-fpp.js'), { full } = require('../sample-state.js');
const NOW = '2026-12-25T18:00:00', copy = v => JSON.parse(JSON.stringify(v)), wait = ms => new Promise(r => setTimeout(r, ms));
const CHROME = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'].find(p => fs.existsSync(p));

// Tries again until it passes, so no test depends on how fast the computer is.
async function until(check, ms = 8000) {
  for (const end = Date.now() + ms; ; await wait(50)) { try { return await check(); } catch (x) { if (Date.now() > end) throw x; } }
}
// The seven groups, two shows and the schedule of the sample house, as FPP would hold them.
async function sampleHouse() {
  const s = await full();
  return { files: { 'model-overlays.json': JSON.stringify({ models: s.models }) }, effects: require('../fpp-effects.json'), playlists: s.playlists, schedule: s.schedule, show: { name: '', status: 'idle', seq: '', repeat: 0 } };
}
const listen = server => new Promise(r => server.listen(0, '127.0.0.1', () => r('http://127.0.0.1:' + server.address().port)));

async function browse(address, server, { width = 1360, height = 900, phone = false } = {}) {
  assert.ok(CHROME, 'Chrome was not found. Set CHROME_PATH to its program file.');
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'] });
  const page = await browser.newPage(), errors = [], origin = new URL(address).origin;
  page.on('pageerror', e => errors.push(e.stack || String(e)));
  page.on('request', q => { if (!/^(data|blob):/.test(q.url()) && new URL(q.url()).origin !== origin) errors.push('Tried to reach ' + q.url()); });
  await page.evaluateOnNewDocument(now => { // the clock starts at a fixed evening in the sample season, and runs
    const Real = Date, ahead = new Real(now) - Real.now();
    window.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + ahead); } static now() { return Real.now() + ahead; } };
  }, NOW);
  await page.setViewport(phone ? { width: 360, height: 760, isMobile: true, hasTouch: true } : { width, height });
  await page.goto(address);
  const site = {
    page, errors,
    text: q => page.$eval(q, e => e.innerText.trim()), all: q => page.$$eval(q, l => l.map(e => e.innerText.trim().replace(/\s*\n+\s*/g, ' | '))), count: q => page.$$eval(q, l => l.length),
    click: q => until(async () => assert.ok(await page.evaluate(q => { const e = document.querySelector(q), ok = !!e && e.getClientRects().length > 0; if (ok) e.click(); return ok; }, q), q + ' is not on the page')),
    // Presses the button with this name or label, once it can be pressed.
    press: (name, inside = 'body') => until(async () => assert.ok(await page.evaluate((name, inside) => { const b = [...document.querySelectorAll(inside + ' button')].find(b => (b.getAttribute('aria-label') === name || b.innerText.trim() === name || b.title === name) && b.offsetParent && !b.disabled); if (b) b.click(); return !!b; }, name, inside), 'no button called ' + name)),
    set: (q, value) => page.$eval(q, (e, value) => { e.value = value; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, value),
    says: (q, pattern) => until(async () => assert.match(await page.$eval(q, e => e.innerText), pattern)),
    async drag(from, to) { await page.mouse.move(...from); await page.mouse.down(); for (let i = 1; i <= 6; i++) await page.mouse.move(from[0] + (to[0] - from[0]) * i / 6, from[1] + (to[1] - from[1]) * i / 6); await page.mouse.up(); },
    // A point inside an element: x and y from 0 to 1.
point: (q, x = .5, y = .5) => until(async () => { const at = await page.evaluate((q, x, y) => { const e = document.querySelector(q), r = e && e.getBoundingClientRect(); return r && r.width && [r.left + r.width * x, r.top + r.height * y]; }, q, x, y); assert.ok(at, q + ' is not on the page'); return at; }),
    fits: async what => { const w = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); assert.ok(w[0] <= w[1], what + ' is wider than the screen: ' + w); },
    // Set SHOTS to a folder to keep pictures of the pages.
    shot: async name => { if (process.env.SHOTS) { fs.mkdirSync(process.env.SHOTS, { recursive: true }); await page.screenshot({ path: path.join(process.env.SHOTS, name + '.png') }); } },
    async close() { await browser.close(); server.closeAllConnections(); await new Promise(r => server.close(r)); assert.deepEqual(errors, [], 'errors on the page'); }
  };
  return site;
}
// The installed plugin, on the stand-in for FPP. state is what FPP holds, and can be read and changed by a test.
async function plugin(state, view, options) {
  const server = fakeFpp(state), address = await listen(server); state.doRestart();
  const site = await browse(address + '/plugin.php?plugin=fpp-window-lights&page=fpp-window-lights/index.php&nopage=1#' + view, server, options);
  return Object.assign(site, { api: address + '/api/' });
}
// The try-out copy: plain files, sample shows, no player.
async function tryout(options) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tryout-')), types = { js: 'text/javascript', css: 'text/css', html: 'text/html' };
  require('child_process').execFileSync(process.execPath, [path.join(__dirname, '../make-tryout.js'), dir]);
  const server = http.createServer((q, r) => { const f = path.join(dir, q.url === '/' ? 'index.html' : path.basename(q.url)); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': types[f.split('.').pop()] }); r.end(fs.readFileSync(f)); });
  const site = await browse(await listen(server), server, options), close = site.close;
  return Object.assign(site, { close: async () => { fs.rmSync(dir, { recursive: true, force: true }); await close(); } });
}
module.exports = { plugin, tryout, sampleHouse, until, copy };
