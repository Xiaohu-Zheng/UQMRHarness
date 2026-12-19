/** Allowed publisher origins and the narrowly scoped document requests made on the user's behalf. */
export const publishers = {
  ieee: 'https://ieeexplore.ieee.org/',
  elsevier: 'https://www.sciencedirect.com/',
  springer: 'https://link.springer.com/',
} as const

export type Publisher = keyof typeof publishers

/** Derive a PDF path from a publisher identifier. Discard all caller query strings and credentials. */
export function publisherTarget(raw: string): { publisher: Publisher; url: string } | undefined {
  let link
  try { link = new URL(raw) } catch { return undefined }
  if (link.protocol !== 'https:' || link.port || link.username || link.password) return undefined
  const path = link.pathname
  if (link.hostname === 'ieeexplore.ieee.org') {
    const id = /^\/(?:document|abstract\/document)\/(\d+)\/?$/.exec(path)?.[1]
      ?? (path.startsWith('/stamp/') ? link.searchParams.get('arnumber') : null)
    if (id && /^\d{1,14}$/.test(id)) return { publisher: 'ieee', url: publishers.ieee + 'stampPDF/getPDF.jsp?arnumber=' + id }
  }
  if (['www.sciencedirect.com', 'linkinghub.elsevier.com'].includes(link.hostname)) {
    const pii = /^\/(?:science\/article|retrieve)\/pii\/([a-z0-9]{10,24})(?:\/|$)/i.exec(path)?.[1]
    if (pii) return { publisher: 'elsevier', url: publishers.elsevier + 'science/article/pii/' + pii + '/pdfft?isDTMRedir=true&download=true' }
  }
  if (['link.springer.com', 'doi.org'].includes(link.hostname)) {
    const doi = /^\/(?:article\/|content\/pdf\/)?(10\.1007\/[a-z0-9_.()-]+)$/i.exec(path)?.[1]
    if (doi) return { publisher: 'springer', url: publishers.springer + 'content/pdf/' + doi.replace(/\.pdf$/i, '') + '.pdf' }
  }
  return undefined
}

/** Resolve the public DOI handle without any login state. Only supported publisher URLs can become targets. */
export async function resolveTarget(link: string, pdf: string) {
  const target = publisherTarget(link) ?? publisherTarget(pdf)
  if (target) return target
  const doi = /^https:\/\/doi\.org\/(10\.(?:1109|1016)\/[a-z0-9_.()-]+)$/i.exec(link)?.[1]
  if (!doi) return undefined
  const response = await fetch('https://doi.org/api/handles/' + doi, { signal: AbortSignal.timeout(8000), redirect: 'error' })
  if (!response.ok) return undefined
  const data = await response.json() as { values?: { type: string; data?: { value?: string } }[] }
  return publisherTarget(data.values?.find(v => v.type === 'URL')?.data?.value ?? '')
}
