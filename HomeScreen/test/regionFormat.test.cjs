const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('./loadPureModule.cjs');
const {formatClock, localizeActivity, localizeEvents, localizeTimeText, localizeWeather, normalizeRegionPreference,
  resolveRegionFormat, US_FORMAT} = load(path.join(__dirname, '../src/helpers/regionFormat.ts'));
const {formatWeatherObservation} = load(path.join(__dirname, '../src/helpers/weatherHelpers.ts'));
const auto = {clock: 'auto', units: 'auto'};
const metric = {hour12: false, celsius: true, miles: false};

test('automatic follows the region, including the mixed United Kingdom units', () => {
  assert.deepEqual(resolveRegionFormat(auto, 'en-US'), {hour12: true, celsius: false, miles: true});
  assert.deepEqual(resolveRegionFormat(auto, 'de-DE'), {hour12: false, celsius: true, miles: false});
  assert.deepEqual(resolveRegionFormat(auto, 'en-GB'), {hour12: false, celsius: true, miles: true});
  assert.deepEqual(resolveRegionFormat(auto, 'en-CA'), {hour12: true, celsius: true, miles: false});
  assert.deepEqual(resolveRegionFormat(auto, 'zh-Hans-CN'), {hour12: false, celsius: true, miles: false});
  assert.equal(resolveRegionFormat(auto, 'de').celsius, true);
  assert.equal(resolveRegionFormat(auto, 'en').celsius, false);
  assert.deepEqual(resolveRegionFormat(auto, 'not a locale!'), {hour12: true, celsius: true, miles: false});
});
test('a choice on the TV wins over its region, one setting at a time', () => {
  assert.deepEqual(resolveRegionFormat({clock: '24', units: 'auto'}, 'en-US'), {hour12: false, celsius: false, miles: true});
  assert.deepEqual(resolveRegionFormat({clock: 'auto', units: 'us'}, 'de-DE'), {hour12: false, celsius: false, miles: true});
  assert.deepEqual(normalizeRegionPreference({clock: '25', units: 'metric'}), {clock: 'auto', units: 'metric'});
  assert.deepEqual(normalizeRegionPreference(null), auto);
});
test('midnight and noon are right on both clocks', () => {
  const at = (hour, minute) => new Date(2026, 9, 1, hour, minute);
  assert.deepEqual([[0, 5], [9, 5], [12, 0], [17, 44]].map(([h, m]) => formatClock(at(h, m), false)), ['00:05', '09:05', '12:00', '17:44']);
  assert.deepEqual([[0, 5], [9, 5], [12, 0], [17, 44]].map(([h, m]) => formatClock(at(h, m), true)), ['12:05 AM', '9:05 AM', '12:00 PM', '5:44 PM']);
});
test('feed times convert, and words or missing times are left alone', () => {
  const shown = (value) => localizeTimeText(value, false);
  assert.deepEqual(['5:00 PM', '5:00\u202fPM', '12:15 AM', '12:00 PM', '3 PM', '12 AM'].map(shown), ['17:00', '17:00', '00:15', '12:00', '15:00', '00:00']);
  assert.deepEqual(['All Day', 'Continues', '', '17:00'].map(shown), ['All Day', 'Continues', '', '17:00']);
  assert.equal(localizeTimeText('5:00 PM', true), '5:00 PM');
  const events = [{id: 'a', title: 'Dinner', time: '5:00 PM', endTime: '6:30 PM', category: '', color: ''}];
  assert.deepEqual(localizeEvents(events, metric).map((event) => [event.time, event.endTime]), [['17:00', '18:30']]);
  assert.equal(events[0].time, '5:00 PM');
  assert.equal(localizeEvents(events, US_FORMAT), events);
});
test('weather converts every value once, without touching the stored feed', () => {
  const feed = {temp: '75°', temperature: 75, condition: 'Clouds', feelsLike: 32, high: 84, low: 31, windSpeed: 10,
    forecast: [{day: 'Fri', condition: 'Clear', icon: 'sun', high: 212, low: -40}], hourly: [{time: '3 PM', temp: 50, icon: 'sun', pop: '10%'}]};
  const copy = structuredClone(feed);
  const shown = localizeWeather(feed, metric);
  assert.deepEqual([shown.temp, shown.temperature, shown.feelsLike, shown.high, shown.low], ['24°', 24, 0, 29, -1]);
  assert.deepEqual([shown.windSpeed, shown.windUnit], [16, 'km/h']);
  assert.deepEqual([shown.forecast[0].high, shown.forecast[0].low], [100, -40]);
  assert.deepEqual([shown.hourly[0].time, shown.hourly[0].temp], ['15:00', 10]);
  assert.deepEqual(feed, copy);
  assert.equal(localizeWeather(feed, US_FORMAT).temp, '75°');
  const missing = localizeWeather({temp: '--', condition: 'Loading weather'}, metric);
  assert.equal(missing.temp, '--'); assert.equal(missing.feelsLike, undefined); assert.equal(missing.windSpeed, undefined);
});
test('activity distance, goal and history share one unit', () => {
  const feed = {steps: 9000, stepGoal: 10000, distance: 6.29, distanceGoal: 8, calories: 1764, activeMinutes: 103, progress: .9,
    weekly: [{date: '2026-10-01', steps: 9000, distance: 10, calories: 1, activeMinutes: null}]};
  const shown = localizeActivity(feed, US_FORMAT);
  assert.deepEqual([shown.distance, shown.distanceGoal, shown.weekly[0].distance, shown.distanceUnit], [3.91, 4.97, 6.21, 'mi']);
  assert.equal(shown.steps, 9000);
  assert.deepEqual([localizeActivity(feed, metric).distance, localizeActivity(feed, metric).distanceUnit], [6.29, 'km']);
});
test('observation times follow the clock choice', () => {
  const weather = {temp: '50°', condition: 'Clear', timezoneOffset: -14400, observedAt: '2026-10-18T04:05:00Z'};
  assert.match(formatWeatherObservation(weather, false), /Oct 18.*00:05/);
  assert.match(formatWeatherObservation(weather), /12:05\sAM/);
});
