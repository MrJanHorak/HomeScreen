const {test} = require('node:test');
const assert = require('node:assert/strict');
const {THEMES, applyTheme, currentTheme, clearCardStyles, styledCardCount} = require('../lib/utils/themes');
const {surfaceColors, cardLookColors, normalizeLook, mixColors, validLook} = require('../lib/utils/look');
const {contrastRatio, DYSLEXIA_READING} = require('../lib/utils/reading');
const {widgetsFromLegacy} = require('../lib/utils/widgets');
const {validAppearance} = require('../lib/userAppearance');
const cards = ['weather', 'schedule', 'activity', 'media', 'meal', 'todo'].map((id) => ({id, visible: true, size: 'standard'}));
const base = {layout: 'balanced', palette: 'night', customAccent: '#38BDF8', background: 'photo', backgroundColor: '#0F172A', backgroundZoom: 1.2,
  cards, grid: null, cardStyles: {}, reading: DYSLEXIA_READING, look: normalizeLook(null)};
const ids = Object.keys(THEMES);

test('every theme publishes, is recognized as current, and changes nothing outside the look', () => {
  assert.equal(ids.length, 6); assert.equal(currentTheme(base), null);
  for (const id of ids) {
    const themed = applyTheme(base, id);
    assert.ok(validAppearance(themed), id); assert.ok(validLook(themed.look)); assert.equal(currentTheme(themed), id);
    for (const key of ['layout', 'cards', 'grid', 'cardStyles', 'reading', 'backgroundZoom']) assert.equal(themed[key], base[key], `${id} ${key}`);
    assert.equal(currentTheme({...themed, customAccent: '#123456'}), null);
    assert.equal(currentTheme({...themed, look: {...themed.look, font: 'system'}}), null);
    assert.notEqual(themed.look, THEMES[id].look);
  }
});
test('the photo theme keeps a chosen Google photo, and other themes replace it', () => {
  assert.equal(applyTheme({...base, background: 'google-photo'}, 'gallery').background, 'google-photo');
  assert.equal(currentTheme(applyTheme({...base, background: 'google-photo'}, 'gallery')), 'gallery');
  assert.equal(applyTheme({...base, background: 'solid'}, 'gallery').background, 'photo');
  assert.equal(applyTheme({...base, background: 'google-photo'}, 'aurora').background, 'solid');
});
test('text and accents are readable on every theme surface, focused card and background', () => {
  for (const id of ids) {
    const theme = THEMES[id], colors = surfaceColors(theme.look.surface, theme.backgroundColor);
    const shell = cardLookColors(theme.look.card, colors.surface, theme.accent);
    const surfaces = [colors.surface, colors.surfaceFocused, theme.backgroundColor, theme.look.blend, ...(shell?.gradient || [])].filter(Boolean);
    if (theme.background === 'photo') surfaces.push(mixColors(theme.backgroundColor, '#FFFFFF', .22));
    for (const surface of surfaces) for (const ink of ['#F8FAFC', colors.textSecondary, theme.accent]) {
      assert.ok(contrastRatio(ink, surface) >= 4.5, `${id}: ${ink} on ${surface} is ${contrastRatio(ink, surface).toFixed(2)}`);
    }
  }
});
test('a very bright card color is darkened until text is readable', () => {
  const {surface, surfaceFocused, textSecondary} = surfaceColors('#FFFFFF', '#0F172A');
  assert.notEqual(surface, '#FFFFFF');
  for (const ink of ['#F8FAFC', textSecondary]) assert.ok(contrastRatio(ink, surfaceFocused) >= 4.5);
});
test('clearing card styles keeps the layout and feeds, and leaves the original unchanged', () => {
  const cardStyles = {meal: {backgroundColor: '#112233', opacity: .8}};
  const legacy = {...base, cardStyles};
  assert.equal(styledCardCount(legacy), 1); assert.deepEqual(clearCardStyles(legacy).cardStyles, {});
  const widgets = {...legacy, layout: 'custom', widgetLayout: widgetsFromLegacy(cards, null, cardStyles)};
  assert.equal(styledCardCount(widgets), 1);
  const cleared = clearCardStyles(widgets);
  assert.equal(styledCardCount(cleared), 0); assert.deepEqual(cleared.cardStyles, {}); assert.ok(validAppearance(cleared));
  assert.deepEqual(cleared.widgetLayout.widgets.map((widget) => widget.id), widgets.widgetLayout.widgets.map((widget) => widget.id));
  assert.equal(styledCardCount(widgets), 1);
});
