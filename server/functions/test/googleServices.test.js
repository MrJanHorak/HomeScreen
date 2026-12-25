const {test} = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {FieldValue} = require('firebase-admin/firestore');
const {google} = require('googleapis');
const database = require('../lib/utils/db');
const requestAuth = require('../lib/utils/requestAuth');
const {encryptToken, decryptToken} = require('../lib/utils/crypto');
const {handleBeginGoogleLink, handleGoogleServices, googleOAuthCallbackHandler} = require('../lib/googlePairing');
const CALENDAR = 'https://www.googleapis.com/auth/calendar.readonly';
const TASKS = 'https://www.googleapis.com/auth/tasks';
const FIT = 'https://www.googleapis.com/auth/fitness.activity.read https://www.googleapis.com/auth/fitness.location.read';

function setup(t, initial = {}) {
  Object.assign(process.env, {TOKEN_ENCRYPTION_KEY: 'a'.repeat(64), GOOGLE_CLIENT_ID: 'client', GOOGLE_CLIENT_SECRET: 'secret',
    GOOGLE_REDIRECT_URI: 'https://api.example.org/callback', PAIRING_URL: 'https://site.example.org/pair'});
  delete process.env.ACTIVITY_ENABLED;
  const rows = new Map(Object.entries(initial));
  const write = (path, data, merge) => {
    const next = merge ? {...rows.get(path), ...data} : {...data};
    for (const [key, value] of Object.entries(next)) if (value instanceof FieldValue && value.isEqual(FieldValue.delete())) delete next[key];
    rows.set(path, next);
  };
  const ref = (path) => ({path, doc: (id) => ref(`${path}/${id}`), collection: (id) => ref(`${path}/${id}`),
    get: async () => {const saved = rows.get(path); return {exists: !!saved, data: () => saved};}, create: async (data) => write(path, data)});
  t.mock.method(database.db, 'collection', ref);
  t.mock.method(database.db, 'runTransaction', async (fn) => fn({get: (r) => r.get(), set: (r, data, options) => write(r.path, data, options?.merge),
    update: (r, data) => write(r.path, data, true), create: (r, data) => write(r.path, data), delete: (r) => rows.delete(r.path)}));
  const identity = {userId: 'owner', owner: true, deviceId: null, authTimeSeconds: Math.floor(Date.now() / 1000) + 5};
  t.mock.method(requestAuth, 'authenticatedIdentity', async () => identity);
  t.mock.method(database.auth, 'createCustomToken', async (_uid, claims) => `token-${claims.dashboardDeviceId}`);
  t.mock.method(database.auth, 'getUser', async () => ({disabled: false, providerData: [{providerId: 'google.com', uid: 'subject'}]}));
  return {rows, identity};
}
async function call(handler, req) {
  const res = {set() {}, send() {}, status(code) {this.code = code; return this;}, json(body) {this.body = body;}, redirect(code, url) {this.code = code; this.url = new URL(url);}};
  await handler({headers: {}, query: {}, ...req}, res);
  return res;
}
const services = (body) => call(handleGoogleServices, {method: body ? 'POST' : 'GET', body});
/** Follow the permission screen back, with whatever the person agreed to. */
async function consent(t, service, {scope, query = {}} = {}) {
  const started = await services({action: 'connect', service});
  const url = new URL(started.body.authorizationUrl);
  t.mock.method(google.auth.OAuth2.prototype, 'getToken', async () => ({tokens: {access_token: `${service}-access`, refresh_token: `${service}-refresh`, id_token: 'id', scope: scope ?? url.searchParams.get('scope')}}));
  t.mock.method(google.auth.OAuth2.prototype, 'verifyIdToken', async () => ({getPayload: () => ({sub: 'subject'})}));
  const back = await call(googleOAuthCallbackHandler, {method: 'GET', query: {state: url.searchParams.get('state'), code: 'code', ...query}});
  return {url, back};
}

test('pairing a TV asks Google for nothing and links it at once', async (t) => {
  const {rows, identity} = setup(t, {'device_codes/ABC234': {status: 'pending', expiresAt: Date.now() + 60000}});
  const paired = await call(handleBeginGoogleLink, {method: 'POST', body: {code: 'abc234'}});
  assert.deepEqual([paired.code, paired.body], [200, {connected: true}]);
  const device = [...rows.keys()].find((key) => key.startsWith('users/owner/devices/')).split('/').pop();
  assert.equal(decryptToken(rows.get('device_codes/ABC234').customToken), `token-${device}`);
  assert.ok(![...rows.keys()].some((key) => key.startsWith('oauth_states/')));
  assert.deepEqual(Object.keys(rows.get('users/owner')), ['updatedAt']);
  assert.equal((await call(handleBeginGoogleLink, {method: 'POST', body: {code: 'ABC234'}})).code, 410, 'A code links one TV');
  rows.set('device_codes/DEF234', {status: 'pending', expiresAt: Date.now() + 60000}); identity.authTimeSeconds = 1;
  rows.set('account_security/owner', {version: 0, sessionsRevokedAtMs: Date.now()});
  assert.equal((await call(handleBeginGoogleLink, {method: 'POST', body: {code: 'DEF234'}})).code, 500);
  assert.equal(rows.get('device_codes/DEF234').status, 'pending', 'A signed-out session cannot link a TV');
});
test('each service asks only for its own permission and is saved encrypted on its own', async (t) => {
  const {rows} = setup(t, {'users/owner/cache/dashboard': {tasks: []}});
  const {url, back} = await consent(t, 'calendar');
  assert.deepEqual(url.searchParams.get('scope').split(' '), ['openid', 'email', CALENDAR]);
  assert.equal(back.url.href, 'https://site.example.org/calendars?service=calendar&result=service_connected');
  const user = rows.get('users/owner');
  assert.equal(decryptToken(user.googleCalendar.refreshToken), 'calendar-refresh'); assert.equal(user.googleTasks, undefined);
  assert.ok(!rows.has('users/owner/cache/dashboard'), 'The TV gets it on the next refresh');
  assert.deepEqual((await services()).body, {services: {calendar: true, tasks: false}});
  const tokens = await database.getStoredUserTokens('owner');
  assert.equal(tokens.google.calendar.accessToken, 'calendar-access'); assert.equal(tokens.google.tasks, undefined);
});
test('an unticked box, a cancelled screen and a reused link say so and save nothing', async (t) => {
  const {rows} = setup(t);
  assert.equal((await consent(t, 'tasks', {scope: 'openid email'})).back.url.searchParams.get('result'), 'service_denied');
  const {url, back} = await consent(t, 'tasks', {query: {error: 'access_denied'}});
  assert.equal(back.url.search, '?service=tasks&result=service_denied');
  const again = await call(googleOAuthCallbackHandler, {method: 'GET', query: {state: url.searchParams.get('state'), code: 'code'}});
  assert.equal(again.url.searchParams.get('result'), 'expired'); assert.equal(rows.has('users/owner'), false);
});
test('accounts paired before this keep working, and removing one service keeps the others', async (t) => {
  const shared = {accessToken: encryptToken('old-access'), refreshToken: encryptToken('old-refresh'), scope: `openid email ${CALENDAR} ${TASKS} ${FIT}`};
  const {rows} = setup(t, {'users/owner': {google: shared, stepGoal: 9000}});
  assert.deepEqual((await services()).body.services, {calendar: true, tasks: true});
  assert.deepEqual((await services({action: 'disconnect', service: 'tasks'})).body.services, {calendar: true, tasks: false});
  const user = rows.get('users/owner');
  assert.deepEqual(Object.keys(user).sort(), ['googleActivity', 'googleCalendar', 'stepGoal']);
  assert.equal(decryptToken(user.googleCalendar.refreshToken), 'old-refresh');
  assert.equal(rows.get('account_security/owner').version, 1);
});
test('a permission screen left open cannot reconnect a service after it was disconnected', async (t) => {
  const {rows} = setup(t);
  const started = await services({action: 'connect', service: 'tasks'});
  await services({action: 'disconnect', service: 'tasks'});
  t.mock.method(google.auth.OAuth2.prototype, 'getToken', async () => ({tokens: {access_token: 'a', refresh_token: 'r', id_token: 'i', scope: TASKS}}));
  t.mock.method(google.auth.OAuth2.prototype, 'verifyIdToken', async () => ({getPayload: () => ({sub: 'subject'})}));
  const back = await call(googleOAuthCallbackHandler, {method: 'GET', query: {state: new URL(started.body.authorizationUrl).searchParams.get('state'), code: 'code'}});
  assert.equal(back.url.searchParams.get('result'), 'service_error'); assert.equal(rows.has('users/owner'), false);
});
test('only the owner can change connections, and Activity stays closed while it is switched off', async (t) => {
  const {identity} = setup(t);
  for (const body of [{action: 'connect', service: 'activity'}, {action: 'connect', service: 'photos'}, {action: 'erase', service: 'tasks'}, {}]) assert.equal((await services(body)).code, 400);
  Object.assign(identity, {owner: false, deviceId: 'd'});
  assert.equal((await services()).code, 403); assert.equal((await services({action: 'connect', service: 'tasks'})).code, 403);
});
