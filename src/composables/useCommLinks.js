import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { fetch } from '@tauri-apps/plugin-http'
import { useApiCache } from './useApiCache'

/**
 * Cleans the malformed JSON returned by the RSI comm-links feed so JSON.parse can read it.
 */
export function cleanCommLinksText(text) {
    // Clean up the response:
    // The API returns JSON that is improperly encoded as a string
    let cleanText = text.trim()

    // The response starts with leading garbage (en-dash) then a quoted JSON string
    // Don't strip the leading quote - we need it to detect double-encoding
    // Only strip non-quote, non-brace characters
    let leadingGarbage = 0
    for (let i = 0; i < cleanText.length; i++) {
      const code = cleanText.charCodeAt(i)
      // Stop at first quote (34), brace (123), or bracket (91)
      if (code === 34 || code === 123 || code === 91) {
        break
      }
      leadingGarbage++
    }

    if (leadingGarbage > 0) {
      cleanText = cleanText.substring(leadingGarbage)
    }

    // Check if the JSON is wrapped in quotes
    // Pattern: "{ ... }" where the quotes are part of the encoding, not the JSON
    const startsWithQuotedJson = cleanText.charCodeAt(0) === 34 && // " quote
                                  (cleanText.charCodeAt(1) === 123 || cleanText.charCodeAt(1) === 91) && // { or [
                                  (cleanText.endsWith('}"') || cleanText.endsWith(']"'))

    if (startsWithQuotedJson) {
      // Remove outer quotes
      cleanText = cleanText.slice(1, -1)
    }

    // Fix invalid escape sequences and malformed content
    // The API returns malformed JSON with various issues

    // 1. Fix literal control characters in HTML content values FIRST
    // The API has literal newlines/tabs in the HTML content which breaks JSON
    // We need to escape these, but ONLY in content_html values, not in the JSON structure
    // Use char codes to avoid confusion with escape sequences
    cleanText = cleanText.replace(/"content_html":\s*"([\s\S]*?)(?="[\s,\n\r]*[}\]])/g, (match, htmlContent) => {
      // Escape literal control characters (actual bytes, not escape sequences)
      const escaped = htmlContent
        // eslint-disable-next-line no-control-regex
        .replace(/\x0A/g, '\\n')   // Escape literal newline (LF) char code 10
        // eslint-disable-next-line no-control-regex
        .replace(/\x0D/g, '\\r')   // Escape literal carriage return (CR) char code 13
        // eslint-disable-next-line no-control-regex
        .replace(/\x09/g, '\\t')   // Escape literal tab char code 9
      return `"content_html": "${escaped}`
    })

    // 2. Remove invalid escape sequences (e.g. `\&`, `\>`) in a single left-to-right pass.
  // Valid escapes (including complete \uXXXX) are consumed as one unit, so an escaped
  // backslash (`\\`) can never be split and leave its second half in front of the next char.
  cleanText = cleanText.replace(/\\(u[0-9a-fA-F]{4}|["\\/bfnrt])|\\/g, (match, valid) => (valid ? match : ''))

  // 3. Fix malformed ending: The last content_html field is missing its closing quote
    // Pattern: ...&quot;&gt;\n\t}\t]\n}
    // Should be: ...&quot;&gt;"\n\t}\t]\n}
    // Add the missing closing quote for the content_html value
    cleanText = cleanText.replace(/(&quot;&gt;)\s*\n\s*\}\s*\]\s*\n\s*\}\s*$/, '$1"\n\t}\t]\n}')
  return cleanText
}

/**
 * Parses the comm-links feed. The feed is valid JSON most of the time, so try the
 * untouched text first and only fall back to the cleanup for the known malformed variants.
 */
export function parseCommLinksText(text) {
  try {
    const parsed = JSON.parse(text.trim())
    if (parsed && typeof parsed === 'object') {
      return parsed
    }
  } catch {
    // fall through to the cleanup path
  }
  return JSON.parse(cleanCommLinksText(text))
}

function stripHtml(html) {
  return (html || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * The feed no longer delivers a title or summary for every item. Derive the title from the
 * URL slug (".../21505-Letter-From-The-Chairman") and the summary from the content.
 */
export function normalizeCommLinkItem(item) {
  const normalized = { ...item }
  if (!normalized.title) {
    const slug = (item.url || '').split('/').filter(Boolean).pop() || ''
    normalized.title = slug.replace(/^\d+-/, '').replace(/-/g, ' ').trim()
  }
  if (!normalized.summary) {
    const text = stripHtml(item.content_html)
    normalized.summary = text.length > 240 ? `${text.slice(0, 240).trimEnd()}…` : text
  }
  return normalized
}

export function useCommLinks() {
  const { t: $t } = useI18n()
  const { fetchWithCache } = useApiCache()

  const commLinks = ref([])
  const loading = ref(false)
  const error = ref(null)

  async function fetchCommLinks(limit = 10) {
    try {
      loading.value = true
      error.value = null

      const url = "https://leonick.se/feeds/rsi/json"
      const cacheKey = `commlinks_${limit}`
      const ONE_WEEK_MS = 60 * 60 * 1000

      // Use cached data or fetch fresh data
      const data = await fetchWithCache(cacheKey, ONE_WEEK_MS, async () => {
        const response = await fetch(url, {
          method: 'GET',
          headers: {
            'Accept': 'application/json',
            'User-Agent': 'BackersLittleHelper/1.0'
          }
        })

        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`)
        }

        // Read as text and manually parse to handle escape sequences
        const text = await response.text()

        // Check if response is empty or incomplete
        if (!text || text.trim().length === 0) {
          throw new Error('Empty response from API')
        }


        return parseCommLinksText(text)
      })

      if (data && data.items) {
        commLinks.value = data.items.slice(0, limit).map(normalizeCommLinkItem)
        console.log('Loaded', commLinks.value.length, 'comm-link items')
      } else {
        throw new Error('Invalid response format')
      }
    } catch (e) {
      console.error('Fetch error:', e)
      error.value = $t('home.errorLoadingNews')
    } finally {
      loading.value = false
    }
  }

  return {
    commLinks,
    loading,
    error,
    fetchCommLinks
  }
}