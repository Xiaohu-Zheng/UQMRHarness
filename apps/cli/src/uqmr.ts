/** UQMR launcher compatibility. Keep fork-specific upgrades out of the upstream plugin loader. */
import { cp, lstat, mkdir, mkdtemp, rename, rm } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { defaultDshHome, resolveDshHome } from '@deepseek-ai/dsh-home-paths'

/**
 * Pass inherited UQMR options to upstream consumers before profile composition.
 * @param env - the launcher's process environment, before any dotenv files are loaded.
 */
export function applyUqmrEnvironment(env: NodeJS.ProcessEnv): void {
  for (const [key, value] of Object.entries(env)) {
    if (!key.startsWith('UQMR_') || value === undefined || !value.trim()) continue
    env[`DSH_${key.slice('UQMR_'.length)}`] = value
  }
}

async function inspect(path: string) {
  try {
    return await lstat(path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
}

/**
 * Copy only the two UQMR paper plugins' previous directories before the first Web boot.
 * Non-default homes never import from a different home. Publish each copy only after it
 * completes and leave both the original data and existing destinations untouched.
 * @param home - resolved UQMR home.
 * @param previousHome - additional location used by older default installations.
 */
export async function migratePaperData(
  home = resolveDshHome(),
  previousHome = home === defaultDshHome() ? join(homedir(), '.dsh') : undefined,
): Promise<void> {
  const parent = join(home, 'plugin-data')
  for (const plugin of ['paper-management', 'paper-watch']) {
    const target = join(parent, `uqmr-${plugin}`)
    if (await inspect(target)) continue
    for (const root of [home, previousHome]) {
      if (!root || !(await inspect(root))?.isDirectory()) continue
      const oldParent = join(root, 'plugin-data')
      if (!(await inspect(oldParent))?.isDirectory()) continue
      const source = join(oldParent, `dsh-${plugin}`)
      if (!(await inspect(source))?.isDirectory()) continue
      await mkdir(parent, { recursive: true })
      const staging = await mkdtemp(join(parent, `.uqmr-${plugin}-`))
      try {
        await cp(source, staging, {
          recursive: true,
          filter: async (path) => {
            const entry = await lstat(path)
            return entry.isDirectory() || entry.isFile()
          },
        })
        if (!(await inspect(target))) await rename(staging, target)
      } finally {
        await rm(staging, { recursive: true, force: true })
      }
      break
    }
  }
}
