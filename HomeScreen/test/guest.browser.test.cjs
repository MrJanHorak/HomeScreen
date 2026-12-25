const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');
const url = process.env.GUEST_FIXTURE_URL || 'http://127.0.0.1:5178/guest.html?noActivity';
const shots = process.env.GUEST_SCREENSHOTS;
let browser;
before(async () => {browser = await chromium.launch({headless: true,
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? {executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE} : {})});});
after(async () => browser?.close());

const weather = {temp: '41°', temperature: 41, condition: 'Clouds', conditionIcon: 'cloud-sun', feelsLike: 37, humidity: 60, windSpeed: 8, windDirection: 'NW', high: 45, low: 36, highLowPeriod: 'rest_of_day',
  timezoneOffset: 3600, forecast: ['Mon', 'Tue', 'Wed', 'Thu'].map((day, i) => ({day, condition: 'Clouds', icon: 'cloud-sun', high: 44 + i, low: 35 + i})),
  hourly: ['1 PM', '4 PM', '7 PM', '10 PM'].map((time, i) => ({time, temp: 42 - i, icon: 'cloud-sun', pop: '10%'}))};
const articles = ['A new view of the Moon', 'Crew returns after six months', 'Telescope finds a quiet star', 'Rover climbs a crater rim', 'Students name a satellite'].map((title, i) => ({
  id: String(i), title, summary: 'A short summary of the story for the dashboard.', url: null, publishedAtMs: Date.now() - (i + 1) * 3600000}));

async function open(t, {width = 1920, height = 1080, offline = false} = {}) {
  const context = await browser.newContext({viewport: {width, height}, timezoneId: 'Europe/Berlin', locale: 'en-GB'}); t.after(() => context.close());
  const page = await context.newPage(); const errors = []; const calls = []; const state = {offline, approved: false, appearance: null};
  page.on('pageerror', (error) => errors.push(error.message)); t.after(() => assert.deepEqual(errors, []));
  await page.route('https://api.example.test/**', async (route) => {
    const request = route.request(); const target = new URL(request.url()); const name = target.pathname.slice(1); const body = request.postDataJSON();
    const headers = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*'};
    if (request.method() === 'OPTIONS') return route.fulfill({status: 204, headers});
    calls.push({name, method: request.method(), query: target.search, body, signedIn: Boolean(request.headers().authorization)});
    if (state.offline) return route.abort();
    const reply = {
      guestContent: () => body ? {feeds: body.urls.map((feed) => ({url: feed, title: 'NASA News', articles, updatedAtMs: Date.now(), stale: false, error: null}))} : {...weather, fetchedAt: new Date().toISOString()},
      authDevice: () => target.searchParams.get('action') === 'poll' ? state.approved ? {status: 'authorized', customToken: 'owner'} : {status: 'pending'} :
        {code: 'TEST42', pollSecret: 'secret', verificationUrl: 'https://example.com/pair', expiresIn: 900},
      getDashboardSummary: () => ({schedule: [], upcomingEvents: [], tasks: state.tasks || [], weather, meals: {status: 'not_connected', items: []},
        health: {steps: 0, stepGoal: 10000, distance: 0, distanceGoal: 8, calories: 0, activeMinutes: null, progress: 0}, updatedAt: new Date().toISOString(),
        sources: {calendar: {status: 'not_connected'}, tasks: state.tasks ? {status: 'ok', updatedAt: new Date().toISOString()} : {status: 'not_connected'}}}),
      userAppearance: () => {if (body) state.appearance = body.appearance; return {appearance: state.appearance, updatedAtMs: 1, seededFromWeb: true};},
      userPreferences: () => body ? {updatedAtMs: 2} : {preferences: {savedLocations: [{id: 'ny', name: 'New York', query: 'New York, US', isDefault: true}], activeLocationId: 'ny', stepGoal: 10000, distanceGoal: 8}, updatedAtMs: 0, hasSavedLocations: false},
      executeAction: () => ({success: true}),
    }[state.failTasks && name === 'executeAction' ? '' : name];
    await route.fulfill({status: reply ? 200 : 503, headers, contentType: 'application/json', body: JSON.stringify(reply ? reply() : {error: 'Unavailable'})});
  });
  await page.goto(url);
  return {page, calls, state, shot: async (name) => {if (shots) await page.screenshot({path: path.join(shots, `${name}-${width}.png`)});}};
}
const button = (page, name) => page.getByRole('button', {name, exact: true});

for (const [width, height] of [[1920, 1080], [960, 540]]) {
  test(`first start shows a working dashboard with no account at ${width}px`, async (t) => {
    const {page, calls, shot} = await open(t, {width, height});
    await page.getByText('A new view of the Moon').first().waitFor();
    await page.getByText('41°').or(page.getByText('5°')).first().waitFor();
    await shot('start');
    assert.ok(calls.every((call) => call.name === 'guestContent' && !call.signedIn), JSON.stringify(calls));
    assert.equal(calls.find((call) => call.method === 'GET').query, '?city=Berlin');
    assert.equal(await button(page, 'Connect a phone').count(), 1);
    for (const text of [/not connected/i, /unavailable/i, /TEST42/, /Refresh delayed/]) assert.equal(await page.getByText(text).count(), 0, String(text));
  });
}
test('settings leave out what needs an account and keep changes on the TV after a restart', async (t) => {
  const {page, calls, shot} = await open(t);
  await button(page, 'Settings').click();
  const tabs = await page.getByRole('tab').allTextContents();
  assert.ok(tabs.some((name) => name.includes('Connect a phone')));
  for (const name of ['People', 'Polls', 'Meals', 'Companion site']) assert.ok(!tabs.some((tab) => tab.includes(name)), name);
  for (const name of ['Connect a phone', 'Background', 'Ambient', 'Cards', 'Device', 'Layout']) {
    await page.getByRole('tab', {name: `${name} settings`}).click(); await shot(`settings-${name.split(' ')[0].toLowerCase()}`);
  }
  await button(page, 'Kitchen. Meals and tasks large enough to read while cooking').click();
  await page.waitForFunction(() => localStorage.getItem('@tv_appearance_v1:guest')?.includes('"meal","x":0'));
  await page.reload();
  const invite = button(page, 'Connect a phone to see your tasks'); await invite.waitFor(); await shot('kitchen');
  assert.ok(calls.every((call) => call.name === 'guestContent'), JSON.stringify(calls.map((call) => call.name)));
  await invite.click(); await page.getByText('TEST42').waitFor(); await shot('connect');
  await button(page, 'Use this TV without an account').click();
  await invite.waitFor();
  await button(page, 'Settings').click(); await page.getByRole('tab', {name: 'Layout settings'}).click();
  await button(page, 'Starting layout. Headlines, weather and what you were watching').click();
  await button(page, 'Back').click().catch(() => page.getByText('Back', {exact: true}).click());
  await page.getByText('A new view of the Moon').first().waitFor();
  assert.equal(await invite.count(), 0);
});
test('connecting an account keeps the look, city and headlines and adds the calendar', async (t) => {
  const {page, calls, state, shot} = await open(t);
  await button(page, 'Settings').click();
  await page.getByRole('button', {name: /^Garden/}).click();
  await page.waitForFunction(() => localStorage.getItem('@tv_appearance_v1:guest')?.includes('#'));
  const chosen = await page.evaluate(() => JSON.parse(localStorage.getItem('@tv_appearance_v1:guest')));
  await page.getByRole('tab', {name: 'Connect a phone settings'}).click();
  await page.getByRole('button', {name: 'Connect a phone', exact: true}).last().click();
  await page.getByText('TEST42').waitFor(); state.approved = true;
  await page.waitForFunction(() => localStorage.getItem('@tv_appearance_v1:owner'), null, {timeout: 10000});
  await page.waitForFunction(() => !localStorage.getItem('@tv_appearance_v1:guest'));
  for (let i = 0; i < 50 && !(state.appearance && calls.some((call) => call.name === 'userPreferences' && call.body)); i++) await page.waitForTimeout(100);
  assert.equal(state.appearance.customAccent, chosen.customAccent);
  assert.ok(state.appearance.widgetLayout.widgets.some((widget) => widget.kind === 'schedule' && widget.visible));
  assert.ok(state.appearance.widgetLayout.widgets.some((widget) => widget.kind === 'feed' && widget.visible));
  assert.equal(calls.find((call) => call.name === 'userPreferences' && call.body).body.preferences.savedLocations[0].query, 'Berlin');
  assert.equal(await page.evaluate(() => Object.keys(localStorage).some((key) => key.endsWith(':guest'))), false);
  await page.getByText('Add your calendar', {exact: true}).waitFor(); await shot('paired');
  await page.getByRole('button', {name: 'Schedule. Open details'}).click();
  await page.getByText('Add your calendar from your phone').waitFor(); await page.getByText('https://example.com/calendars', {exact: true}).waitFor(); await shot('add-calendar');
});
for (const [width, height] of [[1920, 1080], [960, 540]]) test(`the forecast credits OpenWeather on screen at ${width}px`, async (t) => {
  const {page, shot} = await open(t, {width, height});
  await page.getByRole('button', {name: 'Weather. Open details'}).click();
  const credit = page.getByRole('dialog').getByText('Weather data provided by OpenWeather'); await credit.waitFor(); await page.waitForTimeout(500); await shot('forecast');
  const box = await credit.boundingBox(); assert.ok(box.y + box.height <= height, 'The credit is visible without scrolling');
});
test('a finished task can be undone for a few seconds and is sent once after that', async (t) => {
  const {page, calls, state, shot} = await open(t, {width: 960, height: 540});
  state.tasks = ['Water the garden', 'Call Grandma'].map((title, i) => ({id: String(i), tasklistId: 'home', title, due: i ? null : 'Dec 26'}));
  state.approved = true;
  await button(page, 'Connect a phone').click();
  const card = page.getByRole('button', {name: 'Tasks. Open details'}); await card.waitFor({timeout: 10000});
  await page.getByText('Water the garden').first().waitFor(); await card.click();
  const sent = () => calls.filter((call) => call.name === 'executeAction').map((call) => call.body);
  const water = page.getByRole('checkbox', {name: /^Water the garden/});
  await water.focus(); await page.keyboard.press('Enter');
  await page.getByText('Undo', {exact: true}).waitFor(); await page.waitForTimeout(400); await shot('undo');
  assert.match(await water.getAttribute('aria-label'), /Press Select to undo/);
  assert.equal(await water.evaluate((node) => node === document.activeElement), true, 'Focus stays on the task, so the same button undoes it');
  await page.keyboard.press('Enter'); await page.getByText('Undo', {exact: true}).waitFor({state: 'detached'});
  await page.waitForTimeout(6500); assert.deepEqual(sent(), []);
  await water.press('Enter'); await page.getByText('Done', {exact: true}).waitFor({timeout: 9000});
  assert.deepEqual(sent(), [{action: 'completeTask', payload: {taskId: '0', tasklistId: 'home'}}]);
  await page.getByText('1 task remaining').waitFor();
  state.failTasks = true;
  await page.getByRole('checkbox', {name: /^Call Grandma/}).press('Enter');
  await page.getByRole('alert').filter({hasText: '“Call Grandma” could not be completed'}).waitFor({timeout: 9000});
  assert.match(await page.getByRole('checkbox', {name: /^Call Grandma/}).getAttribute('aria-label'), /Mark complete/);
});
test('an offline first start says it is retrying instead of blaming missing accounts', async (t) => {
  const {page} = await open(t, {offline: true});
  await page.getByText(/Refresh delayed/).waitFor();
  assert.equal(await page.getByText(/Calendar|Tasks/).count(), 0);
});
