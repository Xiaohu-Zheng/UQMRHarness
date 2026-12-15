/**
 * Filesystem paths and the user-override settings file.
 *
 * The PDF root is two-track: the configured default (cordis profile, via the
 * plugin `Config`) and a user override the panel writes to `settings.json`
 * under plugin-data. The override takes effect on the next read — no plugin
 * restart — and "reset" deletes the file to fall back.
 */

import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/**
 * The plugin-data directory holding this plugin's files, following the
 * paper-watch layout (`<DSH_HOME>/plugin-data/<package>`).
 * @returns the absolute directory.
 */
export function pluginDataDir() {
  const home = typeof process.env.DSH_HOME === 'string' && process.env.DSH_HOME.length > 0
    ? process.env.DSH_HOME
    : path.join(os.homedir(), '.dsh')
  return path.join(home, 'plugin-data', 'dsh-paper-management')
}

/** The default PDF storage root when neither config nor user says otherwise. */
export function defaultPdfRoot() {
  return path.join(pluginDataDir(), 'pdfs')
}

/** The user-override settings file. */
export function settingsFile() {
  return path.join(pluginDataDir(), 'settings.json')
}

/**
 * Load the user-override settings. A missing file is the normal
 * everything-default state; an unreadable or malformed file reports a
 * problem and the caller falls back to the configured defaults with a
 * warning — matching the paper-watch reader-list posture, so one bad file
 * cannot take the panel down.
 * @returns `{ settings, problem }`.
 */
export async function loadUserSettings() {
  let text
  try {
    text = await fs.readFile(settingsFile(), 'utf8')
  } catch (error) {
    if (error !== null && typeof error === 'object' && error.code === 'ENOENT') {
      return { settings: {}, problem: null }
    }
    return { settings: {}, problem: `settings unreadable: ${String(error?.message ?? error)}` }
  }
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    return { settings: {}, problem: 'settings is not valid JSON; defaults are in effect' }
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { settings: {}, problem: 'settings has no object root; defaults are in effect' }
  }
  const settings = {}
  if (typeof parsed.pdfRoot === 'string' && parsed.pdfRoot.trim().length > 0) {
    settings.pdfRoot = parsed.pdfRoot.trim()
  }
  if (typeof parsed.pdfRootPrevious === 'string' && parsed.pdfRootPrevious.trim().length > 0) {
    settings.pdfRootPrevious = parsed.pdfRootPrevious.trim()
  }
  return { settings, problem: null }
}

/**
 * Save the user-override settings atomically.
 * @param settings - the validated settings object.
 */
export async function saveUserSettings(settings) {
  const file = settingsFile()
  await fs.mkdir(path.dirname(file), { recursive: true })
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`
  await fs.writeFile(temp, `${JSON.stringify(settings)}\n`, 'utf8')
  await fs.rename(temp, file)
}

/**
 * Delete the user-override settings file; an absent file is fine.
 */
export async function clearUserSettings() {
  try {
    await fs.unlink(settingsFile())
  } catch (error) {
    if (error === null || typeof error !== 'object' || error.code !== 'ENOENT') throw error
  }
}

/**
 * Resolve the PDF root in effect: the user override wins, then the
 * configured value, then the default under plugin-data.
 * @param configured - the plugin `Config.pdfRoot`, when set.
 * @param userSettings - the loaded user-override settings.
 * @returns `{ root, source }` with source `user`, `config`, or `default`.
 */
export function resolvePdfRoot(configured, userSettings) {
  const override = typeof userSettings?.pdfRoot === 'string' ? userSettings.pdfRoot.trim() : ''
  if (override.length > 0) return { root: path.resolve(override), source: 'user' }
  const base = typeof configured === 'string' && configured.trim().length > 0
    ? configured.trim()
    : defaultPdfRoot()
  return { root: path.resolve(base), source: base === defaultPdfRoot() ? 'default' : 'config' }
}

/**
 * Resolve the PDF root that was in effect before the latest root change —
 * where files copied by an earlier layout still live. `null` before the
 * first change, so there is no guesswork about where a migration starts.
 * @param userSettings - the loaded user-override settings.
 * @returns the absolute previous root, or `null`.
 */
export function resolvePreviousPdfRoot(userSettings) {
  const previous = typeof userSettings?.pdfRootPrevious === 'string'
    ? userSettings.pdfRootPrevious.trim()
    : ''
  return previous.length > 0 ? path.resolve(previous) : null
}
