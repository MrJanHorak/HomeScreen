const {test} = require('node:test');
const assert = require('node:assert/strict');
const {permissionReport} = require('../scripts/check-android-permissions.cjs');
const {android} = require('../app.json').expo;
const manifest = (...names) => `<manifest>${names.map((name) => `\n    <uses-permission\n        android:name="${name}"\n        android:maxSdkVersion="32" />`).join('')}</manifest>`;
const needed = ['INTERNET', 'ACCESS_NETWORK_STATE', 'READ_TV_LISTINGS'].map((name) => `android.permission.${name}`);

test('the release check accepts what the app needs and names anything else', () => {
  const own = 'com.example.tv.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION';
  assert.deepEqual(permissionReport(manifest(...needed, own)), {unexpected: [], missing: []});
  assert.deepEqual(permissionReport(manifest(...needed, 'android.permission.CAMERA', 'android.permission.CAMERA')).unexpected, ['android.permission.CAMERA']);
  assert.deepEqual(permissionReport(manifest(needed[0], needed[1])).missing, [needed[2]]);
  assert.deepEqual(permissionReport(`${manifest(...needed)}<!-- <uses-permission android:name="android.permission.CAMERA" /> -->`).unexpected, []);
});
test('no permission is both needed and blocked', () => {
  const {unexpected} = permissionReport(manifest(...android.blockedPermissions));
  assert.deepEqual(unexpected, android.blockedPermissions);
  assert.ok(android.permissions.every((name) => !android.blockedPermissions.includes(name)));
});
