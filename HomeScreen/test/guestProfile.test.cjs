const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

/** Real modules together; only the TV's storage is replaced. */
function setup() {
  const disk = new Map(); const cache = new Map();
  const storage = {getItem: async (key) => disk.get(key) ?? null, setItem: async (key, value) => {disk.set(key, value);},
    removeItem: async (key) => {disk.delete(key);}, multiRemove: async (keys) => keys.forEach((key) => disk.delete(key)),
    multiGet: async (keys) => keys.map((key) => [key, disk.get(key) ?? null]), multiSet: async (pairs) => pairs.forEach(([key, value]) => disk.set(key, value))};
  function load(file) {
    if (cache.has(file)) return cache.get(file).exports;
    const module = {exports: {}}; cache.set(file, module);
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020}}).outputText;
    new Function('module', 'exports', 'require', code)(module, module.exports, (id) => {
      if (id === '@react-native-async-storage/async-storage') return {__esModule: true, default: storage};
      if (id.endsWith('/startupTiming')) return {markStartup: () => false};
      if (id === 'react-native') return {Platform: {OS: 'android', select: (value) => value.default}};
      return id.startsWith('.') ? load(path.resolve(path.dirname(file), id) + '.ts') : require(id);
    });
    return module.exports;
  }
  const src = (file) => load(path.resolve(__dirname, '../src', file));
  return {disk, guest: src('services/guestProfile.ts'), look: src('theme/appearance.ts'), cache: src('services/dashboardCache.ts'),
    layouts: load(path.resolve(__dirname, '../../server/functions/src/utils/layouts.ts'))};
}
const design = (disk, id) => JSON.parse(disk.get(`@tv_appearance_v1:${id}`));

test('weather starts near home from the TV clock setting, with no location request', () => {
  const {guest} = setup();
  for (const [zone, city] of [['America/New_York', 'New York'], ['Europe/Berlin', 'Berlin'], ['America/Argentina/Buenos_Aires', 'Buenos Aires'], ['UTC', 'New York'], ['Etc/GMT+5', 'New York'], [undefined, 'New York']]) {
    assert.equal(guest.cityFromTimeZone(zone), city);
  }
  assert.deepEqual(guest.guestLocations('Europe/Rome'), [{id: 'loc-nearby', name: 'Rome', query: 'Rome', isDefault: true}]);
});
test('the starting dashboard is a valid saved design and its data survives a restart', async () => {
  const {guest, look, cache} = setup();
  assert.deepEqual(look.normalizeAppearance(JSON.parse(JSON.stringify(look.GUEST_APPEARANCE))), look.GUEST_APPEARANCE);
  const data = guest.guestSummary({temp: '41°', condition: 'Clouds'}, guest.guestLocations('Europe/Berlin'));
  await cache.saveDashboardCache('guest', data);
  assert.deepEqual(await cache.loadDashboardCache('guest'), data);
});
test('connecting moves the TV settings to the account and leaves none behind', async () => {
  const {disk, guest, look, layouts} = setup();
  disk.set('@tv_appearance_v1:guest', JSON.stringify({...look.GUEST_APPEARANCE, palette: 'forest'}));
  disk.set('@tv_weather_locations_v1:guest', 'cities'); disk.set('@tv_weather_active_loc_v1:guest', 'berlin'); disk.set('@tv_favorite_apps_v1:guest', 'apps');
  assert.equal(guest.adoptedGuestData('owner'), false);
  await guest.adoptGuestData('owner');
  assert.equal(design(disk, 'owner').palette, 'forest'); assert.equal(layouts.currentLayout(design(disk, 'owner')), 'paper');
  assert.equal(disk.get('@tv_weather_locations_v1:owner'), 'cities'); assert.equal(disk.get('@tv_favorite_apps_v1:owner'), 'apps');
  assert.ok([...disk.keys()].every((key) => !key.endsWith(':guest')));
  assert.equal(guest.adoptedGuestData('owner'), true); assert.equal(guest.adoptedGuestData('other'), false);
});
test('settings the account already has on this TV win, and a TV with nothing saved changes nothing', async () => {
  const {disk, guest, look} = setup();
  await guest.adoptGuestData('owner');
  assert.equal(disk.size, 0); assert.equal(guest.adoptedGuestData('owner'), false);
  disk.set('@tv_appearance_v1:owner', 'kept'); disk.set('@tv_appearance_v1:guest', JSON.stringify(look.GUEST_APPEARANCE));
  await guest.adoptGuestData('owner');
  assert.equal(disk.get('@tv_appearance_v1:owner'), 'kept'); assert.equal(guest.adoptedGuestData('owner'), false);
});
