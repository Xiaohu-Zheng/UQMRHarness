import { spawn, type ChildProcess } from 'node:child_process'
import http from 'node:http'
import { createServer } from 'node:net'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

/** How the desktop shell invokes one `uqmr web` process. */
export interface RuntimeSpec {
  /** Executable to spawn. */
  command: string
  /** Arguments after the command. */
  args: string[]
  /** Working directory: the uqmr web default workspace root. */
  cwd: string
}

export interface RuntimeSource {
  /** `app.isPackaged`: false runs the checkout through tsx, true runs the bundled compiled CLI. */
  isPackaged: boolean
  /** `app.getAppPath()`: apps/desktop in dev, the resources/app.asar directory when packaged. */
  appPath: string
  /** `process.resourcesPath`: the installed app's resources/ directory. */
  resourcesPath: string
  /** Free localhost port handed to `uqmr web --port`. */
  port: number
}

/**
 * Resolve the `uqmr web` invocation for the current mode.
 *
 * dev runs the checkout's TypeScript entry through tsx exactly like the root
 * `pnpm uqmr` script, with the checkout as the default workspace root. packaged
 * runs the bundled compiled CLI with the Node runtime shipped under
 * extraResources, with the user's home as the default workspace root. The
 * deploy-staged app tree places the compiled CLI at its root (`app/lib/bin.js`),
 * matching what `prepare-runtime.ts` assembles and the staging smoke verifies.
 * @param source - Where the shell runs and which port to serve on.
 * @returns The executable, its arguments, and the workspace root to spawn with.
 */
export function resolveRuntimeSpec(source: RuntimeSource): RuntimeSpec {
  if (source.isPackaged) {
    const runtimeDir = join(source.resourcesPath, 'uqmr-runtime')
    return {
      command: join(runtimeDir, 'node.exe'),
      args: [
        join(runtimeDir, 'app', 'lib', 'bin.js'),
        'web',
        '--port',
        String(source.port),
      ],
      cwd: homedir(),
    }
  }
  const repoRoot = resolve(source.appPath, '..', '..')
  return {
    command: process.platform === 'win32' ? 'node.exe' : 'node',
    args: [
      '--import',
      'tsx/esm',
      join(repoRoot, 'apps', 'cli', 'src', 'bin.ts'),
      'web',
      '--port',
      String(source.port),
    ],
    cwd: repoRoot,
  }
}

/**
 * Ask the OS for one free localhost port. The port is bound only long enough
 * to observe its availability; uqmr web binds it afterwards, so a racing claim
 * surfaces through the runtime's readiness poll instead.
 * @returns A port number that answered as free at call time.
 */
export function findFreePort(): Promise<number> {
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

export interface RunningRuntime {
  /** The spawned `uqmr web` process tree root. */
  child: ChildProcess
  /** Resolves when the served root answers 200; rejects on early exit or timeout. */
  ready: Promise<void>
  /** Tail of combined runtime output for failure diagnostics. */
  outputTail: () => string
}

const READY_TIMEOUT_MS = 60_000
const READY_POLL_MS = 500
const OUTPUT_TAIL_LINES = 40

/**
 * Spawn the `uqmr web` process and resolve {@link RunningRuntime.ready} once the
 * served root answers HTTP 200. Runtime output is captured into a bounded tail
 * that failure paths surface; a runtime that exits before serving or stays
 * silent past the timeout rejects.
 * @param spec - The resolved invocation from {@link resolveRuntimeSpec}.
 * @param port - The port readiness polls; same value passed to `uqmr web`.
 * @returns The running child with its readiness promise and output tail.
 */
export function startRuntime(spec: RuntimeSpec, port: number): RunningRuntime {
  const lines: string[] = []
  const child = spawn(spec.command, spec.args, {
    cwd: spec.cwd,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  })
  const collect = (chunk: Buffer): void => {
    for (const line of chunk.toString().split(/\r?\n/)) {
      if (line.trim() !== '') lines.push(line)
    }
    if (lines.length > OUTPUT_TAIL_LINES) lines.splice(0, lines.length - OUTPUT_TAIL_LINES)
  }
  // The literal ['ignore', 'pipe', 'pipe'] stdio above types both streams as
  // present, so the optional chain is unnecessary.
  child.stdout.on('data', collect)
  child.stderr.on('data', collect)

  const outputTail = (): string => lines.join('\n')
  const ready = new Promise<void>((resolveReady, rejectReady) => {
    const startedAt = Date.now()
    const fail = (message: string): void => {
      clearInterval(poll)
      rejectReady(new Error(`${message}\n--- uqmr web output ---\n${outputTail()}`))
    }
    const poll = setInterval(() => {
      if (child.exitCode !== null) {
        fail(`uqmr web exited with code ${child.exitCode} before serving`)
        return
      }
      if (Date.now() - startedAt > READY_TIMEOUT_MS) {
        fail(`uqmr web did not serve on port ${port} within ${READY_TIMEOUT_MS / 1000}s`)
        return
      }
      const request = http.get({ host: '127.0.0.1', port, path: '/' }, (response) => {
        response.resume()
        if (response.statusCode === 200) {
          clearInterval(poll)
          resolveReady()
        }
      })
      request.on('error', () => {
        // Not serving yet; the next poll retries.
      })
    }, READY_POLL_MS)
  })

  return { child, ready, outputTail }
}

/**
 * Kill the runtime and its whole process tree: uqmr web spawns helper children
 * (config subprocesses, terminals) that must not outlive the window. Windows
 * needs `taskkill /T` because a plain kill only reaches the direct child.
 * @param child - The runtime process tree root from {@link startRuntime}.
 */
export function stopRuntime(child: ChildProcess): void {
  if (child.pid === undefined || child.exitCode !== null) return
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    })
  } else {
    child.kill('SIGTERM')
  }
}
