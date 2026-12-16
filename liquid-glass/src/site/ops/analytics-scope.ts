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
): ResolvedAnalyticsScope<S, S['top'][number]> {
  const expectedDays = Number(days)
  const pending = !stats || stats.series.length !== expectedDays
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
