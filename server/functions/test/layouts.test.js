const {test} = require('node:test');
const assert = require('node:assert/strict');
const {READY_LAYOUTS, rowLayoutCards} = require('../lib/utils/layouts');
const {validAppearance} = require('../lib/userAppearance');
const base = {palette: 'night', customAccent: '#38BDF8', background: 'photo', backgroundColor: '#0F172A'};

test('row layouts publish with all six cards and leave Activity as a hidden choice', () => {
  for (const id of ['balanced', 'agenda', 'calm']) {
    const cards = rowLayoutCards(id);
    assert.equal(READY_LAYOUTS[id].rows, id);
    assert.equal(new Set(cards.map((card) => card.id)).size, 6);
    assert.equal(cards.find((card) => card.id === 'activity').visible, false);
    assert.ok(validAppearance({...base, layout: id, cards}));
  }
  assert.deepEqual(rowLayoutCards('balanced').filter((card) => card.visible).map((card) => card.id), ['weather', 'schedule', 'todo', 'media', 'meal']);
});
test('the parked Wellness layout still validates for designs that were saved with it', () => {
  assert.equal('wellness' in READY_LAYOUTS, false);
  assert.ok(validAppearance({...base, layout: 'wellness', cards: rowLayoutCards('wellness')}));
});
