export function dashboardLocaleUrl(
  pathname: string,
  search: string,
  hash: string,
  locale: string,
): string {
  const query = new URLSearchParams(search)
  query.set('lang', locale)
  const nextSearch = query.toString()
  return pathname + (nextSearch ? '?' + nextSearch : '') + hash
}
