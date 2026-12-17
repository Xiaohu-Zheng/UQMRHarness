import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { Worlds } from '../index.js'
import { bind } from '../services.js'
import { dial } from '../transport.js'

test('a missing SSH driver only fails the connection and hides loader details', async () => {
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === 'ssh2') throw new Error('private install path')
      return next(specifier, context)
    },
  })
  try {
    await assert.rejects(dial({}, {}), {
      code: 'SSH_CLIENT_UNAVAILABLE',
      message: 'SSH_CLIENT_UNAVAILABLE',
    })
  } finally {
    hooks.deregister()
  }
})

const host = { get() { return { resolve: () => ({ mode: 'workspace-write' }) } } }
const session = id => ({ header: { executionWorld: id, cwd: '/work' } })

test('equal paths retain distinct target keys and no transport means no local fallback', async () => {
  const rpc = async request => request.path
  const context = id => bind(host, session(id), { rpc, home: '/home/example' }, new AbortController().signal)
  const a = context('ssh:' + randomUUID())
  const b = context('ssh:' + randomUUID())
  const file = await a.fs.resolve('中文 #1.ts')
  assert.equal(a.fs.fileUrl(file), 'file:///work/%E4%B8%AD%E6%96%87%20%231.ts')
  assert.notEqual(file.targetKey, (await b.fs.resolve(file.displayPath)).targetKey)
  assert.throws(() => b.fs.processPath(file), { code: 'FS_IO_ERROR' })
  assert.throws(() => new Worlds(join(tmpdir(), randomUUID())).scope(host, session('missing')), { code: 'SSH_DISCONNECTED' })
})

test('policy change retires all prior scoped handles', () => {
  const id = 'ssh:' + randomUUID()
  const worlds = new Worlds(join(tmpdir(), randomUUID()))
  const owner = session(id)
  worlds.connections.set(id, { home: '/home/example' })
  const original = worlds.scope(host, owner)
  assert.equal(original, worlds.scope(host, owner))
  const restricted = worlds.scope({ get: () => ({ resolve: () => ({ mode: 'read-only' }) }) }, owner)
  assert.equal(original.executionLifetime.aborted, true)
  assert.equal(restricted.fs.sandboxMode, 'read-only')
})

// Opt in with a dedicated disposable Linux SSH account and a preverified fingerprint.
test('pinned SSH, file CAS, Bash, rg, pipes, PTY, sandbox and disconnect', {
  skip: !process.env.UQMR_TEST_SSH_HOST, timeout: 90000,
}, async t => {
  const env = process.env
  const dir = mkdtempSync(join(tmpdir(), 'uqmr-test-'))
  const file = join(dir, 'profiles.json')
  const worlds = new Worlds(file)
  t.after(() => { worlds.dispose(); rmSync(dir, { recursive: true, force: true }) })
  const target = { host: env.UQMR_TEST_SSH_HOST, port: Number(env.UQMR_TEST_SSH_PORT ?? 22),
    user: env.UQMR_TEST_SSH_USER, method: 'key' }
  const { fingerprint } = await worlds.control('probe', target)
  assert.equal(fingerprint, env.UQMR_TEST_SSH_FINGERPRINT)
  const key = readFileSync(env.UQMR_TEST_SSH_KEY, 'utf8')
  await assert.rejects(worlds.control('connect', { ...target, key, fingerprint: 'SHA256:' + 'A'.repeat(43) }),
    { code: 'SSH_HOST_KEY_CHANGED' })
  const { id } = await worlds.control('connect', { ...target, key, fingerprint })
  assert.equal(readFileSync(file, 'utf8').includes('PRIVATE KEY'), false)
  const owner = session(id)
  owner.header.cwd = await worlds.directory(id, env.UQMR_TEST_SSH_ROOT)
  const ctx = worlds.scope(host, owner)
  const name = 'uqmr-' + randomUUID()
  const targetFile = await ctx.fs.resolve(name)
  const command = command => ctx.shell.run(ctx.shell.resolve({ command }))
  try {
    const { version } = await ctx.fs.writeText(targetFile, 'from-ssh', { kind: 'createIfAbsent' })
    assert.equal(await ctx.fs.readText(targetFile), 'from-ssh')
    assert.equal((await command('rg --no-config from-ssh ' + name)).exitCode, 0)
    const intent = { kind: 'replaceIfVersion', version }
    await ctx.fs.editText(targetFile, { oldString: 'from', newString: 'via' }, intent)
    await assert.rejects(ctx.fs.writeText(targetFile, 'stale', intent), { code: 'FS_STALE_VERSION' })
    assert.equal(await ctx.fs.readText(targetFile), 'via-ssh')
    assert.equal((await worlds.control('browse', { id, path: owner.header.cwd })).path, owner.header.cwd)
    const cat = ctx.subprocess.spawn({ argv: ['cat'], cwd: owner.header.cwd, graceMs: 1000,
      stdio: { stdin: 'pipe', stdout: 'pipe', stderr: 'pipe' } })
    const output = []
    cat.stdout.on('data', data => output.push(data))
    cat.stdin.end(Buffer.from([1, 0, 255]))
    await cat.done
    assert.deepEqual([...Buffer.concat(output)], [1, 0, 255])
    const pty = await ctx.subprocess.spawnTerminal({ argv: ['bash', '--norc', '-i'], cwd: owner.header.cwd, cols: 80, rows: 24 })
    pty.output.resume()
    await pty.write('exit 7\r')
    assert.equal((await pty.done).exitCode, 7)
    const restricted = worlds.scope({ get: () => ({ resolve: () => ({ mode: 'read-only' }) }) }, owner)
    await assert.rejects(restricted.fs.writeText(targetFile, 'no'), { code: 'FS_SANDBOX_DENIED' })
    const denied = await restricted.shell.run(restricted.shell.resolve({ command: 'echo denied > ' + name }))
    assert.notEqual(denied.exitCode, 0)
    assert.equal(await restricted.fs.readText(targetFile), 'via-ssh')
  } finally {
    const { shell } = worlds.scope(host, owner)
    await shell.run(shell.resolve({ command: 'rm -f -- ' + name }))
  }
  await worlds.control('disconnect', { id })
  await assert.rejects(worlds.directory(id, owner.header.cwd), { code: 'SSH_DISCONNECTED' })
  const restored = new Worlds(file)
  try { assert.equal((await restored.control('connect', { id, key })).id, id) }
  finally { restored.dispose() }
})
