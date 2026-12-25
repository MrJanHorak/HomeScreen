const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const load = require('./loadPureModule.cjs');
const {accentTint, themeForPalette} = load(path.resolve(__dirname, '../src/theme/tvTheme.ts'));

test('highlights use the accent of the chosen palette and keep the default look unchanged', () => {
  assert.equal(accentTint(themeForPalette('night'), 0.25), 'rgba(56, 189, 248, 0.25)');
  assert.equal(accentTint(themeForPalette('forest'), 0.2), 'rgba(134, 227, 187, 0.2)');
  assert.equal(accentTint(themeForPalette('custom', '#FFB86B'), 0.1), 'rgba(255, 184, 107, 0.1)');
});
test('components do not hard-code the default blue highlight', () => {
  const root = path.resolve(__dirname, '../src/components');
  const files = fs.readdirSync(root, {recursive: true}).filter((file) => file.endsWith('.tsx'));
  assert.ok(files.length > 50);
  assert.deepEqual(files.filter((file) => /rgba\(56, ?189, ?248/.test(fs.readFileSync(path.join(root, file), 'utf8'))), []);
});
