/**
 * Client-face bundle for the dev watch (`pnpm run dev:web`). The watch script
 * collects every `dsh.client` package regardless of the root workspace
 * exclude, and without this file the root config's host entry
 * (`lib/types/*.js`, a tsc artifact a pure-JS plugin never has) leaks into
 * this package and fails the build. `client.js` imports nothing, so the
 * bundle lands at `lib/client.js` for the host to stat-poll and reload on.
 */
export default { entry: 'client.js', outDir: 'lib' }
