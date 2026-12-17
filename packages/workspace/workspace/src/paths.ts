/**
 * Path canonicalization for workspace identity.
 * @module @deepseek-ai/dsh-workspace/src/paths
 */

import { realpath } from 'node:fs/promises'

/**
 * A NUL cannot occur in a local or remote file name.
 * @param path - Canonical directory.
 * @param world - Optional SSH target identity.
 * @returns collision-free registry key.
 */
export function identity(path: string, world?: string): string {
  return world ? world + '\0' + path : path
}

/**
 * Project a durable workspace onto its registry key.
 * @param row - Stored workspace.
 * @returns the world and path identity.
 */
export function recordIdentity(row: { path: string; executionWorld?: string | undefined }): string {
  return identity(row.path, row.executionWorld)
}

/**
 * Canonicalize a directory path via `fs.realpath`: trailing slashes, `..`
 * segments, and symlinks are all resolved. This is the ONE uniqueness canon of
 * the package — workspace paths are stored canonicalized, uniqueness is
 * string equality of canonicalized paths (a symlink to an existing
 * workspace's directory collides), and attach-time session `cwd` checks go
 * through the same canon. A path that does not exist rejects with the
 * original `ENOENT` — this is `create`'s reject path (a workspace must point
 * at an existing directory).
 * @param path - The path to canonicalize.
 * @returns the canonical absolute path.
 */
export async function realpathNormalize(path: string): Promise<string> {
  return await realpath(path)
}
