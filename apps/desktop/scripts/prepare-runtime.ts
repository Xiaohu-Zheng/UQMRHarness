/**
 * Assemble the packaged desktop runtime under `.build/dsh-runtime/`:
 *
 * - `app/` — the complete `dsh web` closure. pnpm legacy deploy can only
 *   deploy one project at a time and never materializes a deployed workspace
 *   dependency's own `workspace:^` dependencies, so the assembly deploys the
 *   CLI and the web bundle separately and merges the two materialized trees.
 * - `node.exe` — the shipped Node runtime (same major as the dev checkout).
 *
 * The last step is the only acceptance test that matters: the staged runtime
 * must serve the real UQMR web UI, with the same invocation the packaged
 * shell uses (`<runtime>/node.exe app/lib/bin.js web --port <free>`).
 *
 * Run from the repository root: `pnpm --filter @uqmr/desktop run package`.
 * @module prepare-runtime
 */

import { spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import { createServer } from 'node:net'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import extract from 'extract-zip'

const desktopRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const repoRoot = resolve(desktopRoot, '..', '..')
const buildRoot = join(desktopRoot, '.build')
const runtimeRoot = join(buildRoot, 'dsh-runtime')
const runtimeApp = join(runtimeRoot, 'app')
const runtimeNodeExe = join(runtimeRoot, 'node.exe')

const CLI_PACKAGE = '@deepseek-ai/dsh'
const WEBAPP_PACKAGE = '@deepseek-ai/dsh-web-app'
/** Relative to the workspace root, as `pnpm deploy` resolves its target. */
const DEPLOY_CLI_TARGET = 'apps/desktop/.build/deploy-cli'
const DEPLOY_WEBAPP_TARGET = 'apps/desktop/.build/deploy-webapp'

/** Workspace sources of the web bundle's peer packages the deploys never materialize. */
const PEER_FALLBACKS: Array<[packageName: string, source: string]> = [
  ['@deepseek-ai/dsh-shell-env', 'packages/shell/shell-env'],
  ['@deepseek-ai/dsh-invariants', 'packages/runtime-diagnostics/invariants'],
  ['@deepseek-ai/dsh-system-prompt', 'packages/core/system-prompt'],
]

/** Same major line as the dev checkout; the packaged runtime must not drift. */
const NODE_VERSION = '24.14.1'
const NODE_ZIP_NAME = `node-v${NODE_VERSION}-win-x64.zip`
const NODE_MIRRORS = [
  `https://cdn.npmmirror.com/binaries/node/v${NODE_VERSION}/${NODE_ZIP_NAME}`,
  `https://nodejs.org/dist/v${NODE_VERSION}/${NODE_ZIP_NAME}`,
]

const READY_TIMEOUT_MS = 60_000
const READY_POLL_MS = 500

const log = (message: string): void => {
  console.log(`[prepare-runtime] ${message}`)
}

const fail = (message: string): never => {
  console.error(`[prepare-runtime] ${message}`)
  process.exit(1)
}

/** Run a pnpm command from the workspace root, inheriting output. */
function runPnpm(args: string[]): Promise<void> {
  return new Promise((resolveRun, rejectRun) => {
    const child = spawn('corepack', ['pnpm', ...args], {
      cwd: repoRoot,
      stdio: 'inherit',
      shell: process.platform === 'win32',
      windowsHide: true,
    })
    child.on('error', rejectRun)
    child.on('exit', (code) => {
      if (code === 0) resolveRun()
      else rejectRun(new Error(`pnpm ${args.join(' ')} exited with code ${code}`))
    })
  })
}

/**
 * Deploy one project's prod closure with the legacy implementation. Legacy is
 * required because this workspace does not use injected workspace packages;
 * pnpm 10+ otherwise refuses to deploy at all. An existing deploy target is
 * reused as-is: deploys are the slow step, and re-running the assembly must
 * not trigger pnpm's workspace modules purge confirmation.
 */
async function deploy(target: string, packageName: string): Promise<void> {
  const targetRoot = join(repoRoot, target)
  if (fs.existsSync(join(targetRoot, 'package.json'))) {
    log(`deploy ${packageName} -> ${target} (existing target reused)`)
    return
  }
  log(`deploy ${packageName} -> ${target}`)
  await runPnpm([
    '--filter', packageName,
    'deploy', '--legacy', '--prod', target,
  ])
}

/**
 * Materialize one deployed tree into the runtime app directory. Junctions are
 * expanded into real files, which the installer needs: extra resources must be
 * plain files, and junction targets are absolute paths into the deploy staging
 * that disappears before packaging. The webapp tree is copied second,
 * overwriting equal-content files from the CLI tree.
 *
 * This goes through robocopy rather than `fs.cpSync`: cpSync's dereference
 * mode died silently on this tree (~840 MB in), while robocopy follows
 * junctions natively, is multi-threaded, and tolerates long paths. Exit codes
 * 0-7 are robocopy success codes (bit flags, e.g. 1 = files copied).
 */
function materialize(from: string, to: string): Promise<void> {
  return new Promise((resolveCopy, rejectCopy) => {
    const child = spawn('robocopy', [
      from, to, '/E', '/MT:16', '/NFL', '/NDL', '/NJH', '/NJS', '/NP',
    ], { windowsHide: true, stdio: 'ignore' })
    child.on('error', rejectCopy)
    child.on('exit', (code) => {
      if (code !== null && code < 8) resolveCopy()
      else rejectCopy(new Error(`robocopy ${from} -> ${to} failed with exit code ${code}`))
    })
  })
}

/** Copy one missing peer package from its workspace source into the closure. */
function copyPeerFallback(packageName: string, source: string): void {
  const destination = join(runtimeApp, 'node_modules', packageName)
  if (fs.existsSync(join(destination, 'package.json'))) return
  const origin = join(repoRoot, source)
  if (!fs.existsSync(origin)) fail(`peer fallback source missing: ${origin}`)
  log(`peer fallback: copying ${source} -> node_modules/${packageName}`)
  const child = spawn('robocopy', [
    origin, destination, '/E', '/MT:8', '/NFL', '/NDL', '/NJH', '/NJS', '/NP',
  ], { windowsHide: true, stdio: 'ignore' })
  child.on('exit', (code) => {
    if (code === null || code >= 8) fail(`robocopy peer fallback for ${packageName} failed with exit code ${code}`)
  })
}

/** The staged closure must contain every file the web profile touches. */
function assertClosureIntegrity(): void {
  const mustExist = [
    'lib/bin.js',
    'config',
    join('node_modules', '@deepseek-ai', 'dsh-web-app', 'lib', 'index.js'),
    join('node_modules', '@deepseek-ai', 'dsh-web-frontend', 'dist', 'index.html'),
    join('node_modules', '@deepseek-ai', 'cordis-plugin-loader'),
    join('node_modules', '@deepseek-ai', 'cordis'),
    ...PEER_FALLBACKS.map(([packageName]) => join('node_modules', packageName, 'package.json')),
  ]
  for (const relative of mustExist) {
    if (!fs.existsSync(join(runtimeApp, relative))) {
      fail(`staged runtime is missing ${relative}`)
    }
  }
}

/** Download with mirror fallback; returns the response body as a Buffer. */
async function downloadBuffer(url: string): Promise<Buffer> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`)
  return Buffer.from(await response.arrayBuffer())
}

/**
 * Fetch the shipped Node runtime. The npmmirror binary mirror is tried first
 * (reached this machine reliably), the official dist is the fallback.
 */
async function downloadNodeExe(): Promise<void> {
  if (fs.existsSync(runtimeNodeExe)) {
    log(`reusing existing ${runtimeNodeExe}`)
    return
  }
  const zipPath = join(tmpdir(), NODE_ZIP_NAME)
  const extractDir = join(tmpdir(), `node-v${NODE_VERSION}-win-x64`)
  let zip: Buffer | undefined
  for (const url of NODE_MIRRORS) {
    try {
      log(`downloading ${url}`)
      zip = await downloadBuffer(url)
      break
    } catch (error) {
      log(`mirror failed: ${String(error)}`)
    }
  }
  if (zip === undefined) fail('all Node binary mirrors failed')
  fs.writeFileSync(zipPath, zip)
  await extract(zipPath, { dir: extractDir })
  const exe = join(extractDir, `node-v${NODE_VERSION}-win-x64`, 'node.exe')
  if (!fs.existsSync(exe)) fail(`downloaded zip lacks node.exe at ${exe}`)
  fs.mkdirSync(runtimeRoot, { recursive: true })
  fs.copyFileSync(exe, runtimeNodeExe)
  fs.rmSync(zipPath, { force: true })
  fs.rmSync(extractDir, { recursive: true, force: true })
  log(`node.exe staged (${(fs.statSync(runtimeNodeExe).size / 1024 / 1024).toFixed(1)} MB)`)
}

/** Ask the OS for one free localhost port, mirroring the shell's own logic. */
function findFreePort(): Promise<number> {
  return new Promise((resolvePort, rejectPort) => {
    const server = createServer()
    server.on('error', rejectPort)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address !== null ? address.port : 0
      server.close(() => {
        if (port > 0) resolvePort(port)
        else rejectPort(new Error('no free localhost port'))
      })
    })
  })
}

/** Kill a spawned process tree the way the packaged shell does on Windows. */
function killTree(pid: number): void {
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
  } else {
    process.kill(pid, 'SIGTERM')
  }
}

/**
 * Smoke the staged runtime exactly as the packaged shell invokes it, then
 * resolve once the served root answers with the real UI (title UQMR proves
 * the frontend dist chain is closed inside the staging).
 */
function smokeRuntime(): Promise<void> {
  return new Promise((resolveSmoke, rejectSmoke) => {
    const portReady = findFreePort().then(port => new Promise<void>((resolveReady, rejectReady) => {
      log(`smoke: serving on port ${port} (cwd = ${homedir()})`)
      const child = spawn(runtimeNodeExe, [
        join('app', 'lib', 'bin.js'),
        'web', '--port', String(port),
      ], {
        cwd: homedir(),
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      })
      const tail: string[] = []
      const collect = (chunk: Buffer): void => {
        for (const line of chunk.toString().split(/\r?\n/)) {
          if (line.trim() !== '') tail.push(line)
        }
        if (tail.length > 30) tail.splice(0, tail.length - 30)
      }
      child.stdout?.on('data', collect)
      child.stderr?.on('data', collect)
      const startedAt = Date.now()
      const finish = (error?: Error): void => {
        clearInterval(poll)
        if (child.exitCode === null) killTree(child.pid!)
        if (error === undefined) resolveReady()
        else rejectReady(new Error(`${error.message}\n--- staged dsh web output ---\n${tail.join('\n')}`))
      }
      const poll = setInterval(() => {
        if (child.exitCode !== null) return finish(new Error(`staged dsh web exited with code ${child.exitCode} before serving`))
        if (Date.now() - startedAt > READY_TIMEOUT_MS) {
          return finish(new Error(`staged dsh web did not serve on port ${port} within ${READY_TIMEOUT_MS / 1000}s`))
        }
        const request = http.get({ host: '127.0.0.1', port, path: '/' }, (response) => {
          let body = ''
          response.on('data', (chunk: Buffer) => {
            body += chunk.toString()
          })
          response.on('end', () => {
            if (response.statusCode !== 200) return
            if (!body.includes('UQMR')) {
              return finish(new Error(`staged dsh web served 200 but the page is not UQMR:\n${body.slice(0, 400)}`))
            }
            finish()
          })
        })
        request.on('error', () => {
          // Not serving yet; the next poll retries.
        })
      }, READY_POLL_MS)
    }))
    portReady.then(resolveSmoke, rejectSmoke)
  })
}

async function main(): Promise<void> {
  log(`desktop root: ${desktopRoot}`)
  fs.rmSync(runtimeRoot, { recursive: true, force: true })
  fs.mkdirSync(runtimeRoot, { recursive: true })

  await deploy(DEPLOY_CLI_TARGET, CLI_PACKAGE)
  await deploy(DEPLOY_WEBAPP_TARGET, WEBAPP_PACKAGE)

  log('materializing CLI tree (robocopy follows junctions into real files)')
  await materialize(join(buildRoot, 'deploy-cli'), runtimeApp)
  log('merging web bundle closure over the CLI tree')
  await materialize(join(buildRoot, 'deploy-webapp', 'node_modules'), join(runtimeApp, 'node_modules'))

  for (const [packageName, source] of PEER_FALLBACKS) {
    copyPeerFallback(packageName, source)
  }

  assertClosureIntegrity()
  await downloadNodeExe()
  await smokeRuntime()

  log('smoke passed: the staged runtime serves the UQMR web UI')
  log('cleaning deploy staging trees')
  fs.rmSync(join(buildRoot, 'deploy-cli'), { recursive: true, force: true })
  fs.rmSync(join(buildRoot, 'deploy-webapp'), { recursive: true, force: true })
  log(`runtime ready at ${runtimeRoot}`)
}

main().catch((error) => {
  fail(error instanceof Error ? error.stack ?? error.message : String(error))
})
