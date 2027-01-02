import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useCommLinks, parseCommLinksText, normalizeCommLinkItem } from '../useCommLinks'

// Mock vue-i18n
vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key) => key
  })
}))

// Mock the Tauri HTTP plugin
vi.mock('@tauri-apps/plugin-http', () => ({
  fetch: vi.fn()
}))

// Mock the useApiCache composable
const mockFetchWithCache = vi.fn()
vi.mock('../useApiCache', () => ({
  useApiCache: () => ({
    fetchWithCache: mockFetchWithCache
  })
}))

import { fetch as mockFetch } from '@tauri-apps/plugin-http'

describe('useCommLinks', () => {
  beforeEach(() => {
    mockFetch.mockReset()
    mockFetchWithCache.mockReset()
  })

  it('initializes with correct default values', () => {
    const { commLinks, loading, error } = useCommLinks()

    expect(commLinks.value).toEqual([])
    expect(loading.value).toBe(false)
    expect(error.value).toBe(null)
  })

  it('fetches and parses comm-links successfully', async () => {
    const mockData = {
      items: [
        {
          id: '1',
          title: 'Test News 1',
          summary: 'Summary 1',
          date_published: '2025-01-01',
          content_html: '<p>Content 1</p>'
        },
        {
          id: '2',
          title: 'Test News 2',
          summary: 'Summary 2',
          date_published: '2025-01-02',
          content_html: '<p>Content 2</p>'
        }
      ]
    }

    // Mock fetchWithCache to call the fetch function
    mockFetchWithCache.mockImplementation(async (cacheKey, cacheDuration, fetchFn) => {
      return await fetchFn()
    })

    mockFetch.mockResolvedValue({
      ok: true,
      text: () => Promise.resolve(JSON.stringify(mockData))
    })

    const { commLinks, loading, error, fetchCommLinks } = useCommLinks()

    await fetchCommLinks(2)

    expect(mockFetchWithCache).toHaveBeenCalledWith(
      'commlinks_2',
      60 * 60 * 1000, // 1 hour
      expect.any(Function)
    )
    expect(commLinks.value).toHaveLength(2)
    expect(commLinks.value[0].title).toBe('Test News 1')
    expect(loading.value).toBe(false)
    expect(error.value).toBe(null)
  })

  it('respects the limit parameter', async () => {
    const mockData = {
      items: Array.from({ length: 15 }, (_, i) => ({
        id: `${i + 1}`,
        title: `News ${i + 1}`,
        summary: `Summary ${i + 1}`,
        date_published: '2025-01-01',
        content_html: `<p>Content ${i + 1}</p>`
      }))
    }

    mockFetchWithCache.mockImplementation(async (cacheKey, cacheDuration, fetchFn) => {
      return await fetchFn()
    })

    mockFetch.mockResolvedValue({
      ok: true,
      text: () => Promise.resolve(JSON.stringify(mockData))
    })

    const { commLinks, fetchCommLinks } = useCommLinks()

    await fetchCommLinks(10)

    expect(commLinks.value).toHaveLength(10)
  })

  it('handles escaped characters in JSON', async () => {
    // Create a JSON string with the invalid \& escape sequence that the API returns
    const malformedJSON = '{"items":[{"id":"1","title":"Test \\& Title","summary":"Summary with \\& character","date_published":"2025-01-01","content_html":"<p>Content</p>"}]}'

    mockFetchWithCache.mockImplementation(async (cacheKey, cacheDuration, fetchFn) => {
      return await fetchFn()
    })

    mockFetch.mockResolvedValue({
      ok: true,
      text: () => Promise.resolve(malformedJSON)
    })

    const { commLinks, fetchCommLinks } = useCommLinks()

    await fetchCommLinks(1)

    expect(commLinks.value[0].title).toBe('Test & Title')
    expect(commLinks.value[0].summary).toBe('Summary with & character')
  })

  it('handles HTTP errors', async () => {
    mockFetchWithCache.mockImplementation(async (cacheKey, cacheDuration, fetchFn) => {
      return await fetchFn()
    })

    mockFetch.mockResolvedValue({
      ok: false,
      status: 500
    })

    const { loading, error, fetchCommLinks } = useCommLinks()

    await fetchCommLinks(10)

    expect(loading.value).toBe(false)
    expect(error.value).toBe('home.errorLoadingNews')
  })

  it('handles invalid JSON response', async () => {
    mockFetchWithCache.mockImplementation(async (cacheKey, cacheDuration, fetchFn) => {
      return await fetchFn()
    })

    mockFetch.mockResolvedValue({
      ok: true,
      text: () => Promise.resolve('invalid json')
    })

    const { loading, error, fetchCommLinks } = useCommLinks()

    await fetchCommLinks(10)

    expect(loading.value).toBe(false)
    expect(error.value).toBe('home.errorLoadingNews')
  })

  it('handles missing items in response', async () => {
    mockFetchWithCache.mockImplementation(async (cacheKey, cacheDuration, fetchFn) => {
      return await fetchFn()
    })

    mockFetch.mockResolvedValue({
      ok: true,
      text: () => Promise.resolve(JSON.stringify({ data: [] }))
    })

    const { loading, error, fetchCommLinks } = useCommLinks()

    await fetchCommLinks(10)

    expect(loading.value).toBe(false)
    expect(error.value).toBe('home.errorLoadingNews')
  })

  it('sets loading state correctly during fetch', async () => {
    mockFetchWithCache.mockImplementation(async (cacheKey, cacheDuration, fetchFn) => {
      return await fetchFn()
    })

    mockFetch.mockImplementation(() => new Promise(resolve => {
      setTimeout(() => {
        resolve({
          ok: true,
          text: () => Promise.resolve(JSON.stringify({ items: [] }))
        })
      }, 100)
    }))

    const { loading, fetchCommLinks } = useCommLinks()

    expect(loading.value).toBe(false)

    const fetchPromise = fetchCommLinks(10)
    expect(loading.value).toBe(true)

    await fetchPromise
    expect(loading.value).toBe(false)
  })
})
describe('parseCommLinksText', () => {
  it('parses valid JSON untouched, including fields after content_html', () => {
    const feed = JSON.stringify({
      items: [{ id: '1', content_html: '<p>Hi\n\\></p>', date_published: '2026-12-24T19:15:02+00:00' }]
    }, null, 4)

    const result = parseCommLinksText(feed)

    expect(result.items[0].content_html).toBe('<p>Hi\n\\></p>')
    expect(result.items[0].date_published).toBe('2026-12-24T19:15:02+00:00')
  })

  it('keeps an escaped backslash followed by a regular character in the cleanup path', () => {
    // Leading garbage forces the cleanup path; `\\>` must not turn into an invalid `\>`
    const broken = '\u2013{"items": [{"content_html": "a \\\\> b \\& c", "id": "1"}]}'

    const result = parseCommLinksText(broken)

    expect(result.items[0].content_html).toBe('a \\> b & c')
  })
})

describe('normalizeCommLinkItem', () => {
  it('derives title from the URL slug and summary from the content when missing', () => {
    const item = normalizeCommLinkItem({
      url: 'https://robertsspaceindustries.com/comm-link/transmission/21504-Inside-CIG-The-Genesis-Of-Alpha-50',
      summary: '',
      content_html: '<p><img src="x.jpg"></p><p>Traveler&#8217;s Guide &amp; more</p>'
    })

    expect(item.title).toBe('Inside CIG The Genesis Of Alpha 50')
    expect(item.summary).toBe('Traveler\u2019s Guide & more')
  })

  it('keeps existing title and summary', () => {
    const item = normalizeCommLinkItem({ title: 'T', summary: 'S', url: 'https://x/1-A', content_html: '<p>c</p>' })

    expect(item.title).toBe('T')
    expect(item.summary).toBe('S')
  })
})
