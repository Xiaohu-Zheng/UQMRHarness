import { lookup } from 'node:dns'
import http from 'node:http'
import https from 'node:https'
import { BlockList, isIPv4 } from 'node:net'

// Watch feeds are untrusted. Check the address used by the actual socket,
// including every redirect. Never pass credentials, cookies or custom ports.
const blocked = new BlockList()
for (const subnet of [
  '0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16',
  '172.16.0.0/12', '192.0.0.0/24', '192.0.2.0/24', '192.88.99.0/24', '192.168.0.0/16',
  '198.18.0.0/15', '198.51.100.0/24', '203.0.113.0/24', '224.0.0.0/3',
]) {
  const [address, prefix] = subnet.split('/')
  blocked.addSubnet(address, Number(prefix))
}

export function webUrl(value) {
  try {
    const url = new URL(value)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port
      || url.hostname.startsWith('[') || (isIPv4(url.hostname) && blocked.check(url.hostname))) return ''
    return url.href.length <= 4096 ? url.href : ''
  } catch {
    return ''
  }
}

export function pdfCandidates(doc) {
  const candidates = new Set([webUrl(doc.pdfUrl)])
  const link = webUrl(doc.link)
  if (link) {
    const { hostname, pathname } = new URL(link)
    const pmlr = /^\/(v\d+)\/([\w-]+)\.html$/i.exec(pathname)
    if (/\.pdf$/i.test(pathname) || pathname.includes('/pdf/')) candidates.add(link)
    else if (hostname === 'proceedings.mlr.press' && pmlr) {
      const asset = pmlr[2] + '/' + pmlr[2] + '.pdf'
      // Recent volumes publish their PDFs in mlresearch. Older library
      // records only have the landing page, without the feed's PDF field.
      candidates.add('https://raw.githubusercontent.com/mlresearch/' + pmlr[1] + '/main/assets/' + asset)
      candidates.add('https://proceedings.mlr.press/' + pmlr[1] + '/' + asset)
    } else if (hostname === 'arxiv.org' && pathname.startsWith('/abs/')) {
      candidates.add('https://arxiv.org' + pathname.replace('/abs/', '/pdf/'))
    }
  }
  const urls = new Set()
  for (const url of candidates) {
    if (!url) continue
    urls.add(url)
    const match = /^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\/([^?#]+)$/.exec(url)
    if (match) {
      const asset = '/gh/' + match[1] + '/' + match[2] + '@' + match[3] + '/' + match[4]
      urls.add('https://cdn.jsdelivr.net' + asset)
      urls.add('https://gcore.jsdelivr.net' + asset)
    }
  }
  return [...urls]
}

function publicLookup(host, options, done) {
  lookup(host, { family: 4 }, (error, address) => {
    if (error) return done(error)
    if (blocked.check(address)) return done(new Error('private-address'))
    done(null, address, 4)
  })
}

const CHUNK = 256 * 1024

// A server may ignore the first Range and send the complete file. For
// subsequent chunks require the exact byte interval and the same revision.
async function readPart(candidate, limit, signal, range) {
  let target = webUrl(candidate)
  const headers = { accept: 'application/pdf', 'accept-encoding': 'identity', 'user-agent': 'UQMRHarness/1.0' }
  if (range) {
    headers.range = 'bytes=' + range.start + '-' + range.end
    if (range.etag) headers['if-range'] = range.etag
  }
  for (let hop = 0; target && hop <= 4; hop++) {
    const transport = target.startsWith('https:') ? https : http
    const response = await new Promise((resolve, reject) => {
      const request = transport.get(target, {
        family: 4, lookup: publicLookup, signal, agent: false, headers,
      }, resolve).on('error', reject)
      request.setTimeout(12000, () => request.destroy(new Error('pdf-timeout')))
    })
    try {
      if ([301, 302, 303, 307, 308].includes(response.statusCode) && response.headers.location) {
        target = webUrl(new URL(response.headers.location, target))
        continue
      }
      let total
      let expected
      const etag = response.headers.etag
      if (response.statusCode === 206 && range) {
        const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.headers['content-range'] ?? '')
        if (!match) throw new Error('pdf-range')
        const start = Number(match[1])
        const end = Number(match[2])
        total = Number(match[3])
        if (total > limit) throw new Error('pdf-too-large')
        if (start !== range.start || end !== Math.min(range.end, total - 1) || end < start
          || (range.total && (range.total !== total || range.etag !== etag))) throw new Error('pdf-range')
        expected = end - start + 1
      } else if (response.statusCode !== 200 || range?.start) {
        if (range && [200, 416].includes(response.statusCode)) throw new Error('pdf-range')
        if ([408, 425, 429].includes(response.statusCode) || response.statusCode >= 500) {
          const error = new Error('pdf-temporary')
          const after = response.headers['retry-after']
          if (after) error.retryAt = /^\d+$/.test(after) ? Date.now() + Number(after) * 1000 : Date.parse(after)
          throw error
        }
        throw new Error('pdf-http')
      }
      if (Number(response.headers['content-length']) > limit) throw new Error('pdf-too-large')
      const chunks = []
      let size = 0
      for await (const chunk of response) {
        size += chunk.length
        if (size > limit) throw new Error('pdf-too-large')
        if (expected && size > expected) throw new Error('pdf-range')
        chunks.push(chunk)
      }
      if (expected && size !== expected) throw new Error('pdf-incomplete')
      const bytes = Buffer.concat(chunks)
      if (!range?.start && bytes.subarray(0, 5).toString() !== '%PDF-') throw new Error('pdf-invalid')
      return { bytes, total, etag, target }
    } finally {
      response.destroy()
    }
  }
  throw new Error('pdf-unavailable')
}

// A slow single connection can exhaust the entire mirror budget. Fetch
// independent ranges of one version and retry only interrupted parts.
async function readAsset(candidate, limit, signal) {
  const first = await readPart(candidate, limit, signal, { start: 0, end: CHUNK - 1 })
  const { bytes, total, etag, target } = first
  if (!total || total === bytes.length) return bytes
  if (!etag || etag.startsWith('W/')) throw new Error('pdf-range')
  const file = Buffer.alloc(total)
  bytes.copy(file)
  const controller = new AbortController()
  const group = AbortSignal.any([signal, controller.signal])
  let next = bytes.length
  async function worker() {
    while (next < total) {
      const start = next
      next += CHUNK
      const range = { start, end: Math.min(total, next) - 1, total, etag }
      const part = await readPart(target, limit, group, range).catch(error => {
        if (group.aborted || ['pdf-range', 'pdf-http', 'pdf-temporary', 'pdf-too-large', 'private-address'].includes(error.message)) throw error
        return readPart(target, limit, group, range)
      })
      part.bytes.copy(file, start)
    }
  }
  try {
    await Promise.all(Array.from({ length: 4 }, worker))
    return file
  } finally {
    controller.abort()
  }
}

export async function downloadPdf(candidate, limit, signal) {
  const host = new URL(candidate).hostname
  let bytes
  if (host === 'raw.githubusercontent.com') {
    try {
      bytes = await readAsset(candidate, limit, signal)
    } catch (error) {
      if (error.message !== 'pdf-range') throw error
    }
  }
  bytes ??= (await readPart(candidate, limit, signal)).bytes
  if (!bytes.subarray(-1024).includes('%%EOF')) throw new Error('pdf-incomplete')
  return bytes
}
