import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { exportPdfs } from '../src/remote-pdf.js'

test('approved library export supplies only cached PDF bytes to the session upload service', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'uqmr-pdf-test-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const cwd = '/work'
  const cache = path.join(root, 'pm_one.pdf')
  const bytes = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(1024 * 1024, 0xff), Buffer.from('\0%%EOF')])
  await writeFile(cache, bytes)
  const papers = [{ id: 'pm_one', title: '试验 / A & B' }, { id: 'pm_two', title: 'Missing' }]
  let approvals = 0
  let calls = 0
  let decision = 'allowed-once'
  const library = {
    ctx: { get: key => key === 'approval' && { request: async request => {
      approvals++
      assert.ok(request.reason.includes('UQMRHernessTest'))
      return decision
    } } },
    pdfMaxBytes: 64 * 1024 * 1024,
    paperDocs: () => papers,
    getPaper: id => papers.find(p => p.id === id),
    localPdf: async doc => doc.id === 'pm_one' ? cache : null,
    ensurePdf: async () => ({ local: cache }),
  }
  const scope = {
    fs: { sandboxMode: 'workspace-write' },
    executionLifetime: new AbortController().signal,
    uploads: {
      destination: dir => cwd + '/' + dir,
      async send({ directory, name, source, size }) {
        calls++
        assert.equal(directory, '/work/UQMRHernessTest/Group $1')
        assert.ok(['试验 A B - pm_one.pdf', 'Missing - pm_two.pdf'].includes(name))
        assert.equal(size, bytes.length)
        assert.deepEqual(Buffer.concat(source), bytes)
        return 'saved'
      },
    },
  }
  const session = { header: { executionWorld: 'ssh:abc', cwd }, executionContext: () => scope }
  const exec = { agent: { session }, signal: new AbortController().signal }
  const args = { directory: 'UQMRHernessTest/Group $1', all: true }
  const run = input => exportPdfs(library, input ?? args, exec)
  const report = await run()
  assert.match(report, /已上传 1，相同跳过 0，失败 1/)
  assert.match(report, /pm_two.pdf/)
  assert.equal(approvals, 1)
  assert.equal(calls, 1)
  assert.match(await run({ directory: args.directory, id: 'pm_two', downloadMissing: true }), /已上传 1/)
  const before = calls
  const normalGet = library.ctx.get
  library.ctx.get = () => ({ overrideOf: () => 'never' })
  assert.match(await run(), /Workspace Write/)
  library.ctx.get = normalGet
  const original = scope.uploads.send
  scope.uploads.send = async () => { throw Object.assign(new Error('sensitive details'), { code: 'FS_PERMISSION_DENIED' }) }
  const denied = await run()
  assert.match(denied, /无写入权限/)
  assert.doesNotMatch(denied, /sensitive/)
  scope.uploads.send = original
  decision = 'rejected'
  assert.match(await run(), /未获上传授权/)
  scope.fs.sandboxMode = 'read-only'
  assert.match(await run(), /不可写/)
  session.executionContext = () => { throw new Error('private details') }
  assert.match(await run(), /^SSH 连接不可用/)
  assert.equal(calls, before)
})

test('Full Access confirms one exact SSH transfer before reading or downloading any PDF', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'uqmr-confirm-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const file = path.join(root, 'test.pdf')
  await writeFile(file, '%PDF-1.7')
  const lifetime = new AbortController()
  const actions = []
  const scope = {
    fs: { sandboxMode: 'danger-full-access' },
    executionLifetime: lifetime.signal,
    uploads: {
      destination: dir => dir === 'papers' ? '/work/papers' : undefined,
      send: async () => { actions.push('send'); return 'saved' },
    },
  }
  const agent = { session: {
    header: { executionWorld: 'ssh:test1234', cwd: '/work' },
    executionContext: () => scope,
  } }
  const services = {
    approval: { overrideOf: () => 'never', request: () => assert.fail('ordinary prompts are disabled') },
  }
  const library = {
    ctx: { get: key => services[key] },
    paperDocs: () => [{ id: 'pm_one', title: 'Study' }],
    pdfMaxBytes: 1024,
    ensurePdf: async () => { actions.push('download'); return { local: file } },
  }
  const run = (directory = 'papers') => exportPdfs(library, { all: true, directory, downloadMissing: true }, { agent })
  assert.match(await run(), /无法获取上传确认/)
  services.userQuestions = { ask: async () => { throw new Error('private') } }
  assert.match(await run(), /无法获取上传确认/)
  services.userQuestions.ask = async () => { throw Object.assign(new Error(), { code: 'ASK_CANCELLED' }) }
  assert.match(await run(), /未获上传授权/)
  const requests = []
  let answer
  services.userQuestions.ask = async req => {
    requests.push(req)
    const { id } = req.questions[0]
    return { answers: [{ id, selected: ['仅本次上传'], ...answer }] }
  }
  assert.match(await run('../outside'), /当前远程工作区内/)
  assert.equal(requests.length, 0)
  for (answer of [{ selected: [] }, { selected: ['取消上传'] }, { custom: '仅本次上传' },
    { selected: ['取消上传', '仅本次上传'] }]) {
    assert.match(await run(), /未获上传授权/)
  }
  assert.deepEqual(actions, [])
  answer = {}
  assert.match(await run(), /已上传 1/)
  const request = requests.at(-1)
  assert.equal(request.agent, agent)
  const [question] = request.questions
  assert.match(question.question, /全部 1 篇.*test1234.*\/work\/papers.*联网下载/)
  assert.deepEqual(question.options.map(o => o.label), ['取消上传', '仅本次上传'])
  answer = { id: question.id }
  assert.match(await run(), /未获上传授权/)
  services.userQuestions.ask = async req => {
    lifetime.abort()
    assert.ok(req.signal.aborted)
    return { answers: [{ id: req.questions[0].id, selected: ['仅本次上传'] }] }
  }
  assert.match(await run(), /上传已取消/)
  assert.deepEqual(actions, ['download', 'send'])
})
