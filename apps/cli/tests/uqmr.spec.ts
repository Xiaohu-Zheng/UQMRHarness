import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { applyUqmrEnvironment, migratePaperData } from '../src/uqmr.ts'

it('maps launch options to upstream consumers and leaves legacy-only settings intact', () => {
  const env = { UQMR_HOME: 'chosen', DSH_HOME: 'old', UQMR_CWD: ' ', DSH_CWD: 'work', UQMR_TELEMETRY_DISABLED: '1' }
  applyUqmrEnvironment(env)
  expect(env).toMatchObject({ DSH_HOME: 'chosen', DSH_CWD: 'work', DSH_TELEMETRY_DISABLED: '1' })
})

it('imports only paper data, preserving originals, custom homes and subsequent edits', async () => {
  const root = await mkdtemp(join(tmpdir(), 'uqmr-upgrade-'))
  try {
    const home = join(root, '.uqmr')
    const legacy = join(root, '.dsh')
    const watch = join(legacy, 'plugin-data', 'dsh-paper-watch')
    const library = join(legacy, 'plugin-data', 'dsh-paper-management')
    const target = join(home, 'plugin-data', 'uqmr-paper-watch')
    const pdfs = join(home, 'plugin-data', 'uqmr-paper-management', 'pdfs')
    await mkdir(watch, { recursive: true })
    await mkdir(join(library, 'pdfs'), { recursive: true })
    await writeFile(join(legacy, 'settings.yaml'), 'unrelated')
    await writeFile(join(watch, 'index.json'), 'index')
    await writeFile(join(library, 'pdfs', 'example.pdf'), 'pdf')
    await symlink(legacy, join(watch, 'outside'), process.platform === 'win32' ? 'junction' : 'dir')
    await migratePaperData(home)
    await expect(readFile(join(target, 'index.json'))).rejects.toMatchObject({ code: 'ENOENT' })
    await migratePaperData(home, legacy)
    expect(await readFile(join(target, 'index.json'), 'utf8')).toBe('index')
    expect(await readFile(join(pdfs, 'example.pdf'), 'utf8')).toBe('pdf')
    await expect(readFile(join(home, 'settings.yaml'))).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(readFile(join(target, 'outside', 'settings.yaml'))).rejects.toMatchObject({ code: 'ENOENT' })
    await writeFile(join(target, 'index.json'), 'new')
    await migratePaperData(home, legacy)
    expect(await readFile(join(target, 'index.json'), 'utf8')).toBe('new')
    expect(await readFile(join(watch, 'index.json'), 'utf8')).toBe('index')
    await migratePaperData(legacy)
    expect(await readFile(join(legacy, 'plugin-data', 'uqmr-paper-watch', 'index.json'), 'utf8')).toBe('index')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
