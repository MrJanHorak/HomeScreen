const {test} = require('node:test');
const assert = require('node:assert/strict');
const {db} = require('../lib/utils/db');
const {convertMetWeather} = require('../lib/services/metNorway');
const {buildWeatherSummary, fetchLocalWeather, weatherCacheKey} = require('../lib/services/weatherService');
const now = Date.parse('2026-10-18T00:30:00Z'); // October 17, 8:30 PM in Georgia
const current = {name: 'Harlem', dt: now / 1000 - 300, timezone: -14400,
  coord: {lat: 33.414, lon: -82.312}, sys: {country: 'US'},
  main: {temp: 62.2, feels_like: 61, temp_min: 62.2, temp_max: 62.2, pressure: 1013},
  weather: [{main: 'Clear', icon: '01n'}]};
const sample = (date, temp) => ({dt: Date.parse(date) / 1000, main: {temp}, weather: [{main: 'Clear', icon: '01n'}]});

test('today uses future samples in the city timezone, never current temp_min/temp_max', () => {
  const result = buildWeatherSummary(current, {list: [
    sample('2026-10-18T09:00:00Z', 43), sample('2026-10-17T21:00:00Z', 90),
    sample('2026-10-18T03:00:00Z', 54), sample('2026-10-18T01:00:00Z', 59),
    sample('2026-10-18T18:00:00Z', 65), sample('2026-10-18T02:00:00Z', NaN),
  ]}, now);
  assert.equal(result.temp, '62°');
  assert.equal(result.high, 59);
  assert.equal(result.low, 54);
  assert.equal(result.highLowPeriod, 'rest_of_day');
  assert.deepEqual(result.hourly.map((hour) => hour.time), ['9 PM', '11 PM', '5 AM', '2 PM']);
  assert.deepEqual(result.forecast.map((day) => [day.day, day.high, day.low]), [['Sun', 65, 43]]);
  assert.equal(result.observedAt, '2026-10-18T00:25:00.000Z');
  assert.equal(result.fetchedAt, '2026-10-18T00:30:00.000Z');
  assert.deepEqual(result.resolvedLocation, {name: 'Harlem', country: 'US', lat: 33.414, lon: -82.312});
});

test('missing forecasts or no remaining samples omit H/L instead of inventing a daily range', () => {
  for (const data of [null, {list: []}, {list: [sample('2026-10-18T09:00:00Z', 43)]}]) {
    const result = buildWeatherSummary(current, data, now);
    assert.equal(result.high, undefined);
    assert.equal(result.low, undefined);
    assert.equal(result.highLowPeriod, undefined);
    assert.equal(result.temp, '62°');
  }
  assert.throws(() => buildWeatherSummary({...current, main: {}}, null, now), /temperature is missing/);
});

test('cache identity shares city strings and legacy objects and retains coordinate identity', () => {
  assert.equal(weatherCacheKey(' Harlem, GA, US '), weatherCacheKey({city: 'harlem,GA,US', units: 'metric'}));
  assert.equal(weatherCacheKey({lat: 33, lon: -82, city: 'Home'}), weatherCacheKey({lat: 33, lon: -82}));
  assert.notEqual(weatherCacheKey('Harlem, GA, US'), weatherCacheKey('Harlem, NY, US'));
});

const MINUTE = 60000;
const START = Date.parse('2026-10-18T12:10:00Z');
/** Hourly for a day, then every six hours, as MET Norway sends it. */
const metSeries = (start) => {
  const hour = Math.floor(start / 3600000) * 3600000;
  const step = (time, celsius, symbol, short) => ({time: new Date(time).toISOString(), data: {
    instant: {details: {air_temperature: celsius, relative_humidity: 81.4, wind_speed: 10, wind_from_direction: 270, air_pressure_at_sea_level: 1009.6}},
    ...(short && {next_1_hours: {summary: {symbol_code: symbol}}}),
    next_6_hours: {summary: {symbol_code: symbol}, details: {probability_of_precipitation: 40}}}});
  return {properties: {timeseries: [
    ...Array.from({length: 24}, (_, n) => step(hour + n * 3600000, 10 + n / 4, 'lightrainshowers_day', true)),
    ...Array.from({length: 12}, (_, n) => step(Date.parse('2026-10-19T12:00:00Z') + n * 6 * 3600000, 5 + n, 'cloudy', false))]}};
};

function setup(t) {
  const apiKey = process.env.OPENWEATHER_API_KEY;
  process.env.OPENWEATHER_API_KEY = 'test-key';
  t.after(() => {if (apiKey === undefined) delete process.env.OPENWEATHER_API_KEY; else process.env.OPENWEATHER_API_KEY = apiKey;});
  t.mock.method(console, 'error', () => {});
  const world = {now: START, current: true, forecast: true, met: true, requests: [], entries: new Map()};
  t.mock.method(Date, 'now', () => world.now);
  t.mock.method(db, 'collection', (name) => {
    assert.equal(name, 'weather_cache');
    return {doc: (key) => ({get: async () => ({data: () => world.entries.get(key)}),
      set: async (value) => {
        assert.deepEqual(JSON.parse(JSON.stringify(value.current)), value.current, 'Firestore refuses undefined fields');
        assert.deepEqual(JSON.parse(JSON.stringify(value.forecast)), value.forecast, 'Firestore refuses undefined fields');
        world.entries.set(key, value);
      }})};
  });
  t.mock.method(global, 'fetch', async (url, options) => {
    const kind = url.includes('api.met.no') ? 'met' : url.includes('/forecast?') ? 'forecast' : 'current';
    world.requests.push(kind); world.url = url; world.headers = options.headers;
    if (!world[kind]) return {ok: false, status: 429};
    return {ok: true, headers: new Headers({expires: new Date(world.now + 45 * MINUTE).toUTCString()}), json: async () => kind === 'met' ? metSeries(world.now) :
      kind === 'forecast' ? {city: {timezone: -14400}, list: Array.from({length: 40}, (_, n) => ({dt: (START + n * 10800000) / 1000 + 3000, main: {temp: 50 + n}, weather: [{main: 'Clear', icon: '01d', id: 800}], pop: 0.2}))} :
        {...current, dt: world.now / 1000 - 300}};
  });
  world.asked = async (location = 'Harlem, GA, US', allow) => {
    world.requests = []; const weather = await fetchLocalWeather(location, allow); return [weather, world.requests.sort()];
  };
  return world;
}

test('current weather is kept 30 minutes and the forecast 60, shared between requests', async (t) => {
  const world = setup(t);
  const [first, second] = await Promise.all([fetchLocalWeather('Harlem, GA, US'), fetchLocalWeather({city: 'Harlem, GA, US'})]);
  assert.equal(first, second); assert.equal(first.temp, '62°'); assert.equal(first.provider, 'openweather');
  assert.deepEqual(world.requests.sort(), ['current', 'forecast']);
  let calls = 2;
  for (let minute = 5; minute < 24 * 60; minute += 5) {
    world.now = START + minute * MINUTE;
    const [weather, requests] = await world.asked(); calls += requests.length;
    assert.deepEqual(requests, minute % 60 === 0 ? ['current', 'forecast'] : minute % 30 === 0 ? ['current'] : [], `${minute} minutes`);
    assert.ok(Date.parse(weather.fetchedAt) > world.now - 30 * MINUTE);
  }
  assert.equal(calls, 72, 'One city watched all day costs 72 calls');
});

test('past hours leave a kept forecast', async (t) => {
  const world = setup(t);
  const [before] = await world.asked(); world.now += 55 * MINUTE; const [after] = await world.asked();
  assert.equal(before.hourly[0].temp, 50); assert.equal(after.hourly[0].temp, 51);
});

test('a forecast outage keeps current weather and the forecast already known, and is retried after ten minutes', async (t) => {
  const world = setup(t); world.forecast = false;
  const [weather] = await world.asked();
  assert.equal(weather.temp, '62°'); assert.equal(weather.high, undefined); assert.deepEqual(weather.forecast, []);
  world.now += 5 * MINUTE; assert.deepEqual((await world.asked())[1], []);
  world.now += 5 * MINUTE; world.forecast = true;
  assert.deepEqual((await world.asked())[1], ['forecast']);
  world.now += 60 * MINUTE; world.forecast = false;
  assert.ok((await world.asked())[0].forecast.length > 0, 'The known forecast still reaches ahead');
});

test('MET Norway takes over for a city already found, and OpenWeather returns afterwards', async (t) => {
  const world = setup(t); await world.asked();
  world.current = world.forecast = false; world.now += 60 * MINUTE;
  const [backup, requests] = await world.asked();
  assert.deepEqual(requests, ['current', 'forecast', 'met']);
  assert.equal(world.url, 'https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=33.414&lon=-82.312');
  assert.match(world.headers['User-Agent'], /^HomeScreen\/\S+ https:\/\//);
  assert.equal(backup.provider, 'met'); assert.equal(backup.location, 'Harlem'); assert.equal(backup.condition, 'Rain');
  assert.equal(backup.temp, '50°'); assert.equal(backup.humidity, 81); assert.equal(backup.pressure, 1010);
  assert.equal(backup.windSpeed, 22); assert.equal(backup.windDirection, 'W');
  assert.equal(backup.feelsLike, undefined, 'MET Norway gives no feels-like temperature');
  assert.equal(backup.observedAt, undefined, 'A forecast is not an observation');
  assert.equal(backup.hourly.length, 7); assert.equal(backup.hourly[0].pop, '40%'); assert.equal(backup.hourly[0].time, '11 AM');
  assert.equal(backup.forecast.length, 4);
  world.now += 44 * MINUTE; assert.deepEqual((await world.asked())[1], [], 'Not repeated before it expires');
  world.now += MINUTE; world.current = world.forecast = true;
  const [back, after] = await world.asked();
  assert.deepEqual(after, ['current', 'forecast']); assert.equal(back.provider, 'openweather');
});

test('with both providers down, recent weather stays with its time and old weather does not', async (t) => {
  const world = setup(t); const [first] = await world.asked();
  world.current = world.forecast = world.met = false; world.now += 2 * 60 * MINUTE;
  const [kept] = await world.asked();
  assert.equal(kept.temp, '62°'); assert.equal(kept.fetchedAt, first.fetchedAt); assert.equal(kept.observedAt, first.observedAt);
  world.now += 60 * MINUTE;
  assert.deepEqual((await world.asked())[0], {temp: '--', condition: 'Unknown'});
});

test('a city never found has no coordinates, so the backup is not asked', async (t) => {
  const world = setup(t); world.current = false;
  const [weather, requests] = await world.asked('Nowhere');
  assert.deepEqual(weather, {temp: '--', condition: 'Unknown'}); assert.deepEqual(requests, ['current', 'forecast']);
  assert.equal((await world.asked({lat: 52.52001, lon: 13.40499, city: 'Home'}))[0].provider, 'met');
  assert.match(world.url, /lat=52\.52&lon=13\.405$/);
});

test('a refused lookup spends nothing and shows recent weather', async (t) => {
  const world = setup(t); await world.asked(); world.now += 40 * MINUTE;
  const [weather, requests] = await world.asked(undefined, async () => false);
  assert.equal(weather.temp, '62°'); assert.deepEqual(requests, []);
  assert.deepEqual((await world.asked('Paris', async () => false))[0], {temp: '--', condition: 'Unavailable'});
});

test('MET Norway conditions map to ours, with night from the symbol or the local hour', () => {
  const at = (time, symbol) => {
    const series = metSeries(Date.parse(time)); series.properties.timeseries[0].data.next_1_hours.summary.symbol_code = symbol;
    const result = convertMetWeather(series, {lat: 60, lon: 10, timezone: 7200}, Date.parse(time));
    return [result.current.weather[0].main, buildWeatherSummary(result.current, result.forecast, Date.parse(time)).conditionIcon];
  };
  assert.deepEqual(at('2026-10-18T12:10:00Z', 'clearsky_day'), ['Clear', 'sun']);
  assert.deepEqual(at('2026-10-18T12:10:00Z', 'fair_night'), ['Clear', 'moon']);
  assert.deepEqual(at('2026-10-18T12:10:00Z', 'partlycloudy_night'), ['Clouds', 'cloud-moon']);
  assert.deepEqual(at('2026-10-18T21:10:00Z', 'cloudy'), ['Clouds', 'cloud-moon']);
  assert.deepEqual(at('2026-10-18T12:10:00Z', 'cloudy'), ['Clouds', 'cloud-sun']);
  assert.deepEqual(at('2026-10-18T12:10:00Z', 'heavysnow'), ['Snow', 'snowflake']);
  assert.deepEqual(at('2026-10-18T12:10:00Z', 'rainandthunder'), ['Thunderstorm', 'cloud-rain']);
  assert.deepEqual(at('2026-10-18T12:10:00Z', 'fog'), ['Fog', 'fog']);
  assert.throws(() => convertMetWeather({}, {lat: 60, lon: 10}, START), /no forecast/);
});
