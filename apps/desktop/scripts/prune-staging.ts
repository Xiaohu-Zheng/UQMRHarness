/**
 * Prune development-only artifacts from the staged desktop runtime.
 *
 * The staged tree is materialized from workspace sources, so it carries every
 * package's TypeScript sources, source maps, and test directories. The packaged
 * runtime executes only compiled `lib/` output with a plain Node binary, so
 * none of that is loadable at runtime; dropping it before packaging shrinks the
 * tree electron-builder scans, copies, and compresses from ~4.5 GB / ~575k
 * files to the deployable core. Type declarations (`.d.ts`/`.d.mts`/`.d.cts`)
 * are kept: packages resolve their `types` exports through them and editors do
 * too. Run the staging smoke afterwards — pruning must never break a tree that
 * booted before it.
 *
 * Run from the repository root: `node --import tsx/esm apps/desktop/scripts/prune-staging.ts`.
 * @module prune-staging
 */

import fs from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const stagingApp = join(repoRoot, 'apps', 'desktop', '.build', 'uqmr-runtime', 'app')

const log = (message: string): void => {
  console.log(`[prune-staging] ${message}`)
}

/** Directory names that only ever hold test suites inside dependency packages. */
const DEV_DIR_NAMES = new Set(['test', 'tests', '__tests__'])

/** A TS-family source file, excluding declaration files kept for `types` resolution. */
function isDevSource(basename: string): boolean {
  return /\.(?:ts|mts|cts)$/.test(basename) && !/\.d\.(?:ts|mts|cts)$/.test(basename)
}

async function main(): Promise<void> {
  if (!fs.existsSync(stagingApp)) {
    throw new Error(`staged app tree not found: ${stagingApp}`)
  }

  let removedFiles = 0
  let removedDirs = 0

  /** Stream the tree depth-first, deleting as we go; no path lists in memory. */
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) {
        if (DEV_DIR_NAMES.has(entry.name)) {
          removedDirs += 1
          fs.rmSync(full, { recursive: true, force: true })
          continue
        }
        walk(full)
      } else if (entry.isFile() && (entry.name.endsWith('.map') || isDevSource(entry.name))) {
        removedFiles += 1
        fs.rmSync(full, { force: true })
      }
    }
  }

  walk(stagingApp)
  log(`removed ${removedFiles} dev files (.map / .ts / .mts / .cts)`)
  log(`removed ${removedDirs} test directories`)
  log('prune complete')
}

main().catch((error) => {
  console.error('[prune-staging] FAILED:', error instanceof Error ? error.stack ?? error.message : error)
  process.exit(1)
})
