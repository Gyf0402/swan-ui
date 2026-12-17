import { PageTurn } from './page-turn'
import { SwanSelect } from '@/site/controls/choice'
import { memo, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import {
  ArrowDown01Icon, ArrowUpRight01Icon,
  CheckmarkCircle02Icon, Clock01Icon, Copy01Icon, Crown02Icon, Layers01Icon,
  LayoutTable01Icon, ListViewIcon, MoreHorizontalIcon, PauseCircleIcon, Search01Icon,
  Shield01Icon, UserIcon, UserGroupIcon,
} from '@hugeicons/core-free-icons'
import { GlassButton, GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator, GlassPopupAnchor, GlassTabs } from '@/components/liquid-glass'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { GlassPopupContext } from '@/components/liquid-glass/glass-popup'
import {
  GlassDropdownMenu, GlassDropdownMenuContent, GlassDropdownMenuItem, GlassDropdownMenuTrigger,
} from '@/components/liquid-glass/glass-dropdown-menu'
import {
  GlassDialog, GlassDialogClose, GlassDialogContent, GlassDialogDescription, GlassDialogFooter, GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog'
import { categories, type Category } from '../collection/classify'
import { request } from './api'
import {
  AccountScopes, BalanceCell, MemberAccount, MembershipCell, plans, roles, wallets, type AccountCounts, type Panel, type User,
} from './member-account'
import './tables.css'

const sources = { glass: 'Liquid Glass UI', community: '社区精选', project: '原创整页', creator:'用户投稿', inspiration: '设计灵感', '21st': '21st', motionsites: 'MotionSites' }
const headers = { users: '用户', resources: '资源', audit: '操作记录' }
const placeholders = { users: '搜索用户名或 ID', resources: '搜索资源、作者或 ID', audit: '搜索操作人或操作内容' }
type Section = keyof typeof headers
type Role = keyof typeof roles
type Source = keyof typeof sources
type Props = {
  account: string
  page: Section
  role: 'owner' | 'editor'
  editable?: boolean
  refresh: number
  onChanged: () => void
  notify: (message: string) => void
}
type Resource = {
  id: string
  title: string
  category: string
  source: Source
  author: string
  path: string
  published: boolean
}
type Log = { id: number; actor: string; action: string; target: string; detail: string; time: number }
type Row = User | Resource | Log
type Result = { items: Row[]; page: number; size: number; total: number; sources?: Source[]; counts?: AccountCounts; demo?:boolean }
type Query = { page: number; size: number; status: string; role: string; source: string; sort: string; order: 'asc' | 'desc'; plan:string; wallet:string }
type Change = {
  action: string
  target: string
  note: string
  caution: boolean
  data: { id: string; disabled: boolean } | { id: string; role: Role } | { ids: string[]; published: boolean }
}
const date = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})
const count = new Intl.NumberFormat('zh-CN')
const fmt = (time: number | null) => time ? date.format(time) : '—'
const category = (key: string) => categories[key as Category]?.zh || key || '—'
const defaults: Query = { page: 1, size: 10, status: '', role: '', source: '', sort: '', order: 'desc', plan:'', wallet:'' }
const searchOptics = {shadow:0.48,shadowOffset:0.6,shadowSoftness:2.8}
const statuses = {
  users: [{value:'all',label:'全部'},{value:'active',label:'正常'},{value:'disabled',label:'已停用'}],
  resources: [{value:'all',label:'全部'},{value:'published',label:'已上架'},{value:'hidden',label:'已下架'}],
}

// Name-derived marks are consistent across accounts and the activity log, without
// sending any account identifiers out to an avatar provider.
const marks = [
  <path d="M0 0h32L0 32h32z M0 16 16 0h16L0 32z" fillRule="evenodd"/>,
  <path d="M0 0a16 16 0 0 1 16 16A16 16 0 0 1 32 0v32a16 16 0 0 1-16-16A16 16 0 0 1 0 32Z"/>,
  <g fill="none" stroke="currentColor" strokeWidth="4.5">{[5,14,23].map(r=><circle key={r} r={r} cx="7" cy="25"/>)}</g>,
  <path d="M16-6 20 12 38 16 20 20 16 38 12 20 -6 16 12 12Z"/>,
  <g>{[0,90,180,270].map(a=><circle key={a} r="7.8" cx="8" cy="8" transform={'rotate('+a+' 16 16)'}/>)}</g>,
  <path d="M-3 13C9-1 20 28 35 11v12C18 37 10 9-3 25Z"/>,
  <g>{[0,45,90,135].map(a=><rect key={a} x="13.5" y="-3" width="5" height="38" transform={'rotate('+a+' 16 16)'}/>)}</g>,
  <path d="M0 0h16v16H0Z M16 16h16v16H16Z"/>,
]
export function Identity({ name }: {name:string}) {
  let hash = 5381
  for (const c of name) hash = ((hash * 33) ^ c.codePointAt(0)!) >>> 0
  return <svg aria-hidden="true" className="ops-grid-avatar" viewBox="0 0 32 32" data-color={hash % 7} fill="currentColor">
    <g transform={'rotate('+ (hash % 4) * 90 +' 16 16)'}>{marks[(hash >>> 3) % marks.length]}</g>
  </svg>
}

// Vector miniatures use the real control silhouette, so the grid can show
// 50 rows without instantiating a WebGL surface for every single cell.
const miniatures: Record<string, ReactNode> = {
  button: <><rect x="3" y="6" width="26" height="13" rx="6.5"/><path d="M11 12.5h10"/></>,
  'action-button': <><rect x="2" y="6" width="28" height="13" rx="6.5"/><path d="M8 12.5h5m6 0h6m-3-3 3 3-3 3"/></>,
  tabs: <><rect x="1.5" y="6" width="29" height="13" rx="5"/><rect x="4" y="8.5" width="7" height="8" rx="3" fill="currentColor"/><path d="M15 12.5h3m4 0h3"/></>,
  badge: <><circle cx="16" cy="12" r="9"/><path d="m12 12 3 3 5-6"/></>,
  'slide-to-confirm': <><rect x="1" y="6" width="30" height="13" rx="6.5"/><circle cx="8" cy="12.5" r="4"/><path d="m18 10 2.5 2.5L18 15m5-5 2.5 2.5L23 15"/></>,
  card: <><rect x="5" y="3" width="22" height="18" rx="4"/><path d="M10 9h6m-6 5h11m-11 3h8"/></>,
  slider: <><path d="M2 12h11m8 0h9"/><circle r="4.5" cx="17" cy="12"/></>,
  switch: <><rect x="3" y="5" width="26" height="14" rx="7" fill="currentColor"/><circle cx="22" cy="12" r="5" stroke="none" fill="white"/></>,
  checkbox: <><rect x="7" y="3" width="18" height="18" rx="5"/><path d="m11 12 4 4 6-7"/></>,
  select: <><rect x="2" y="5" width="28" height="14" rx="4"/><path d="M7 12h7m6-1 2.5 2.5L25 11"/></>,
  'button-group': <><rect x="1" y="5" width="30" height="14" rx="5"/><path d="M11 5v14m10-14v14M5 12h2m8 0h2m8 0h2"/></>,
  'dropdown-menu': <><rect x="6" y="2" width="20" height="20" rx="3"/><path d="M6 9h20m-15 5h10m-10 4h6"/></>,
  popover: <path d="M9 3h14q4 0 4 4v6q0 4-4 4h-4l-3 4-3-4H9q-4 0-4-4V7q0-4 4-4ZM11 10h10"/>,
  menu: <path d="M6 6h20M6 12h20M6 18h14"/>,
  search: <><circle cx="14" cy="10" r="7.5"/><path d="m19 15 6 6"/></>,
  input: <><rect x="2" y="5" width="28" height="14" rx="4"/><path d="M8 9v6m4-3h7"/></>,
  dialog: <><rect x="3" y="3" width="26" height="18" rx="4"/><path d="M8 8h7M8 12h14m-2 5h4"/></>,
  accordion: <path d="M5 6h10m6-1 2 2 2-2M5 12h22M5 18h10m6 1 2-2 2 2"/>,
  toast: <><rect x="2" y="6" width="28" height="12" rx="4"/><path d="M14 12h10m-17-1 2 2 2-3"/></>,
  'date-reel': <><rect x="6" y="4" width="20" height="17" rx="4"/><path d="M6 10h20M11 2v4M21 2v4M11 15h1m4 0h1m4 0h1"/></>,
  sweep: <><circle cx="16" cy="12" r="4"/><circle cx="16" cy="12" r="9"/><path d="M1 12h3m24 0h3"/></>,
}
function ResourceMark({item}: {item: Resource}) {
  const specimen = item.source === 'glass' && miniatures[item.id]
  return <span className="ops-grid-specimen" data-kind={item.source} aria-hidden>
    <svg viewBox="0 0 32 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8">
      {specimen || (item.source === 'inspiration' ? <path d="M5 3h8v8H5zM19 13h8v8h-8zM20 5h5v4m-3-3 3 3 3-3M6 15v4h6"/> :
        item.source === 'community' ? <path d="m16 2 13 6-13 6L3 8Zm-12 11 12 5 12-5M4 17l12 5 12-5"/> :
        item.source === 'project' ? <><rect x="2" y="3" width="28" height="18" rx="4"/><path d="M2 8h28M7 12h8m-8 4h13m4-4h4m-4 4h4"/></> :
        item.source === '21st' ? <path d="M4 8a5 5 0 0 1 10 0c0 5-10 5-10 11h10m5-12 6-4v16" strokeWidth="3"/> :
        <><rect x="2" y="3" width="28" height="18" rx="4"/><path d="M2 9h28M7 6h.1m3 0h.1m1 10 3-3 4 4 3-3"/></>)}
    </svg>
  </span>
}

function DateCell({time}: {time:number | null}) {
  if (!time) return <>—</>
  const [day,hour] = fmt(time).split(' ')
  return <time dateTime={new Date(time).toISOString()}>{day} <span>{hour}</span></time>
}

function Filter({ label, options, value, select }: {
  label: string; options: Record<string, string>; value: string; select: (value: string) => void
}) {
  const choices = { '': '全部' + label, ...options } as Record<string, string>
  return <GlassDropdownMenu tempo="quick">
    <GlassDropdownMenuTrigger className="ops-grid-filter" aria-label={label + '，' + choices[value]}>
      <HugeiconsIcon icon={label === '角色' ? UserGroupIcon : label==='会员' ? Crown02Icon : Layers01Icon} size={15} aria-hidden/>
      <span data-selected={!!value}>{choices[value]}</span>
      <HugeiconsIcon icon={ArrowDown01Icon} size={14} aria-hidden />
    </GlassDropdownMenuTrigger>
    <GlassDropdownMenuContent align="end" className="ops-grid-list">
      {Object.entries(choices).map(([key, title]) =>
        <GlassDropdownMenuItem key={key} onSelect={() => select(key)}>
          {title}
          {value === key && <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-label="已选择" strokeWidth="1.6"><path d="m2.5 8 3.5 3.5 7.5-7" /></svg>}
        </GlassDropdownMenuItem>,
      )}
    </GlassDropdownMenuContent>
  </GlassDropdownMenu>
}

function Status({ active, children }: { active: boolean; children: ReactNode }) {
  return <span className="ops-grid-state" data-active={active}>
    <HugeiconsIcon icon={active ? CheckmarkCircle02Icon : PauseCircleIcon} size={14} aria-hidden/>{children}
  </span>
}

function ConfirmChange({ change, cancel, save }: { change: Change; cancel: () => void; save: () => Promise<void> }) {
  const [open, setOpen] = useState(true)
  const [busy, setBusy] = useState(false)
  const [issue, setIssue] = useState('')
  async function submit() {
    setBusy(true)
    setIssue('')
    try {
      await save()
      setOpen(false)
    } catch (e) {
      setIssue(e instanceof Error ? e.message : '保存失败，请重试。')
    } finally {
      setBusy(false)
    }
  }
  return <GlassDialog alert open={open} onOpenChange={v => { if (!busy) setOpen(v) }}
    onOpenChangeComplete={v => { if (!v) cancel() }}>
    <GlassDialogContent className="ops-grid-question" tint={0.92} blur={16}>
      <GlassDialogTitle>确认{change.action}？</GlassDialogTitle>
      <GlassDialogDescription><strong>{change.target}</strong>{change.note}</GlassDialogDescription>
      {issue && <p role="alert">{issue}</p>}
      <GlassDialogFooter>
        <GlassDialogClose disabled={busy}>取消</GlassDialogClose>
        <GlassButton disabled={busy} material="tinted" className={change.caution ? 'ops-grid-danger' : 'ops-grid-primary'}
          onClick={submit}>{busy ? '保存中…' : '确认' + change.action}</GlassButton>
      </GlassDialogFooter>
    </GlassDialogContent>
  </GlassDialog>
}

// Only an open row menu needs a canvas, scroll listeners and a glass anchor.
// Leave the SDK trigger mounted to keep keyboard focus through the closing motion.
function RowMenuAnchor() {
  const popup = useContext(GlassPopupContext)
  return popup && <GlassPopupAnchor popup={popup}/>
}

const UserRow = memo(function UserRow({ item, account, editable, confirm, notify }: {
  item: User; account:string; editable:boolean; confirm: (change: Change) => void; notify: Props['notify']
}) {
  const [profile, showProfile] = useState<Panel>()
  const [menuActive, setMenuActive] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const editor = item.role === 'editor'
  const access = item.disabled ? '启用' : '停用'
  const role = editor ? '移除运营权限' : '设为运营'
  async function copyId() {
    try {
      await navigator.clipboard.writeText(item.id)
      notify('账号 ID 已复制')
    } catch { notify('请在账号详情中手动复制 ID') }
  }
  return <tr>
    <td><div className="ops-grid-profile">
      <Identity name={item.name} />
      <div className="ops-grid-id">
        <button type="button" className="ops-grid-name" data-swan-hint={item.name} aria-label={'查看用户 ' + item.name}
          aria-haspopup="dialog" ref={trigger} onClick={() => showProfile('overview')}>
          <strong>{item.name}{item.self && <small>我</small>}</strong>
        </button>
        <span className="ops-grid-wide ops-grid-uid" data-swan-hint={item.id}>
          <span>ID {item.id.slice(0,6)}</span><span>收藏 {count.format(item.saved)}</span>
        </span>
        <span className="ops-grid-short">{roles[item.role]} · 收藏 {count.format(item.saved)}</span>
        {profile&&<MemberAccount account={account} item={item} start={profile} avatar={<Identity name={item.name}/>}
          close={()=>showProfile(undefined)} focus={()=>trigger.current}/>}
      </div>
    </div></td>
    <td className="ops-grid-wide"><span className="ops-grid-role" data-role={item.role}>
      <HugeiconsIcon icon={editor ? Shield01Icon : item.role === 'owner' ? Crown02Icon : UserIcon} size={15} aria-hidden/>
      {roles[item.role]}</span></td>
    <td><Status active={!item.disabled}>{item.disabled ? '已停用' : '正常'}</Status></td>
    <td className="ma-cell" data-label="会员"><MembershipCell item={item} open={()=>showProfile('overview')}/></td>
    <td className="ma-cell" data-label="创作者余额"><BalanceCell item={item} open={()=>showProfile('wallet')}/></td>
    <td className="ops-grid-time ops-grid-wide" data-label="注册"><DateCell time={item.created}/></td>
    <td className="ops-grid-time" data-label="登录"><DateCell time={item.lastLogin}/></td>
    <td className="ops-grid-actions">
      <GlassDropdownMenu tempo="quick" onOpenChange={open=>{if(open)setMenuActive(true)}}
        onOpenChangeComplete={open=>{if(!open)setMenuActive(false)}}>
        <GlassDropdownMenuTrigger asChild>
          <button type="button" className="ops-grid-more press" aria-label={'更多操作 · '+item.name}
            data-glass-host={menuActive?'':undefined} data-glass-fill={menuActive?'':undefined}>
            {menuActive&&<RowMenuAnchor/>}
            <HugeiconsIcon icon={MoreHorizontalIcon} size={19} aria-hidden/>
          </button>
        </GlassDropdownMenuTrigger>
        <GlassDropdownMenuContent align="end" className="ops-grid-row-menu">
          <GlassDropdownMenuItem onSelect={() => showProfile('overview')}><HugeiconsIcon icon={UserIcon}/>用户详情</GlassDropdownMenuItem>
          {editable&&item.role!=='owner'&&!item.self&&!item.disabled&&<GlassDropdownMenuItem onSelect={() => showProfile('security')}><HugeiconsIcon icon={Shield01Icon}/>重置密码</GlassDropdownMenuItem>}
          <GlassDropdownMenuItem onSelect={copyId}><HugeiconsIcon icon={Copy01Icon}/>复制 ID</GlassDropdownMenuItem>
          {editable && item.role !== 'owner' && !item.self && <GlassDropdownMenuItem onSelect={() => confirm({
            action: role, target: item.name, caution: editor, data: {id: item.id, role: editor ? 'user' : 'editor'},
            note: editor ? '原登录将失效，重新登录后无法进入运营后台。' : '原登录将失效，重新登录后可查看统计与操作日志，管理资源上下架。',
          })}><HugeiconsIcon icon={Shield01Icon}/>{role}</GlassDropdownMenuItem>}
          {editable && item.role !== 'owner' && !item.self && <GlassDropdownMenuItem destructive={!item.disabled} onSelect={() => confirm({
            action: access + '账号', target: item.name, caution: !item.disabled, data: {id:item.id, disabled:!item.disabled},
            note: item.disabled ? '启用后可重新登录，原有收藏和历史记录将保留。' : '该用户将在所有设备上退出，启用前无法登录。收藏和历史记录将保留。',
          })}><HugeiconsIcon icon={item.disabled? CheckmarkCircle02Icon:PauseCircleIcon}/>{access}</GlassDropdownMenuItem>}
        </GlassDropdownMenuContent>
      </GlassDropdownMenu>
    </td>
  </tr>
})

function publication(items: Resource[], published: boolean): Change {
  const action = published ? '上架' : '下架'
  const examples = items.slice(0, 2).map(item => item.title || item.id).join('、')
  const target = items.length > 2 ? examples + '等 ' + items.length + ' 项资源' : examples
  return {
    action, target, caution: !published, data: {ids: items.map(i => i.id), published},
    note: published ? '上架后将按站点的公开范围展示。请确认这些内容均有相应的分发授权。' :
      '资源将从前台列表和站内 AI 搜索移除。原始文件会保留，之后可以重新上架。',
  }
}

const ResourceRow = memo(function ResourceRow({ item, selected, editable, toggle, confirm }: {
  item: Resource; selected: boolean; editable: boolean; toggle: (id:string) => void; confirm: (change: Change) => void
}) {
  const title = item.title || item.id
  const link = item.published && /^\/(?![/\\])/.test(item.path)
  return <tr data-selected={editable&&selected}>
    <td className="ops-grid-check">{editable&&<input type="checkbox" aria-label={'选择 ' + title} checked={selected} onChange={()=>toggle(item.id)} />}</td>
    <td><div className="ops-grid-profile"><ResourceMark item={item}/><div className="ops-grid-id">
      {link ?
        <a href={item.path} data-swan-hint={title} target="_blank" rel="noopener noreferrer"><strong>{title}</strong>
          <HugeiconsIcon icon={ArrowUpRight01Icon} size={13} aria-hidden /></a> :
        <strong data-swan-hint={title}>{title}</strong>}
      <span>{sources[item.source]}<span className="ops-grid-short"> · {category(item.category)}</span></span>
    </div></div></td>
    <td className="ops-grid-wide"><span className="ops-grid-category">{category(item.category)}</span></td>
    <td className="ops-grid-wide ops-grid-author" data-swan-hint={item.author}>{item.author || '—'}</td>
    <td><Status active={item.published}>{item.published ? '已上架' : '已下架'}</Status></td>
    <td className="ops-grid-actions">
      {editable?<button className="press ops-grid-publish" type="button" data-next={!item.published} onClick={() => confirm(publication([item], !item.published))}>
        {item.published ? '下架' : '上架'}
      </button>:<span className="ops-grid-readonly">只读</span>}
    </td>
  </tr>
})

const AuditRow = memo(function AuditRow({ item }: { item: Log }) {
  return <tr>
    <td><div className="ops-grid-profile"><Identity name={item.actor}/><strong>{item.actor}</strong></div></td>
    <td><span className="ops-grid-event" data-tone={/下架|停用/.test(item.action) ? 'pause' : /上架|启用/.test(item.action) ? 'go' : 'edit'}>{item.action}</span></td>
    <td>{item.target}</td>
    <td>{item.detail}</td>
    <td className="ops-grid-time"><DateCell time={item.time}/></td>
  </tr>
})

const Pagination = memo(function Pagination({ result, update }: { result: Result; update: (patch: Partial<Query>) => void }) {
  const { page, size, total } = result
  const pages = Math.max(1, Math.ceil(total / size))
  const start = (page - 1) * size + 1
  return <footer className="ops-grid-foot">
    <span aria-live="polite"><span className="ops-grid-wide">{start}–{Math.min(start + size - 1, total)} · </span>
      共 {count.format(total)} 项</span>
    <label>每页
      <SwanSelect value={size} aria-label="每页数量" onValueChange={value=> update({size: Number(value)})}>
        {[10, 20, 50].map(n => <option key={n} value={n}>{n}</option>)}
      </SwanSelect>
    </label>
    <PageTurn page={page} pages={pages} change={page=>update({page})}/>
  </footer>
})

// 首批行可能在浏览器写入文字后、输入框读值前提交。列表刷新时不要把旧值写回输入框。
const GridSearch = memo(function GridSearch({ page, search, setSearch }: {
  page: Section; search: string; setSearch: (text: string) => void
}) {
  return <div className="ops-grid-search">
    <GlassInput className="w-full" placeholder={placeholders[page]} aria-label={placeholders[page]} aria-keyshortcuts="/" clearLabel="清空搜索"
      end={!search && <kbd aria-hidden="true">/</kbd>}
      start={<HugeiconsIcon icon={Search01Icon} size={16} aria-hidden />} size="sm" value={search} maxLength={160}
      onValueChange={setSearch}
      onKeyDown={event => { if (event.key === 'Escape' && !event.nativeEvent.isComposing) setSearch('') }}
      optics={searchOptics} />
  </div>
})

function Grid({ account, page, role, editable, refresh, onChanged, notify }: Props) {
  const endpoint = '/api/admin/' + page
  const users = page === 'users'
  const resources = page === 'resources'
  const canEdit = editable ?? (role === 'owner' || role === 'editor')
  const [query, setQuery] = useState({ ...defaults, sort: users ? 'created' : resources ? '' : 'time' })
  const [search, setSearch] = useState('')
  const [term, setTerm] = useState('')
  const [result, setResult] = useState<Result | null>(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [change, setChange] = useState<Change | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [compact, setCompact] = useState(() => {
    try { return localStorage.getItem('swan:ops-density') === 'compact' } catch { return false }
  })
  const densityLabel = compact ? '切换到舒适行高' : '切换到紧凑行高'
  function toggleDensity() {
    setCompact(!compact)
    try { localStorage.setItem('swan:ops-density',compact ? 'normal' : 'compact') } catch { /* Session only. */ }
  }
  const selectAll = useRef<HTMLInputElement>(null)
  const table = useRef<HTMLElement>(null)
  const filtered = !!(search || query.role || query.source || query.status || query.plan || query.wallet)
  const choices = Object.fromEntries(Object.entries(sources).filter(([s]) =>
    !result?.sources || result.sources.includes(s as Source) || s === query.source))
  const selectedIds = useMemo(()=>new Set(selected),[selected])
  const chosen = resources ? (result?.items as Resource[] | undefined)?.filter(row => selectedIds.has(row.id)) ?? [] : []
  const visible = chosen.filter(row => row.published)
  const hidden = chosen.filter(row => !row.published)

  const toggle = useCallback((id:string)=>{
    setSelected(ids=>ids.includes(id)?ids.filter(current=>current!==id):[...ids,id])
  },[])

  useEffect(() => {
    const text = search.trim()
    if (term === text) return
    const timer = setTimeout(() => {
      setTerm(text)
      setQuery(prev => ({ ...prev, page: 1 }))
    }, text ? 220 : 0)
    return () => clearTimeout(timer)
  }, [search, term])

  useEffect(() => {
    let live = true
    setBusy(true)
    setError('')
    setSelected([])
    const params = new URLSearchParams()
    if(users)params.set('view','accounts')
    for (const [key,value] of Object.entries({ ...query, q:term })) if (value) params.set(key, String(value))
    request<Result>(endpoint + '?' + params)
      .then(data => { if (live) setResult(data) })
      .catch(e => {
        if (!live) return
        setResult(null)
        setError(e instanceof Error ? e.message : '无法获取数据，请重试。')
      })
      .finally(() => { if (live) setBusy(false) })
    return () => { live = false }
  }, [endpoint, query, refresh, retry, term, users])

  useEffect(() => {
    if (selectAll.current) selectAll.current.indeterminate = !!selected.length && selected.length !== result?.items.length
  }, [selected, result])

  const update = useCallback((patch: Partial<Query>) => {
    setQuery(prev => ({...prev, page:1, ...patch}))
    if (patch.page || patch.size) table.current?.scrollIntoView({block:'start'})
  },[])
  function clear() {
    setTerm('')
    setSearch('')
    update({status:'', role:'', source:'', plan:'', wallet:''})
  }
  function sort(key: string) {
    const asc = query.sort === key ? query.order === 'desc' : key === 'name' || key === 'title'
    update({sort:key, order:asc ? 'asc' : 'desc'})
  }
  function heading(key: string, label: string) {
    const active = query.sort === key
    const direction = !active ? 'none' : query.order === 'asc' ? 'ascending' : 'descending'
    return <th scope="col" aria-sort={direction}>
      <button type="button" onClick={() => sort(key)} className="press">{label}
        <svg aria-hidden width="11" height="14" viewBox="0 0 10 14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
          <path d="m2 5 3-3 3 3" opacity={direction === 'descending' ? 0.26 : 1} />
          <path d="m2 9 3 3 3-3" opacity={direction === 'ascending' ? 0.26 : 1} />
        </svg>
      </button>
    </th>
  }
  async function save() {
    if (!change) return
    await request(endpoint, change.data, account)
    setSelected([])
    notify(change.action + '成功')
    onChanged()
  }
  const rows = result?.items ?? []
  return <section className="ops-grid" ref={table} data-view={page} data-compact={compact} aria-label={headers[page] + '列表'}>
    {users&&result?.counts&&<AccountScopes counts={result.counts} plan={query.plan} wallet={query.wallet} demo={!!result.demo} select={update}/>}
    <div className="ops-grid-tools">
      {page === 'audit' ?
        <span className="ops-grid-note"><HugeiconsIcon icon={Clock01Icon} size={16} aria-hidden/>北京时间</span> :
        <div className="ops-grid-tabs">
          <GlassTabs options={statuses[page]} size="sm"
            aria-label="状态" value={query.status || 'all'} onValueChange={next=>update({status:next==='all'?'':next})}/>
        </div>}
      {filtered && <GlassButton size="sm" className="ops-grid-reset" onClick={clear}>重置</GlassButton>}
      <GridSearch page={page} search={search} setSearch={setSearch} />
      {users && <Filter label="角色" value={query.role} options={roles} select={role => update({role})} />}
      {users && !!result?.demo && <div className="ma-filters">
        <Filter label="会员" value={query.plan} options={plans} select={plan => update({plan})}/>
        <Filter label="收支" value={query.wallet} options={wallets} select={wallet => update({wallet})}/>
      </div>}
      {resources && <Filter label="来源" value={query.source} options={choices} select={source => update({source})} />}
      <GlassButton size="sm" className="ops-grid-density" data-swan-hint={densityLabel} aria-label={densityLabel}
        aria-pressed={compact} onClick={toggleDensity}>
        <HugeiconsIcon icon={compact? LayoutTable01Icon:ListViewIcon} size={17} aria-hidden/>
      </GlassButton>
    </div>
    {resources && canEdit && !!chosen.length && <div className="ops-grid-batch">
      <strong aria-live="polite">已选 {chosen.length} 项</strong>
      <GlassButtonGroup aria-label="批量操作" className="ops-toolbar" size="sm" tempo="quick">
        <GlassButtonGroupItem onClick={() => setSelected([])}>取消选择</GlassButtonGroupItem>
        <GlassButtonGroupSeparator/>
        <GlassButtonGroupItem disabled={!hidden.length} onClick={() => setChange(publication(hidden, true))}>上架{hidden.length ? ' ' + hidden.length : ''}</GlassButtonGroupItem>
        <GlassButtonGroupSeparator/>
        <GlassButtonGroupItem disabled={!visible.length} onClick={() => setChange(publication(visible, false))}>下架{visible.length ? ' ' + visible.length : ''}</GlassButtonGroupItem>
      </GlassButtonGroup>
    </div>}
    {error ? <div className="ops-grid-message" role="alert">
      <strong>{error}</strong>
      <GlassButton size="sm" onClick={() => setRetry(x => x + 1)}>重试</GlassButton>
    </div> : !rows.length ? <div className="ops-grid-message" role="status">
      <strong>{busy ? '正在读取…' : filtered ? '没有匹配的' + headers[page] : '暂无' + headers[page]}</strong>
      {!busy && filtered && <GlassButton size="sm" onClick={clear}>清空筛选</GlassButton>}
    </div> : <>
      <table aria-label={headers[page]} aria-busy={busy}>
        <thead><tr>
          {users ? <>
            {heading('name', '用户名')}<th>角色</th><th>状态</th>{heading('ends','会员到期')}{heading('balance','创作者余额')}{heading('created','注册时间')}{heading('lastLogin','上次登录')}
          </> : resources ? <>
            <th className="ops-grid-check">
              {canEdit&&<input type="checkbox" ref={selectAll} aria-label="选择本页全部资源" disabled={busy}
                checked={selected.length === rows.length} onChange={event => setSelected(event.target.checked ? rows.map(row => String(row.id)) : [])} />}
            </th>
            {heading('title','资源名称')}<th>分类</th><th>作者</th><th>状态</th>
          </> : <>
            <th>操作人</th><th>操作</th><th>对象</th><th>详情</th>{heading('time','时间')}
          </>}
          {page !== 'audit' && <th>操作</th>}
        </tr></thead>
        <tbody inert={busy}>
          {rows.map(item => 'role' in item ?
            <UserRow key={item.id} item={item} account={account} editable={canEdit && role === 'owner'} confirm={setChange} notify={notify} /> :
            'published' in item ? <ResourceRow key={item.id} item={item} editable={canEdit} confirm={setChange}
              selected={selectedIds.has(item.id)} toggle={toggle} /> :
              <AuditRow key={item.id} item={item} />)}
        </tbody>
      </table>
      {result && <Pagination result={result} update={update} />}
    </>}
    {change && canEdit && (resources || role === 'owner') &&
      <ConfirmChange change={change} cancel={() => setChange(null)} save={save} />}
  </section>
}

export default function Tables(props: Props) {
  return <Grid key={props.page} {...props} />
}
