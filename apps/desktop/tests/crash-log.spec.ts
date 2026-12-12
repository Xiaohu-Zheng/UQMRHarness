import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { formatError, writeCrashLog, type CrashLogFields } from '../src/crash-log.ts'

function fields(overrides: Partial<CrashLogFields> = {}): CrashLogFields {
  return {
    dir: mkdtempSync(join(tmpdir(), 'uqmr-crash-log-')),
    phase: 'running',
    appLabel: '@uqmr/desktop 0.0.0-test',
    locale: 'zh-CN',
    electronVersion: '44.0.0',
    nodeVersion: '24.0.0',
    platform: 'linux x64',
    pid: 4321,
    error: new Error('boom'),
    timestamp: new Date('2026-12-12T00:20:58.238Z'),
    ...overrides,
  }
}

describe('formatError', () => {
  it('renders the header and stack frames without repeating the header line', () => {
    const text = formatError(new Error('boom'))
    expect(text.split('\n')[0]).toBe('Error: boom')
    expect(text).toContain('    at ')
    expect(text.match(/Error: boom/g)).toHaveLength(1)
  })

  it('follows the cause chain with [cause] prefixes', () => {
    const transport = new Error('read ECONNRESET', { cause: new Error('socket hung up') })
    const text = formatError(new Error('fetch failed', { cause: transport }))
    expect(text).toContain('Error: fetch failed')
    expect(text).toContain('[cause] Error: read ECONNRESET')
    expect(text).toContain('[cause] Error: socket hung up')
  })

  it('elides a cyclic cause chain instead of looping forever', () => {
    const a: Error & { cause?: unknown } = new Error('a')
    const b: Error & { cause?: unknown } = new Error('b')
    a.cause = b
    b.cause = a
    const text = formatError(a)
    expect(text).toContain('… (cause chain deeper than 5)')
  })

  it('falls back to string form for non-Error values', () => {
    expect(formatError('plain')).toBe('plain')
    expect(formatError(42)).toBe('42')
    expect(formatError({ code: 'ECONNRESET' })).toBe('{"code":"ECONNRESET"}')
  })
})

describe('writeCrashLog', () => {
  it('creates the directory and writes the upstream diagnostic-report format', () => {
    const dir = join(tmpdir(), 'uqmr-crash-log-nested', 'logs')
    const path = writeCrashLog(fields({ dir }))
    expect(path).toBeDefined()
    const body = readFileSync(path!, 'utf8')
    expect(body).toContain('time: 2026-12-12T00:20:58.238Z')
    expect(body).toContain('source: main')
    expect(body).toContain('phase: running')
    expect(body).toContain('app: @uqmr/desktop 0.0.0-test')
    expect(body).toContain('platform: linux x64')
    expect(body).toContain('electron: 44.0.0')
    expect(body).toContain('node: 24.0.0')
    expect(body).toContain('locale: zh-CN')
    expect(body).toContain('shell pid: 4321')
    expect(body).toContain('--- error ---')
    expect(body).toContain('Error: boom')
  })

  it('matches the upstream dashed-ISO file-name convention', () => {
    const dir = fields().dir
    writeCrashLog(fields({ dir }))
    expect(readdirSync(dir)).toEqual(['crash-2026-12-12T00-20-58-238Z-main.log'])
  })

  it('drops the write instead of throwing on an unwritable directory', () => {
    const occupied = join(tmpdir(), `uqmr-crash-log-occupied-${process.pid}-${Date.now()}`)
    writeFileSync(occupied, 'not a directory', 'utf8')
    expect(writeCrashLog(fields({ dir: join(occupied, 'sub') }))).toBeUndefined()
    expect(existsSync(occupied)).toBe(true)
  })
})
