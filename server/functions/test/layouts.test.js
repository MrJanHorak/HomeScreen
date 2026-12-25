const {test} = require('node:test');
const assert = require('node:assert/strict');
const {READY_LAYOUTS, rowLayoutCards, applyLayout, currentLayout, withoutActivity, guestLayout, connectedLayout} = require('../lib/utils/layouts');
const {validAppearance} = require('../lib/userAppearance');
const {applyTheme} = require('../lib/utils/themes');
const {DEFAULT_READING} = require('../lib/utils/reading');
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

const look = {palette: 'custom', customAccent: '#FFB86B', background: 'solid', backgroundColor: '#1C100C', reading: DEFAULT_READING, look: applyTheme({}, 'fireside').look};
const legacy = {...look, layout: 'balanced', cards: rowLayoutCards('balanced'), grid: null, cardStyles: {meal: {backgroundColor: '#112233', opacity: .8}}};
const poll = {id: `poll_${'a'.repeat(32)}`, kind: 'poll', roundId: 'b'.repeat(32), visible: false, size: 'standard', accent: '#FF0000'};
const feed = {id: `feed_${'c'.repeat(32)}`, kind: 'feed', feed: {url: 'https://news.example.org/rss', title: 'Local', itemCount: 3}, visible: true, size: 'standard'};
const person = {id: `activity_${'d'.repeat(32)}`, kind: 'activity', personId: 'd'.repeat(32), visible: true, size: 'wide'};
const own = {...legacy, layout: 'custom', widgetLayout: {version: 1, grid: null, widgets: [
  ...legacy.cards.map((card) => ({...card, kind: card.id, visible: card.id === 'activity', ...(card.id === 'meal' && {style: legacy.cardStyles.meal})})), poll, feed, person]}};
const ids = Object.keys(READY_LAYOUTS);
const shown = (appearance) => appearance.widgetLayout.widgets.filter((widget) => widget.visible).map((widget) => widget.kind).sort();

test('every layout publishes, is recognized as current, and changes nothing but the arrangement', () => {
  assert.equal(ids.length, 9);
  for (const start of [legacy, own]) for (const id of ids) {
    const next = applyLayout(start, id);
    assert.ok(validAppearance(next), id); assert.equal(currentLayout(next), id);
    assert.deepEqual(applyLayout(next, id), next, `${id} is stable when chosen again`);
    for (const key of Object.keys(look)) assert.equal(next[key], start[key], `${id} ${key}`);
    assert.equal(next.widgetLayout.widgets.some((widget) => widget.visible && widget.kind === 'activity'), false);
    assert.deepEqual(next.widgetLayout.widgets.find((widget) => widget.id === 'meal').style, legacy.cardStyles.meal);
  }
  assert.equal(currentLayout(legacy), 'balanced'); assert.equal(currentLayout(own), null);
});
test('choosing a layout hides extra cards without removing or editing them', () => {
  const before = structuredClone(own);
  const next = applyLayout(own, 'photo');
  for (const widget of [poll, feed, person]) assert.deepEqual(next.widgetLayout.widgets.find((item) => item.id === widget.id), {...widget, visible: false});
  assert.deepEqual(own, before);
});
test('Movie night uses an existing poll and falls back to the schedule', () => {
  assert.deepEqual(shown(applyLayout(own, 'movie')), ['meal', 'media', 'poll', 'weather']);
  assert.deepEqual(shown(applyLayout(legacy, 'movie')), ['meal', 'media', 'schedule', 'weather']);
  assert.equal(applyLayout(own, 'movie').widgetLayout.widgets.find((widget) => widget.kind === 'poll').accent, '#FF0000');
});
test('Morning paper keeps an existing feed and otherwise adds one starter feed only once', () => {
  const feeds = (appearance) => appearance.widgetLayout.widgets.filter((widget) => widget.kind === 'feed');
  assert.deepEqual(feeds(applyLayout(own, 'paper')), [feed]);
  const added = applyLayout(legacy, 'paper');
  assert.equal(feeds(added).length, 1);
  assert.equal(feeds(applyLayout(applyLayout(added, 'calm'), 'paper')).length, 1);
  const full = {...own, widgetLayout: {version: 1, grid: null, widgets: Array.from({length: 24}, (_, i) => ({...poll, id: `poll_${String(i).padStart(32, '0')}`, visible: i === 0}))}};
  assert.equal(applyLayout(full, 'paper'), full, 'A full card list is left alone');
});
test('moving any card ends the match with a ready-made layout', () => {
  const next = structuredClone(applyLayout(legacy, 'kitchen'));
  assert.equal(currentLayout(next), 'kitchen');
  next.widgetLayout.grid.items[3].width = 3;
  assert.equal(currentLayout(next), null);
});
test('switching Activity off hides its cards everywhere without editing the saved design', () => {
  const row = {...legacy, cards: legacy.cards.map((card) => ({...card, visible: true}))};
  assert.equal(withoutActivity(legacy), legacy, 'Nothing to hide keeps the same object');
  const cards = withoutActivity(row);
  assert.equal(cards.cards.find((card) => card.id === 'activity').visible, false); assert.ok(validAppearance(cards));
  assert.equal(row.cards.find((card) => card.id === 'activity').visible, true);
  const grid = {version: 1, columns: 12, rows: 6, items: [{id: 'weather', x: 0, y: 0, width: 4, height: 2}, {id: 'activity', x: 4, y: 0, width: 4, height: 2}, {id: person.id, x: 8, y: 0, width: 4, height: 2}]};
  const widgets = [...rowLayoutCards('wellness').map((card) => ({...card, kind: card.id, visible: ['weather', 'activity'].includes(card.id)})), person];
  const mixed = {...legacy, layout: 'custom', widgetLayout: {version: 1, widgets, grid}}; const before = structuredClone(mixed);
  const next = withoutActivity(mixed);
  assert.deepEqual(next.widgetLayout.grid.items.map((item) => item.id), ['weather']); assert.deepEqual(shown(next), ['weather']);
  assert.ok(validAppearance(next)); assert.deepEqual(mixed, before);
  assert.equal(next.widgetLayout.widgets.length, widgets.length);
});
test('a design showing only Activity falls back to a full dashboard', () => {
  const only = {...own, widgetLayout: {...own.widgetLayout, widgets: own.widgetLayout.widgets.map((widget) => ({...widget, visible: widget.kind === 'activity'}))}};
  const next = withoutActivity(only);
  assert.equal(currentLayout(next), 'balanced'); assert.ok(validAppearance(next));
});
test('a TV without an account starts with cards that work at once', () => {
  const start = guestLayout(legacy);
  assert.deepEqual(shown(start), ['feed', 'media', 'weather']); assert.ok(validAppearance(start));
  assert.equal(start.palette, legacy.palette); assert.equal(currentLayout(start), null);
});
test('connecting brings in the calendar only while the starting layout is untouched', () => {
  const start = guestLayout(legacy);
  const news = {...start, palette: 'forest', widgetLayout: {...start.widgetLayout, widgets: start.widgetLayout.widgets.map((widget) => widget.kind === 'feed' ? {...widget, feed: {...widget.feed, title: 'My news'}} : widget)}};
  const next = connectedLayout(news);
  assert.equal(currentLayout(next), 'paper'); assert.equal(next.palette, 'forest'); assert.ok(validAppearance(next));
  assert.equal(next.widgetLayout.widgets.find((widget) => widget.kind === 'feed').feed.title, 'My news');
  for (const kept of [applyLayout(start, 'side'), own, legacy]) assert.equal(connectedLayout(kept), kept);
  const moved = structuredClone(start); moved.widgetLayout.grid.items[1].width = 4;
  assert.equal(connectedLayout(moved), moved);
});
