/**
 * Unit tests for the filesystem layer: plugin-data paths, the user-override
 * settings file, and the PDF-root resolution order (user > config > default).
 */
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  clearUserSettings, defaultPdfRoot, loadUserSettings, pluginDataDir,
  resolvePdfRoot, resolvePreviousPdfRoot, saveUserSettings, settingsFile,
} from '../src/store.js'

const home = await mkdtemp(path.join(tmpdir(), 'dsh-paper-mgmt-store-'))
process.env.UQMR_HOME = home
try {
  // Paths follow the paper-watch layout under UQMR_HOME.
  assert.equal(pluginDataDir(), path.join(home, 'plugin-data', 'uqmr-paper-management'))
  assert.equal(defaultPdfRoot(), path.join(home, 'plugin-data', 'uqmr-paper-management', 'pdfs'))
  assert.equal(settingsFile(), path.join(home, 'plugin-data', 'uqmr-paper-management', 'settings.json'))

  // No settings file: everything default, no problem.
  assert.deepEqual(await loadUserSettings(), { settings: {}, problem: null })

  // Resolution: default first, then a configured value, then the user override.
  const defaulted = resolvePdfRoot('', {})
  assert.equal(defaulted.source, 'default')
  assert.equal(defaulted.root, defaultPdfRoot())
  const configured = resolvePdfRoot('D:/Papers', {})
  assert.equal(configured.source, 'config')
  assert.equal(path.resolve(configured.root), path.resolve('D:/Papers'))
  const overridden = resolvePdfRoot('D:/Papers', { pdfRoot: '  E:/MyLib  ' })
  assert.equal(overridden.source, 'user')
  assert.equal(path.resolve(overridden.root), path.resolve('E:/MyLib'))

  // Save + load round-trip; the override wins over the config after saving.
  await saveUserSettings({ pdfRoot: 'E:/MyLib' })
  const loaded = await loadUserSettings()
  assert.deepEqual(loaded, { settings: { pdfRoot: 'E:/MyLib' }, problem: null })
  assert.equal(resolvePdfRoot('', loaded.settings).source, 'user')

  // The previous root is loaded with the same trimming, and is null before
  // the first root change.
  assert.equal(resolvePreviousPdfRoot({}), null)
  await saveUserSettings({ pdfRoot: 'E:/MyLib', pdfRootPrevious: '  D:/Old  ' })
  const withPrevious = await loadUserSettings()
  assert.equal(resolvePreviousPdfRoot(withPrevious.settings), path.resolve('D:/Old'))

  // A broken settings file falls back with a problem report, not a crash.
  await writeFile(settingsFile(), '{broken json', 'utf8')
  const broken = await loadUserSettings()
  assert.equal(typeof broken.problem, 'string')
  assert.deepEqual(broken.settings, {})

  // Clear removes the file and is idempotent; resolution falls back again.
  await clearUserSettings()
  assert.deepEqual(await loadUserSettings(), { settings: {}, problem: null })
  await clearUserSettings()
  assert.equal(resolvePdfRoot('', {}).source, 'default')
} finally {
  delete process.env.UQMR_HOME
  await rm(home, { recursive: true, force: true })
}

console.log('store.test: ok')
