import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root = path.dirname(fileURLToPath(import.meta.url));
// Placeholder settings. The tests mock Firebase and every API request.
const fixtureEnv = {VITE_FIREBASE_API_KEY: 'fixture', VITE_FIREBASE_AUTH_DOMAIN: 'fixture.firebaseapp.com', VITE_FIREBASE_PROJECT_ID: 'fixture',
  VITE_FIREBASE_APP_ID: 'fixture', VITE_API_URL: 'https://us-central1-fixture.cloudfunctions.net'};
/** Serves the companion for its browser tests, which also cover features that version 1 leaves out. */
export default {
  root: path.resolve(root, '..'),
  define: Object.fromEntries(Object.entries(fixtureEnv).map(([name, value]) => [`import.meta.env.${name}`, JSON.stringify(value)])),
  plugins: [{name: 'feature-fixture', enforce: 'pre', resolveId(id) {
    if (/\/shared\/features$/.test(id)) return path.join(root, 'featuresFixture.ts');
  }}],
  server: {host: '127.0.0.1', port: 5173, strictPort: true, fs: {allow: ['../..']}},
};
