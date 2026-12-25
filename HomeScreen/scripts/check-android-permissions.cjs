// Compares the built release manifest, after every library is merged in, with the permissions the app needs.
const fs = require('node:fs');
const path = require('node:path');

const NEEDED = {
  'android.permission.INTERNET': 'weather, news and account data',
  'android.permission.ACCESS_NETWORK_STATE': 'the connection status in Settings',
  'android.permission.READ_TV_LISTINGS': 'Continue Watching, after the person agrees',
};
const BUILT = 'android/app/build/intermediates/merged_manifests/release/processReleaseManifest/AndroidManifest.xml';

function permissionReport(manifest) {
  const requested = [...manifest.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<uses-permission(?:-sdk-23)?\b[^>]*?android:name="([^"]+)"/g)].map((match) => match[1]);
  return {
    // androidx adds a private, signature-only permission named after the app itself.
    unexpected: [...new Set(requested)].filter((name) => !NEEDED[name] && !name.endsWith('.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION')),
    missing: Object.keys(NEEDED).filter((name) => !requested.includes(name)),
  };
}
module.exports = {permissionReport};

if (require.main === module) {
  const file = path.resolve(process.argv[2] || path.join(__dirname, '..', BUILT));
  if (!fs.existsSync(file)) {
    console.error(`No built release manifest at ${file}. Build the release first.`);
    process.exit(1);
  }
  const {unexpected, missing} = permissionReport(fs.readFileSync(file, 'utf8'));
  for (const name of unexpected) console.error(`Unexpected permission: ${name}. Block it in app.json, or add it to NEEDED with the reason.`);
  for (const name of missing) console.error(`Missing permission: ${name}, used for ${NEEDED[name]}.`);
  if (unexpected.length || missing.length) process.exit(1);
  console.log(`Release permissions: ${Object.keys(NEEDED).map((name) => name.split('.').pop()).join(', ')}`);
}
