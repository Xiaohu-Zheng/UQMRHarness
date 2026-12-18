import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'

// Only constant error codes cross the connection boundary. Never propagate an SSH
// exception, a command's stderr, configuration object or authentication failure body.
export class RemoteError extends Error {
  constructor(code) {
    super(code)
    this.code = code
  }
}
const fail = code => new RemoteError(code)
const hash = bytes => createHash('sha256').update(bytes)
export async function dial(profile, secret, probe = false) {
  // Keep the local desktop usable when the optional SSH client cannot load.
  // An SSH session still fails closed and never switches to the Host.
  const { default: ssh2 } = await import('ssh2').catch(() => { throw fail('SSH_CLIENT_UNAVAILABLE') })
  return new Promise((resolve, reject) => {
    const client = new ssh2.Client()
    let mismatch = false
    const end = code => { reject(fail(code)); client.destroy() }
    client.on('error', error => end(mismatch ? 'SSH_HOST_KEY_CHANGED'
      : error.level === 'client-authentication' ? 'SSH_AUTH_FAILED'
        : error.level === 'client-timeout' ? 'SSH_TIMEOUT' : 'SSH_DISCONNECTED'))
    client.once('close', () => reject(fail('SSH_DISCONNECTED')))
    client.once('ready', () => resolve(client))
    try {
      const auth = probe ? {} : profile.method === 'agent'
        ? { agent: process.env.SSH_AUTH_SOCK || (process.platform === 'win32' ? '\\\\.\\pipe\\openssh-ssh-agent' : undefined) }
        : profile.method === 'key'
          ? { privateKey: secret.key, passphrase: secret.passphrase || undefined }
          : { password: secret.password }
      if (!probe && !auth.agent && !auth.privateKey && !auth.password) return end('SSH_CREDENTIAL_REQUIRED')
      client.connect({
        host: profile.host, port: profile.port, username: profile.user,
        ...auth, agentForward: false, readyTimeout: 15000, keepaliveInterval: 10000, keepaliveCountMax: 3,
        hostVerifier(key) {
          const fingerprint = 'SHA256:' + hash(key).digest('base64').replace(/=+$/, '')
          if (probe) { resolve({ fingerprint }); return false }
          mismatch = profile.fingerprint !== fingerprint
          return !mismatch
        },
      })
    } catch { end('SSH_AUTH_FAILED') }
  })
}

function open(client, command) {
  return new Promise((resolve, reject) => {
    const disconnected = () => reject(fail('SSH_DISCONNECTED'))
    client.once('close', disconnected)
    try {
      client.exec(command, (error, channel) => {
        client.off('close', disconnected)
        if (error) return disconnected()
        channel.on('error', () => channel.destroy())
        channel.stderr.resume()
        resolve(channel)
      })
    } catch { disconnected() }
  })
}

async function bootstrap(client, command, input) {
  const channel = await open(client, command)
  return new Promise((resolve, reject) => {
    let output = ''
    const timeout = setTimeout(() => { channel.close(); reject(fail('SSH_TIMEOUT')) }, 30000)
    channel.on('data', data => { if (output.length < 1024) output += data })
    channel.once('close', code => {
      clearTimeout(timeout)
      if (code !== 0) reject(fail('REMOTE_BOOTSTRAP'))
      else resolve(output.trim())
    })
    channel.end(input)
  })
}

export async function install(client) {
  const platform = await bootstrap(client, 'uname -sm')
  if (!/^Linux (x86_64|aarch64)$/.test(platform)) throw fail('REMOTE_UNSUPPORTED')
  const archive = await readFile(new URL('./bin/' + platform.split(' ')[1] + '.gz', import.meta.url))
    .catch(() => { throw fail('REMOTE_HELPER_MISSING') })
  const digest = hash(gunzipSync(archive)).digest('hex')
  const path = './worker-' + digest
  const dir = 'umask 077; cd "$HOME" && mkdir -p .uqmr/ssh && cd .uqmr/ssh && '
  const check = 'printf "%s  %s\\n" ' + digest + ' ' + path + ' | sha256sum -c - >/dev/null 2>&1'
  if (await bootstrap(client, dir + '(' + check + ' && echo OK || echo INSTALL)') !== 'OK') {
    await bootstrap(client, dir + 'tmp=$(mktemp ./deploy.XXXXXXXX) && trap \'rm -f "$tmp"\' EXIT && gzip -dc >"$tmp" && '
      + 'printf "%s  %s\\n" ' + digest + ' "$tmp" | sha256sum -c - >/dev/null && chmod 700 "$tmp" && mv -f "$tmp" ' + path, archive)
  }
  const command = dir + check + ' && exec ' + path
  const rpc = (request, signal, event, body) => operation(client, command, request, signal, event, body)
  const hello = await rpc({ op: 'hello' })
  if (hello.protocol !== 1) throw fail('REMOTE_PROTOCOL')
  return { client, rpc, home: hello.home }
}

const codes = new Set(('FS_NOT_FOUND FS_NOT_DIRECTORY FS_NOT_TEXT FS_NOT_REGULAR_FILE FS_TOO_LARGE FS_PERMISSION_DENIED '
  + 'FS_SANDBOX_DENIED FS_IO_ERROR FS_STALE_VERSION FS_AMBIGUOUS_EDIT FS_EDIT_NOT_FOUND REMOTE_PROTOCOL '
  + 'SSH_UPLOAD_PATH SSH_UPLOAD_SIZE SSH_UPLOAD_DIGEST '
  + 'REMOTE_ROOT_CHANGED REMOTE_SPAWN REMOTE_PTY REMOTE_SANDBOX_UNAVAILABLE').split(' '))

// The worker validates the destination before accepting a single payload.
// Wait for SSH backpressure on each chunk. Bytes never enter JSON or logs.
async function streamUpload(channel, body, timeout) {
  for await (const chunk of body) {
    if (channel.destroyed || channel.writableEnded) throw fail('SSH_DISCONNECTED')
    await new Promise((resolve, reject) => channel.write(chunk, error =>
      error ? reject(fail('SSH_DISCONNECTED')) : resolve()))
    timeout.refresh()
  }
  channel.end()
}

async function operation(client, command, request, signal, event, body) {
  if (signal?.aborted) throw fail('REMOTE_ABORTED')
  const channel = await open(client, command)
  return new Promise((resolve, reject) => {
    let buffer = ''
    let result
    const abort = () => { channel.end(); channel.close(); reject(fail('REMOTE_ABORTED')) }
    const timeout = setTimeout(() => { reject(fail('SSH_TIMEOUT')); abort() }, 60000)
    const send = (frame, callback) => channel.write(JSON.stringify(frame) + '\n', callback)
    signal?.addEventListener('abort', abort, { once: true })
    channel.once('close', code => {
      clearTimeout(timeout)
      signal?.removeEventListener('abort', abort)
      if (code !== 0 || result === undefined) reject(fail('SSH_DISCONNECTED'))
      else resolve(result)
    })
    channel.setEncoding('utf8')
    channel.on('data', chunk => {
      buffer += chunk
      try {
        if (buffer.length > 128 * 1024 * 1024) throw fail('REMOTE_PROTOCOL')
        let idx
        while ((idx = buffer.indexOf('\n')) >= 0) {
          const frame = JSON.parse(buffer.slice(0, idx))
          buffer = buffer.slice(idx + 1)
          if (frame.error) reject(fail(codes.has(frame.error) ? frame.error : 'REMOTE_PROTOCOL'))
          else if ('result' in frame) result = frame.result
          else if (frame.upload === true && request.op === 'upload' && body) {
            const source = body
            body = undefined
            void streamUpload(channel, source, timeout).catch(error => {
              reject(error instanceof RemoteError ? error : fail('SSH_UPLOAD_SIZE'))
              channel.close()
            })
          } else {
            if (frame.pid) clearTimeout(timeout)
            event(frame, send, channel)
          }
        }
      } catch { reject(fail('REMOTE_PROTOCOL')); channel.close() }
    })
    if (signal?.aborted) return abort()
    send(request)
    if (!event && !body) channel.end()
  })
}
