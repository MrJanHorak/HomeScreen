import {defineConfig} from 'vite';

// The companion shares the TV app's font files, so the dev server must be able to read them.
export default defineConfig({server: {fs: {allow: ['../..']}}});
