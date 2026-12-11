import { defineConfig } from 'tsdown'

/**
 * The desktop shell ships one entry: the Electron main referenced by
 * package.json `main` (`lib/main.js`). `fixedExtension: false` keeps the plain
 * `.js` extension for the ESM output, matching every other package here.
 */
export default defineConfig({
  entry: ['src/main.ts'],
  outDir: 'lib',
  format: 'esm',
  platform: 'node',
  target: 'es2024',
  fixedExtension: false,
  dts: false,
  clean: true,
  external: ['electron'],
})
