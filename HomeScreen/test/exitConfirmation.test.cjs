const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function render(props) {
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/components/layout/ExitConfirmationModal.tsx'), 'utf8'), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true},
  }).outputText;
  const element = (type, value) => ({type, props: value});
  const colors = new Proxy({}, {get: () => '#000000'});
  const imports = {
    react: {useState: (value) => [value, () => {}]},
    'react/jsx-runtime': {jsx: element, jsxs: element},
    'react-native': {Modal: 'Modal', View: 'View', StyleSheet: {create: (styles) => styles}},
    '../shared/NarratedPressable': {default: 'Pressable', __esModule: true},
    '../shared/ReadingText': {default: 'Text', __esModule: true},
    '../../theme/ThemeContext': {useTheme: () => ({colors})},
    '../../accessibility/MotionContext': {useMotion: () => ({reduced: false})},
  };
  const module = {exports: {}};
  new Function('module', 'exports', 'require', code)(module, module.exports, (name) => imports[name]);
  return module.exports.default(props);
}
function find(node, match, found = []) {
  if (Array.isArray(node)) node.forEach((child) => find(child, match, found));
  else if (node?.props) {if (match(node)) found.push(node); find(node.props.children, match, found);}
  return found;
}

test('a second Back leaves the app instead of closing the exit question', () => {
  const calls = [];
  const modal = render({visible: true, onCancel: () => calls.push('stay'), onExit: () => calls.push('exit')});
  assert.equal(modal.type, 'Modal');
  modal.props.onRequestClose();
  assert.deepEqual(calls, ['exit']);
});

test('Select still stays by default, so an accidental Back is easy to undo', () => {
  const calls = [];
  const modal = render({visible: true, onCancel: () => calls.push('stay'), onExit: () => calls.push('exit')});
  const buttons = find(modal, (node) => node.type === 'Pressable');
  const preferred = buttons.filter((button) => button.props.hasTVPreferredFocus);
  assert.equal(buttons.length, 2);
  assert.equal(preferred.length, 1);
  preferred[0].props.onPress();
  assert.deepEqual(calls, ['stay']);
});
