/**
 * Abstract backfill.
 *
 * A volume's `citeproc.yaml` is the only document carrying abstracts, and for the
 * largest proceedings it is several megabytes. On a slow link that read can
 * outlast a sweep's per-request deadline, so the volume falls back to its HTML
 * page — which lists papers but no abstracts. Those papers are indexed and
 * searchable by title and authors, but a keyword that only occurs in an abstract
 * would miss them.
 *
 * This module fills that gap incrementally: each sweep retries a couple of the
 * volumes still missing abstracts with a long deadline, and merges what it finds
 * into the index. Nothing is re-fetched once a volume carries its abstracts.
 */

import { fetchLarge } from './http.js'
import { parseCiteproc } from './parse.js'

/** How long one backfill document may take; these are the largest files on the site. */
const BACKFILL_TIMEOUT_MS = 15 * 60_000

/**
 * Fetch the abstracts of one volume.
 *
 * `fetchLarge` splits a multi-megabyte document into parallel ranges, which on a
 * throttled connection is the difference between minutes and tens of minutes.
 * @param volume - `{ id, url }` descriptor.
 * @param options - `signal` for cancellation.
 * @returns `{ abstracts }`, a Map of paper id to abstract text, or `{ error }`.
 */
export async function fetchVolumeAbstracts(volume, options = {}) {
  const url = `${volume.url}assets/bib/citeproc.yaml`
  const response = await fetchLarge(url, {
    // No validators: the point of the call is the body.
    cache: {},
    signal: options.signal,
    timeoutMs: BACKFILL_TIMEOUT_MS,
  })
  if (response.status !== 200) {
    const detail = response.status === 0 && response.error !== undefined ? ` (${response.error})` : ''
    return { error: `citeproc HTTP ${response.status}${detail}` }
  }
  const papers = parseCiteproc(response.body, volume.url)
  if (papers.length === 0) return { error: 'citeproc had no parsable records' }
  const abstracts = new Map()
  for (const paper of papers) {
    if (paper.abstract.length > 0) abstracts.set(paper.id, paper.abstract)
  }
  return { abstracts, count: papers.length }
}

/**
 * Merge abstracts into the index for one volume.
 * @param papers - keyed index to mutate.
 * @param volumeId - volume whose papers to update.
 * @param abstracts - Map of bare paper id to abstract.
 * @returns how many indexed papers gained an abstract.
 */
export function mergeAbstracts(papers, volumeId, abstracts) {
  const prefix = `pmlr\u0000${volumeId}/`
  let filled = 0
  for (const [key, paper] of Object.entries(papers)) {
    if (!key.startsWith(prefix)) continue
    if (paper.abstract.length > 0) continue
    const bare = paper.id.slice(volumeId.length + 1)
    const abstract = abstracts.get(bare)
    if (abstract === undefined) continue
    paper.abstract = abstract.slice(0, 480)
    filled += 1
  }
  return filled
}

/**
 * Split the tracked volumes into those that still need abstracts.
 * @param tracks - volume records from the snapshot.
 * @returns volumes whose papers were indexed without abstracts.
 */
export function volumesMissingAbstracts(tracks) {
  return tracks.filter((volume) => volume.abstractsMissing === true)
}