const {test} = require('node:test');
const assert = require('node:assert/strict');
const {db} = require('../lib/utils/db');
const service = require('../lib/services/feedService');
const {FEED_PRESETS} = require('../lib/utils/feedConfig');
const {handleGuestContent} = require('../lib/guestContent');
const {fetchLocalWeather} = require('../lib/services/weatherService');
const url = FEED_PRESETS[0].url;

function database(t) {
  const rows = new Map();
  const ref = (path) => ({path, doc: (id) => ref(`${path}/${id}`), collection: (id) => ref(`${path}/${id}`),
    get: async () => ({exists: rows.has(path), data: () => rows.get(path)}), set: async (data) => rows.set(path, data)});
  t.mock.method(db, 'collection', ref);
  t.mock.method(db, 'runTransaction', async (fn) => fn({get: async (r) => ({data: () => rows.get(r.path)}),
    set: (r, data, options) => rows.set(r.path, options?.merge ? {...rows.get(r.path), ...data} : data)}));
  return rows;
}
function weather(t) {
  const cities = [];
  process.env.OPENWEATHER_API_KEY = 'test'; t.after(() => delete process.env.OPENWEATHER_API_KEY);
  t.mock.method(globalThis, 'fetch', async (address) => {
    const target = new URL(address);
    if (target.pathname.endsWith('/forecast')) return {ok: true, json: async () => ({list: []})};
    cities.push(target.searchParams.get('q'));
    return {ok: true, json: async () => ({name: 'Berlin', main: {temp: 41}, weather: [{main: 'Clouds', icon: '04d'}]})};
  });
  return cities;
}
async function call(req) {
  const res = {code: 0, body: null, set() {}, send() {}, status(code) {this.code = code; return this;}, json(body) {this.body = body;}};
  await handleGuestContent({method: 'GET', query: {}, headers: {}, ip: '203.0.113.7', ...req}, res);
  return res;
}
const news = (urls) => call({method: 'POST', body: {urls}});

test('weather needs no account, is shared through the cache and stores neither city nor address in the clear', async (t) => {
  const rows = database(t); const cities = weather(t);
  const first = await call({query: {city: ' Berlin '}});
  assert.equal(first.code, 200); assert.equal(first.body.temp, '41°');
  assert.deepEqual((await call({query: {city: 'berlin'}, ip: '203.0.113.8'})).body, first.body);
  assert.deepEqual(cities, ['Berlin'], 'The second TV reuses the first answer');
  assert.ok([...rows.keys()].every((key) => !/berlin|203\.0/i.test(key)));
  assert.ok([...rows.keys()].every((key) => !key.startsWith('users/')));
});
test('only built-in news sources are read, once for everyone', async (t) => {
  database(t); let downloads = 0;
  t.mock.method(service, 'downloadFeed', async () => {downloads++; return {url, xml: '<rss><channel><title>World</title><item><title>Hello</title></item></channel></rss>'};});
  const result = await news([url, url]);
  assert.equal(result.code, 200); assert.equal(result.body.feeds.length, 1); assert.equal(result.body.feeds[0].articles[0].title, 'Hello');
  await news([url]); assert.equal(downloads, 1);
  for (const urls of [undefined, [], 'x', [null], ['https://example.com/rss'], [`${url}?x=1`], Array(13).fill(url)]) assert.equal((await news(urls)).code, 400);
  assert.equal(downloads, 1);
});
test('one address and all paid lookups together are limited, without limiting connected homes', async (t) => {
  const rows = database(t); const cities = weather(t);
  await call({query: {city: 'Berlin'}});
  const counters = () => [...rows.entries()].filter(([key]) => key.startsWith('code_request_limits/'));
  assert.equal(counters().length, 2);
  counters()[1][1].count = 2000;
  const refused = await call({query: {city: 'Paris'}});
  assert.equal(refused.code, 200); assert.equal(refused.body.condition, 'Unavailable'); assert.deepEqual(cities, ['Berlin']);
  assert.equal((await call({query: {city: 'Berlin'}})).body.temp, '41°', 'Cached weather still works');
  assert.equal((await fetchLocalWeather('Paris')).temp, '41°');
  counters()[0][1].count = 240;
  assert.equal((await call({query: {city: 'Berlin'}})).code, 429);
  assert.equal((await call({query: {city: 'Berlin'}, ip: '203.0.113.9'})).code, 200);
});
test('missing cities and other methods are refused', async (t) => {
  database(t);
  for (const query of [{}, {city: ' '}, {city: ['a']}, {city: 'x'.repeat(101)}]) assert.equal((await call({query})).code, 400);
  assert.equal((await call({method: 'DELETE'})).code, 405);
});
