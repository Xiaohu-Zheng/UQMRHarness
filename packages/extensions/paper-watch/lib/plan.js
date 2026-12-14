/**
 * ArchReproPlan file access behind the plan route.
 *
 * The plan for one pending entry lives in the workspace the current agent
 * session runs in, under `ArchReproPlan/<plan file name>`. The client names
 * the workspace; the route resolves the file name from the stored entry, so a
 * caller can only read or write the plan of an entry that is actually pending,
 * and only inside the workspace it names. Every failure is a `PlanError` whose
 * code is a stable, translatable token, not a filesystem message.
 */

import { promises as fs } from 'node:fs'
import path from 'node:path'

/** The plans folder at the workspace root; created on first write. */
export const PLAN_DIR = 'ArchReproPlan'

/** Exclusive ceiling on one stored plan in UTF-8 bytes. */
export const PLAN_MAX_BYTES = 1_048_576

/** A plan-route rejection. `code` is the route's error token. */
export class PlanError extends Error {
  /** @param code - the stable error token the route answers with. */
  constructor(code) {
    super(code)
    this.code = code
  }
}

/**
 * Resolve the absolute plan file path for one entry inside the named
 * workspace. The file itself need not exist yet.
 * @param cwd - the workspace root, as reported by the client's session snapshot.
 * @param fileName - the plan file name from `planFileNameFor`; a single path segment.
 * @returns the absolute path of `<cwd>/ArchReproPlan/<fileName>`.
 * @throws {PlanError} `workspace-cwd-required` when the cwd is missing or relative,
 *   `workspace-missing` when it does not exist as a directory, `plan-name-invalid`
 *   when the name is not a plain segment.
 */
export async function resolvePlanFile(cwd, fileName) {
  if (typeof cwd !== 'string' || cwd.length === 0 || path.isAbsolute(cwd) === false) {
    throw new PlanError('workspace-cwd-required')
  }
  let root
  try {
    root = await fs.realpath(cwd)
  } catch {
    throw new PlanError('workspace-missing')
  }
  const stat = await fs.stat(root).catch(() => null)
  if (stat === null || stat.isDirectory() === false) throw new PlanError('workspace-missing')
  if (typeof fileName !== 'string' || fileName.length === 0
    || fileName.includes('/') || fileName.includes('\\') || fileName.includes('..')) {
    throw new PlanError('plan-name-invalid')
  }
  return path.join(root, PLAN_DIR, fileName)
}

/**
 * Read one plan file.
 * @param planPath - the absolute path from `resolvePlanFile`.
 * @returns `{ exists: true, content }`, or `{ exists: false, content: null }` when no plan was written yet.
 */
export async function readPlanFile(planPath) {
  try {
    const content = await fs.readFile(planPath, 'utf8')
    return { exists: true, content }
  } catch (error) {
    if (error?.code === 'ENOENT') return { exists: false, content: null }
    throw error
  }
}

/**
 * Write one plan file, creating the `ArchReproPlan` folder when it is absent.
 * @param planPath - the absolute path from `resolvePlanFile`.
 * @param content - the plan text to store.
 */
export async function writePlanFile(planPath, content) {
  await fs.mkdir(path.dirname(planPath), { recursive: true })
  await fs.writeFile(planPath, content, 'utf8')
}
