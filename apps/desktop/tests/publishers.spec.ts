import { describe, expect, it } from 'vitest'
import { publisherTarget } from '../src/publishers.ts'

describe('institutional PDF destinations', () => {
  it('builds a fixed publisher path without query data', () => {
    expect(publisherTarget('https://link.springer.com/article/10.1007/s001?session=secret')?.url)
      .toBe('https://link.springer.com/content/pdf/10.1007/s001.pdf')
    expect(publisherTarget('https://ieeexplore.ieee.org/document/11812524/')?.publisher).toBe('ieee')
    expect(publisherTarget('https://linkinghub.elsevier.com/retrieve/pii/S0888327026015463')?.publisher).toBe('elsevier')
  })
  it('rejects non-publisher origins and unrelated paths', () => {
    for (const url of ['https://link.springer.com.example.com/article/10.1007/a', 'https://link.springer.com/login',
      'http://ieeexplore.ieee.org/document/123', 'https://name@ieeexplore.ieee.org/document/123', 'file:///test.pdf']) {
      expect(publisherTarget(url)).toBeUndefined()
    }
  })
})
