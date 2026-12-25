const {test} = require('node:test');
const assert = require('node:assert/strict');
const load = require('./loadPureModule.cjs');
const {createTaskCompletion, UNDO_MS} = load('src/services/taskCompletion.ts');
const task = {id: 'a', tasklistId: 'home', title: 'Water the garden', due: null};
const settle = () => new Promise((resolve) => setImmediate(resolve));

function setup(t, send = async () => undefined) {
  t.mock.timers.enable({apis: ['setTimeout', 'Date']});
  const sent = [], failed = []; let states = {};
  const completion = createTaskCompletion({send: (item) => {sent.push(item.id); return send(item);}, changed: (next) => {states = next;}, failed: (item) => failed.push(item.title)});
  return {completion, sent, failed, get states() {return states;}};
}
test('nothing is sent until the undo time has passed, and only once', async (t) => {
  const s = setup(t);
  s.completion.complete(task); s.completion.complete(task);
  assert.deepEqual(s.states, {'home:a': 'undo'});
  t.mock.timers.tick(UNDO_MS - 1); assert.deepEqual(s.sent, []);
  t.mock.timers.tick(1); assert.deepEqual(s.states, {'home:a': 'sending'}); s.completion.undo(task);
  await settle(); assert.deepEqual(s.sent, ['a']); assert.deepEqual(s.states, {'home:a': 'done'});
});
test('undo keeps the task and never contacts Google; it can be completed again', async (t) => {
  const s = setup(t);
  s.completion.complete(task); t.mock.timers.tick(UNDO_MS - 1); s.completion.undo(task);
  t.mock.timers.tick(UNDO_MS); await settle();
  assert.deepEqual(s.states, {}); assert.deepEqual(s.sent, []);
  s.completion.complete(task); t.mock.timers.tick(UNDO_MS); await settle(); assert.deepEqual(s.sent, ['a']);
});
test('a failed change puts the task back and says which one', async (t) => {
  const s = setup(t, async () => {throw new Error('offline');});
  s.completion.complete(task); t.mock.timers.tick(UNDO_MS); await settle();
  assert.deepEqual(s.states, {}); assert.deepEqual(s.failed, ['Water the garden']);
});
test('tasks in different lists with the same id stay apart', async (t) => {
  const s = setup(t); const other = {...task, tasklistId: 'work'};
  s.completion.complete(task); s.completion.complete(other); s.completion.undo(task);
  assert.deepEqual(s.states, {'work:a': 'undo'});
});
test('leaving the app sends at once, while signing out cancels', async (t) => {
  const s = setup(t);
  s.completion.complete(task); s.completion.flush(); await settle(); assert.deepEqual(s.sent, ['a']);
  t.mock.timers.tick(UNDO_MS); await settle(); assert.deepEqual(s.sent, ['a']);
  s.completion.complete({...task, id: 'b'}); s.completion.dispose(); t.mock.timers.tick(UNDO_MS); await settle();
  assert.deepEqual(s.sent, ['a']);
});
test('a completed task is remembered until Google has had time to catch up', async (t) => {
  const s = setup(t);
  s.completion.complete(task); t.mock.timers.tick(UNDO_MS); await settle();
  s.completion.refreshed(); assert.deepEqual(s.states, {'home:a': 'done'});
  t.mock.timers.tick(30001); s.completion.refreshed(); assert.deepEqual(s.states, {});
});
