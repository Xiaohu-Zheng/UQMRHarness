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
    const { origin, pathname } = new URL(link)
    const pmlr = /^\/(v\d+)\/([\w-]+)\.html$/.exec(pathname)
    if (/\.pdf$/i.test(pathname) || pathname.includes('/pdf/')) candidates.add(link)
    else if (origin === 'https://proceedings.mlr.press' && pmlr) {
      const asset = pmlr[2] + '/' + pmlr[2] + '.pdf'
      candidates.add(origin + '/' + pmlr[1] + '/' + asset)
      candidates.add('https://cdn.jsdelivr.net/gh/mlresearch/' + pmlr[1] + '@main/assets/' + asset)
    } else if (origin === 'https://arxiv.org' && pathname.startsWith('/abs/')) {
      candidates.add(origin + pathname.replace('/abs/', '/pdf/'))
    }
  }
  for (const url of [...candidates]) {
    const match = /^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\/([^?#]+)$/.exec(url)
    if (match) candidates.add('https://cdn.jsdelivr.net/gh/' + match[1] + '/' + match[2] + '@' + match[3] + '/' + match[4])
  }
  return [...candidates].filter(Boolean)
}

function publicLookup(host, options, done) {
  lookup(host, { family: 4 }, (error, address) => {
    if (error) return done(error)
    if (blocked.check(address)) return done(new Error('private-address'))
    done(null, address, 4)
  })
}

export async function downloadPdf(candidate, limit, signal) {
  let target = webUrl(candidate)
  for (let hop = 0; target && hop <= 4; hop++) {
    const transport = target.startsWith('https:') ? https : http
    const response = await new Promise((resolve, reject) => {
      const request = transport.get(target, {
        family: 4, lookup: publicLookup, signal, agent: false,
        headers: { accept: 'application/pdf', 'user-agent': 'UQMRHarness/1.0' },
      }, resolve).on('error', reject)
      // Allow slow transfers while promptly trying a mirror if the connection stalls.
      request.setTimeout(12000, () => request.destroy(new Error('pdf-timeout')))
    })
    try {
      if ([301, 302, 303, 307, 308].includes(response.statusCode) && response.headers.location) {
        target = webUrl(new URL(response.headers.location, target))
        continue
      }
      if (response.statusCode !== 200 || Number(response.headers['content-length']) > limit) break
      let size = 0
      const chunks = []
      for await (const chunk of response) {
        size += chunk.length
        if (size > limit) throw new Error('pdf-too-large')
        chunks.push(chunk)
      }
      const bytes = Buffer.concat(chunks)
      if (bytes.subarray(0, 5).toString() === '%PDF-' && bytes.subarray(-1024).includes('%%EOF')) return bytes
      break
    } finally {
      response.destroy()
    }
  }
  throw new Error('pdf-unavailable')
}
