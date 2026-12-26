// Seven groups made by hand in FPP, a Christmas show made of the scenes, and a schedule for it.
const fs = require('fs'), path = require('path'), C = require('../app/core.js'), L = require('../app/shows.js');
require('../app/engine.js');
const row = (Name, StartChannel, n) => ({ Name, Type: 'Channel', StartChannel, ChannelCount: n * 3, ChannelCountPerNode: 3, StringCount: 1, StrandsPerString: 1, Orientation: 'horizontal', StartCorner: 'TL' });
const seven = () => [row('All-Windows', 1, 114), row('W1-Top', 1, 19), row('W2-Top', 58, 19), row('W3-Top', 115, 19), row('W3-Bottom', 172, 19), row('W2-Bottom', 229, 19), row('W1-Bottom', 286, 19)];
async function sampleState() {
  const got = await Engine.load(fs.readFileSync(path.join(__dirname, '../app/effects.wasm'))), effects = got.info.map((t, id) => id > 1 ? C.readEffect(id, t, got.palettes) : null).filter(Boolean);
  const wiring = C.parseWiring(C.DEFAULT_WIRING), models = C.mergeModels({ models: seven() }, wiring, 1).models, groups = C.matchGroups(models, wiring, 1), names = models.map(m => m.Name);
  const looks = list => L.SCENES.filter((_, i) => list.includes(i)).flatMap(s => L.lookEntries(L.sceneLook(s, effects, got.palettes), groups, names, 60)), show = (name, mainPlaylist, leadOut) => ({ name, desc: '', version: 4, repeat: 0, loopCount: 0, leadIn: [], mainPlaylist, leadOut });
  return { models, playlists: { Christmas: show('Christmas', looks([0, 1, 2, 3, 4, 5]), [L.offStep(names)]), 'Quiet evening': show('Quiet evening', looks([2, 3]), []) },
    schedule: [{ ...L.newEntry('Christmas'), endTime: '22:00:00' }, { ...L.newEntry('Quiet evening'), day: 13, startTime: '22:00:00', endTime: '24:00:00' }], effects, palettes: got.palettes };
}
module.exports = { sampleState: async () => { const { effects, palettes, ...s } = await sampleState(); return s; }, full: sampleState, seven };
