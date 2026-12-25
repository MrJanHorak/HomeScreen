const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
let browser;
before(async () => {browser = await chromium.launch({headless: true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? {executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE} : {})});});
after(async () => {await browser?.close();});
const CARDS = {balanced: 5, agenda: 4, calm: 4, calendar: 4, photo: 3, movie: 4, kitchen: 4, side: 3, paper: 5};

for (const width of [960, 1920]) test(`every ready-made layout keeps its cards and their content in bounds at ${width}`, async (t) => {
  const page = await browser.newPage({viewport: {width, height: width * 9 / 16}}); t.after(() => page.close());
  const errors = []; page.on('pageerror', (error) => errors.push(error.message));
  for (const font of ['system', 'opendyslexic']) for (const [id, count] of Object.entries(CARDS)) {
    const appearance = font === 'system' ? {} : {reading: {font, colors: 'theme', textColor: null, weight: 'standard', spacing: 'relaxed'}};
    await page.goto(`http://127.0.0.1:5174/themes.html?poll&layout=${id}&appearance=${encodeURIComponent(JSON.stringify(appearance))}`);
    await page.locator('[data-testid^="adaptive-weather"]').first().waitFor();
    await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(250);
    const cards = await page.evaluate(() => [...document.querySelectorAll('[role="button"][aria-label*="Open"]')].filter((el) => /details|poll|stories/.test(el.getAttribute('aria-label'))).map((el) => {
      const box = el.getBoundingClientRect();
      const outside = [...el.querySelectorAll('*')].filter((node) => node.children.length === 0 && node.textContent.trim()).filter((node) => {
        const r = node.getBoundingClientRect(); return r.bottom > box.bottom + 1 || r.right > box.right + 1 || r.left < box.left - 1;
      }).map((node) => node.textContent);
      return {label: el.getAttribute('aria-label'), x: box.x, y: box.y, right: box.right, bottom: box.bottom, outside};
    }));
    assert.equal(cards.length, count, `${id}: ${cards.map((card) => card.label)}`);
    assert.deepEqual(cards.filter((card) => card.outside.length || card.x < 0 || card.right > width || card.bottom > width * 9 / 16), [], `${id} ${font}`);
    cards.forEach((a, i) => cards.slice(i + 1).forEach((b) => assert.ok(a.right <= b.x + 1 || b.right <= a.x + 1 || a.bottom <= b.y + 1 || b.bottom <= a.y + 1, `${id}: ${a.label} overlaps ${b.label}`)));
  }
  assert.deepEqual(errors, []);
});

for (const width of [960, 1920]) test(`layouts apply with the remote and keep colors, fonts and hidden cards: ${width}`, async (t) => {
  const page = await browser.newPage({viewport: {width, height: width * 9 / 16}}); t.after(() => page.close());
  const errors = []; page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('http://127.0.0.1:5175/settings.html');
  await page.locator('[data-appearance]').waitFor({state: 'attached'});
  const state = () => page.locator('[data-appearance]').textContent().then(JSON.parse);
  const initial = await state();
  await page.getByRole('button', {name: 'Layout tab'}).click();
  const names = {movie: /^Movie night/, kitchen: /^Kitchen/, paper: /^Morning paper/, calm: /^Calm/};
  for (const [id, name] of Object.entries(names)) {
    await page.getByRole('button', {name}).focus(); await page.keyboard.press('Enter');
    const next = await state();
    assert.equal(next.widgetLayout.widgets.filter((widget) => widget.visible).length, CARDS[id]);
    assert.equal(next.widgetLayout.grid === null, id === 'calm');
    for (const widget of initial.widgetLayout.widgets) assert.ok(next.widgetLayout.widgets.some((item) => item.id === widget.id));
    for (const key of ['palette', 'look', 'reading', 'background', 'ambient']) assert.deepEqual(next[key], initial[key]);
    const text = await page.getByRole('button', {name}).textContent(); assert.match(text, /✓/);
  }
  await page.waitForFunction(() => window.settingsFixture.writes.at(-1)?.layout === 'calm');
  // After trying several layouts, the original arrangement is still one choice away.
  const own = page.getByRole('button', {name: /^My arrangement/});
  await own.focus(); await page.keyboard.press('Enter');
  assert.deepEqual((await state()).widgetLayout, initial.widgetLayout); assert.deepEqual((await state()).cards, initial.cards);
  assert.match(await own.textContent(), /✓/); assert.equal(await own.evaluate((el) => el === document.activeElement), true);
  await page.getByRole('button', {name: /^Kitchen/}).focus(); await page.keyboard.press('Enter');
  await page.screenshot({path: `../artifacts/layouts-settings-${width}.png`});
  assert.deepEqual(errors, []);
});
