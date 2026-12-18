import { constants } from 'node:os'
import { posix } from 'node:path'
import { PassThrough, Writable } from 'node:stream'
import { pathToFileURL } from 'node:url'
import { BashRunner } from '@deepseek-ai/dsh-bash-local'
import { FsError } from '@deepseek-ai/dsh-fs'
import { RemoteError } from './transport.js'
import { uploads } from './upload.js'

function fileSystem(id, call, root, mode) {
  const target = displayPath => ({ displayPath, targetKey: id + '\0' + displayPath })
  function path(t) {
    if (target(t.displayPath).targetKey !== t.targetKey) throw new FsError('Foreign target', 'FS_IO_ERROR')
    return t.displayPath
  }
  async function request(op, path, signal, args = {}) {
    try { return await call({ op, path, ...args }, signal) }
    catch (error) {
      if (error.code === 'FS_NOT_FOUND' && ['stat', 'lstat'].includes(op)) return undefined
      const code = signal?.aborted ? 'FS_ABORTED' : error.code?.startsWith('FS_') ? error.code : 'FS_IO_ERROR'
      throw new FsError(error instanceof RemoteError ? error.code : code, code)
    }
  }
  return {
    sandboxMode: mode,
    async resolve(input, opts) {
      return target(await request('resolve', posix.resolve(opts?.cwd ?? root, input), opts?.signal))
    },
    processPath: path,
    fileUrl: t => pathToFileURL(path(t), { windows: false }).href,
    contains(parent, child) {
      const rel = posix.relative(path(parent), path(child))
      return rel !== '..' && !rel.startsWith('../')
    },
    stat: (t, signal) => request('stat', path(t), signal),
    lstat: (input, opts, signal) => request('lstat', posix.resolve(opts?.cwd ?? root, input), signal),
    readText: (t, signal) => request('text', path(t), signal),
    async streamText(t, signal) {
      const data = await request('text', path(t), signal)
      return (async function* () { yield data })()
    },
    async readBytes(t, signal, limit) {
      return Buffer.from(await request('bytes', path(t), signal, { limit }), 'base64')
    },
    async listDir(t, signal) {
      const { entries } = await request('list', path(t), signal)
      return entries.map(({ path, ...item }) => ({ ...item, target: target(path) }))
    },
    writeText: (t, content, expected, signal, policy) =>
      request('write', path(t), signal, { content, expected, mode: policy?.mode ?? mode }),
    editText: (t, edit, expected, signal, policy) =>
      request('edit', path(t), signal, { edit, expected, mode: policy?.mode ?? mode }),
  }
}

function output(spec) {
  if (spec === 'pipe') {
    const stream = new PassThrough()
    return { stream, push(chunk, channel) {
      if (!stream.write(chunk)) {
        channel.pause()
        stream.once('drain', () => channel.resume())
      }
    } }
  }
  if (typeof spec !== 'object') throw new RemoteError('REMOTE_STDIO')
  const chunks = []
  let offset = 0
  let length = 0
  return {
    push(chunk) {
      offset += chunk.length
      length += chunk.length
      chunks.push(chunk)
      while (length > spec.maxBytes && chunks.length) {
        const first = chunks[0]
        const n = Math.min(first.length, length - spec.maxBytes)
        if (n === first.length) chunks.shift()
        else chunks[0] = first.subarray(n)
        length -= n
      }
    },
    reader: { readFrom(from) {
      const start = offset - length
      return { text: Buffer.concat(chunks).subarray(Math.max(0, from - start)).toString(), nextOffset: offset, lossy: from < start }
    } },
  }
}

function spawn(call, spec, pty = false, mode) {
  spec.signal?.throwIfAborted()
  const stdout = output(pty ? 'pipe' : spec.stdio.stdout)
  const stderr = output(pty ? { maxBytes: 4096 } : spec.stdio.stderr)
  const started = Promise.withResolvers()
  const pending = new Map()
  const abort = new AbortController()
  let pid = 0
  let next = 0
  let send
  const cancel = () => {
    if (send) send({ control: 'kill' })
    abort.abort()
  }
  spec.signal?.addEventListener('abort', cancel, { once: true })
  const request = {
    op: 'spawn', argv: spec.argv, cwd: spec.cwd, pty, cols: spec.cols, rows: spec.rows,
    env: Object.fromEntries(Object.entries(spec.env ?? {}).filter(([k]) => !/^(SSH_|DSH_|UQMR_|.*(?:TOKEN|PASSWORD|SECRET|API_KEY))/i.test(k))),
    ...mode ? { mode } : {},
  }
  const done = call(request, abort.signal, (frame, write, channel) => {
    if (frame.pid) {
      send = write
      pid = frame.pid
      if (!pty && spec.stdio.stdin !== 'pipe') {
        if (typeof spec.stdio.stdin === 'object') write({ control: 'stdin', data: Buffer.from(spec.stdio.stdin.data).toString('base64') })
        write({ control: 'end' })
      }
      started.resolve()
    } else if (frame.reply) {
      pending.get(frame.reply)?.resolve(frame)
      pending.delete(frame.reply)
    } else {
      const dest = frame.stream === 'stdout' ? stdout : stderr
      dest.push(Buffer.from(frame.data, 'base64'), channel)
    }
  }).then(result => ({
    exitCode: result.exitCode,
    signal: Object.keys(constants.signals).find(k => constants.signals[k] === result.signal) ?? null,
  }), error => {
    if (abort.signal.aborted) return { exitCode: null, signal: 'SIGKILL' }
    throw error
  }).finally(() => {
    spec.signal?.removeEventListener('abort', cancel)
    started.reject(new RemoteError('REMOTE_SPAWN'))
    for (const reply of pending.values()) reply.reject(new RemoteError('SSH_DISCONNECTED'))
    pending.clear()
    send = undefined
    stdout.stream?.end()
    stderr.stream?.end()
  })
  void done.catch(() => {})
  void started.promise.catch(() => {})
  async function control(frame) {
    await started.promise
    if (!send) throw new RemoteError('SSH_DISCONNECTED')
    if (frame.control === 'stdin') {
      // Let the SSH channel drain before the producer queues another chunk.
      return new Promise((resolve, reject) => send(frame, error =>
        error ? reject(new RemoteError('SSH_DISCONNECTED')) : resolve()))
    }
    send(frame)
  }
  const write = data => control({ control: 'stdin', data: Buffer.from(data).toString('base64') })
  async function query(frame) {
    const id = ++next
    const promise = Promise.withResolvers()
    pending.set(id, promise)
    void control({ ...frame, id }).catch(promise.reject)
    return promise.promise.finally(() => pending.delete(id))
  }
  if (pty) return started.promise.then(() => ({
    pid, done, output: stdout.stream, write,
    async inspectForeground() {
      const result = await query({ control: 'inspect' })
      return result.fg ? { processGroupId: result.fg, inputWaiting: result.waiting } : undefined
    },
    async signalForeground(signal) { return (await query({ control: 'signal', signal })).fg },
    async terminate() { cancel(); await done },
  }))
  const stdin = spec.stdio.stdin !== 'pipe' ? undefined : new Writable({
    write(chunk, _, cb) { write(chunk).then(() => cb(), cb) },
    final(cb) { control({ control: 'end' }).then(() => cb(), cb) },
  })
  return {
    get pid() { return pid }, done, stdin, stdout: stdout.stream, stderr: stderr.stream,
    collected: { stdout: stdout.reader, stderr: stderr.reader },
    terminate: cancel,
    async waitForExit(signal) {
      if (!signal) return done.then(() => true)
      if (signal.aborted) return false
      const stop = Promise.withResolvers()
      const cancelWait = () => stop.resolve(false)
      signal.addEventListener('abort', cancelWait, { once: true })
      try { return await Promise.race([done.then(() => true), stop.promise]) }
      finally { signal.removeEventListener('abort', cancelWait) }
    },
  }
}

export function bind(host, session, connection, executionLifetime) {
  const { executionWorld: id, cwd: root } = session.header
  const { mode } = host.get('sandboxPolicy').resolve({ session })
  const call = (args, signal, event, body) => connection.rpc({ mode, ...args, root },
    signal ? AbortSignal.any([signal, executionLifetime]) : executionLifetime, event, body)
  const fs = fileSystem(id, call, root, mode)
  fs.userHome = posix.join(connection.home, '.uqmr')
  const subprocess = {
    spawn: spec => spawn(call, spec),
    spawnTerminal: spec => spawn(call, spec, true),
  }
  const shell = new BashRunner({
    cwd: root, timeoutMs: 60000, maxTimeoutMs: 600000, maxOutputBytes: 64000,
    maxSpillBytes: 0, graceMs: 2000,
  }, (spec, command) => spawn(call, spec, false, command.sandboxPolicy?.mode))
  const services = { fs, shell, subprocess, uploads: uploads(root, mode, call), executionLifetime, sandbox: undefined }
  const get = key => Object.hasOwn(services, key) ? services[key] : host.get(key)
  return new Proxy(host, {
    get(target, key) {
      if (key === 'get') return get
      if (Object.hasOwn(services, key)) return services[key]
      const value = Reflect.get(target, key, target)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
}
