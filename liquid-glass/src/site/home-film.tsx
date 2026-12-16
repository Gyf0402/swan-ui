'use client'

import { Link } from '@tanstack/react-router'
import { lazy, Suspense, useRef, useState } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import { ArrowRight02Icon } from '@hugeicons/core-free-icons'

import { GlassButton } from '@/components/liquid-glass/glass-button'
import { usePublication } from './publication'
import { pageBySlug } from '@/docs/directory'
import { brand, localeParam, type Locale } from './i18n'
import { UI, inspirationLabel, sitesLabel } from './ui'

declare const __SWAN_HAS_FILM__: boolean

const loadScreening = () => import('./home-screening')
const HomeScreening = /* @__PURE__ */ lazy(() => loadScreening().then(module => ({ default: module.HomeScreening })))

const copy = {
  zh: {
    watch: '观看短片', title: '玩出手感', close: '关闭短片', chapters: '跳转章节',
    demo: '试用', explore: '探索组件', visit: '查看', opening: '开场', end: '片尾',
    error: '视频暂时无法播放', file: '打开视频文件',
  },
  en: {
    watch: 'Watch film', title: 'Feel the interaction', close: 'Close film', chapters: 'Jump to chapter',
    demo: 'Try the demo', explore: 'Explore components', visit: 'View', opening: 'Opening', end: 'Closing',
    error: 'This video can’t play here', file: 'Open video file',
  },
  ja: {
    watch: '動画を見る', title: '触れて、感じる', close: '動画を閉じる', chapters: 'チャプターを選択',
    demo: '試してみる', explore: 'コンポーネント一覧', visit: '見る', opening: 'オープニング', end: 'エンディング',
    error: '動画を再生できません', file: '動画ファイルを開く',
  },
  ko: {
    watch: '영상 보기', title: '손끝으로 느끼는 UI', close: '영상 닫기', chapters: '챕터 선택',
    demo: '직접 체험', explore: '컴포넌트 둘러보기', visit: '보기', opening: '시작', end: '마무리',
    error: '동영상을 재생할 수 없습니다', file: '동영상 파일 열기',
  },
  tr: {
    watch: 'Filmi izle', title: 'Etkileşimi hisset', close: 'Filmi kapat', chapters: 'Bölüme git',
    demo: 'Demoyu dene', explore: 'Bileşenleri keşfet', visit: 'İncele', opening: 'Açılış', end: 'Kapanış',
    error: 'Video oynatılamıyor', file: 'Video dosyasını aç',
  },
}

// Each timestamp also acts as a link to the live example featured in that shot.
const chapters = [
  [0, 'opening'], [4, 'slide-to-confirm'], [8, 'button'], [12, 'button-group'],
  [16, 'switch'], [20, 'tabs'], [24, 'date-reel'], [28, 'menu'], [32, 'dialog'],
  [36, 'sweep'], [40, 'glass'], [44, 'action-button'], [52, 'components'],
  [60, 'sites'], [66, 'inspiration'], [70, 'ai'], [76, 'end'],
] as const

function at(seconds: number) {
  let index = 0
  while (index + 1 < chapters.length && seconds >= chapters[index + 1][0]) index++
  return index
}

function chapter(slug: typeof chapters[number][1], locale: Locale) {
  const t = copy[locale]
  const nav = UI[locale].nav
  const params = { locale: localeParam(locale) }
  const library = { to: '/{-$locale}/components', params } as const
  switch (slug) {
    case 'opening':
    case 'end':
      return { title: t[slug], action: t.explore, link: library }
    case 'components':
      return { title: nav.components, action: t.explore, link: library }
    case 'glass':
      return { title: 'Liquid Glass UI', action: t.visit, link: { ...library, search: { group: 'glass' } } }
    case 'sites':
      return { title: sitesLabel[locale], action: t.visit, link: { to: '/{-$locale}/sites', params } as const }
    case 'inspiration':
      return { title: inspirationLabel[locale], action: t.visit, link: { to: '/{-$locale}/inspiration', params } as const }
    case 'ai':
      return { title: nav.ai, action: t.visit, link: { to: '/{-$locale}/docs/$slug', params: { ...params, slug } } as const }
    default:
      return { title: pageBySlug(slug)!.title[locale], action: t.demo, link: { to: '/{-$locale}/components/$slug', params: { ...params, slug } } as const }
  }
}

export function HomeFilm({ locale }: { locale: Locale }) {
  // The standalone viewer and builds without local media omit the entire control.
  if (typeof __SWAN_HAS_FILM__ === 'undefined' || !__SWAN_HAS_FILM__) return null
  if (typeof location !== 'undefined' && location.protocol === 'file:') return null
  return <FilmTrigger locale={locale} />
}

function FilmTrigger({ locale }: { locale: Locale }) {
  const t = copy[locale]
  const [mounted, setMounted] = useState(false)
  const [open, setOpen] = useState(false)
  const [failed, setFailed] = useState(false)
  const [index, setIndex] = useState(0)
  const trigger = useRef<HTMLButtonElement>(null)
  const player = useRef<HTMLVideoElement>(null)
  const { hidden } = usePublication()
  const slug = chapters[index][1]
  const current = chapter(slug, locale)
  const destination = hidden.has(slug) ? chapter('components', locale) : current
  const title = brand(locale) + ' · ' + t.title

  function change(next: boolean) {
    if (next) {
      setMounted(true)
      setIndex(0)
      setFailed(false)
    } else {
      player.current?.pause()
    }
    setOpen(next)
  }

  function sync() {
    if (player.current) setIndex(at(player.current.currentTime))
  }

  function select(next: number) {
    const entry = chapters[next]
    if (!entry || !player.current) return
    player.current.currentTime = entry[0]
    setIndex(next)
    void player.current.play().catch(() => {})
  }

  const warm = () => { void loadScreening().catch(() => {}) }

  return (
    <>
      <GlassButton asChild material="tinted" size="sm" tempo="quick" className="home-watch enter bg-surface text-foreground">
        <button type="button" ref={trigger} aria-haspopup="dialog" onPointerEnter={warm} onFocus={warm} onClick={() => change(true)}>
          <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <circle cx="10" cy="10" r="8.7" stroke="currentColor" strokeWidth="1.4" />
            <path d="M8 6.85a.54.54 0 0 1 .84-.45l4.7 3.15a.54.54 0 0 1 0 .9l-4.7 3.15a.54.54 0 0 1-.84-.45Z" fill="currentColor" />
          </svg>
          {t.watch}<span className="home-duration">1:24</span>
        </button>
      </GlassButton>
      {mounted && (
        <Suspense fallback={null}>
          <HomeScreening
            open={open}
            onOpenChange={change}
            trigger={trigger}
            player={player}
            locale={locale}
            title={title}
            close={t.close}
            failed={failed}
            error={t.error}
            file={t.file}
            chapters={t.chapters}
            current={current.title}
            options={chapters.map(([seconds, entry]) => ({ seconds, title: chapter(entry, locale).title }))}
            index={index}
            onFailed={() => setFailed(true)}
            onSync={sync}
            onSelect={select}
            destination={(
              <Link {...destination.link} onClick={() => change(false)} aria-label={destination.action + ' · ' + destination.title}>
                {destination.action}<HugeiconsIcon icon={ArrowRight02Icon} size={16} aria-hidden />
              </Link>
            )}
          />
        </Suspense>
      )}
    </>
  )
}
