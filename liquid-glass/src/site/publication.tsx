import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from '@tanstack/react-router'
import { siteWrite } from './write-policy.ts'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { useMeasurements, usePrivacy } from './activity'
import type { Locale } from './i18n'

type Publication = {
  hidden: ReadonlySet<string>
  registration: boolean
  inviteOnly: boolean
  analytics: boolean
  announcement: string
  demo: boolean
  revision?: number
  generation: number
}

const initial: Publication = {
  hidden: new Set(), registration: false, inviteOnly:false, analytics: false, announcement: '', demo: false, generation: 0,
}
const Context = createContext(initial)

export const usePublication = () => useContext(Context)

// One request for the whole public layout. Revalidate when returning from
// the management tab or a page restored from the browser's history cache.
export function PublicationProvider({ children }: { children: ReactNode }) {
  const [settings, set] = useState(initial)
  useEffect(() => {
    if (location.protocol === 'file:') return
    let pending: AbortController | undefined
    async function load() {
      pending?.abort()
      const ctrl = pending = new AbortController()
      try {
        const response = await fetch('/api/publication', { cache: 'no-store', signal: ctrl.signal })
        if (!response.ok) return
        const data = await response.json()
        if (ctrl.signal.aborted || !Array.isArray(data?.hidden) || !Number.isInteger(data.revision)) return
        set(prev => {
          const changed = prev.revision !== data.revision
          const registration = data.registration === true
          const inviteOnly = registration && data.inviteOnly === true
          const analytics = data.analytics === true
          const announcement = typeof data.announcement === 'string' ? data.announcement.trim() : ''
          const demo = data.demo === true
          if (!changed && prev.registration === registration && prev.inviteOnly === inviteOnly && prev.analytics === analytics && prev.announcement === announcement && prev.demo === demo) return prev
          return {
            hidden: changed ? new Set<string>(data.hidden) : prev.hidden,
            revision: data.revision, registration, inviteOnly, analytics, announcement, demo,
            // Initial index requests already read the active revision.
            generation: prev.generation + (changed && prev.revision !== undefined ? 1 : 0),
          }
        })
      } catch {
        // Keep the last good catalog on intermittent connections.
      }
    }
    const restore = (event: PageTransitionEvent) => { if (event.persisted) void load() }
    let channel: BroadcastChannel | undefined
    try {
      channel = new BroadcastChannel('swan-publication')
      channel.onmessage = event => { if (event.data === 'changed') void load() }
    } catch {
      // Restricted browsing contexts can still refresh on focus.
    }
    void load()
    window.addEventListener('focus', load)
    window.addEventListener('swan-refresh-publication',load)
    window.addEventListener('pageshow', restore)
    return () => {
      pending?.abort()
      channel?.close()
      window.removeEventListener('focus', load)
      window.removeEventListener('swan-refresh-publication',load)
      window.removeEventListener('pageshow', restore)
    }
  }, [])
  return <Context.Provider value={settings}>
    {children}
    <PageViews enabled={settings.analytics} />
  </Context.Provider>
}

// Count visible, completed navigations. Search text, account data and device IDs
// never enter the statistics request. One visit starts after 30 minutes of idle time.
function PageViews({ enabled }: { enabled: boolean }) {
  const path = useLocation({ select: l => l.pathname })
  const {off}=usePrivacy()
  useMeasurements(enabled&&!off)
  const { generation } = usePublication()
  const last = useRef('')
  useEffect(() => {
    if (!enabled || off || path === '/admin' || path === '/dashboard' || path.endsWith('/404') || window.self!==window.top) return
    const visit = () => {
      if (document.visibilityState !== 'visible' || last.current === path ||
          document.querySelector('main[data-not-found], main[data-unlisted]')) return
      last.current = path
      let start = true
      try {
        const time = Date.now()
        start = time - Number(sessionStorage.getItem('swan:last-view')) > 1800000
        sessionStorage.setItem('swan:last-view',String(time))
      } catch { /* private storage is not available */ }
      void fetch('/api/visit', {
        ...siteWrite, method:'POST', credentials:'omit', keepalive:true,
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({path, mobile:window.innerWidth < 768, start}),
      }).catch(() => {})
    }
    visit()
    document.addEventListener('visibilitychange',visit)
    return () => document.removeEventListener('visibilitychange',visit)
  }, [path, enabled, generation, off])
  return null
}

const dismiss = {
  zh: '关闭公告', en: 'Dismiss announcement', ko: '공지 닫기',
  ja: 'お知らせを閉じる', tr: 'Duyuruyu kapat',
}
const noticeKey = 'swan-dismissed-announcement'

export function SiteAnnouncement({ locale }: { locale: Locale }) {
  const { announcement } = usePublication()
  const [closed, setClosed] = useState(() => {
    try { return sessionStorage.getItem(noticeKey) } catch { return null }
  })
  if (!announcement || announcement === closed) return null
  return <AnnouncementBar locale={locale} announcement={announcement} dismissNotice={() => {
    setClosed(announcement)
    try { sessionStorage.setItem(noticeKey, announcement) } catch { /* Still dismissed for this page. */ }
  }} />
}

export function AnnouncementBar({ locale, announcement, dismissNotice }: {
  locale: Locale; announcement: string; dismissNotice: () => void
}) {
  return (
    <div data-sweep-above="" className="border-b border-rail bg-brand/5">
      <div className="relative mx-auto flex min-h-10 max-w-5xl items-center justify-center px-12 py-2">
        <p role="status" dir="auto" className="text-center text-ui text-pretty wrap-anywhere">{announcement}</p>
        <GlassButton material="tinted" size="sm" tempo="quick" aria-label={dismiss[locale]} className="absolute! right-1 w-8 bg-surface p-0! text-muted-foreground hover:text-foreground" onClick={dismissNotice}>
          <svg aria-hidden viewBox="0 0 16 16" width="14" height="14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
            <path d="m4 4 8 8m0-8-8 8" />
          </svg>
        </GlassButton>
      </div>
    </div>
  )
}
