import { createHash } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'

// Only the service chooses a plan name. Approval covers this workspace,
// paper and exact revision, even when a pending plan is shared with Watch.
export async function readLibraryPlan(doc, cwd) {
  const name = doc.planFile || doc.id + '.md'
  if (typeof cwd !== 'string' || !path.isAbsolute(cwd) || /[\\/:]/.test(name) || !name.endsWith('.md')) {
    throw new Error('invalid-plan-path')
  }
  const file = path.join(await fs.realpath(cwd), 'ArchReproPlan', name)
  const plan = { file: 'ArchReproPlan/' + name, content: '', revision: '', approved: false }
  try {
    if ((await fs.lstat(path.dirname(file))).isSymbolicLink() || !(await fs.lstat(file)).isFile()) {
      throw new Error('invalid-plan-path')
    }
    const handle = await fs.open(file, 'r')
    try {
      const limit = 1024 * 1024
      const { size } = await handle.stat()
      if (size >= limit) throw new Error('plan-too-large')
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
