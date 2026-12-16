// afterPack hook: mirror-copy the staged uqmr runtime into the unpacked app.
// electron-builder's own extraResources step copies file-by-file and takes
// hours for the ~200k-file runtime tree, so packaging uses robocopy instead.
// Robocopy exit codes 0-7 are success (bit flags of what was copied); >= 8 is
// a real failure.
import { spawnSync } from 'node:child_process'
import { copyFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// This file lives at apps/desktop/scripts/after-pack.mjs; the app dir is one
// level up, next to .build/uqmr-runtime.
const appDir = fileURLToPath(new URL('..', import.meta.url))

export default async function afterPack(context) {
  const source = join(appDir, '.build', 'uqmr-runtime')
  const target = join(context.appOutDir, 'resources', 'uqmr-runtime')
  console.log(`[after-pack] mirroring uqmr runtime -> ${target}`)
  const result = spawnSync(
    'robocopy',
    [source, target, '/MIR', '/MT:32', '/R:2', '/W:2', '/NFL', '/NDL', '/NP'],
    { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' },
  )
  if (result.error) throw result.error
  if (result.status === null || result.status >= 8) {
    throw new Error(`robocopy failed with exit code ${result.status}`)
  }
  console.log(`[after-pack] robocopy finished with exit code ${result.status}`)

  // Window icon source: BrowserWindow resolves it from the app resources
  // directory (see src/window.ts resolveIconPath).
  await copyFile(
    join(appDir, 'resources', 'icon.png'),
    join(context.appOutDir, 'resources', 'icon.png'),
  )
  console.log('[after-pack] copied window icon')
}
