const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
let browser;
before(async () => {browser = await chromium.launch({headless: true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? {executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE} : {})});});
after(async () => {await browser?.close();});

for (const width of [960, 1920]) test(`themes and card looks apply with the remote and keep the layout: ${width}`, async (t) => {
  const page = await browser.newPage({viewport: {width, height: width * 9 / 16}}); t.after(() => page.close());
  const errors = []; page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('http://127.0.0.1:5175/settings.html');
  await page.locator('[data-appearance]').waitFor({state: 'attached'});
  const state = () => page.locator('[data-appearance]').textContent().then(JSON.parse);
  const press = async (name) => {await page.getByRole('button', {name}).focus(); await page.keyboard.press('Enter');};
  const initial = await state();
  await page.getByRole('button', {name: 'Themes tab'}).click();
  assert.equal(await page.getByTestId('layout-preview').count(), 6);
  for (const [name, font, card] of [[/^Aurora/, 'nunito', 'glass'], [/^Garden/, 'nunito', 'gradient'], [/^Studio/, 'grotesk', 'outline'], [/^Playroom/, 'fredoka', 'solid']]) {
    await press(name);
    const next = await state();
    assert.equal(next.look.font, font); assert.equal(next.look.card, card);
    assert.deepEqual(next.widgetLayout, initial.widgetLayout); assert.deepEqual(next.reading, initial.reading);
    assert.match(await page.getByRole('button', {name}).textContent(), /✓/);
  }
  await page.waitForFunction(() => window.settingsFixture.writes.at(-1)?.look?.font === 'fredoka' && document.fonts.check('24px FredokaBold'));
  await page.screenshot({path: `../artifacts/themes-settings-${width}.png`});
  await page.getByRole('button', {name: 'Colors tab'}).click();
  await press(/^No card/); await press('Square');
  assert.equal((await state()).look.card, 'none'); assert.equal((await state()).look.radius, 4);
  assert.notEqual((await state()).look.surface, null);
  await press('Forest');
  assert.equal((await state()).look.surface, null, 'A theme card color must not carry into another palette');
  await page.getByRole('button', {name: 'Themes tab'}).click();
  assert.doesNotMatch(await page.getByRole('button', {name: /^Playroom/}).textContent(), /✓/);
  assert.deepEqual(errors, []);
});

test('each card look draws its own surface, and focus stays obvious without a card', async (t) => {
  const page = await browser.newPage({viewport: {width: 1280, height: 720}}); t.after(() => page.close());
  const errors = []; page.on('pageerror', (error) => errors.push(error.message));
  const open = (look) => page.goto(`http://127.0.0.1:5174/themes.html?appearance=${encodeURIComponent(JSON.stringify({look}))}`);
  const card = page.getByRole('button', {name: 'Meals. Open details', exact: true});
  const style = (key) => card.evaluate((el, name) => getComputedStyle(el)[name], key);
  await open({}); await card.waitFor();
  const glass = await style('backgroundColor');
  assert.equal(await page.getByTestId('gradient-fill').count(), 0);
  await open({card: 'solid', radius: 4}); await card.waitFor();
  assert.notEqual(await style('backgroundColor'), glass); assert.equal(await style('borderRadius'), '4px');
  await open({card: 'gradient'}); await card.waitFor();
  assert.equal(await page.getByTestId('gradient-fill').count(), 5);
  await open({card: 'none'}); await card.waitFor();
  assert.equal(await style('backgroundColor'), 'rgba(0, 0, 0, 0)');
  await card.focus(); await page.waitForTimeout(400);
  assert.equal(await style('borderColor'), 'rgb(56, 189, 248)'); assert.equal(await style('backgroundColor'), 'rgb(51, 65, 85)');
  assert.deepEqual(errors, []);
});
