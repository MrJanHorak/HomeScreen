const {test} = require('node:test');
const assert = require('node:assert/strict');
const {validLook, normalizeLook, displayFont, DEFAULT_LOOK, LOOK_FONTS} = require('../lib/utils/look');
const {DEFAULT_READING, DYSLEXIA_READING} = require('../lib/utils/reading');
const {validAppearance, handleUserAppearance} = require('../lib/userAppearance');
const base = {layout: 'balanced', palette: 'night', customAccent: '#38BDF8', background: 'photo', backgroundColor: '#0F172A',
  cards: ['weather', 'schedule', 'activity', 'media', 'meal', 'todo'].map((id) => ({id, visible: true, size: 'standard'}))};

test('look settings are optional, accept every listed font and reject anything else', () => {
  assert.ok(validAppearance(base)); assert.ok(validAppearance({...base, look: {}}));
  for (const font of Object.keys(LOOK_FONTS)) assert.ok(validAppearance({...base, look: {font}}));
  for (const look of [null, [], 'nunito', {font: 'Arial'}, {font: 'toString'}, {font: null}, {css: 'x'}]) {
    assert.equal(validAppearance({...base, look}), false, JSON.stringify(look));
  }
});
test('normalizing keeps recognized choices beside unknown ones and never shares the defaults', () => {
  assert.deepEqual(normalizeLook(undefined), DEFAULT_LOOK);
  assert.notEqual(normalizeLook(undefined), DEFAULT_LOOK);
  assert.equal(normalizeLook({font: 'lora', future: true}).font, 'lora');
  assert.equal('future' in normalizeLook({future: true}), false);
  assert.ok(validLook(normalizeLook({font: 'unknown'})));
});
test('OpenDyslexic always wins over a decorative font', () => {
  assert.equal(displayFont(DYSLEXIA_READING, {...DEFAULT_LOOK, font: 'lora'}).native, 'OpenDyslexic');
  assert.equal(displayFont(DEFAULT_READING, {...DEFAULT_LOOK, font: 'lora'}).native, 'Lora');
  assert.equal(displayFont(DEFAULT_READING, DEFAULT_LOOK).native, null);
});
test('an older TV cannot erase the look when it saves another setting', async (t) => {
  const {auth, db} = require('../lib/utils/db');
  let stored = {appearance: {...base, look: {font: 'fredoka'}}, updatedAtMs: 1};
  const ref = {}, historyRef = {};
  t.mock.method(auth, 'verifyIdToken', async () => ({uid: 'owner', firebase: {sign_in_provider: 'google.com'}}));
  t.mock.method(db, 'collection', () => ({doc: () => ({collection: () => ({doc: (id) => id === 'history' ? historyRef : ref})})}));
  t.mock.method(db, 'runTransaction', async (callback) => callback({get: async (target) => ({data: () => target === ref ? stored : undefined}), set: (target, value) => {if (target === ref) stored = value;}}));
  const res = {code: 0, set() {}, status(code) {this.code = code; return this;}, json() {}};
  const req = (appearance) => ({method: 'PUT', headers: {authorization: 'Bearer test'}, body: {appearance}});
  await handleUserAppearance(req({...base, customAccent: '#AABBCC'}), res);
  assert.equal(res.code, 200); assert.deepEqual(stored.appearance.look, {font: 'fredoka'});
  await handleUserAppearance(req({...base, look: {font: 'system'}}), res);
  assert.equal(res.code, 200); assert.deepEqual(stored.appearance.look, {font: 'system'});
});
