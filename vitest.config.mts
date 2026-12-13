/// <reference types="vitest" />
import angular from '@analogjs/vite-plugin-angular';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig(() => ({
  plugins: [angular()],
  resolve: {
    alias: [
      { find: '@pmndrs/vanilla', replacement: '@pmndrs/vanilla/index.js' },
      { find: '@pmndrs/cannon-worker-api', replacement: '@pmndrs/cannon-worker-api/dist/index.js' },
      // Three's TTFLoader imports this CDN URL, which Node cannot load in tests.
      { find: 'https://cdn.jsdelivr.net/npm/opentype.js@1.3.4/+esm', replacement: 'opentype.js' },
      // These packages' CommonJS entrypoints require Three's deprecated CJS build.
      {
        find: /^maath$/,
        replacement: fileURLToPath(new URL('./node_modules/maath/dist/maath.esm.js', import.meta.url)),
      },
      {
        find: /^meshline$/,
        replacement: fileURLToPath(new URL('./node_modules/meshline/dist/index.js', import.meta.url)),
      },
      {
        find: /^cannon-es-debugger$/,
        replacement: fileURLToPath(new URL('./node_modules/cannon-es-debugger/dist/cannon-es-debugger.js', import.meta.url)),
      },
      {
        find: /^troika-three-text$/,
        replacement: fileURLToPath(new URL('./node_modules/troika-three-text/dist/troika-three-text.esm.js', import.meta.url)),
      },
      {
        find: /^troika-three-utils$/,
        replacement: fileURLToPath(new URL('./node_modules/troika-three-utils/dist/troika-three-utils.esm.js', import.meta.url)),
      },
    ],
  },
  ssr: {
    noExternal: [
      'three',
      '@pmndrs/vanilla',
      '@pmndrs/cannon-worker-api',
      'angular-three',
      'angular-three-postprocessing',
      'angular-three-cannon',
      'maath',
      'meshline',
      'cannon-es-debugger',
      'troika-three-text',
      'troika-three-utils',
    ],
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['src/testing/vitest-setup.ts'],
    include: ['src/**/*.vitest.ts'],
    server: {
      deps: {
        inline: [
          'three',
          /^three\/examples\/.+/,
          '@pmndrs/vanilla',
          /@pmndrs\/vanilla\/?.*/,
          '@pmndrs/cannon-worker-api',
          /@pmndrs\/cannon-worker-api\/?.*/,
          'angular-three-cannon',
          /^maath(?:\/.*)?$/,
          'meshline',
          'cannon-es-debugger',
          'troika-three-text',
          'troika-three-utils',
        ],
      },
    },
    reporters: ['agent'],
    passWithNoTests: true,
    coverage: {
      provider: 'v8',
      reportsDirectory: './coverage/vitest',
      reporter: ['text-summary', 'html'],
      thresholds: {
        statements: 80,
        branches: 68,
        functions: 80,
        lines: 80,
      },
    },
  },
}));
