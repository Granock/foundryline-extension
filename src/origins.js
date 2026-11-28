export const spviewerOrigin = 'https://www.spviewer.eu'

export const foundrylineOrigins = new Set([
  'https://foundryline.anvilgrove.de',
  'https://localhost:7143',
])

export function classifyTab(url) {
  if (!url) return 'other'

  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:') return 'other'
    if (parsed.origin === spviewerOrigin) return 'spviewer'
    if (foundrylineOrigins.has(parsed.origin)) return 'foundryline'
  } catch {
    // Built-in browser pages and unavailable tab URLs have no supported action.
  }

  return 'other'
}
