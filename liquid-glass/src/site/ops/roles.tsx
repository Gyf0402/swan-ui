import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { GlassButton, GlassTabs } from '@/components/liquid-glass'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { Icon } from '../space/controls'
import { ApiIssue, api, useData } from '../space/model'
import { State } from '../space/portal'
import { dateTime, type Management } from './management'
import { Identity } from './tables'
import { PageTurn } from './page-turn'
import './roles.css'

type RoleItem = {id:string;label:string;summary:string;permissions:string[]}
type PermissionItem = {id:string;label:string}
type Member = {
  id:string; name:string; login?:string; base:'owner'|'editor'|'user'; disabled:boolean
  owner:boolean; legacyEditor:boolean; explicit:boolean; staff:boolean
  roles:string[]; roleLabels:string[]; permissions:string[]; permissionLabels:string[]
  revision:number; assignedAt:number|null; assignedBy:string|null; assignedByName?:string|null
  editable:boolean
}
type RolesData = {
  self:Member; catalog:RoleItem[]; permissions:PermissionItem[]
  canManage:boolean; canReadDirectory:boolean
  items?:Member[]; total?:number; page?:number; pages?:number; size?:number
  counts?:{owners:number;staff:number;granular:number;legacyEditors:number;users:number}
}

const roleIcons:Record<string, 'edit'|'security'|'wallet'|'feedback'|'lock'> = {
  owner:'security', editor:'edit', reviewer:'security', finance:'wallet', support:'feedback', auditor:'lock',
}
const sameRoles = (a:string[], b:string[]) => a.length === b.length && a.every((value, index) => value === b[index])
const views = [{value:'permission',label:'按权限'},{value:'role',label:'按角色'}]
const searchOptics = {shadow:.5,shadowOffset:.68,shadowSoftness:2.5}

function RoleSheet({member,catalog,account,trigger,onClose,onSaved,notify}:{
  member:Member; catalog:RoleItem[]; account:string; trigger?:HTMLElement|null
  onClose:()=>void; onSaved:()=>void; notify:(message:string)=>void
}){
  const [selected,setSelected] = useState<string[]>(member.roles)
  const [busy,setBusy] = useState(false)
  const [error,showError] = useState('')
  const sheet = useRef<HTMLDivElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  // The row button that opened this sheet: Esc, 取消 and a backdrop click all put focus back on it.
  const opener = useRef<HTMLElement|null>(null)
  useEffect(()=>{
    opener.current = trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null)
    const prior = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    close.current?.focus()
    return ()=>{
      document.body.style.overflow = prior
      if(opener.current?.isConnected) opener.current.focus()
    }
  },[])
  const dismiss = () => { if(!busy) onClose() }
  const keyDown = (event:React.KeyboardEvent) => {
    if(event.key === 'Escape'){ event.preventDefault(); dismiss(); return }
    if(event.key !== 'Tab' || !sheet.current) return
    const nodes = [...sheet.current.querySelectorAll<HTMLElement>(
      'button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href],[tabindex]:not([tabindex="-1"])')]
      .filter(node => !node.hidden && node.getAttribute('aria-hidden') !== 'true')
    if(!nodes.length) return
    const first = nodes[0], last = nodes.at(-1)!
    if(event.shiftKey && document.activeElement === first){ event.preventDefault(); last.focus() }
    else if(!event.shiftKey && document.activeElement === last){ event.preventDefault(); first.focus() }
  }
  const toggle = (id:string, checked:boolean) => {
    showError('')
    setSelected(current => checked
      ? catalog.filter(role => current.includes(role.id) || role.id === id).map(role => role.id)
      : catalog.filter(role => current.includes(role.id) && role.id !== id).map(role => role.id))
  }
  const dirty = member.legacyEditor || !sameRoles(selected, member.roles)
  const save = async () => {
    if(busy || !dirty) return
    setBusy(true); showError('')
    try{
      await api('/api/admin/roles', {id:member.id, roles:selected, previous:member.revision}, account)
      notify(`已更新 ${member.name} 的团队权限，原登录已失效`)
      onSaved()
    }catch(reason){
      showError(reason instanceof ApiIssue
        ? reason.status === 409 ? '该成员权限已被更新，请关闭后刷新名册。' : reason.message
        : '权限更新未完成，请稍后重试。')
    }finally{ setBusy(false) }
  }
  return createPortal(
    <div className="ops-page or-layer" onMouseDown={event=>{
      if(event.target!==event.currentTarget) return
      // Keep the browser's default mousedown focus from undoing the return to the row.
      event.preventDefault()
      dismiss()
    }}>
      <div ref={sheet} className="or-sheet" role="dialog" aria-modal="true" aria-labelledby="or-sheet-title" aria-describedby="or-sheet-hint" onKeyDown={keyDown}>
        <header className="or-sheet-head">
          <h2 id="or-sheet-title">编辑 {member.name} 的团队权限</h2>
          <GlassButton ref={close} size="sm" className="or-icon-btn" onClick={dismiss} aria-label="关闭权限编辑" disabled={busy}>
            <Icon name="close" size={19}/>
          </GlassButton>
        </header>
        <div className="or-sheet-body">
          <div className="or-self-summary">
            <Identity name={member.name}/>
            <div><strong>{member.name}</strong><small>{member.login ? '@'+member.login : member.id}</small></div>
            <span>{member.legacyEditor?'旧版运营身份':member.roleLabels.join('、')||'未分配'}</span>
          </div>
          {member.legacyEditor&&<div className="or-callout">
            <Icon name="security" size={17}/>
            <p>保存后，所选职责将替代旧版运营身份。</p>
          </div>}
          <fieldset className="or-role-set">
            <legend>选择职责 <small>已选 {selected.length} 项</small></legend>
            {catalog.map(role=><label key={role.id} className="or-role-option" data-checked={selected.includes(role.id)}>
              <input type="checkbox" checked={selected.includes(role.id)} onChange={event=>toggle(role.id,event.target.checked)}
                disabled={busy} aria-label={role.label}/>
              <span className="or-check"><Icon name="check" size={13}/></span>
              <span className="or-role-copy">
                <strong>{role.label}</strong><span className="or-role-count">{role.permissions.length} 项权限</span>
                <small>{role.summary}</small>
              </span>
            </label>)}
          </fieldset>
          {!selected.length&&<div className="or-callout" data-tone="danger">
            <Icon name="lock" size={17}/>
            <p>不选择职责，保存后该成员将无法访问运营后台。</p>
          </div>}
        </div>
        <footer className="or-sheet-foot">
          {error&&<p className="or-error" role="alert">{error}</p>}
          <p id="or-sheet-hint">保存后权限立即生效，原有登录将失效。此次变更会写入审计记录。</p>
          <div className="sn-actions">
            <GlassButton size="sm" className="or-text-btn" onClick={dismiss} disabled={busy}>取消</GlassButton>
            <GlassButton size="sm" material="tinted" className="or-primary" disabled={!dirty||busy} onClick={()=>void save()}>
              {busy ? '正在保存…' : '保存权限并撤销登录'}
            </GlassButton>
          </div>
        </footer>
      </div>
    </div>, document.body)
}

const PermissionMatrix = memo(function PermissionMatrix({roles,permissions}:{roles:RoleItem[];permissions:PermissionItem[]}){
  const [byRole,setByRole] = useState(false)
  const columns = [
    {id:'owner',label:'站长',summary:'拥有全部权限，不能在此指派或降级。',permissions:permissions.map(item=>item.id)},
    ...roles,
  ]
  return <section className="sn-panel or-card or-matrix-card" data-by-role={byRole}>
    <div className="or-card-head">
      <div>
        <h2>权限矩阵</h2>
        <p>可组合 {roles.length} 种职责。只有站长能调整其他成员的权限。</p>
      </div>
      <GlassTabs className="or-matrix-view" aria-label="权限矩阵视图" size="sm" options={views}
        value={byRole?'role':'permission'} onValueChange={value=>setByRole(value==='role')}/>
    </div>
    <div className="or-matrix" role="table" aria-label="角色权限矩阵">
      <div className="or-matrix-row or-matrix-head" role="row">
        <span role="columnheader">操作</span>
        {columns.map(role=><span role="columnheader" key={role.id} className="or-matrix-role">{role.label}</span>)}
      </div>
      {permissions.map(permission=><div className="or-matrix-row" role="row" key={permission.id}>
        <span role="rowheader"><strong>{permission.label}</strong><small>{permission.id}</small></span>
        {columns.map(role=>{
          const ok = role.permissions.includes(permission.id)
          return <span role="cell" key={role.id} className="or-matrix-cell" data-ok={ok}>
            {ok?<Icon name="check" size={16}/>:<span aria-hidden>—</span>}
            <span className="or-sr">{ok?'允许':'不允许'}</span>
          </span>
        })}
      </div>)}
    </div>
    <div className="or-mobile-roles or-role-grid" aria-label="角色目录">
      {columns.map(role=>
        <details key={role.id} className="or-mobile-role or-role-card" open={role.id==='editor'}>
          <summary>
            <Icon name={roleIcons[role.id]||'works'} size={16}/>
            <strong>{role.label}</strong>
            <small>{role.permissions.length} 项权限</small><Icon name="down" size={16}/>
          </summary>
          <p>{role.summary}</p>
          <ul className="or-mobile-perms">{permissions.filter(item=>role.permissions.includes(item.id)).map(item=>
            <li key={item.id}><Icon name="check" size={14}/>{item.label}</li>
          )}</ul>
        </details>
      )}
    </div>
  </section>
})

const MemberRow = memo(function MemberRow({member,self,canManage,edit}:{
  member:Member;self:Member;canManage:boolean;edit:(member:Member, trigger:HTMLElement)=>void
}){
  const current = member.id===self.id
  const status = member.disabled?'账号已停用':member.legacyEditor?'旧版运营':member.owner?'最高权限':member.staff?'已分配':'无后台职责'
  return <tr className="or-member" data-current={current}>
    <th scope="row">
      <div className="or-member-main">
        <Identity name={member.name}/>
        <div className="or-member-title">
          <strong>{member.name}</strong>
          {current&&<span>本人</span>}
          {member.login&&<small>@{member.login}</small>}
        </div>
      </div>
    </th>
    <td className="or-member-roles">
      {member.roleLabels.map((label,index)=><span key={label}>
        <Icon name={roleIcons[member.owner?'owner':member.roles[index]]||'works'} size={15}/>{label}
      </span>)}
      {!member.roleLabels.length&&<span className="or-no-role">未分配</span>}
    </td>
    <td className="or-member-status" data-warning={member.disabled||member.legacyEditor}>{status}</td>
    <td className="or-member-meta">
      {member.explicit?<>
        <span>{member.assignedAt?dateTime(member.assignedAt):'时间未记录'}</span>
        <small>{member.assignedByName||'管理员'} · 版本 {member.revision}</small>
      </>:<span className="or-unset">—</span>}
    </td>
    <td className="or-member-action">
      {member.editable?<GlassButton size="sm" material="tinted" pull={false} className="or-member-trigger"
        aria-haspopup="dialog" onClick={event=>edit(member,event.currentTarget)}>
        {member.roles.length?'调整权限':'分配职责'}
      </GlassButton>:member.owner?<span className="or-readonly"><Icon name="lock" size={14}/>受保护</span>:
        current?<span className="or-readonly">本人不可改</span>:
        !canManage?<span className="or-readonly">只读</span>:null}
    </td>
  </tr>
})

export function Roles(props:Management){
  const [search,writeSearch] = useState('')
  const [query,setQuery] = useState('')
  const [page,setPage] = useState(1)
  const [editing,setEditing] = useState<Member|null>(null)
  const opener = useRef<HTMLElement|null>(null)
  const startEditing = useCallback((member:Member,trigger:HTMLElement)=>{
    opener.current = trigger
    setEditing(member)
  },[])
  const selfQuery = useData<RolesData>('/api/admin/roles?view=self', props.refresh)
  const canRead = !!selfQuery.data?.canReadDirectory
  const dirParams = new URLSearchParams({view:'staff',page:String(page),size:'20',...(query&&{q:query})})
  const directory = useData<RolesData>(canRead?'/api/admin/roles?'+dirParams.toString():'', props.refresh)
  useEffect(()=>{
    const text=search.trim()
    if(text===query)return
    const timer = window.setTimeout(()=>{ setQuery(text); setPage(1) }, text?180:0)
    return ()=>window.clearTimeout(timer)
  },[search,query])
  const data = directory.data ?? selfQuery.data
  if(!data){
    if(selfQuery.failed) return <State locale="zh" failed retry={selfQuery.retry}/>
    return <div className="or-loading"><span role="status">正在读取团队与权限…</span></div>
  }
  const {catalog:roles,permissions,self} = selfQuery.data??data
  const counts = data.counts
  const members = data.items
  const total = data.total ?? 0
  const pages = data.pages ?? 1
  const refresh = () => { directory.retry(); selfQuery.retry(); props.changed() }
  return <div className="or-panel">
    <details className="or-self-card">
      <summary className="or-self-row">
        <Icon name="security" size={17}/>
        <strong>我的权限</strong>
        <span>{self.name} · {self.roleLabels.join('、')||'暂无运营职责'}</span>
        <small>{self.owner?'全部权限':self.permissionLabels.length+' 项权限'}</small>
        <Icon name="down" size={16}/>
      </summary>
      <ul className="or-mobile-perms">
        {(self.owner?permissions.map(item=>item.label):self.permissionLabels).map(label=>
          <li key={label}><Icon name="check" size={14}/>{label}</li>
        )}
      </ul>
    </details>

    {canRead?<section className="sn-panel or-card or-team">
      <div className="or-card-head or-team-head">
        <div>
          <h2>{data.canManage?'团队成员':'团队权限只读名册'}{members&&<small>{total}</small>}</h2>
          {counts&&<p className="or-metrics">
            <span>站长 {counts.owners}</span>
            <span>已配置职责 {counts.granular}</span>
            <span>旧版运营 {counts.legacyEditors}</span>
          </p>}
        </div>
        <div className="or-team-tools">
          <GlassInput value={search} size="sm" onValueChange={writeSearch} start={<Icon name="search" size={16}/>}
            placeholder="搜索姓名或账号" aria-label="搜索团队成员" aria-keyshortcuts="/" clearLabel="清空" maxLength={64}
            className="w-full" optics={searchOptics}
            onKeyDown={event=>{ if(event.key==='Escape'&&!event.nativeEvent.isComposing) writeSearch('') }}/>
          <GlassButton size="sm" className="or-icon-btn" onClick={directory.retry} aria-label="刷新团队成员" data-swan-hint="刷新团队成员">
            <Icon name="recent" size={17}/>
          </GlassButton>
        </div>
      </div>
      {directory.failed&&!directory.data?<div className="or-inline-error" role="alert">团队成员读取失败。
        <GlassButton size="sm" onClick={directory.retry}>重试</GlassButton>
      </div>:!members?<div className="or-loading" role="status">正在读取成员…</div>:
        !members.length?<div className="or-empty" role="status">
          <Icon name="search" size={22}/><strong>没有匹配的成员</strong>
          {query&&<GlassButton size="sm" onClick={()=>writeSearch('')}>清空搜索</GlassButton>}
        </div>:
        <table className="or-members" aria-label="团队成员">
          <thead><tr><th scope="col">成员</th><th scope="col">职责</th><th scope="col">状态</th><th scope="col">最近更新</th><th scope="col">操作</th></tr></thead>
          <tbody>
            {members.map(member=><MemberRow key={member.id} member={member} self={self}
              canManage={data.canManage} edit={startEditing}/>)}
          </tbody>
        </table>}
      {pages>1&&<div className="or-pagination">
        <PageTurn label="团队成员分页" jump={false} page={data.page??page} pages={pages} change={setPage}/>
      </div>}
    </section>:<div className="or-private-note">
      <Icon name="lock" size={16}/>
      <p>全员名册仅对站长和只读审计开放。需要调整职责时，请联系站长。</p>
    </div>}

    <PermissionMatrix roles={roles} permissions={permissions}/>
    {editing&&<RoleSheet key={editing.id+'-'+editing.revision} member={editing} catalog={roles} account={props.account}
      trigger={opener.current} onClose={()=>setEditing(null)} onSaved={()=>{ setEditing(null); refresh() }} notify={props.notify}/>}
  </div>
}
