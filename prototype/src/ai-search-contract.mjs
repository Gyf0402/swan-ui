export const AI_SEARCH_LOCALES = Object.freeze(['zh', 'en', 'ko', 'ja', 'tr'])

export const AI_SEARCH_SOURCES = Object.freeze([
  'all',
  'glass',
  'community',
  'project',
  '21st',
  'motionsites',
  'inspiration',
])

export const AI_SEARCH_LIMIT = Object.freeze({ min: 1, max: 30, default: 8 })
export const AI_SEARCH_OFFSET = Object.freeze({ min: 0, max: 1_000_000, default: 0 })
