// What FPP needs to install the plugin: it reads these files from the top of the repository.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const top = path.join(__dirname, '../..'), read = f => fs.readFileSync(path.join(top, f), 'utf8'), info = JSON.parse(read('pluginInfo.json'));
test('pluginInfo.json names this repository and the branch that only holds tested builds', () => {
  assert.match(info.repoName, /^[A-Za-z0-9_.-]+$/); assert.equal(info.srcURL, 'https://github.com/celic/HomeLEDs.git');
  assert.deepEqual(info.versions.map(v => [v.minFPPVersion, v.branch, v.sha]), [['10.6', 'release', '']]);
});
test('every file the menu, the page and the uninstaller point to is there', () => {
  const page = /&page=([^&]+)&/.exec(read('menu.inc'))[1], script = /\/\.\.\/([^"]+\.php)"/.exec(read('scripts/fpp_uninstall.sh'))[1]; for (const f of [page, script]) assert.ok(fs.existsSync(path.join(top, f)), f);
  const files = [...read(page).matchAll(/\$file\('([^']+)'\)/g)].map(m => m[1]); assert.ok(files.length > 8); for (const f of files) assert.ok(fs.existsSync(path.join(top, 'fpp-window-lights/app', f)), f);
});
test('scripts keep the line endings Linux needs', () => { for (const f of ['scripts/fpp_uninstall.sh', 'menu.inc', 'pluginInfo.json']) assert.ok(!read(f).includes('\r'), f); });
