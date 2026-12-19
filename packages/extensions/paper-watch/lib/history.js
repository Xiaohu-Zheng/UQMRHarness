/** Publication feed and historical records, independent of the search index. */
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
    migratePublications(db)
    return run(db)
  } finally {
    db.close()
  }
}

// Index keys contain a NUL separator. Encode it before SQLite TEXT round trips.
const encode = key => JSON.stringify(key)
const normalize = title => String(title ?? '').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '')

// Use calendar days in the user's time zone. Keep the original detection
// timestamp in the payload and in updates.at for auditing and same-day ties.
export function dayKey(date, offset = 0) {
  return new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate() + offset)).toISOString().slice(0, 10)
}

export function publicationDate(item) {
  const value = item.publishedAt
  if (!/^\d{4}-\d\d-\d\d$/.test(value)) return null
  const stamp = Date.parse(value)
  return Number.isFinite(stamp) && new Date(stamp).toISOString().startsWith(value) ? value : null
}

function aliases(item) {
  const refs = []
  for (const value of [item.doi, item.key?.split('\u0000')[1], item.url]) {
    const doi = /(?:^|doi:|doi\.org\/|\/doi\/(?:abs\/|full\/)?)(10\.\d{4,9}\/[^\s?#]+)/i.exec(value)?.[1]
    if (doi) refs.push('doi:' + doi.toLowerCase())
    const arxiv = /(?:arxiv:|arxiv\.org\/(?:abs|pdf)\/)(\d{4}\.\d{4,5})(?:v\d+)?(?:\.pdf)?(?:[?#]|$)/i.exec(value)?.[1]
    if (arxiv) refs.push('arxiv:' + arxiv)
  }
  if (item.url) {
    try {
      const url = new URL(item.url)
      url.hash = ''
      for (const key of [...url.searchParams.keys()]) if (/^utm_/i.test(key)) url.searchParams.delete(key)
      refs.push('link:' + url.host + url.pathname + url.search)
    } catch { /* Legacy entries may have only a title. */ }
  }
  const title = normalize(item.title)
  const author = normalize(item.authors?.split(/[,;、]/)[0])
  if (title && author) refs.push('work:' + title + ':' + author)
  // When feeds omit authors, only use a full, substantial title as a fallback.
  if (title.length >= 20 && !author) refs.push('title:' + title)
  return refs
}

// Index aliases independently of the search records. Keep each publisher's
// own links in search and one representative in the monitoring feed.
function publicationWriter(db) {
  const find = db.prepare('SELECT k FROM publication_keys WHERE alias=?')
  const store = db.prepare('INSERT OR IGNORE INTO publication_keys(alias,k) VALUES(?,?)')
  return (item, key) => {
    const refs = aliases(item)
    const owner = refs.map(ref => find.get(ref)?.k).find(Boolean) ?? key
    for (const ref of refs) store.run(ref, owner)
    return owner === key
  }
}

function migratePublications(db) {
  if (db.prepare("SELECT 1 FROM preferences WHERE name='publicationDays'").get()) return
  db.exec('BEGIN IMMEDIATE; ALTER TABLE updates ADD COLUMN published TEXT;'
    + 'CREATE INDEX by_publication ON updates(published,id);'
    + 'CREATE TABLE publication_keys(alias TEXT PRIMARY KEY,k TEXT NOT NULL)')
  const claim = publicationWriter(db)
  const stamp = db.prepare('UPDATE updates SET published=? WHERE id=?')
  // Keep legacy payloads addressable by key. Prefer ignored copies so a
  // duplicate from another provider cannot make an ignored paper reappear.
  for (const row of db.prepare('SELECT id,k,payload FROM updates ORDER BY ignored DESC,id').all()) {
    const item = JSON.parse(row.payload)
    const date = publicationDate(item)
    // NULL hides duplicate rows. Undated legacy rows remain in History only.
    if (!date || claim(item, row.k)) stamp.run(date ?? '', row.id)
  }
  db.exec("INSERT INTO preferences VALUES('publicationDays',1);"
    + "UPDATE preferences SET value=30 WHERE name='days' AND value<30; COMMIT")
}

export function recordEvents(file, events, initial = false, limit = 0) {
  return withHistory(file, db => {
    if (initial && db.prepare("SELECT 1 FROM preferences WHERE name='imported'").get()) return
    db.exec('BEGIN IMMEDIATE')
    const claim = publicationWriter(db)
    const insert = db.prepare('INSERT INTO updates(k,at,link,title,words,payload,published) VALUES(?,?,?,?,?,?,?) '
      + "ON CONFLICT(k) DO UPDATE SET published=excluded.published,payload=excluded.payload WHERE updates.published='' AND excluded.published<>''")
    const added = []
    for (const item of [...events].reverse()) {
      const at = Date.parse(item.at)
      if (!Number.isFinite(at) || !(item.key || item.id)) continue
      const key = encode(item.key || item.id)
      const date = publicationDate(item)
      if (date && !claim(item, key)) continue
      const words = [item.title, item.authors, item.sourceTitle, item.container, item.abstract].join(' ').toLowerCase()
      if (insert.run(key, at, item.url || '', normalize(item.title), words, JSON.stringify(item), date ?? '').changes) added.push(item)
    }
    db.exec("INSERT OR IGNORE INTO preferences VALUES('imported',1); COMMIT")
    const recent = limit ? db.prepare("SELECT payload FROM updates WHERE published>'' ORDER BY published DESC,id DESC LIMIT ?")
      .all(limit).map(row => JSON.parse(row.payload)) : []
    return { added, recent }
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
    let where = old ? 'published < ?' : 'published BETWEEN ? AND ?'
    const start = dayKey(now, 1 - days)
    const args = old ? [start] : [start, dayKey(now)]
    const query = params.get('q')?.trim().toLowerCase()
    if (query) {
      where += ' AND instr(words,?) > 0'
      args.push(query)
    }
    for (const field of ['from', 'to']) {
      const date = new Date(params.get(field) + 'T00:00:00')
      if (!Number.isFinite(date.getTime())) continue
      where += field === 'from' ? ' AND published >= ?' : ' AND published <= ?'
      args.push(dayKey(date))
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
      + ' ORDER BY published' + order + ',id' + order + ' LIMIT ? OFFSET ?').all(...args, pageSize, (page - 1) * pageSize)
    const watchTotal = db.prepare('SELECT count(*) AS n FROM updates WHERE published BETWEEN ? AND ? AND NOT ignored').get(start, dayKey(now)).n
    return { days, windows, cutoff, counts, page, pages, total, watchTotal,
      events: rows.map(row => ({ ...JSON.parse(row.payload), ignored: Boolean(row.ignored) })) }
  })
  const statuses = await libraryStatuses(result.events, library, lookup)
  result.events.forEach((item, i) => { item.library = statuses[i] })
  return result
}
