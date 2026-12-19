/**
 * Curated source configurations for the source manager. Feed URLs are public
 * syndication endpoints. Each preset is a complete entry for the existing
 * source validator and scanner.
 */
const arxiv = (code, title, group) => ({
  group,
  provider: 'arXiv · ' + code,
  label: title,
  entry: {
    id: 'arxiv-' + code,
    kind: 'feed',
    title: 'arXiv · ' + title,
    url: 'https://rss.arxiv.org/rss/' + code,
    maxItems: 500,
    keywords: [],
  },
})

// The catalog URL identifies a series. Annual links come from the publisher.
export const CONFERENCES = [
  { id: 'cvpr', title: 'CVPR', url: 'https://openaccess.thecvf.com/', provider: 'CVF Open Access' },
  { id: 'neurips', title: 'NeurIPS Proceedings', url: 'https://proceedings.neurips.cc/', provider: 'NeurIPS' },
  ...['ICLR', 'ICML', 'NeurIPS'].map(venue => ({
    id: 'openreview-' + venue.toLowerCase(), title: 'OpenReview · ' + venue,
    url: 'https://openreview.net/group?id=' + venue + '.cc', provider: 'OpenReview', venue,
  })),
]

// Provider-wide sources include every public proceedings edition and track.
export const PROVIDER_PRESETS = [
  { group: 'conferences', provider: 'OpenReview', entry: { id: 'openreview-all', kind: 'review-catalog', title: 'OpenReview', url: 'https://api2.openreview.net/groups?id=venues', keywords: [] } },
  { group: 'conferences', provider: 'CVF Open Access', entry: { id: 'cvf-all', kind: 'cvf', title: 'CVF Open Access', url: 'https://openaccess.thecvf.com/', keywords: [] } },
  { group: 'conferences', provider: 'PMLR', entry: { id: 'pmlr', kind: 'pmlr', title: 'PMLR proceedings', url: 'https://proceedings.mlr.press/', recentVolumes: -1, keywords: [] } },
]

export const SOURCE_PRESETS = [
  arxiv('cs.LG', 'Machine Learning', 'learning'),
  arxiv('cs.AI', 'Artificial Intelligence', 'learning'),
  arxiv('cs.NE', 'Neural and Evolutionary Computing', 'learning'),
  arxiv('stat.ML', 'Machine Learning (Statistics)', 'statistics'),
  arxiv('stat.TH', 'Statistics Theory', 'statistics'),
  arxiv('math.ST', 'Statistics Theory (Mathematics)', 'statistics'),
  arxiv('eess.SP', 'Signal Processing', 'engineering'),
  arxiv('eess.SY', 'Systems and Control', 'engineering'),
  arxiv('cs.SY', 'Systems and Control (Computer Science)', 'engineering'),
  arxiv('cs.RO', 'Robotics', 'engineering'),
  {
    group: 'journals',
    provider: 'IEEE Xplore',
    accessUrl: 'https://ieeexplore.ieee.org/',
    entry: {
      id: 'ieee-iot-journal',
      kind: 'feed',
      title: 'IEEE Internet of Things Journal',
      url: 'https://ieeexplore.ieee.org/rss/TOC6488907.XML',
      maxItems: 500,
      keywords: [],
    },
  },
  {
    group: 'journals',
    provider: 'ScienceDirect',
    label: 'Reliability Engineering & System Safety',
    accessUrl: 'https://www.sciencedirect.com/journal/reliability-engineering-and-system-safety',
    entry: {
      id: 'ress-sciencedirect',
      kind: 'feed',
      title: 'Reliability Engineering & System Safety · ScienceDirect',
      url: 'https://rss.sciencedirect.com/publication/science/09518320',
      maxItems: 500,
      keywords: [],
    },
  },
  {
    group: 'journals',
    provider: 'Springer Nature',
    label: 'Journal of Intelligent Manufacturing',
    accessUrl: 'https://link.springer.com/journal/10845',
    entry: {
      id: 'jim-springer',
      kind: 'feed',
      title: 'Journal of Intelligent Manufacturing · Springer Nature',
      url: 'https://link.springer.com/search.rss?facet-content-type=Article&facet-journal-id=10845',
      maxItems: 500,
      keywords: [],
    },
  },
  arxiv('cs.CV', 'Computer Vision', 'applications'),
  arxiv('cs.CL', 'Computation and Language', 'applications'),
  {
    group: 'applications',
    entry: {
      id: 'acl-anthology',
      kind: 'feed',
      title: 'ACL Anthology',
      url: 'https://aclanthology.org/papers/index.xml',
      maxItems: 500,
      keywords: [],
    },
  },
  ...PROVIDER_PRESETS,
]
