import { createHash } from 'node:crypto'
import { posix } from 'node:path'
import { RemoteError } from './transport.js'

const unsafe = /[\\\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u

async function* frames(source, size) {
  const hash = createHash('sha256')
  let received = 0
  for await (const bytes of source) {
    received += bytes.length
    if (received > size) throw new RemoteError('SSH_UPLOAD_SIZE')
    hash.update(bytes)
    for (let i = 0; i < bytes.length; i += 49152) yield bytes.subarray(i, i + 49152)
  }
  if (received !== size) throw new RemoteError('SSH_UPLOAD_SIZE')
  yield hash.digest()
}

/** Binary upload capability bound to a single SSH session and permission lifetime. */
export function uploads(root, mode, call) {
  function destination(input) {
    if (typeof input !== 'string' || !input.trim() || input.length > 4096 ||
        unsafe.test(input) || /^[a-z]:/i.test(input) || input.split('/').includes('..')) return
    const directory = posix.resolve(root, input)
    const relative = posix.relative(root, directory)
    if (relative === '..' || relative.startsWith('../')) return
    return directory
  }

  async function send({ directory, name, source, size, signal }) {
    if (!['workspace-write', 'danger-full-access'].includes(mode)) throw new RemoteError('FS_SANDBOX_DENIED')
    const target = destination(directory)
    if (!target || typeof name !== 'string' || !name || name === '.' || name === '..'
        || name.includes('/') || unsafe.test(name) || Buffer.byteLength(name) > 255) throw new RemoteError('SSH_UPLOAD_PATH')
    if (!Number.isSafeInteger(size) || size < 0) throw new RemoteError('SSH_UPLOAD_SIZE')
    const parts = posix.relative(root, target).split('/').filter(Boolean)
    const result = await call({ op: 'upload', parts, name, size }, signal, undefined, frames(source, size))
    if (!['saved', 'same', 'conflict'].includes(result)) throw new RemoteError('REMOTE_PROTOCOL')
    return result
  }

  return { destination, send }
}
