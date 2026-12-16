// Swan UI · Independent interaction study. Reference — https://ui.shadcn.com/docs/components/radix/command
import {useId,useRef,useState} from 'react'

const actions:Record<string,string[]>={
  zh:['输入指令…','新建画板','添加标签','复制链接','导出图片','没有匹配的指令'],
  en:['Type a command…','New canvas','Add label','Copy link','Export image','No matches'],
  ja:['コマンドを入力…','アートボードを作成','タグを追加','リンクをコピー','画像を書き出す','結果なし'],
  ko:['명령 입력…','새 캔버스','태그 추가','링크 복사','이미지 내보내기','검색 결과 없음'],
  tr:['Komut gir…','Yeni pano','Etiket ekle','Bağlantıyı kopyala','Görseli dışa aktar','Sonuç yok'],
}
export default function QuickSwitch({locale='zh'}:{locale?:string}){
  const t=actions[locale]||actions.en
  const id=useId()
  const input=useRef<HTMLInputElement>(null)
  const [q,query]=useState('')
  const [open,show]=useState(true)
  const [active,highlight]=useState(0)
  const [chosen,pick]=useState(0)
  const visible=[1,2,3,4].filter(i=>t[i].toLowerCase().includes(q.trim().toLowerCase()))
  const expanded=open&&visible.length>0
  const current=expanded?Math.min(active,visible.length-1):-1
  function run(i:number){
    if(!i)return
    pick(i)
    query('')
    highlight(i-1)
    input.current?.focus()
  }
  return <>
    <style>{`
.qc-stage{background:radial-gradient(ellipse at top left,#ffe6cf,transparent 66%),repeating-linear-gradient(122deg,#fa977d 0 8%,#ffb798 10%,#f67b79 22%,#b42e56 32%,#ffb791 54%);min-height:460px;height:100%;display:grid;place-items:center;container-type:inline-size;font:500 18px system-ui;color:#201c25}
.qc-stage section{background:#fffdfaec;box-shadow:0 18px 65px #55233247,inset 0 0 0 1px #fffe;border-radius:24px;width:min(86cqw,535px);padding:10px;box-sizing:border-box;backdrop-filter:blur(26px)}
.qc-stage label,.qc-stage button{display:flex;gap:17px;align-items:center;font:inherit;padding:15px 19px}
.qc-stage input{border:0;background:transparent;font:inherit;outline:0;min-width:0;flex:1;color:inherit}
.qc-stage input::placeholder{color:#726c77}
.qc-stage label{border-bottom:1px solid #4034481c;margin:0 0 10px}
.qc-stage section:focus-within{outline:2px solid #fff8;outline-offset:4px}
.qc-stage button{width:100%;cursor:pointer;background:none;border-radius:13px;border:0;color:inherit}
.qc-stage button[aria-selected=true]{background:#2d2832;color:white}
.qc-stage kbd{font:500 13px system-ui;border:1px solid #9e929b80;padding:3px 7px;border-radius:6px;margin-left:auto}
.qc-stage section>small{display:block;font-size:14px;padding:10px 20px;color:#685b66}
@container(max-width:510px){.qc-stage section{font-size:15px;width:91cqw}.qc-stage button,.qc-stage label{gap:11px;padding:13px}}
`}</style>
    <div className="qc-stage"><section>
      <label><svg viewBox="0 0 22 22" width={22} stroke="currentColor" fill="none" strokeWidth={2} aria-hidden>
        <circle cx="9" cy="9" r="7"/><path d="m14 14 6 6"/>
      </svg><input ref={input} role="combobox" aria-expanded={expanded} aria-autocomplete="list" aria-controls={`${id}-results`} aria-label={t[0]}
        aria-activedescendant={current>=0?`${id}-command-${visible[current]}`:undefined}
        placeholder={t[0]} value={q} onFocus={()=>show(true)} onClick={()=>show(true)}
        onChange={e=>{query(e.target.value);show(true);highlight(0);pick(0)}}
        onKeyDown={e=>{
          if(e.nativeEvent.isComposing)return
          if(e.key==='Escape'){query('');show(false);highlight(0);pick(0);return}
          if(!visible.length)return
          if(e.key==='Enter'&&expanded){e.preventDefault();run(visible[current])}
          if(['ArrowUp','ArrowDown'].includes(e.key)){
            e.preventDefault()
            show(true)
            const down=e.key==='ArrowDown'
            if(!expanded)highlight(down?0:visible.length-1)
            else highlight((current+visible.length+(down?1:-1))%visible.length)
          }
        }}/><kbd>esc</kbd></label>
      <div role="listbox" id={`${id}-results`} aria-label={t[0]} hidden={!expanded}>{expanded&&visible.map((i,n)=>
        <button key={i} type="button" role="option" tabIndex={-1} id={`${id}-command-${i}`} onMouseEnter={()=>highlight(n)}
          onClick={()=>run(i)} aria-selected={n===current}>
          <span aria-hidden>{['','＋','◇','⧉','↗'][i]}</span>{t[i]}<kbd>{n===current?'↵':'⌘ '+['','N','T','K','E'][i]}</kbd>
        </button>)}</div>
      {(!visible.length||chosen>0)&&<small role="status">{chosen?'✓ '+t[chosen]:t[5]}</small>}
    </section></div>
  </>
}
