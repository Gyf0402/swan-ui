import { useHydrated } from '@tanstack/react-router'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import { Search01Icon } from '@hugeicons/core-free-icons'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { GlassButton } from '@/components/liquid-glass'
import { LOCALES, type Locale } from '../i18n'
import { createSearchDocument, createSearchQuery } from './search'
import { publicSearchPhrase } from './search-terms'
import type { SearchSection } from './search-local'
import './search.css'

const words = {
  recent:['最近搜索','Recent searches','최근 검색','最近の検索','Son aramalar'],
  clear:['清除最近搜索','Clear recent searches','최근 검색 지우기','検索履歴を消去','Son aramaları temizle'],
  suggest:['搜索建议','Suggestions','추천 검색어','検索候補','Arama önerileri'],
  components:['登录 玻璃按钮 搜索 定价 卡片 开关','Login|Glass button|Search|Pricing|Card|Switch','로그인 버튼 검색 요금제 카드 스위치','ログイン ボタン 検索 料金 カード スイッチ','Giriş Düğme Arama Fiyat Kart Anahtar'],
  inspiration:['登录 新手引导 支付 定价 搜索 通知','Login Onboarding Checkout Pricing Search Notifications','로그인 온보딩 결제 요금제 검색 알림','ログイン オンボーディング 決済 料金 検索 お知らせ','Giriş Başlangıç Ödeme Fiyat Arama Bildirim'],
  sites:['作品集 首屏 电商 科技 金融 餐饮','Portfolio Hero Commerce Technology Finance Food','포트폴리오 히어로 쇼핑 기술 금융 음식','ポートフォリオ ヒーロー 通販 テクノロジー 金融 飲食','Portfolyo Açılış Alışveriş Teknoloji Finans Yemek'],
} satisfies Record<string, [string,string,string,string,string]>

const optics = { shadow: .62, shadowOffset: .7, shadowSoftness: 2.6 }
const maxRecent = 5
function readRecent(key:string) {
  try {
    const data:unknown = JSON.parse(sessionStorage.getItem(key) ?? '[]')
    return Array.isArray(data) ? data.filter(publicSearchPhrase).slice(0,maxRecent) : []
  } catch { return [] }
}

type Props = {
  locale: Locale
  section: SearchSection
  value: string
  onValueChange: (value:string) => void
  placeholder: string
  clearLabel: string
  suggestions?: readonly string[]
}

export function SearchField({locale, section, value, onValueChange, placeholder, clearLabel, suggestions}:Props) {
  const hydrated = useHydrated()
  const input = useRef<HTMLInputElement>(null)
  const list = useId()
  const slot = 'swan:search:recent:' + section
  const [recent, setRecent] = useState<string[]>([])
  const [open, show] = useState(false)
  const [active, highlight] = useState(-1)
  const i = LOCALES.indexOf(locale)
  const examples = words[section === 'community' ? 'components' : section][i]
  const topics = useMemo(() => (suggestions ?? examples.split(examples.includes('|') ? '|' : ' '))
    .map(title => ({title, doc:createSearchDocument({title})})), [suggestions, examples])
  const text = value.trim().toLowerCase()
  const history = useMemo(() => text ? [] : recent, [text, recent])
  const options = useMemo(() => {
    const rank = createSearchQuery(text)
    const choices = topics.filter(row => !history.some(s => s.toLowerCase() === row.title.toLowerCase()))
      .map(row => ({title:row.title, score:rank(row.doc)}))
    if (text && choices.some(row => row.title.toLowerCase() === text)) return []
    return choices.filter(row => row.score > 0).sort((a,b) => b.score - a.score)
      .slice(0, text ? 4 : 6).map(row=>row.title)
  }, [topics, text, history])
  const all = [...history, ...options]
  const expanded = open && all.length > 0
  function display() {
    setRecent(readRecent(slot))
    highlight(-1)
    show(true)
  }
  useEffect(() => {
    function focus(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') return
      if (document.querySelector('[role=dialog]')) return
      const target = event.target instanceof Element ? event.target : null
      // Keep editor, form and table inputs working. The shortcut belongs to
      // this search field unless another editable control currently owns focus.
      if (target && target !== input.current && target.closest('input, textarea, select, [contenteditable="true"]')) return
      event.preventDefault()
      input.current?.focus()
      input.current?.select()
      display()
    }
    window.addEventListener('keydown', focus)
    return () => window.removeEventListener('keydown', focus)
  }, [slot])
  function commit(phrase: string) {
    const next = phrase.trim()
    if (publicSearchPhrase(next)) {
      const rows = [next, ...recent.filter(row => row.toLowerCase() !== next.toLowerCase())].slice(0,maxRecent)
      try { sessionStorage.setItem(slot, JSON.stringify(rows)) } catch { /* Memory only. */ }
      setRecent(rows)
    }
    if (value !== next) onValueChange(next)
    show(false)
    highlight(-1)
    input.current?.blur()
  }
  function clearRecent() {
    try { sessionStorage.removeItem(slot) } catch { /* Private storage. */ }
    setRecent([])
    input.current?.focus()
    highlight(-1)
  }
  function group(label:string, values:string[], offset:number) {
    if (!values.length) return null
    return <div role="group" aria-label={label}>
      <div className="sw-search-label" aria-hidden>{label}</div>
      <div className="sw-search-terms" data-type={values===history?'recent':text?'matches':'topics'}>
        {values.map((option,index) => <button key={option} type="button" role="option" tabIndex={-1}
          id={list + '-' + (index+offset)} aria-selected={active === index+offset} className="press"
          onMouseDown={e=>e.preventDefault()} onClick={()=>commit(option)}>
          {values===history?<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M3.5 7.2a7 7 0 1 1 .15 5.9M3 3.5v4.2h4.1M10 6.1v4l2.6 1.6"/>
          </svg>:text?<HugeiconsIcon icon={Search01Icon} size={15} aria-hidden/>:null}
          <bdi>{option}</bdi>
          {(values===history||text)&&<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M5 5h9M5 14V5l10 10"/>
          </svg>}
        </button>)}
      </div>
    </div>
  }
  return <div className="sw-query sw-search" role="search" onBlur={e=>{
    if (!e.currentTarget.contains(e.relatedTarget)) show(false)
  }}>
    <GlassInput ref={input} start={<HugeiconsIcon icon={Search01Icon} size={18} />}
      end={!value ? <kbd aria-hidden>{hydrated && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'}</kbd> : undefined}
      clearLabel={clearLabel} optics={optics} className="w-full" value={value}
      placeholder={placeholder} aria-label={placeholder} role="combobox"
      aria-keyshortcuts="Control+K Meta+K"
      aria-autocomplete="list" aria-expanded={expanded} aria-controls={expanded ? list : undefined}
      aria-activedescendant={expanded && all[active] ? list + '-' + active : undefined}
      autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} maxLength={160} enterKeyHint="search"
      onFocus={display} onClick={display}
      onValueChange={next=>{highlight(-1);show(true);onValueChange(next)}}
      onKeyDown={e=>{
        if (e.defaultPrevented || e.nativeEvent.isComposing || e.keyCode === 229) return
        if (e.key === 'Escape') {
          e.preventDefault()
          show(false)
          highlight(-1)
          if (!expanded && !e.repeat && value) onValueChange('')
        } else if (e.key === 'Enter') {
          e.preventDefault()
          commit(expanded ? all[active] ?? value : value)
        } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && all.length) {
          e.preventDefault()
          show(true)
          const next = e.key === 'ArrowDown' ? (active + 1) % all.length : active < 1 ? all.length - 1 : active - 1
          highlight(next)
          requestAnimationFrame(() => document.getElementById(list + '-' + next)?.scrollIntoView({block:'nearest'}))
        }
      }} />
    {expanded && <div className="sw-search-menu">
      {history.length > 0 && <GlassButton size="sm" material="tinted" className="sw-search-forget bg-muted text-foreground"
        onMouseDown={e=>e.preventDefault()} onClick={clearRecent}>{words.clear[i]}</GlassButton>}
      <div role="listbox" id={list} aria-label={words.suggest[i]}>
        {group(words.recent[i], history, 0)}
        {group(words.suggest[i], options, history.length)}
      </div>
    </div>}
  </div>
}
