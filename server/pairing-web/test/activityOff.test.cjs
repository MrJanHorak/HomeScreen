const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
let browser;
before(async () => {browser = await chromium.launch({headless: true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? {executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE} : {})});});
after(async () => {await browser?.close();});
const url = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:5173';
async function open(t, path) {
  const page = await browser.newPage(); t.after(() => page.close());
  await page.route('**/*', (route) => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
  const activity = `activity_${'c'.repeat(32)}`;
  const cards = ['weather', 'schedule', 'activity', 'media', 'meal', 'todo'].map((id) => ({id, visible: id === 'weather' || id === 'activity', size: 'standard'}));
  const appearance = {layout: 'custom', palette: 'night', customAccent: '#38BDF8', background: 'photo', backgroundColor: '#0F172A', backgroundZoom: 1.05, cards, grid: null, cardStyles: {},
    widgetLayout: {version: 1, grid: null, widgets: [...cards.map((card) => ({...card, kind: card.id})), {id: activity, kind: 'activity', personId: 'c'.repeat(32), visible: true, size: 'standard'}]}};
  await page.route('**/__fixture-api/**', (route) => route.fulfill({json: route.request().url().endsWith('/polls') ? {templates: [], rounds: [], devices: []} :
    {appearance, updatedAtMs: 1, library: {updatedAtMs: 0, designs: [], draft: null}, history: [], photos: [], people: []}}));
  await page.goto(`${url}${path}`); return page;
}
test('version 1 pages never mention activity, People or goals', async (t) => {
  for (const path of ['/pair', '/settings', '/account', '/dashboard', '/people']) {
    const page = await open(t, `${path}?noActivity`);
    await page.locator('.site-nav').waitFor({state: 'attached'});
    const text = await page.evaluate(() => {document.querySelectorAll('[hidden]').forEach((el) => el.remove()); return document.body.textContent;});
    assert.doesNotMatch(text, /activity|\bPeople\b|goals|Google Fit/i, path);
  }
});
test('version 1 studio hides activity cards and choices', async (t) => {
  const page = await open(t, '/test/studio.html?noActivity');
  await page.locator('.widget-canvas .widget-tile').first().waitFor();
  assert.deepEqual(await page.locator('.widget-canvas [data-widget-id]').evaluateAll((tiles) => tiles.map((tile) => tile.dataset.widgetId)), ['weather']);
  assert.equal(await page.locator('.widget-row').count(), 5);
  assert.equal(await page.locator('[data-info="activity"]').count(), 0);
  assert.equal(await page.getByText(/person’s activity/i).count(), 0);
});
