import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { EventEmitter, once } from 'node:events'
import { mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import test from 'node:test'
import { uploads } from '../upload.js'
import { uploadSelected } from '../index.js'

test('invalid names, escapes and read-only sessions cannot launch a receiver', async () => {
  const api = uploads('/work', 'workspace-write', {})
  for (const directory of ['../outside', '/work2', 'C:\\papers', '/work/a/../b', 'bad\nname']) {
    assert.equal(api.destination(directory), undefined)
  }
  assert.equal(api.destination('.'), '/work')
  for (const name of ['', '..', '.', 'a/b', 'a\\b', 'a\n', 'a\0b', 'x'.repeat(256)]) {
    await assert.rejects(api.send({ directory: '.', name, size: 1 }), { code: 'SSH_UPLOAD_PATH' })
  }
  await assert.rejects(uploads('/work', 'read-only', {}).send({}), { code: 'FS_SANDBOX_DENIED' })
})

test('browser uploads require matching session, workspace and server, including restored sessions', async () => {
  const workspace = { path: '/work', executionWorld: 'ssh:test', sessionIds: ['current'] }
  const session = { id: 'current', header: { cwd: '/work', executionWorld: 'ssh:test' } }
  const payload = Buffer.from([0, 255, 0, 1])
  const services = {
    workspaceRegistry: { get: id => id === 'registered' ? workspace : undefined },
    sessions: { get: () => session },
    sessionPersistence: { inspect: async () => ({ meta: { ...session.header, id: 'current' }, events: [] }) },
  }
  const ctx = { get: name => services[name] }
  let released = 0
  const worlds = {
    scope(host, owner) {
      assert.equal(host, ctx)
      assert.equal(owner.id, 'current')
      return {
        executionLifetime: new AbortController().signal,
        uploads: { async send({ name, source, size, directory }) {
          assert.equal(name, '输入.xlsx')
          assert.equal(directory, 'data')
          assert.equal(size, payload.length)
          const chunks = []
          for await (const chunk of source) chunks.push(chunk)
          assert.deepEqual(Buffer.concat(chunks), payload)
          return 'saved'
        } },
      }
    },
    release() { released++ },
  }
  const run = override => {
    const req = Readable.from([payload])
    req.headers = {
      'content-length': String(payload.length),
      'x-uqmr-file': encodeURIComponent(JSON.stringify({
        workspaceId: 'registered', executionWorld: 'ssh:test', sessionId: 'current',
        directory: 'data', name: '输入.xlsx', ...override,
      })),
    }
    return uploadSelected(ctx, worlds, req, new EventEmitter())
  }
  for (const override of [{ executionWorld: 'ssh:other' }, { sessionId: 'other' }, { workspaceId: 'other' }]) {
    await assert.rejects(run(override), { code: 'SSH_UPLOAD_SESSION' })
  }
  assert.deepEqual(await run(), { status: 'saved' })
  assert.equal(released, 0)
  services.sessions.get = () => undefined
  assert.deepEqual(await run(), { status: 'saved' })
  assert.equal(released, 1)
  workspace.path = '/other'
  await assert.rejects(run(), { code: 'SSH_UPLOAD_SESSION' })
})

test('the uploader streams binary chunks and digest through the upload operation without a shell', async () => {
  const data = Buffer.concat([Buffer.from([0, 255, 1]), Buffer.alloc(1024 * 1024, 254)])
  const call = async (request, _signal, _event, body) => {
    assert.deepEqual(request, { op: 'upload', parts: ['Study 1'], name: 'data.bin', size: data.length })
    const chunks = []
    for await (const chunk of body) {
      assert.ok(chunk.length <= 49152)
      chunks.push(chunk)
    }
    assert.deepEqual(chunks.pop(), createHash('sha256').update(data).digest())
    assert.deepEqual(Buffer.concat(chunks), data)
    return 'saved'
  }
  const api = uploads('/work', 'workspace-write', call)
  const send = source => api.send({ directory: 'Study 1', name: 'data.bin', size: data.length, source })
  assert.equal(await send([data]), 'saved')
  await assert.rejects(send([data.subarray(1)]), { code: 'SSH_UPLOAD_SIZE' })
  await assert.rejects(send([data, data]), { code: 'SSH_UPLOAD_SIZE' })
})

const arch = { x64: 'x86_64', arm64: 'aarch64' }[process.arch]

// Use the distributed worker, with no shell, bwrap, or writable location outside the test workspace.
test('binary and empty files, literal names, digest checks, conflicts and link safety', {
  skip: process.platform !== 'linux' || !arch,
}, async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'uqmr-files-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const worker = path.join(root, 'worker')
  await writeFile(worker, gunzipSync(await readFile(new URL('../bin/' + arch + '.gz', import.meta.url))), { mode: 0o700 })
  let corrupt = false
  const api = uploads(root, 'workspace-write', async (request, signal, _event, body) => {
    const child = spawn(worker, [], { cwd: root, signal })
    const done = once(child, 'close')
    const output = []
    child.stdout.on('data', chunk => output.push(chunk))
    child.stdin.on('error', () => {})
    child.stdin.write(JSON.stringify({ root, mode: 'workspace-write', ...request }) + '\\n')
    for await (const bytes of body) child.stdin.write(corrupt ? Buffer.alloc(bytes.length, 42) : bytes)
    child.stdin.end()
    await done
    const result = JSON.parse(Buffer.concat(output).toString().trim().split('\\n').at(-1))
    if (result.error) throw Object.assign(new Error(result.error), { code: result.error })
    return result.result
  })
  const directory = 'UQMRHernessTest/Group $1'
  const dir = path.join(root, directory)
  const send = (name, bytes, folder = directory) => api.send({
    name, directory: folder, size: bytes.length, source: [bytes.subarray(0, 1), bytes.subarray(1)],
    signal: AbortSignal.timeout(15000),
  })
  const name = '试验 $(echo hello) & dataset.xlsx'
  const data = Buffer.concat([Buffer.from([0, 255, 1]), Buffer.alloc(1024 * 1024, 254), Buffer.from('\0')])
  assert.equal(await send(name, data), 'saved')
  assert.deepEqual(await readFile(path.join(dir, name)), data)
  assert.equal(await send(name, data), 'same')
  await writeFile(path.join(dir, name), 'earlier copy')
  assert.equal(await send(name, data), 'conflict')
  assert.equal(await readFile(path.join(dir, name), 'utf8'), 'earlier copy')
  for (const [file, contents] of [['empty', ''], ['notes.md', '中文\n'], ['paper.pdf', '%PDF-1.7']]) {
    assert.equal(await send(file, Buffer.from(contents)), 'saved')
    assert.equal(await readFile(path.join(dir, file), 'utf8'), contents)
  }
  await symlink(root, path.join(root, 'link'), 'junction')
  await assert.rejects(send('link.txt', Buffer.from('a'), 'link/out'), { code: 'SSH_UPLOAD_PATH' })
  corrupt = true
  await assert.rejects(send('bad.zip', Buffer.from('abc')), { code: 'SSH_UPLOAD_DIGEST' })
  assert.equal((await readdir(dir)).length, 4)
})
