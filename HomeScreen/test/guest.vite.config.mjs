import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root = path.dirname(fileURLToPath(import.meta.url));
export default {
  root, esbuild: {jsx: 'automatic'},
  define: {global: 'globalThis', __DEV__: 'false', 'process.env.EXPO_PUBLIC_API_URL': JSON.stringify('https://api.example.test'),
    'process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID': JSON.stringify('guest-fixture'), 'process.env.EXPO_PUBLIC_PAIRING_URL': JSON.stringify('https://example.com')},
  optimizeDeps: {entries: ['guest.html'], rolldownOptions: {moduleTypes: {'.js': 'jsx'}, resolve: {extensions: ['.web.ts', '.web.tsx', '.web.js', '.js', '.mjs', '.ts', '.tsx', '.json']}}},
  cacheDir: 'node_modules/.vite-guest',
  resolve: {extensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.js', '.json'], alias: {
    'react-native': path.join(root, 'guestNative.ts'),
    'react-native-svg': path.resolve(root, '../node_modules/react-native-svg/lib/module/ReactNativeSVG.web.js'),
    '@expo/vector-icons': path.join(root, 'fixtureIcons.tsx'),
  }},
  plugins: [{name: 'metro-assets', enforce: 'pre', transform: (code, id) => /\/(App|src\/.*)\.tsx?$/.test(id) && code.includes('require(') ?
    code.replace(/require\(('[^']+\.\w+')\)/g, 'new URL($1, import.meta.url).href') : null}, {name: 'guest-fixtures', enforce: 'pre', resolveId(id) {
    if (/\/hooks\/useCompactTVLayout$/.test(id)) return path.join(root, 'compactFixture.ts');
    if (id === 'expo') return path.join(root, 'nativeModuleFixture.ts');
    if (/\/config\/features$/.test(id)) return path.join(root, 'featuresFixture.ts');
    if (id === './speechDriver') return path.resolve(root, '../src/accessibility/speechDriver.web.ts');
    if (id === './narrationEnvironment') return path.resolve(root, '../src/accessibility/narrationEnvironment.web.ts');
    if (id === './useReadingFonts') return path.join(root, 'readingFontFixture.ts');
    if (/(\.|services)\/firebase$/.test(id) || id === 'firebase/auth' || id === '@react-native-async-storage/async-storage') return path.join(root, 'guestFixture.ts');
  }}],
  server: {host: '127.0.0.1', port: 5178, strictPort: true, fs: {allow: [path.resolve(root, '../..')]}},
};
