/**
 * Closure fixer for the staged desktop runtime. pnpm legacy deploy never
 * materializes a deployed workspace package's own `workspace:^` dependencies
 * (the web bundle, dsh-app-boot, and every other workspace package are copied
 * as plain directories), so after the two-tree merge this walks every staged
 * workspace package's dependencies and copies any missing workspace package
 * from its source in this repository, breadth-first until fixed point.
 *
 * Run from the repository root: `node --import tsx/esm apps/desktop/scripts/fixup-closure.ts`.
 * @module fixup-closure
 */

import { spawn } from 'node:child_process'
import fs from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const stagingNm = join(repoRoot, 'apps', 'desktop', '.build', 'uqmr-runtime', 'app', 'node_modules')

const log = (message: string): void => {
  console.log(`[fixup-closure] ${message}`)
}

/** Workspace roots that can hold deployable packages, as package-name -> source dir. */
const SCAN_ROOTS = [
  'packages/*/*',
  'apps/*',
  'vendor/*',
  'native/landlock-run/packages/*',
]

/**
 * Expand one workspace root pattern (`literal`/`*` segments only) into the
 * directories whose last segment can hold a package manifest.
 */
function expandPattern(pattern: string): string[] {
  const parts = pattern.split('/')
  let current = [join(repoRoot, parts[0]!)]
  for (const part of parts.slice(1)) {
    const next: string[] = []
    for (const dir of current) {
      if (!fs.existsSync(dir)) continue
      if (part === '*') {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          if (entry.isDirectory()) next.push(join(dir, entry.name))
        }
      } else {
        const target = join(dir, part)
        if (fs.existsSync(target)) next.push(target)
      }
    }
    current = next
  }
  return current
}

/** Map every workspace package name to its source directory. */
function buildSourceMap(): Map<string, string> {
  const map = new Map<string, string>()
  for (const root of SCAN_ROOTS) {
    for (const dir of expandPattern(root)) {
      const manifest = join(dir, 'package.json')
      if (!fs.existsSync(manifest)) continue
      try {
        const name: unknown = JSON.parse(fs.readFileSync(manifest, 'utf8')).name
        if (typeof name === 'string' && name.length > 0) map.set(name, dir)
      } catch {
        // Unreadable manifests are not deployable packages; skip them.
      }
    }
  }
  return map
}

function robocopy(source: string, destination: string): Promise<void> {
  return new Promise((resolveCopy, rejectCopy) => {
    const child = spawn('robocopy', [
      source, destination, '/E', '/MT:8', '/NFL', '/NDL', '/NJH', '/NJS', '/NP',
      '/XD', 'node_modules', '.git',
    ], { windowsHide: true, stdio: 'ignore' })
    child.on('error', rejectCopy)
    child.on('exit', (code) => {
      if (code !== null && code < 8) resolveCopy()
      else rejectCopy(new Error(`robocopy ${source} failed with exit code ${code}`))
    })
  })
}

/** Every dependency declaration type can carry a runtime import; optionals and host-supplied peers tolerate absence. */
type DependencyManifest = {
  dependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
  optionalDependencies?: Record<string, string>
}

function runtimeDeps(manifest: DependencyManifest): Array<{ name: string; optional: boolean; peer: boolean }> {
  const out: Array<{ name: string; optional: boolean; peer: boolean }> = []
  for (const { name, optional, peer } of [
    ...Object.keys(manifest.dependencies ?? {}).map(name => ({ name, optional: false, peer: false })),
    ...Object.keys(manifest.peerDependencies ?? {}).map(name => ({ name, optional: false, peer: true })),
    ...Object.keys(manifest.optionalDependencies ?? {}).map(name => ({ name, optional: true, peer: false })),
  ]) out.push({ name, optional, peer })
  return out
}

/**
 * Locate an already-installed third-party package for copying. The workspace
 * root's own node_modules only exposes the root importer's dependencies, so a
 * transitive package is found through its `.pnpm` store entry instead. pnpm
 * truncates long store directory names (`@opentelemetry+exporter-log_<hash>`),
 * so store matching filters by a bounded prefix and confirms the candidate by
 * the exact package manifest. A workspace package can also vendor deps in its
 * own node_modules (the session-telemetry-otel @opentelemetry set): those are
 * tried between the two. The first match wins: the desktop closure tolerates
 * one version per name.
 */
const PNPM_PREFIX_CHARS = 20
let storeEntries: string[] | undefined

function locateInstalled(name: string, sourceMap: Map<string, string>): { source: string; note: string } | undefined {
  const topLevel = join(repoRoot, 'node_modules', name)
  if (fs.existsSync(join(topLevel, 'package.json'))) {
    return { source: fs.realpathSync(topLevel), note: 'root node_modules' }
  }
  for (const source of sourceMap.values()) {
    const vendored = join(source, 'node_modules', name)
    if (fs.existsSync(join(vendored, 'package.json'))) {
      return { source: fs.realpathSync(vendored), note: 'workspace-package node_modules' }
    }
  }
  const store = join(repoRoot, 'node_modules', '.pnpm')
  if (!fs.existsSync(store)) return undefined
  storeEntries ??= fs.readdirSync(store)
  const sanitized = name.includes('/') ? name.replace('/', '+') : name
  const prefix = sanitized.slice(0, PNPM_PREFIX_CHARS)
  for (const entry of storeEntries) {
    if (!entry.startsWith(prefix)) continue
    const inner = join(store, entry, 'node_modules', name)
    if (fs.existsSync(join(inner, 'package.json'))) {
      return { source: join(store, entry, 'node_modules', name), note: entry }
    }
  }
  return undefined
}

async function main(): Promise<void> {
  const sourceMap = buildSourceMap()
  log(`workspace source map: ${sourceMap.size} packages`)

  const staged: string[] = []
  const scopeDirs = fs.readdirSync(stagingNm, { withFileTypes: true })
  for (const entry of scopeDirs) {
    if (!entry.isDirectory()) continue
    if (entry.name.startsWith('@')) {
      for (const inner of fs.readdirSync(join(stagingNm, entry.name), { withFileTypes: true })) {
        if (inner.isDirectory()) staged.push(`${entry.name}/${inner.name}`)
      }
    } else if (fs.existsSync(join(stagingNm, entry.name, 'package.json'))) {
      staged.push(entry.name)
    }
  }
  log(`staged packages: ${staged.length}`)

  const queue = [...staged]
  const visited = new Set<string>(staged)
  const skippedOptional: string[] = []
  while (queue.length > 0) {
    const name = queue.shift()!
    const dir = join(stagingNm, name)
    const manifestPath = join(dir, 'package.json')
    if (!fs.existsSync(manifestPath)) continue
    let manifest: DependencyManifest
    try {
      manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
    } catch {
      continue
    }
    for (const dep of runtimeDeps(manifest)) {
      if (visited.has(dep.name)) continue
      const sourceMapHit = sourceMap.get(dep.name)
      const located = sourceMapHit !== undefined
        ? { source: sourceMapHit, note: 'workspace source' }
        : locateInstalled(dep.name, sourceMap)
      if (located === undefined) {
        // Optionals and host-supplied peers may be absent by contract.
        if (dep.optional || dep.peer) {
          skippedOptional.push(`${dep.name}${dep.peer ? ' (peer)' : ''}`)
          visited.add(dep.name)
          continue
        }
        throw new Error(`staged package ${name} needs ${dep.name} but it exists neither as a workspace package nor in the installed store`)
      }
      log(`copying ${dep.name} [${located.note}] (needed by ${name})`)
      await robocopy(located.source, join(stagingNm, dep.name))
      visited.add(dep.name)
      queue.push(dep.name)
    }
  }
  if (skippedOptional.length > 0) log(`skipped absent optionals: ${skippedOptional.join(', ')}`)
  log(`fixup complete: ${visited.size - staged.length} packages copied, ${visited.size} packages in closure`)
}

main().catch((error) => {
  console.error('[fixup-closure] FAILED:', error instanceof Error ? error.stack ?? error.message : error)
  process.exit(1)
})
