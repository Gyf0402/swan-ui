export type AnalyticsDay = { day: string; views: number; starts: number; mobile: number }

export type AnalyticsScopeLike = {
  series: AnalyticsDay[]
}

export type AnalyticsRankingLike = {
  path: string
  daily: AnalyticsDay[]
}

export type AnalyticsStatsLike<R extends AnalyticsRankingLike = AnalyticsRankingLike> = AnalyticsScopeLike & {
  top: R[]
}

export type AnalyticsQuery = { days: string; refresh: number; retry: number }
export type AnalyticsResult<T> = { query: AnalyticsQuery; data?: T; error?: string }

export function watchAnalyticsRequest<T>(
  query: AnalyticsQuery,
  response: Promise<T>,
  publish: (result: AnalyticsResult<T>) => void,
) {
  let current = true
  response.then(
    data => { if (current) publish({ query, data }) },
    error => { if (current) publish({ query, error: error.message }) },
  )
  return () => { current = false }
}

export function resolveAnalyticsResult<T extends { stats: AnalyticsStatsLike }>(
  query: AnalyticsQuery,
  result: AnalyticsResult<T> | undefined,
  active: string | undefined,
  names: Record<string, string>,
) {
  const loading = result?.query !== query
  const overview = result?.data
  const error = loading ? undefined : result.error
  const resolved = resolveAnalyticsScope<T['stats']>(overview?.stats, active, query.days, names, !!error, loading)
  return { ...resolved, overview, error }
}

export type ResolvedAnalyticsScope<
  S extends AnalyticsStatsLike<R>,
  R extends AnalyticsRankingLike,
> = {
  active?: string
  label: string
  item?: R
  scope?: S | (R & { series: AnalyticsDay[] })
  pending: boolean
  missing: boolean
  canExport: boolean
}

export function resolveAnalyticsScope<
  S extends AnalyticsStatsLike<AnalyticsRankingLike>,
>(
  stats: S | undefined,
  active: string | undefined,
  days: string,
  names: Record<string, string>,
  hasError = false,
  loading = false,
): ResolvedAnalyticsScope<S, S['top'][number]> {
  const expectedDays = Number(days)
  const pending = loading || !stats || stats.series.length !== expectedDays
  const label = active ? (names[active] || active) : '全站'
  const item = (active ? stats?.top.find(row => row.path === active) : undefined) as S['top'][number] | undefined
  const missing = Boolean(active && stats && !pending && !item)
  const scope = !active
    ? stats
    : item
      ? { ...item, series: item.daily }
      : undefined
  const canExport = Boolean(scope && !pending && !missing && !hasError && scope.series.length > 0)
  return { active, label, item, scope, pending, missing, canExport }
}

export function buildAnalyticsCsv(scope: AnalyticsScopeLike, name: string) {
  const rows = [
    '日期,浏览量,访问起点,宽屏端浏览量,移动端浏览量',
    ...scope.series.map(point => [point.day, point.views, point.starts, point.views - point.mobile, point.mobile].join(',')),
  ]
  return {
    filename: '天鹅UI-' + name.replaceAll('/', '-') + '-' + scope.series[0].day + '.csv',
    content: '\uFEFF' + rows.join('\r\n'),
  }
}
