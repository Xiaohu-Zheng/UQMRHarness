/** Durable feed of actual detections, independent of the bounded search index. */
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const windows = [7, 14, 30, 60, 90, 180, 365]
const pageSize = 30

function withHistory(file, run) {
  mkdirSync(dirname(file), { recursive: true })
  const db = new DatabaseSync(join(dirname(file), 'monitor-history.db'))
  try {
    db.exec('PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS updates ('
      + 'id INTEGER PRIMARY KEY, k TEXT UNIQUE, at INTEGER NOT NULL, link TEXT, title TEXT, '
      + 'words TEXT, payload TEXT, ignored INTEGER NOT NULL DEFAULT 0);'
      + 'CREATE INDEX IF NOT EXISTS detected ON updates(at DESC,id DESC);'
      + 'CREATE TABLE IF NOT EXISTS preferences (name TEXT PRIMARY KEY, value INTEGER)')
    return run(db)
  } finally {
    db.close()
  }
}

// Index keys contain a NUL separator. Encode it before SQLite TEXT round trips.
const encode = key => JSON.stringify(key)
const normalize = title => String(title ?? '').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '')

export function recordEvents(file, events, initial = false) {
  withHistory(file, db => {
    if (initial && db.prepare("SELECT 1 FROM preferences WHERE name='imported'").get()) return
    db.exec('BEGIN IMMEDIATE')
    const insert = db.prepare('INSERT OR IGNORE INTO updates(k,at,link,title,words,payload) VALUES(?,?,?,?,?,?)')
    for (const item of [...events].reverse()) {
      const at = Date.parse(item.at)
      if (!Number.isFinite(at) || !(item.key || item.id)) continue
      const words = [item.title, item.authors, item.sourceTitle, item.container, item.abstract].join(' ').toLowerCase()
      insert.run(encode(item.key || item.id), at, item.url || '', normalize(item.title), words, JSON.stringify(item))
    }
    db.exec("INSERT OR IGNORE INTO preferences VALUES('imported',1); COMMIT")
  })
}

export function historyPaper(file, key) {
  return withHistory(file, db => {
    const row = db.prepare('SELECT payload FROM updates WHERE k=?').get(encode(key))
    return row ? JSON.parse(row.payload) : null
  })
}

export function updateHistory(file, change) {
  return withHistory(file, db => {
    if (windows.includes(change?.days)) {
      db.prepare("INSERT OR REPLACE INTO preferences VALUES('days',?)").run(change.days)
      return true
    }
    if (typeof change?.key !== 'string' || typeof change.ignored !== 'boolean') return false
    return db.prepare('UPDATE updates SET ignored=? WHERE k=?').run(Number(change.ignored), encode(change.key)).changes > 0
  })
}

// Match the library's duplicate rules, preferring the original watch identity.
function libraryLookup(library) {
  const refs = new Map()
  const links = new Map()
  const titles = new Map()
  for (const doc of library?.paperDocs?.() ?? []) {
    if (doc.sourceRef?.startsWith('watch:')) refs.set(encode(doc.sourceRef.slice(6)), doc)
    if (doc.link) links.set(doc.link, doc)
    const title = normalize(doc.title)
    if (title) titles.set(title, doc)
  }
  return (key, link, title) => refs.get(key) ?? links.get(link) ?? titles.get(title)
}

export async function libraryStatuses(items, library, lookup = libraryLookup(library)) {
  return Promise.all(items.map(async item => {
    const doc = lookup(encode(item.key || item.id), item.url, normalize(item.title))
    if (!doc) return null
    const local = doc.pdfPath && await library.localPdf(doc).catch(() => null)
    return { id: doc.id, local: Boolean(local) }
  }))
}

function midnight(date, delta = 0) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + delta).getTime()
}

export async function readHistory(file, params, library, now = new Date()) {
  const lookup = libraryLookup(library)
  const result = withHistory(file, db => {
    const days = db.prepare("SELECT value FROM preferences WHERE name='days'").get()?.value ?? 30
    const cutoff = midnight(now, 1 - days)
    const old = params.get('view') === 'history'
    let where = old ? 'at < ?' : 'at >= ?'
    const args = [cutoff]
    const query = params.get('q')?.trim().toLowerCase()
    if (query) {
      where += ' AND instr(words,?) > 0'
      args.push(query)
    }
    for (const field of ['from', 'to']) {
      const date = new Date(params.get(field) + 'T00:00:00')
      if (!Number.isFinite(date.getTime())) continue
      where += field === 'from' ? ' AND at >= ?' : ' AND at < ?'
      args.push(midnight(date, field === 'to' ? 1 : 0))
    }
    db.function('saved', { deterministic: true }, (k, link, title) => Number(Boolean(lookup(k, link, title))))
    const counts = db.prepare('SELECT count(*) AS allCount, count(*) FILTER (WHERE ignored) AS ignored, '
      + 'count(*) FILTER (WHERE NOT ignored AND saved(k,link,title)) AS saved FROM updates WHERE ' + where).get(...args)
    counts.new = counts.allCount - counts.ignored - counts.saved
    const filter = params.get('filter')
    if (filter === 'ignored') where += ' AND ignored'
    if (filter === 'saved') where += ' AND NOT ignored AND saved(k,link,title)'
    if (filter === 'new') where += ' AND NOT ignored AND NOT saved(k,link,title)'
    const total = ['ignored', 'new', 'saved'].includes(filter) ? counts[filter] : counts.allCount
    const pages = Math.max(1, Math.ceil(total / pageSize))
    const page = Math.min(pages, Math.max(1, parseInt(params.get('page'), 10) || 1))
    const order = params.get('sort') === 'oldest' ? ' ASC' : ' DESC'
    const rows = db.prepare('SELECT payload,ignored FROM updates WHERE ' + where
      + ' ORDER BY at' + order + ',id' + order + ' LIMIT ? OFFSET ?').all(...args, pageSize, (page - 1) * pageSize)
    const watchTotal = db.prepare('SELECT count(*) AS n FROM updates WHERE at>=? AND NOT ignored').get(cutoff).n
    return { days, windows, cutoff, counts, page, pages, total, watchTotal,
      events: rows.map(row => ({ ...JSON.parse(row.payload), ignored: Boolean(row.ignored) })) }
  })
  const statuses = await libraryStatuses(result.events, library, lookup)
  result.events.forEach((item, i) => { item.library = statuses[i] })
  return result
}
