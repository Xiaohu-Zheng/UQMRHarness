/**
 * Assemble the packaged desktop runtime under `.build/uqmr-runtime/`:
 *
 * - `app/` — the complete `uqmr web` closure. pnpm legacy deploy can only
 *   deploy one project at a time and never materializes a deployed workspace
 *   dependency's own `workspace:^` dependencies, so the assembly deploys the
 *   CLI and the web bundle separately and merges the two materialized trees.
 *   Deploys run with `--node-linker=hoisted` so the closure is a flat,
 *   single-copy `node_modules` — the default symlinked layout doubles on disk
 *   once junctions are materialized (store copy plus expanded copy).
 * - `node.exe` — the shipped Node runtime (same major as the dev checkout).
 *
 * The last step is the only acceptance test that matters: the staged runtime
 * must serve the real UQMR web UI, with the same invocation the packaged
 * shell uses (`<runtime>/node.exe app/lib/bin.js web --port <free>`).
 *
 * Run from the repository root: `pnpm --filter @uqmr/desktop run package`.
 * @module prepare-runtime
 */

import { spawn, spawnSync } from 'node:child_process'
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
const runtimeRoot = join(buildRoot, 'uqmr-runtime')
const runtimeApp = join(runtimeRoot, 'app')
const runtimeNodeExe = join(runtimeRoot, 'node.exe')

const CLI_PACKAGE = '@deepseek-ai/dsh'
const WEBAPP_PACKAGE = '@deepseek-ai/dsh-web-app'
/** Relative to the workspace root, as `pnpm deploy` resolves its target. */
const DEPLOY_CLI_TARGET = 'apps/desktop/.build/deploy-cli'
const DEPLOY_WEBAPP_TARGET = 'apps/desktop/.build/deploy-webapp'

/** Peer packages the prod deploy never materializes; asserted after the generic fallback pass. */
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

/** System32 absolute paths: spawning from slimmed-down environments (CI, IDE) cannot rely on PATH. */
const system32 = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32')
const robocopyExe = join(system32, 'Robocopy.exe')
const cmdExe = join(system32, 'cmd.exe')
const taskkillExe = join(system32, 'taskkill.exe')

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
async function deploy(target: string, packageName: string, allowUnusedPatches = false): Promise<void> {
  const targetRoot = join(repoRoot, target)
  // A previous failed deploy can leave a half-written staging (package.json
  // first, node_modules never built); reuse only a complete tree.
  const complete = fs.existsSync(join(targetRoot, 'package.json'))
    && fs.existsSync(join(targetRoot, 'node_modules'))
  if (complete) {
    log(`deploy ${packageName} -> ${target} (existing target reused)`)
    return
  }
  log(`deploy ${packageName} -> ${target}`)
  await runPnpm([
    '--filter', packageName,
    'deploy', '--legacy', '--prod', '--node-linker=hoisted',
    ...(allowUnusedPatches ? ['--config.allow-unused-patches=true'] : []),
    target,
  ])
}

/**
 * Materialize one deployed tree into the runtime app directory. Hoisted
 * deploys are already plain files; robocopy is kept for its multi-threaded
 * copy and long-path tolerance (exit codes 0-7 are robocopy success codes,
 * e.g. 1 = files copied). The webapp tree is copied second, overwriting
 * equal-content files from the CLI tree.
 */
function materialize(from: string, to: string): Promise<void> {
  return new Promise((resolveCopy, rejectCopy) => {
    const child = spawn(robocopyExe, [
      from, to, '/E', '/MT:16', '/NFL', '/NDL', '/NJH', '/NJS', '/NP',
    ], { windowsHide: true, stdio: 'ignore' })
    child.on('error', rejectCopy)
    child.on('exit', (code) => {
      if (code !== null && code < 8) resolveCopy()
      else rejectCopy(new Error(`robocopy ${from} -> ${to} failed with exit code ${code}`))
    })
  })
}

/** Every workspace member that ships a package.json, by package name. */
function buildWorkspaceMap(): Map<string, string> {
  const map = new Map<string, string>()
  const addMember = (dir: string): void => {
    const manifest = join(repoRoot, dir, 'package.json')
    if (!fs.existsSync(manifest)) return
    const name = /** @type {any} */ (JSON.parse(fs.readFileSync(manifest, 'utf8'))).name
    if (typeof name === 'string') map.set(name, dir)
  }
  const addChildren = (dir: string): void => {
    const parent = join(repoRoot, dir)
    if (!fs.existsSync(parent)) return
    for (const entry of fs.readdirSync(parent, { withFileTypes: true })) {
      if (entry.isDirectory() && entry.name !== 'node_modules') addMember(join(dir, entry.name))
    }
  }
  addMember(join('native', 'landlock-run'))
  addChildren(join('native', 'landlock-run', 'packages'))
  addMember(join('python', 'sdk-runtime'))
  addChildren('vendor')
  for (const group of fs.readdirSync(join(repoRoot, 'packages'), { withFileTypes: true })) {
    if (group.isDirectory()) addChildren(join('packages', group.name))
  }
  return map
}

/**
 * Workspace members the closure depends on but that are not installed: the
 * prod deploy skips peers (the Service Definitions declared through
 * `peerDependencies`) and `link:` overrides (cosmokit, schemastery).
 */
function collectMissingWorkspacePackages(nodeModules: string, workspace: Map<string, string>): string[] {
  const missing = new Set<string>()
  const consider = (name: string, optional: boolean): void => {
    if (optional || !workspace.has(name)) return
    if (!fs.existsSync(join(nodeModules, ...name.split('/')))) missing.add(name)
  }
  function visitPackage(dir: string): void {
    const manifest = join(dir, 'package.json')
    if (!fs.existsSync(manifest)) return
    let pkg
    try {
      pkg = JSON.parse(fs.readFileSync(manifest, 'utf8'))
    } catch {
      return
    }
    for (const name of Object.keys(pkg.dependencies ?? {})) consider(name, false)
    const meta = pkg.peerDependenciesMeta ?? {}
    for (const name of Object.keys(pkg.peerDependencies ?? {})) consider(name, meta[name]?.optional === true)
  }
  const visit = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      if (entry.name.startsWith('.')) continue
      if (entry.name.startsWith('@')) {
        for (const sub of fs.readdirSync(join(dir, entry.name), { withFileTypes: true })) {
          if (sub.isDirectory()) visitPackage(join(dir, entry.name, sub.name))
        }
      } else {
        visitPackage(join(dir, entry.name))
      }
    }
  }
  visit(nodeModules)
  return [...missing].sort()
}

/**
 * Copy one workspace package from its source into the staged closure. The
 * dev checkout's per-package `node_modules` (workspace junctions) is excluded:
 * robocopy follows junctions by default, which would materialize the whole
 * dependency tree, loop-nested, into the closure.
 */
function copyWorkspacePackage(packageName: string, source: string): Promise<void> {
  const destination = join(runtimeApp, 'node_modules', ...packageName.split('/'))
  return new Promise((resolveCopy, rejectCopy) => {
    const child = spawn(robocopyExe, [
      join(repoRoot, source), destination,
      '/E', '/XD', 'node_modules', '/XJ', '/MT:8', '/NFL', '/NDL', '/NJH', '/NJS', '/NP',
    ], { windowsHide: true, stdio: 'ignore' })
    child.on('error', rejectCopy)
    child.on('exit', (code) => {
      if (code !== null && code < 8) resolveCopy()
      else rejectCopy(new Error(`robocopy workspace fallback for ${packageName} failed with exit code ${code}`))
    })
  })
}

/**
 * Complete the staged closure from workspace sources: copy every missing
 * workspace dependency, then rescan until the closure is stable (freshly
 * copied packages can expose further gaps).
 */
async function installWorkspaceFallbacks(): Promise<void> {
  const workspace = buildWorkspaceMap()
  const nodeModules = join(runtimeApp, 'node_modules')
  for (let round = 1; ; round++) {
    const missing = collectMissingWorkspacePackages(nodeModules, workspace)
    if (missing.length === 0) return
    if (round > 4) fail(`workspace fallbacks did not converge; still missing: ${missing.join(', ')}`)
    log(`workspace fallback round ${round}: copying ${missing.join(', ')}`)
    await Promise.all(missing.map(packageName => copyWorkspacePackage(packageName, workspace.get(packageName)!)))
  }
}

/**
 * Remove one directory tree the Windows-reliable way. `fs.rmSync` dies with
 * ENOTEMPTY on deep staged trees, so the removal goes through `rd /s /q`,
 * falling back to the robocopy empty-mirror trick that tolerates long paths.
 */
function removeTree(target: string): Promise<void> {
  return new Promise((resolveRemove) => {
    if (!fs.existsSync(target)) return resolveRemove()
    const child = spawn(cmdExe, ['/c', 'rd', '/s', '/q', target], { windowsHide: true, stdio: 'ignore' })
    child.on('error', () => resolveRemove())
    child.on('exit', () => {
      if (!fs.existsSync(target)) return resolveRemove()
      const empty = join(tmpdir(), 'empty-dir-for-mirror-remove')
      fs.mkdirSync(empty, { recursive: true })
      const mirror = spawn(robocopyExe, [
        empty, target, '/MIR', '/NFL', '/NDL', '/NJH', '/NJS', '/NP',
      ], { windowsHide: true, stdio: 'ignore' })
      mirror.on('error', () => resolveRemove())
      mirror.on('exit', () => {
        fs.rmSync(empty, { force: true })
        fs.rmSync(target, { recursive: true, force: true })
        resolveRemove()
      })
    })
  })
}

/**
 * Strip sourcemaps from the staged closure. Installed runtimes are never
 * debugged against dependency sources, and the maps cost real size in the
 * installer; returns the stripped byte count for the log line.
 */
function stripSourcemaps(root: string): number {
  let bytes = 0
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.name.endsWith('.map')) {
        bytes += fs.statSync(full).size
        fs.rmSync(full, { force: true })
      }
    }
  }
  walk(root)
  return bytes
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

/** Download the Node zip through the mirror list; every failure falls through to the next mirror. */
async function downloadNodeZip(): Promise<Buffer> {
  for (const url of NODE_MIRRORS) {
    try {
      log(`downloading ${url}`)
      return await downloadBuffer(url)
    } catch (error) {
      log(`mirror failed: ${String(error)}`)
    }
  }
  return fail('all Node binary mirrors failed')
}

/**
 * Fetch the shipped Node runtime. The official build already on this machine
 * is copied when its version matches the shipped one exactly (same binary the
 * dist zip contains); otherwise the npmmirror binary mirror is tried first,
 * the official dist is the fallback.
 */
async function downloadNodeExe(): Promise<void> {
  if (fs.existsSync(runtimeNodeExe)) {
    log(`reusing existing ${runtimeNodeExe}`)
    return
  }
  const localNodeExe = join(process.env.ProgramFiles ?? 'C:\\Program Files', 'nodejs', 'node.exe')
  if (fs.existsSync(localNodeExe)) {
    const version = spawnSync(localNodeExe, ['--version'], { encoding: 'utf8' }).stdout?.trim() ?? ''
    if (version === `v${NODE_VERSION}`) {
      fs.mkdirSync(runtimeRoot, { recursive: true })
      fs.copyFileSync(localNodeExe, runtimeNodeExe)
      log(`node.exe staged from the local install (${version})`)
      return
    }
  }
  const zipPath = join(tmpdir(), NODE_ZIP_NAME)
  const extractDir = join(tmpdir(), `node-v${NODE_VERSION}-win-x64`)
  const zip = await downloadNodeZip()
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
    spawn(taskkillExe, ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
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
        join(runtimeApp, 'lib', 'bin.js'),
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
        else rejectReady(new Error(`${error.message}\n--- staged uqmr web output ---\n${tail.join('\n')}`))
      }
      const poll = setInterval(() => {
        if (child.exitCode !== null) return finish(new Error(`staged uqmr web exited with code ${child.exitCode} before serving`))
        if (Date.now() - startedAt > READY_TIMEOUT_MS) {
          return finish(new Error(`staged uqmr web did not serve on port ${port} within ${READY_TIMEOUT_MS / 1000}s`))
        }
        const request = http.get({ host: '127.0.0.1', port, path: '/' }, (response) => {
          let body = ''
          response.on('data', (chunk: Buffer) => {
            body += chunk.toString()
          })
          response.on('end', () => {
            if (response.statusCode !== 200) return
            if (!body.includes('UQMR')) {
              return finish(new Error(`staged uqmr web served 200 but the page is not UQMR:\n${body.slice(0, 400)}`))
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
  await removeTree(runtimeRoot)
  fs.mkdirSync(runtimeRoot, { recursive: true })

  await deploy(DEPLOY_CLI_TARGET, CLI_PACKAGE)
  // The web bundle's closure lacks the node-pty the workspace patches, and the
  // legacy prod deploy would otherwise fail the unused-patch check on it.
  await deploy(DEPLOY_WEBAPP_TARGET, WEBAPP_PACKAGE, true)

  log('materializing CLI tree (robocopy follows junctions into real files)')
  await materialize(join(buildRoot, 'deploy-cli'), runtimeApp)
  log('merging web bundle closure over the CLI tree')
  await materialize(join(buildRoot, 'deploy-webapp', 'node_modules'), join(runtimeApp, 'node_modules'))

  await installWorkspaceFallbacks()

  log(`stripped ${(stripSourcemaps(runtimeApp) / 1024 / 1024).toFixed(1)} MB of sourcemaps`)
  assertClosureIntegrity()
  await downloadNodeExe()
  await smokeRuntime()

  log('smoke passed: the staged runtime serves the UQMR web UI')
  log('cleaning deploy staging trees')
  await removeTree(join(buildRoot, 'deploy-cli'))
  await removeTree(join(buildRoot, 'deploy-webapp'))
  log(`runtime ready at ${runtimeRoot}`)
}

main().catch((error) => {
  fail(error instanceof Error ? error.stack ?? error.message : String(error))
})
