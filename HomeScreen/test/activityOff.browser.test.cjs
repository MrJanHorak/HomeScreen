const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
let browser;
before(async () => {browser = await chromium.launch({headless: true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? {executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE} : {})});});
after(async () => {await browser?.close();});
async function open(t, url) {
  const page = await browser.newPage({viewport: {width: 960, height: 540}}); t.after(() => page.close());
  const errors = []; page.on('pageerror', (error) => errors.push(error.message)); t.after(() => assert.deepEqual(errors, []));
  await page.goto(url); return page;
}

test('version 1 setup hides activity cards and choices but keeps them in the saved design', async (t) => {
  const page = await open(t, 'http://127.0.0.1:5175/settings.html?noActivity');
  await page.locator('[data-appearance]').waitFor({state: 'attached'});
  const state = () => page.locator('[data-appearance]').textContent().then(JSON.parse);
  const shown = (appearance) => appearance.widgetLayout.widgets.filter((widget) => widget.visible).map((widget) => widget.kind);
  assert.deepEqual(shown(await state()), ['weather', 'poll']);
  await page.getByRole('button', {name: 'Cards tab', exact: true}).click();
  await page.getByText('2 of 6 cards shown', {exact: true}).waitFor();
  assert.equal(await page.getByRole('button', {name: /activity/i}).count(), 0);
  await page.getByRole('button', {name: 'Ambient tab', exact: true}).click();
  await page.getByRole('button', {name: 'Calendar', exact: true}).waitFor();
  assert.equal(await page.getByRole('button', {name: 'Activity', exact: true}).count(), 0);
  // A color change must not remove the activity card someone placed earlier.
  await page.getByRole('button', {name: 'Colors tab', exact: true}).click();
  await page.getByRole('button', {name: 'Forest', exact: true}).click();
  await page.waitForFunction(() => window.settingsFixture.writes.at(-1)?.palette === 'forest');
  assert.deepEqual(shown(await page.evaluate(() => window.settingsFixture.writes.at(-1))), ['weather', 'activity', 'poll']);
});
test('version 1 settings menu has no People section', async (t) => {
  for (const [query, count] of [['&noActivity', 0], ['', 1]]) {
    const page = await open(t, `http://127.0.0.1:5177/details.html?topic=settings${query}`);
    await page.getByRole('tab', {name: /^Themes/}).waitFor();
    assert.equal(await page.getByRole('tab', {name: /^People/}).count(), count);
  }
});
