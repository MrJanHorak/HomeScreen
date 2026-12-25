const {test} = require('node:test');
const assert = require('node:assert/strict');
const requestAuth = require('../lib/utils/requestAuth');
const database = require('../lib/utils/db');
const fit = require('../lib/services/googleFit');
const calendar = require('../lib/services/googleCalendar');
const tasks = require('../lib/services/googleTasks');
const weather = require('../lib/services/weatherService');
const meals = require('../lib/services/mealSheet');
const {pairingScopes, handleBeginGoogleActivity} = require('../lib/googlePairing');
const {handlePeople, handlePeopleActivity} = require('../lib/people');
const {handleBeginGoogleHealth} = require('../lib/googleHealthOAuth');
const {fetchUserDashboard} = require('../lib/services/dashboardSummary');
const response = () => ({set() {}, status(code) {this.code = code; return this;}, json(body) {this.body = body; return this;}});
const request = (method, body = {}, query = {}) => ({method, body, query, headers: {}, header: () => 'UTC'});

test.beforeEach(() => {delete process.env.ACTIVITY_ENABLED; process.env.GOOGLE_HEALTH_OAUTH_ENABLED = 'true';});

test('pairing asks only for calendar and tasks unless Activity is switched on', () => {
  assert.deepEqual(pairingScopes(), ['openid', 'email', 'https://www.googleapis.com/auth/calendar.readonly', 'https://www.googleapis.com/auth/tasks']);
  for (const value of ['false', '1', 'TRUE', '']) {process.env.ACTIVITY_ENABLED = value; assert.equal(pairingScopes().some((scope) => scope.includes('fitness')), false, value);}
  process.env.ACTIVITY_ENABLED = 'true';
  assert.equal(pairingScopes().filter((scope) => scope.includes('fitness')).length, 2);
});
test('the dashboard never contacts Google Fit and keeps the response shape older TVs expect', async (t) => {
  t.mock.method(database, 'getStoredUserTokens', async () => ({google: {refreshToken: 'x'}, stepGoal: 8000}));
  t.mock.method(calendar, 'fetchCalendarEvents', async () => ({today: [], upcoming: []}));
  t.mock.method(tasks, 'fetchActiveTasks', async () => []);
  t.mock.method(weather, 'fetchLocalWeather', async () => ({temp: '70°', condition: 'Clear'}));
  t.mock.method(meals, 'fetchMealPlan', async () => ({status: 'ok', items: []}));
  const read = t.mock.method(fit, 'fetchHealthData', async () => {throw new Error('must not be called');});
  const summary = await fetchUserDashboard('owner');
  assert.equal(read.mock.calls.length, 0);
  assert.equal(summary.health.status, 'unavailable'); assert.match(summary.health.message, /not available in this version/);
  assert.equal(summary.health.stepGoal, 8000); assert.deepEqual(summary.health.weekly, []);
  assert.equal(summary.sources.calendar.status, 'ok');
});
test('activity consent, invitations and Health tools are closed; shared data is empty', async (t) => {
  t.mock.method(requestAuth, 'authenticatedIdentity', async () => ({userId: 'owner', owner: true, deviceId: null, authTimeSeconds: 1}));
  for (const [handler, req] of [[handleBeginGoogleActivity, request('POST')], [handleBeginGoogleHealth, request('POST', {consent: true})],
    [handlePeople, request('POST', {action: 'invite'})], [handlePeople, request('GET', {}, {invite: 'abc'})]]) {
    const res = response(); await handler(req, res); assert.equal(res.code, 404);
  }
  const res = response(); await handlePeopleActivity(request('GET'), res);
  assert.equal(res.code, 200); assert.deepEqual(res.body.people, []);
});
test('someone who shared activity earlier can still disconnect', async (t) => {
  t.mock.method(requestAuth, 'authenticatedIdentity', async () => ({userId: 'alex', owner: true, deviceId: null, authTimeSeconds: 1}));
  const cancelled = t.mock.method(database, 'invalidatePendingAuthorizations', async () => {});
  const cleared = t.mock.method(require('../lib/services/activitySharing'), 'clearActivitySharing', async () => {});
  const res = response(); await handlePeople(request('POST', {action: 'disconnect'}), res);
  assert.equal(res.code, 200); assert.equal(cancelled.mock.calls.length, 1); assert.equal(cleared.mock.calls.length, 1);
});
