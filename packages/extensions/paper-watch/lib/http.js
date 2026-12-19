/**
 * HTTP client shared by every source adapter.
 *
 * All requests are conditional where the server allows it, so a daily sweep of
 * an unchanged site costs one 304 per document instead of a full download. A
 * response is decoded from gzip/deflate/br when a server compresses on its own.
 */

import http from 'node:http'
import https from 'node:https'
import zlib from 'node:zlib'

/** Identify the plugin to every host it reads. */
const USER_AGENT = 'uqmr-paper-watch/2.0 (UQMR Harness plugin)'

/** Per-request ceiling; a page above this is a failure, not a partial read. */
const MAX_BYTES = 24 * 1024 * 1024

/**
 * Default per-request deadline.
 *
 * A large PMLR volume's metadata is over a megabyte, and a slow link can need
 * well over a minute for it; a tighter deadline turns a slow download into a
 * missing volume.
 */
const DEFAULT_TIMEOUT_MS = 120_000

/**
 * Decode a compressed response body.
 * @param buffer - raw bytes as received.
 * @param encoding - the `content-encoding` header.
 * @returns decoded text.
 */
function decode(buffer, encoding) {
  if (buffer.length === 0) return ''
  const kind = String(encoding ?? '').toLowerCase().trim()
  try {
    if (kind === 'gzip' || kind === 'x-gzip') return zlib.gunzipSync(buffer).toString('utf8')
    if (kind === 'deflate') return zlib.inflateSync(buffer).toString('utf8')
    if (kind === 'br') return zlib.brotliDecompressSync(buffer).toString('utf8')
  } catch {
    // A body that fails to decode is treated as unreadable text rather than
    // failing the whole sweep; the caller's parser reports the shape problem.
    return buffer.toString('utf8')
  }
  return buffer.toString('utf8')
}

/**
 * GET one URL.
 * @param url - absolute http(s) URL.
 * @param options - `cache` (prior validators), `signal`, `timeoutMs`, `headers`.
 * @returns `{ status, url, etag, lastModified, body, truncated }`, or status 0 with `error`.
 */
export function fetchUrl(url, options = {}) {
  const { cache = {}, signal, timeoutMs = DEFAULT_TIMEOUT_MS, headers = {} } = options
  return new Promise((resolve) => {
    let settled = false
    let deadline
    const finish = (value) => {
      if (settled) return
      settled = true
      clearTimeout(deadline)
      resolve(value)
    }

    let parsed
    try {
      parsed = new URL(url)
    } catch {
      finish({ status: 0, url, error: `invalid URL: ${url}`, body: '' })
      return
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      finish({ status: 0, url, error: `unsupported protocol: ${parsed.protocol}`, body: '' })
      return
    }
    if (parsed.href.length > 2048) {
      finish({ status: 0, url, error: 'URL exceeds 2048 characters', body: '' })
      return
    }

    const requestHeaders = {
      'user-agent': USER_AGENT,
      accept: '*/*',
      'accept-encoding': 'gzip, deflate, br, identity',
      ...headers,
    }
    if (cache.etag) requestHeaders['if-none-match'] = cache.etag
    if (cache.lastModified) requestHeaders['if-modified-since'] = cache.lastModified

    const client = parsed.protocol === 'http:' ? http : https
    let request
    try {
      request = client.get(parsed, { headers: requestHeaders, signal }, (response) => {
        const status = response.statusCode ?? 0
        const etag = response.headers.etag ?? null
        const lastModified = response.headers['last-modified'] ?? null
        if (status === 304) {
          response.resume()
          finish({ status, url: parsed.href, etag, lastModified, body: '', truncated: false })
          return
        }
        const chunks = []
        let received = 0
        response.on('data', (chunk) => {
          received += chunk.length
          if (received > MAX_BYTES) {
            request.destroy(new Error(`response exceeds ${MAX_BYTES} bytes`))
            return
          }
          chunks.push(chunk)
        })
        response.on('error', (error) => finish({ status: 0, url: parsed.href, error: String(error.message), body: '' }))
        response.on('end', () => {
          finish({
            status,
            url: parsed.href,
            etag,
            lastModified,
            location: response.headers.location,
            contentType: response.headers['content-type'] ?? null,
            body: decode(Buffer.concat(chunks), response.headers['content-encoding']),
            truncated: false,
          })
        })
      })
    } catch (error) {
      finish({ status: 0, url, error: String(error?.message ?? error), body: '' })
      return
    }

    // A socket inactivity timeout alone misses stalled DNS and trickling bodies.
    if (!settled && timeoutMs > 0) {
      deadline = setTimeout(() => {
        const error = 'request timed out after ' + timeoutMs + ' ms'
        finish({ status: 0, url, error, body: '' })
        request.destroy()
      }, timeoutMs)
    }
    request.on('error', (error) => finish({ status: 0, url, error: String(error?.message ?? error), body: '' }))
  })
}

/**
 * GET one URL, following same-host redirects.
 * @param url - absolute http(s) URL.
 * @param options - same as {@link fetchUrl}, plus `maxRedirects`.
 * @returns the final response.
 */
export async function fetchFollowing(url, options = {}) {
  const maxRedirects = Number.isFinite(options.maxRedirects) ? options.maxRedirects : 3
  let current = url
  let response = await fetchUrl(current, options)
  for (let hop = 0; hop < maxRedirects; hop += 1) {
    if (response.status < 300 || response.status >= 400 || typeof response.location !== 'string') return response
    let next
    try {
      next = new URL(response.location, current)
    } catch {
      return response
    }
    // A different host would send the validators and our user agent somewhere the
    // user did not configure; report the redirect instead of silently following it.
    if (next.host !== new URL(current).host) return response
    current = next.href
    response = await fetchUrl(current, options)
  }
  return response
}

/** Parallel ranged reads for one large document. */
const RANGE_CHUNKS = 12

/**
 * Ask a server for one URL's total length, or null when it does not support ranges.
 * @param url - absolute URL.
 * @param options - `signal`, `timeoutMs`.
 * @returns the byte length, or null.
 */
function probeRange(url, options) {
  return new Promise((resolve) => {
    let parsed
    try {
      parsed = new URL(url)
    } catch {
      resolve(null)
      return
    }
    const client = parsed.protocol === 'http:' ? http : https
    let request
    try {
      request = client.get(parsed, {
        headers: { 'user-agent': USER_AGENT, range: 'bytes=0-0', 'accept-encoding': 'identity', ...options.headers },
        signal: options.signal,
      }, (response) => {
        const header = String(response.headers['content-range'] ?? '')
        response.resume()
        if (response.statusCode !== 206) {
          resolve(null)
          return
        }
        const match = /\/(\d+)\s*$/.exec(header)
        resolve(match === null ? null : Number(match[1]))
      })
    } catch {
      resolve(null)
      return
    }
    request.setTimeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS, () => request.destroy(new Error('range probe timed out')))
    request.on('error', () => resolve(null))
  })
}

/**
 * Read one byte range.
 * @param url - absolute URL.
 * @param start - first byte.
 * @param end - last byte, inclusive.
 * @param options - `signal`, `timeoutMs`.
 * @returns the bytes, or null on any failure.
 */
function readRange(url, start, end, options) {
  return new Promise((resolve) => {
    const parsed = new URL(url)
    const client = parsed.protocol === 'http:' ? http : https
    let request
    try {
      request = client.get(parsed, {
        headers: {
          'user-agent': USER_AGENT,
          range: `bytes=${start}-${end}`,
          // Ranged reads of a compressed body would hand back fragments of the gzip
          // stream, so this path always asks for identity and then decodes nothing.
          'accept-encoding': 'identity',
          ...options.headers,
        },
        signal: options.signal,
      }, (response) => {
        if (response.statusCode !== 206) {
          response.resume()
          resolve(null)
          return
        }
        const parts = []
        response.on('data', (chunk) => parts.push(chunk))
        response.on('error', () => resolve(null))
        response.on('end', () => {
          const body = Buffer.concat(parts)
          resolve(body.length === end - start + 1 ? body : null)
        })
      })
    } catch {
      resolve(null)
      return
    }
    request.setTimeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS, () => request.destroy(new Error('range timed out')))
    request.on('error', () => resolve(null))
  })
}

/**
 * Fetch one document, splitting it into parallel ranges when it is large.
 *
 * This host serves a single connection at a few kilobytes per second but answers
 * `Range` requests, so the largest volume documents are downloaded as a dozen
 * chunks at once: minutes instead of tens of minutes. A server without range
 * support, or any failed chunk, falls back to one ordinary request.
 * @param url - absolute URL.
 * @param options - `cache`, `signal`, `timeoutMs`, `rangeThreshold` (bytes).
 * @returns a response shaped like {@link fetchFollowing}'s.
 */
export async function fetchLarge(url, options = {}) {
  const threshold = Number.isFinite(options.rangeThreshold) ? options.rangeThreshold : 4 * 1024 * 1024
  const total = await probeRange(url, options)
  if (total === null || total < threshold) return fetchFollowing(url, options)

  const size = Math.ceil(total / RANGE_CHUNKS)
  const jobs = []
  for (let index = 0; index < RANGE_CHUNKS; index += 1) {
    const start = index * size
    const end = Math.min(total - 1, start + size - 1)
    if (start > end) break
    jobs.push(readRange(url, start, end, options))
  }
  const parts = await Promise.all(jobs)
  // One short read means the assembled body would be corrupt; a plain request is
  // the safe answer.
  if (parts.some((part) => part === null)) return fetchFollowing(url, options)
  return {
    status: 200,
    url,
    etag: null,
    lastModified: null,
    body: Buffer.concat(parts).toString('utf8'),
    truncated: false,
  }
}
