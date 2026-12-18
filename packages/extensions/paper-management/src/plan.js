import { createHash, randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'

export const PLAN_LIMIT = 1024 * 1024

// Only the service chooses a plan name. Approval covers this workspace,
// paper and exact revision, even when a pending plan is shared with Watch.
async function planPath(doc, cwd) {
  const name = doc.planFile || doc.id + '.md'
  if (typeof cwd !== 'string' || !path.isAbsolute(cwd) || /[\\/:]/.test(name) || !name.endsWith('.md')) {
    throw new Error('invalid-plan-path')
  }
  return path.join(await fs.realpath(cwd), 'ArchReproPlan', name)
}

export async function readLibraryPlan(doc, cwd) {
  const file = await planPath(doc, cwd)
  const plan = { file: 'ArchReproPlan/' + path.basename(file), content: '', revision: '', approved: false }
  try {
    if ((await fs.lstat(path.dirname(file))).isSymbolicLink() || !(await fs.lstat(file)).isFile()) {
      throw new Error('invalid-plan-path')
    }
    const handle = await fs.open(file, 'r')
    try {
      const { size } = await handle.stat()
      if (size >= PLAN_LIMIT) throw new Error('plan-too-large')
      const buffer = Buffer.alloc(size)
      const { bytesRead } = await handle.read(buffer)
      if (bytesRead !== size) throw new Error('plan-changed')
      plan.content = buffer.toString('utf8')
      if (plan.content.trim()) {
        plan.revision = createHash('sha256').update(JSON.stringify([file, doc.id])).update(buffer).digest('hex')
        plan.approved = doc.planApproval === plan.revision
      }
    } finally {
      await handle.close()
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  return plan
}

// Only a previously read, non-empty file may be replaced. Stage beside the
// original and recheck the revision after staging, before publishing the edit.
export async function saveLibraryPlan(doc, cwd, revision, content) {
  if (typeof content !== 'string' || !content.trim()) throw new Error('empty-plan')
  if (Buffer.byteLength(content) >= PLAN_LIMIT) throw new Error('plan-too-large')
  const file = await planPath(doc, cwd)
  const check = async () => {
    const current = await readLibraryPlan(doc, cwd)
    if (!revision || current.revision !== revision) throw new Error('plan-changed')
    return current
  }
  const current = await check()
  if (content === current.content) return current
  const tmp = path.join(path.dirname(file), '.uqmr-plan-' + randomUUID())
  const handle = await fs.open(tmp, 'wx', 0o600)
  try {
    try {
      await handle.writeFile(content)
      await handle.sync()
    } finally {
      await handle.close()
    }
    await check()
    await fs.rename(tmp, file)
  } finally {
    await fs.rm(tmp, { force: true })
  }
  return readLibraryPlan({ ...doc, planApproval: '' }, cwd)
}
