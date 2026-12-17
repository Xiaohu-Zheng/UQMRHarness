import { createHash } from 'node:crypto'
import { constants, promises as fs } from 'node:fs'
import { posix } from 'node:path'
import { pipeline } from 'node:stream/promises'

// Only positional arguments and binary stdin vary. Never evaluate a paper
// title or a destination as shell source. The SSH worker supplies cwd and
// sandbox, including the session's workspace-write mount namespace.
const receiver = `set -eu
umask 077
unset CDPATH
name=$1
digest=$2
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
same() {
  [ ! -L "$file" ] && [ -f "$file" ] || exit 11
  hash=$(sha256sum < "$file")
  [ "\${hash%% *}" = "$digest" ] && exit 10
  exit 11
}
if [ -e "$file" ] || [ -L "$file" ]; then same; fi
tmp=$(mktemp .uqmr-pdf.XXXXXXXXXX)
trap 'rm -f "$tmp"' EXIT
cat > "$tmp"
hash=$(sha256sum < "$tmp")
[ "\${hash%% *}" = "$digest" ] || exit 13
ln -T "$tmp" "$file" || same
`

function destination(root, input) {
  if (typeof input !== 'string' || !input.trim() || input.length > 2048
      || /[\\\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(input)
      || /^[a-z]:/i.test(input) || input.split('/').includes('..')) return
  const directory = posix.resolve(root, input)
  const relative = posix.relative(root, directory)
  if (relative === '..' || relative.startsWith('../')) return
  return { directory, parts: relative ? relative.split('/') : [] }
}

function filename(doc) {
  const title = Array.from(doc.title.replace(/[^\p{L}\p{N} _-]+/gu, ' ').replace(/\s+/g, ' ').trim()).slice(0, 44).join('')
  return (title ? title + ' - ' : '') + doc.id + '.pdf'
}

// Recheck the managed entry on an opened handle. No model-supplied source
// path, symbolic link, or unbounded read can become an upload.
async function readPdf(library, doc, download) {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(doc.id)) return
  const file = download ? (await library.ensurePdf(doc)).local : await library.localPdf(doc)
  if (!file) return
  const stat = await fs.lstat(file)
  if (!stat.isFile() || stat.size < 5 || stat.size > library.pdfMaxBytes) return
  const handle = await fs.open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
  try {
    const opened = await handle.stat()
    if (!opened.isFile() || opened.dev !== stat.dev || opened.ino !== stat.ino || opened.size !== stat.size) return
    const bytes = Buffer.alloc(stat.size)
    let offset = 0
    while (offset < bytes.length) {
      const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset)
      if (!bytesRead) return
      offset += bytesRead
    }
    if (bytes.subarray(0, 5).toString() === '%PDF-') return bytes
  } finally {
    await handle.close()
  }
}

function* chunks(bytes) {
  const size = 48 * 1024
  for (let i = 0; i < bytes.length; i += size) yield bytes.subarray(i, i + size)
}

async function transfer(scope, root, parts, name, bytes, signal) {
  const hash = createHash('sha256').update(bytes).digest('hex')
  const child = await scope.subprocess.spawn({
    argv: ['/bin/sh', '-c', receiver, 'uqmr-pdf', name, hash, root, ...parts],
    cwd: root, env: {}, signal,
    stdio: { stdin: 'pipe', stdout: { maxBytes: 0 }, stderr: { maxBytes: 0 } },
  })
  // A pre-existing destination can close stdin before the first chunk.
  const sent = pipeline(chunks(bytes), child.stdin, { signal }).then(() => true, () => false)
  const { exitCode } = await child.done
  if (exitCode === 10) return 'same'
  if (exitCode === 11) return 'conflict'
  if (exitCode === 12) return 'unsafe'
  return exitCode === 0 && await sent ? 'saved' : 'failed'
}

/** Export a snapshot of library IDs only to the invoking SSH session. */
export async function exportPdfs(library, args, exec) {
  const session = exec?.agent?.session
  const { cwd, executionWorld } = session?.header ?? {}
  if (!executionWorld?.startsWith('ssh:') || !cwd || !posix.isAbsolute(cwd)) return '请在 SSH 远程工作区中导出 PDF。'
  const target = destination(cwd, args.directory)
  if (!target) return '请指定当前远程工作区内的目录 directory，不能包含 ..。'
  const id = typeof args.id === 'string' ? args.id.trim() : ''
  if (Boolean(id) === (args.all === true)) return '请指定单篇论文 id 或明确使用 all=true 导出整库。'
  const papers = id ? [library.getPaper(id)].filter(Boolean) : library.paperDocs()
  if (!papers.length) return id ? '没有找到这篇论文。' : '文献库是空的。'
  let scope
  try { scope = session.executionContext(library.ctx) }
  catch { return 'SSH 连接不可用，请重新连接。' }
  if (!['workspace-write', 'danger-full-access'].includes(scope.fs?.sandboxMode) || !scope.executionLifetime) {
    return '远程工作区不可写，无法传输 PDF。'
  }
  const signal = AbortSignal.any([scope.executionLifetime, exec.signal].filter(Boolean))
  const download = args.downloadMissing === true
  const reason = `将文献库中${id ? '的论文 ' + id : '全部 ' + papers.length + ' 篇论文'}的 PDF 上传至 SSH 工作区 ${executionWorld.slice(-8)} 的 ${target.directory}。已有文件不会被覆盖。`
    + (download ? '缺失的 PDF 将先由本机尝试联网下载。' : '仅传输已缓存的 PDF。')
  const decision = await library.ctx.get('approval')?.request({
    agent: exec.agent, callId: exec.callId, toolName: 'paper_library', reason, signal,
  })
  if (decision !== 'allowed-once' || signal.aborted) return '未获上传授权或操作已取消。请勿改用其他方式传输。如未出现审批提示，请使用允许审批的 Workspace Write 模式。'

  let saved = 0
  let same = 0
  let failed = 0
  const details = []
  for (const doc of papers) {
    if (signal.aborted) break
    const name = filename(doc)
    const bytes = await readPdf(library, doc, download).catch(() => undefined)
    if (signal.aborted) break
    const status = bytes ? await transfer(scope, cwd, target.parts, name, bytes,
      AbortSignal.any([signal, AbortSignal.timeout(300_000)])).catch(() => 'disconnected') : 'missing'
    if (status === 'saved') saved++
    else if (status === 'same') same++
    else failed++
    const label = { saved: '已上传', same: '已存在且校验一致', conflict: '同名冲突，未覆盖',
      missing: '无可用 PDF', unsafe: '目标目录不安全或不可写', failed: '写入或校验失败', disconnected: '传输中断' }[status]
    if (id || (status !== 'saved' && status !== 'same' && details.length < 30)) details.push(label + ' · ' + name)
    if (status === 'unsafe' || status === 'disconnected') break
  }
  return [`远程目录 ${target.directory}，共 ${papers.length} 篇，已上传 ${saved}，相同跳过 ${same}，失败 ${failed}，未处理 ${papers.length - saved - same - failed}。`, ...details].join('\n')
}
