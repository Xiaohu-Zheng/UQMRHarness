import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** How deep an `error.cause` chain is followed before it is elided. */
const MAX_CAUSE_DEPTH = 5
/** Safety valve against pathological stacks before the line budget cuts in. */
const MAX_LINES = 200

export interface CrashLogFields {
  /** Destination directory; created on demand. */
  dir: string
  /** Boot stage the crash happened in: `booting` before boot resolves, `running` after. */
  phase: 'booting' | 'running'
  /** App identity line, e.g. `@uqmr/desktop 0.1.0-rc.7`. */
  appLabel: string
  /** Session locale as reported by Electron. */
  locale: string
  /** Electron version from `process.versions`. */
  electronVersion: string
  /** Node version from `process.versions`. */
  nodeVersion: string
  /** Platform line, e.g. `win32 x64`. */
  platform: string
  /** Main-process pid. */
  pid: number
  /** The uncaught value behind the report. */
  error: unknown
  /** Injectable clock for tests; defaults to the current instant. */
  timestamp?: Date
}

/**
 * Serialize one error with its `cause` chain into readable lines: the header
 * and stack first, each cause prefixed `[cause]`, so the terminal cause of a
 * `fetch failed` (ECONNRESET and friends) is visible without unfolding.
 * @param error - The value to serialize; non-Errors fall back to their string form.
 * @returns The multi-line error block without a trailing newline.
 */
export function formatError(error: unknown): string {
  const lines: string[] = []
  appendError(error, lines, 0)
  return lines.join('\n')
}

function appendError(error: unknown, lines: string[], depth: number): void {
  const prefix = depth === 0 ? '' : '[cause] '
  if (depth > MAX_CAUSE_DEPTH) {
    lines.push(`${prefix}… (cause chain deeper than ${MAX_CAUSE_DEPTH})`)
    return
  }
  if (lines.length >= MAX_LINES) {
    lines.push('… (error block truncated)')
    return
  }
  if (error instanceof Error) {
    lines.push(`${prefix}${error.name}: ${error.message}`)
    const stack = error.stack
    if (stack !== undefined) {
      // The stack's first line repeats the header, so frames only.
      for (const frame of stack.split('\n').slice(1)) {
        if (lines.length >= MAX_LINES) {
          lines.push('… (error block truncated)')
          return
        }
        lines.push(frame)
      }
    }
    const cause: unknown = error.cause
    if (cause !== undefined) appendError(cause, lines, depth + 1)
    return
  }
  lines.push(`${prefix}${describeNonError(error)}`)
}

function describeNonError(error: unknown): string {
  // Primitives render directly; JSON.stringify drops the meaningful String form
  // for symbols and BigInts, and a function's source is no diagnostic.
  if (typeof error === 'function') return `[function ${error.name || 'anonymous'}]`
  if (typeof error !== 'object') {
    // Narrowed per primitive so each branch renders a meaningful String form.
    if (typeof error === 'string') return error
    if (typeof error === 'undefined') return 'undefined'
    if (typeof error === 'symbol' || typeof error === 'bigint') return error.toString()
    return `${error as string | number | boolean}`
  }
  try {
    return JSON.stringify(error)
  } catch {
    // Cyclic objects cannot serialize; the tag still beats nothing.
    return Object.prototype.toString.call(error)
  }
}

/**
 * Write the crash-diagnostic file the shell's failure paths leave behind, in
 * the format the upstream desktop ships (header fields, then the error block),
 * so support and postmortems read both apps identically. Best effort by
 * contract: every filesystem failure is swallowed, because this write runs
 * inside the crash path it documents and must never escalate that crash.
 * @param fields - Destination directory, app identity, and the uncaught value.
 * @returns The written file path, or undefined when the write was dropped.
 */
export function writeCrashLog(fields: CrashLogFields): string | undefined {
  const instant = fields.timestamp ?? new Date()
  const iso = instant.toISOString()
  // Windows forbids ':' and '.' is noisy in the millisecond field; the dashed
  // ISO stamp stays sortable and matches `crash-2026-12-12T00-20-58-238Z-main.log`.
  const name = `crash-${iso.replaceAll(':', '-').replaceAll('.', '-')}-main.log`
  const body = [
    `time: ${iso}`,
    'source: main',
    `phase: ${fields.phase}`,
    `app: ${fields.appLabel}`,
    `platform: ${fields.platform}`,
    `electron: ${fields.electronVersion}`,
    `node: ${fields.nodeVersion}`,
    `locale: ${fields.locale}`,
    `shell pid: ${fields.pid}`,
    '',
    '--- error ---',
    formatError(fields.error),
    '',
  ].join('\n')
  try {
    mkdirSync(fields.dir, { recursive: true })
    const path = join(fields.dir, name)
    writeFileSync(path, body, 'utf8')
    return path
  } catch {
    // A locked or denied log directory must not escalate the crash being reported.
    return undefined
  }
}
