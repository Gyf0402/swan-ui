import { actions } from '../../liquid-glass/src/site/event-types.ts'

const dayMs = 86400000
const dateKey = time => new Date(time + 8 * 3600000).toISOString().slice(0,10)
const normalize = path => path.replace(/^\/(en|ja|ko|tr)(?=\/|$)/, '') || '/'

function period(dates) {
  const series = dates.map(day => ({day, views:0, starts:0, mobile:0}))
  return {views:0, starts:0, mobile:0, series}
}

function accumulate(total, i, row) {
  for (const bucket of [total, total.series[i]]) {
    bucket.views += row.views
    bucket.starts += row.starts
    if (row.device === 'mobile') bucket.mobile += row.views
  }
}

// One aggregate row for each public page, device class and day in Beijing.
// No cookies, user IDs, IPs, search terms, request headers or raw events.
export function openTraffic(db, now = Date.now) {
  db.exec('CREATE TABLE IF NOT EXISTS ops.engagement (day TEXT NOT NULL, area TEXT NOT NULL, event TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY(day,area,event)) STRICT')
  const increment=db.prepare('INSERT INTO ops.engagement VALUES(?,?,?,1) ON CONFLICT(day,area,event) DO UPDATE SET n=n+1')
  const forget=db.prepare('DELETE FROM ops.engagement WHERE day<?')
  const read=db.prepare('SELECT day,area,event,n FROM ops.engagement WHERE day>=? AND day<=? ORDER BY day,area,event')
  db.exec('CREATE TABLE IF NOT EXISTS ops.pageviews (day TEXT NOT NULL, path TEXT NOT NULL, device TEXT NOT NULL, views INTEGER NOT NULL, starts INTEGER NOT NULL, PRIMARY KEY(day,path,device)) STRICT')
  const add = db.prepare('INSERT INTO ops.pageviews VALUES (?, ?, ?, 1, ?) ON CONFLICT(day,path,device) DO UPDATE SET views=views+1, starts=starts+excluded.starts')
  const purge = db.prepare('DELETE FROM ops.pageviews WHERE day < ?')
  const grouped = db.prepare('SELECT day, path, device, views, starts FROM ops.pageviews WHERE day >= ? AND day <= ?')
  let cleaned
  function cleanup() {
    const time = now(), today = dateKey(time)
    if (cleaned !== today) {
      purge.run(dateKey(time - 89 * dayMs))
      forget.run(dateKey(time - 89 * dayMs))
      cleaned = today
    }
    return time
  }
  cleanup()
  return {
    valid(entry){
      return Object.keys(entry).length===2&&typeof entry.area==='string'&&Object.hasOwn(actions,entry.area)&&
        actions[entry.area].includes(entry.event)
    },
    record({area,event}){
      increment.run(dateKey(cleanup()),area,event)
    },
    engagement(days){
      const time=cleanup(),end=dateKey(time),start=dateKey(time-(days-1)*dayMs)
      return {start,end,rows:read.all(start,end)}
    },
    visit({path, mobile, start}) {
      add.run(dateKey(cleanup()), normalize(path), mobile ? 'mobile' : 'desktop', start ? 1 : 0)
    },
    stats(days) {
      const n = [7,30,90].includes(+days) ? +days : 7
      const time = cleanup()
      function windowEnding(end) {
        const dates = Array.from({length:n}, (_, i) => dateKey(end - (n - i - 1) * dayMs))
        return {dates, total:period(dates), pages:new Map()}
      }
      const current = windowEnding(time)
      // Only compare windows whose full dates fit inside the retention period.
      const prior = n * 2 <= 90 ? windowEnding(time - n * dayMs) : null
      const index = new Map()
      for (const window of prior ? [prior, current] : [current]) {
        window.dates.forEach((day, i) => index.set(day, {window, i}))
      }
      const firstDay = (prior ?? current).dates[0]
      for (const row of grouped.iterate(firstDay, current.dates.at(-1))) {
        const {window, i} = index.get(row.day)
        accumulate(window.total, i, row)
        let page = window.pages.get(row.path)
        if (!page) {
          page = period(window.dates)
          window.pages.set(row.path, page)
        }
        accumulate(page, i, row)
      }
      const top = [...current.pages].sort((a,b) => b[1].views - a[1].views).slice(0,15)
        .map(([path, {views, starts, mobile, series:daily}]) => {
          const previous = prior?.pages.get(path)
          return {
            path, views, starts, mobile, daily, series:daily.map(point => point.views),
            prior:previous?.views ? previous : null,
          }
        })
      return {...current.total, top, prior:prior?.total.views ? prior.total : null}
    },
  }
}
