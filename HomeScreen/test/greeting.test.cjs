const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('./loadPureModule.cjs');
const {useGreeting} = load(path.join(__dirname, '../src/components/dashboard/header/useGreeting.ts'));

test('the greeting follows the time of day and names nobody', () => {
  const expected = {0: 'Good night', 4: 'Good night', 5: 'Good morning', 11: 'Good morning', 12: 'Good afternoon',
    16: 'Good afternoon', 17: 'Good evening', 21: 'Good evening', 22: 'Good night'};
  for (const [hour, greeting] of Object.entries(expected)) assert.equal(useGreeting(Number(hour)).greeting, greeting);
});
