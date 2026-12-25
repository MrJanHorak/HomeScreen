const {test} = require('node:test');
const assert = require('node:assert/strict');
const {parseCalendar} = require('../lib/services/icsCalendar');
const database = require('../lib/utils/db');
const requestAuth = require('../lib/utils/requestAuth');
const feeds = require('../lib/services/feedService');
const links = require('../lib/services/calendarLinks');
const google = require('../lib/services/googleCalendar');
const {handleCalendarLinks} = require('../lib/calendarLinks');
const DAY = 86400000;
const NEW_YORK = 'America/New_York';
const at = (iso) => Date.parse(iso);
const ics = (body, head = 'X-WR-CALNAME:School') => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${head}\r\n${body.trim().split('\n').join('\r\n')}\r\nEND:VCALENDAR\r\n`;
const event = (lines) => `BEGIN:VEVENT\n${lines.trim()}\nEND:VEVENT`;
const parse = (body, from, to, zone = NEW_YORK, head) => parseCalendar(ics(body, head), at(from), at(to), zone).events
  .map(({summary, start, end}) => [summary, start.date || start.dateTime, end.date || end.dateTime]).sort((a, b) => a[1].localeCompare(b[1]));

test('timed, all-day, floating and open-ended events keep their real times', () => {
  assert.deepEqual(parse([
    event('UID:utc\nSUMMARY:Call\nDTSTART:20261226T150000Z\nDTEND:20261226T153000Z'),
    event('UID:zone\nSUMMARY:Berlin\nDTSTART;TZID=Europe/Berlin:20261226T100000\nDURATION:PT1H'),
    event('UID:day\nSUMMARY:Holiday\nDTSTART;VALUE=DATE:20261227\nDTEND;VALUE=DATE:20261229'),
    event('UID:single\nSUMMARY:One day\nDTSTART;VALUE=DATE:20261230'),
    event('UID:float\nSUMMARY:Local\nDTSTART:20261228T080000\nDTEND:20261228T090000'),
    event('UID:bell\nSUMMARY:School bell\nDTSTART;TZID=America/New_York:20261229T143000'),
  ].join('\n'), '2026-12-25T00:00:00Z', '2027-01-05T00:00:00Z'), [
    ['Berlin', '2026-12-26T09:00:00.000Z', '2026-12-26T10:00:00.000Z'],
    ['Call', '2026-12-26T15:00:00.000Z', '2026-12-26T15:30:00.000Z'],
    ['Holiday', '2026-12-27', '2026-12-29'],
    ['Local', '2026-12-28T13:00:00.000Z', '2026-12-28T14:00:00.000Z'],
    ['School bell', '2026-12-29T19:30:00.000Z', '2026-12-29T20:00:00.000Z'],
    ['One day', '2026-12-30', '2026-12-31'],
  ]);
});
test('a weekly event keeps its wall time across daylight saving, with skipped, moved and cancelled dates', () => {
  assert.deepEqual(parse([
    event('UID:practice\nSUMMARY:Practice\nDTSTART;TZID=America/New_York:20150303T170000\nDTEND;TZID=America/New_York:20150303T180000\nRRULE:FREQ=WEEKLY;BYDAY=TU\nEXDATE;TZID=America/New_York:20270316T170000'),
    event('UID:practice\nSUMMARY:Practice (moved)\nRECURRENCE-ID;TZID=America/New_York:20270323T170000\nDTSTART;TZID=America/New_York:20270324T190000\nDTEND;TZID=America/New_York:20270324T200000'),
    event('UID:practice\nSUMMARY:Practice\nSTATUS:CANCELLED\nRECURRENCE-ID;TZID=America/New_York:20270330T170000\nDTSTART;TZID=America/New_York:20270330T170000\nDTEND;TZID=America/New_York:20270330T180000'),
  ].join('\n'), '2027-03-08T00:00:00Z', '2027-04-08T00:00:00Z'), [
    ['Practice', '2027-03-09T22:00:00.000Z', '2027-03-09T23:00:00.000Z'],
    ['Practice (moved)', '2027-03-24T23:00:00.000Z', '2027-03-25T00:00:00.000Z'],
    ['Practice', '2027-04-06T21:00:00.000Z', '2027-04-06T22:00:00.000Z'],
  ]);
});
test('a zone described inside the file, as Outlook does, is used', () => {
  const zone = `BEGIN:VTIMEZONE\nTZID:Eastern Standard Time\nBEGIN:STANDARD\nDTSTART:16010101T020000\nTZOFFSETFROM:-0400\nTZOFFSETTO:-0500\nRRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=1SU;BYMONTH=11\nEND:STANDARD\nBEGIN:DAYLIGHT\nDTSTART:16010101T020000\nTZOFFSETFROM:-0500\nTZOFFSETTO:-0400\nRRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=2SU;BYMONTH=3\nEND:DAYLIGHT\nEND:VTIMEZONE\n`;
  const body = (day) => zone + event(`UID:x\nSUMMARY:Review\nDTSTART;TZID=Eastern Standard Time:${day}T090000\nDTEND;TZID=Eastern Standard Time:${day}T100000`);
  assert.equal(parse(body('20270115'), '2027-01-01T00:00:00Z', '2027-02-01T00:00:00Z', 'UTC')[0][1], '2027-01-15T14:00:00.000Z');
  assert.equal(parse(body('20270715'), '2027-07-01T00:00:00Z', '2027-08-01T00:00:00Z', 'UTC')[0][1], '2027-07-15T13:00:00.000Z');
});
test('broken events are skipped, text is cleaned and hostile rules stay bounded', () => {
  const started = Date.now();
  const result = parse([
    event('UID:good\nSUMMARY:<b>Dinner</b> \\, 6 pm\nDTSTART:20261226T230000Z\nDTEND:20261227T000000Z'),
    event('UID:bad\nSUMMARY:No start'),
    event('UID:flood\nSUMMARY:Flood\nDTSTART:19700101T000000Z\nDTEND:19700101T000001Z\nRRULE:FREQ=SECONDLY'),
    event('UID:busy\nDTSTART:20261226T100000Z\nDTEND:20261226T110000Z'),
  ].join('\n'), '2026-12-25T00:00:00Z', '2027-01-05T00:00:00Z');
  assert.deepEqual(result.map(([title]) => title), ['Busy', 'Dinner , 6 pm']);
  assert.ok(Date.now() - started < 6000);
  for (const text of ['<!doctype html><html></html>', '', 'BEGIN:VCALENDAR\nnonsense']) assert.throws(() => parseCalendar(text, 0, 1, 'UTC'));
});
test('calendar addresses accept webcal and stay limited to public HTTPS', () => {
  assert.equal(links.normalizeCalendarUrl(' webcal://p1-caldav.icloud.com/published/2/abc '), 'https://p1-caldav.icloud.com/published/2/abc');
  for (const url of ['http://example.org/a.ics', 'https://localhost/a.ics', 'https://10.0.0.1/a.ics', 'https://user:pw@example.org/a.ics', 'file:///etc/passwd', 'webcal://router.local/a.ics', 4, null]) {
    assert.equal(links.normalizeCalendarUrl(url), null, String(url));
  }
});

function fixture(t, initial = {}) {
  const records = new Map(Object.entries(initial));
  const ref = (path) => ({path, collection: (name) => ({doc: (id) => ref(`${path}/${name}/${id}`)}),
    get: async () => ({exists: records.has(path), data: () => records.get(path)}), delete: async () => {records.delete(path);}});
  const apply = (target, data, options) => records.set(target.path, options?.merge ? {...records.get(target.path), ...data} : data);
  t.mock.method(database.db, 'collection', (name) => ({doc: (id) => ref(`${name}/${id}`)}));
  t.mock.method(database.db, 'runTransaction', async (callback) => callback({get: (target) => target.get(), set: apply, delete: (target) => records.delete(target.path)}));
  t.mock.method(requestAuth, 'authenticatedIdentity', async () => ({userId: 'owner', owner: true, deviceId: null}));
  t.mock.method(database, 'recordUserQuota', async () => true);
  const logs = []; t.mock.method(console, 'error', (...args) => logs.push(JSON.stringify(args)));
  const previous = process.env.TOKEN_ENCRYPTION_KEY; process.env.TOKEN_ENCRYPTION_KEY = 'test-secret';
  t.after(() => {if (previous === undefined) delete process.env.TOKEN_ENCRYPTION_KEY; else process.env.TOKEN_ENCRYPTION_KEY = previous;});
  const soon = new Date(Date.now() + DAY).toISOString().replace(/[-:]|\.\d+/g, ''); const later = new Date(Date.now() + DAY + 3600000).toISOString().replace(/[-:]|\.\d+/g, '');
  const text = ics(event(`UID:trip\nSUMMARY:Field trip\nDTSTART:${soon}\nDTEND:${later}`));
  const source = {text, fail: false, calls: 0};
  t.mock.method(feeds, 'downloadFeed', async (url) => {source.calls++; if (source.fail) throw new Error(`failed ${url}`); return {xml: source.text, url};});
  return {records, source, logs};
}
const response = () => ({set() {}, status(code) {this.code = code; return this;}, json(body) {this.body = body; return this;}, send() {}});
async function call(body) {const res = response(); await handleCalendarLinks({method: body ? 'POST' : 'GET', body, headers: {}}, res); return res;}
const SECRET = 'webcal://calendar.example.org/private-abc123/basic.ics';

test('adding a calendar checks it first, stores the address encrypted and never returns or logs it', async (t) => {
  const f = fixture(t, {'users/owner': {weatherCity: 'Denver'}, 'users/owner/cache/dashboard': {summary: {}}});
  const added = await call({action: 'add', url: SECRET, timeZone: NEW_YORK});
  assert.equal(added.code, 200); assert.equal(added.body.eventCount, 1);
  const {id, ...shown} = added.body.calendars[0];
  assert.match(id, /^[a-f0-9]{16}$/); assert.deepEqual(shown, {name: 'School', color: '#33b679', host: 'calendar.example.org', status: 'ok'});
  assert.equal(f.records.get('users/owner').weatherCity, 'Denver');
  assert.equal(f.records.has('users/owner/cache/dashboard'), false, 'The TV gets the new calendar on its next refresh');
  assert.doesNotMatch(JSON.stringify([...f.records]) + JSON.stringify(added.body) + f.logs.join(''), /private-abc123/);
  assert.match((await call({action: 'add', url: SECRET})).body.error, /already on your list/);
  const updated = await call({action: 'update', id, name: 'Maya’s school', color: '#8e24aa'});
  assert.equal(updated.body.calendars[0].name, 'Maya’s school'); assert.equal(updated.body.calendars[0].color, '#8e24aa');
  assert.equal((await call({action: 'update', id, name: 'x', color: 'red'})).code, 400);
  const removed = await call({action: 'remove', id});
  assert.deepEqual(removed.body.calendars, []); assert.equal(f.records.has(`users/owner/calendarCache/${id}`), false);
});
test('wrong addresses, unreadable pages, too many links and linked TVs are refused', async (t) => {
  const f = fixture(t);
  assert.match((await call({action: 'add', url: 'http://example.org/a.ics'})).body.error, /https:\/\/ or webcal/);
  f.source.text = '<html>Sign in</html>';
  const page = await call({action: 'add', url: SECRET}); assert.equal(page.code, 400); assert.match(page.body.error, /iCal or ICS address/);
  assert.equal(f.records.has('users/owner'), false);
  f.source.text = ics(event('UID:a\nSUMMARY:A\nDTSTART:20200101T000000Z'));
  for (let i = 0; i < links.MAX_CALENDAR_LINKS; i++) assert.equal((await call({action: 'add', url: `https://calendar.example.org/${i}.ics`})).code, 200);
  assert.match((await call({action: 'add', url: 'https://calendar.example.org/more.ics'})).body.error, /up to 8/);
  assert.equal(new Set((await call()).body.calendars.map((item) => item.color)).size, 8);
  t.mock.method(requestAuth, 'authenticatedIdentity', async () => ({userId: 'owner', owner: false, deviceId: 'd'}));
  assert.equal((await call()).code, 403);
});
test('events are reused for half an hour, survive an outage and clear when the link is removed', async (t) => {
  const f = fixture(t);
  await call({action: 'add', url: SECRET, timeZone: NEW_YORK});
  const read = async () => links.fetchLinkedCalendars('owner', (await database.getStoredUserTokens('owner')).calendarLinks, NEW_YORK);
  const first = await read();
  assert.equal(f.source.calls, 1); assert.equal(first[0].event.summary, 'Field trip'); assert.equal(first[0].calendar.summary, 'School');
  const cachePath = [...f.records.keys()].find((path) => path.includes('calendarCache'));
  f.records.set(cachePath, {...f.records.get(cachePath), fetchedAtMs: Date.now() - 3600000}); f.source.fail = true;
  assert.deepEqual(await read(), first); assert.equal((await call()).body.calendars[0].status, 'unavailable');
  assert.doesNotMatch(f.logs.join(''), /private-abc123/);
  f.records.set(cachePath, {...f.records.get(cachePath), fetchedAtMs: Date.now() - 8 * DAY});
  await assert.rejects(read(), /unavailable/);
  const stale = (await database.getStoredUserTokens('owner')).calendarLinks; f.source.fail = false;
  await call({action: 'remove', id: stale[0].id});
  await links.fetchLinkedCalendars('owner', stale, NEW_YORK);
  assert.equal(f.records.has(cachePath), false, 'A read that finishes after removal must not save events again');
});
test('linked events appear without a Google calendar', async () => {
  const start = new Date(Date.now() + 3600000).toISOString(); const end = new Date(Date.now() + 7200000).toISOString();
  const item = {calendar: {id: 'link-1', summary: 'School', backgroundColor: '#33b679'}, event: {id: 'a', iCalUID: 'same@x', summary: 'Recital', start: {dateTime: start}, end: {dateTime: end}}};
  const feed = await google.fetchCalendarEvents({}, [item], 'UTC');
  const all = [...feed.today, ...feed.upcoming];
  assert.equal(all[0].title, 'Recital'); assert.equal(all[0].category, 'School'); assert.equal(all[0].color, '#33b679');
});
test('an event Google already returned is not repeated, but other dates of it are kept', () => {
  const item = (iCalUID, dateTime) => ({calendar: {id: 'c'}, event: {iCalUID, start: {dateTime}}});
  const linked = [item('same@x', '2027-01-05T15:00:00Z'), item('same@x', '2027-01-12T15:00:00Z'), item('other@x', '2027-01-05T15:00:00Z')];
  assert.deepEqual(google.withoutDuplicates([item('same@x', '2027-01-05T10:00:00-05:00')], linked), linked.slice(1));
});
test('one broken link never holds back Google events, and links alone count as a connected calendar', async (t) => {
  const {fetchUserDashboard} = require('../lib/services/dashboardSummary');
  const stored = {google: {calendar: {refreshToken: 'x'}}, calendarLinks: [{id: 'a', name: 'School', color: '#33b679', url: SECRET}]};
  t.mock.method(database, 'getStoredUserTokens', async () => stored);
  t.mock.method(require('../lib/services/googleTasks'), 'fetchActiveTasks', async () => []);
  t.mock.method(require('../lib/services/weatherService'), 'fetchLocalWeather', async () => ({temp: '70°', condition: 'Clear'}));
  t.mock.method(require('../lib/services/mealSheet'), 'fetchMealPlan', async () => ({status: 'not_connected', items: []}));
  const read = t.mock.method(google, 'fetchCalendarEvents', async () => ({today: [], upcoming: []}));
  const linked = t.mock.method(links, 'fetchLinkedCalendars', async () => {throw new Error('offline');});
  assert.equal((await fetchUserDashboard('owner', NEW_YORK)).sources.calendar.status, 'ok');
  assert.deepEqual(read.mock.calls[0].arguments, [stored.google.calendar, [], NEW_YORK]);
  stored.google = {};
  assert.equal((await fetchUserDashboard('owner', NEW_YORK)).sources.calendar.status, 'unavailable');
  linked.mock.mockImplementation(async () => []);
  const summary = await fetchUserDashboard('owner', NEW_YORK);
  assert.equal(summary.sources.calendar.status, 'ok'); assert.equal(summary.sources.tasks.status, 'not_connected');
});
