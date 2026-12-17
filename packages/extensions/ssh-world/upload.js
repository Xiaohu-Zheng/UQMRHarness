import { createHash } from 'node:crypto'
import { posix } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { RemoteError } from './transport.js'

// The worker sets cwd and the sandbox. All variable values are argv entries.
// Read the exact payload followed by its SHA-256 digest on the same pipe.
// A short or cancelled stream cannot publish a partial file.
const receiver = `set -eu
umask 077
unset CDPATH
name=$1
size=$2
here=$3
shift 3
[ "$(pwd -P)" = "$here" ] || exit 12
for part do
  here="\${here%/}/$part"
  [ ! -L "./$part" ] || exit 12
  [ -d "./$part" ] || mkdir "./$part" || exit 12
  cd -P "./$part" || exit 12
  [ "$(pwd -P)" = "$here" ] || exit 12
done
file="./$name"
tmp=$(mktemp .uqmr-upload.XXXXXXXXXX)
trap 'rm -f "$tmp"' EXIT
head -c "$size" > "$tmp"
IFS= read -r digest || exit 13
hash=$(sha256sum < "$tmp")
[ "\${hash%% *}" = "$digest" ] || exit 13
if ln -T "$tmp" "$file" 2>/dev/null; then exit 0; fi
[ ! -L "$file" ] && [ -f "$file" ] || exit 11
hash=$(sha256sum < "$file")
[ "\${hash%% *}" = "$digest" ] && exit 10
exit 11
`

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
  yield Buffer.from(hash.digest('hex') + '\n')
}

/** Binary upload capability bound to a single SSH session and permission lifetime. */
export function uploads(root, mode, subprocess) {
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
    const child = await subprocess.spawn({
      argv: ['/bin/sh', '-c', receiver, 'uqmr-upload', name, String(size), root, ...parts],
      cwd: root, env: {}, signal,
      stdio: { stdin: 'pipe', stdout: { maxBytes: 0 }, stderr: { maxBytes: 0 } },
    })
    const sent = pipeline(frames(source, size), child.stdin, { signal }).then(() => true, () => {
      child.terminate()
      return false
    })
    const { exitCode } = await child.done
    if (exitCode === 10) return 'same'
    if (exitCode === 11) return 'conflict'
    if (exitCode === 12) return 'unsafe'
    return exitCode === 0 && await sent ? 'saved' : 'failed'
  }

  return { destination, send }
}
