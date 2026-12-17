import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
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

const shell = process.env.UQMR_TEST_SH || (process.platform === 'win32' ? undefined : '/bin/sh')

// Run the same receiver used on Linux. On Windows point UQMR_TEST_SH at Git's sh.exe.
test('binary and empty files, literal names, digest checks, conflicts and link safety', { skip: !shell }, async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'uqmr-files-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const env = { ...process.env, PATH: path.dirname(shell) + path.delimiter + process.env.PATH }
  const cwd = execFileSync(shell, ['-c', 'pwd -P'], { cwd: root, env, encoding: 'utf8' }).trim()
  let corrupt = false
  const api = uploads(cwd, 'workspace-write', { spawn(spec) {
    assert.equal(spec.cwd, cwd)
    assert.equal(spec.argv[0], '/bin/sh')
    const child = spawn(shell, spec.argv.slice(1), { cwd: root, env, windowsHide: true })
    if (corrupt) {
      const write = child.stdin.write.bind(child.stdin)
      child.stdin.write = (data, ...args) => write(Buffer.alloc(data.length, 42), ...args)
    }
    child.stdout.resume()
    child.stderr.resume()
    return { stdin: child.stdin, done: once(child, 'close').then(([exitCode]) => ({ exitCode })), terminate: () => child.kill() }
  } })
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
  assert.equal(await send('link.txt', Buffer.from('a'), 'link/out'), 'unsafe')
  corrupt = true
  assert.equal(await send('bad.zip', Buffer.from('abc')), 'failed')
  assert.equal((await readdir(dir)).length, 4)
})
