// Props for the original components whose registry entries omit usage examples.
// Local artwork keeps sample project and welcome thumbnails available offline.
function landscape(sky, sun, hill, shadow) {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450">' +
    '<rect width="800" height="450" fill="'+sky+'"/><circle cx="535" cy="160" r="88" fill="'+sun+'"/>' +
    '<path d="M0 230Q160 120 300 214T600 218T840 164V450H0Z" fill="'+hill+'"/>' +
    '<path d="M0 361Q140 304 310 342T604 300T820 268V450H0Z" fill="'+shadow+'"/></svg>')
}

export function buttonB({React, Component:C, exports:x, slug, author}) {
  const conversation = ['Any updates on our design?', 'I added two new buttons.', 'Can I preview the changes?', 'Yes, open the component library.', 'Thanks!']
  const message = (text,index) => <div key={text} style={{
    borderRadius:18, width:'fit-content', marginLeft:index%2?'0':'auto', padding:'9px 14px',
    fontSize:14, background:index%2?'#edeef2':'#2866e8',color:index%2?'#17181c':'white',
  }}>{text}</div>
  const frame = {width:'min(355px,90vw)',height:'min(222px,84vh)',background:'white',borderRadius:22,overflow:'hidden'}
  const icon = (path,size=18) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path}/></svg>
  const check = icon('M4 12l5 5L20 6')
  const add = icon('M12 5v14M5 12h14')
  if(author==='lucasbassetti' && slug==='progress-fold-button') {
    function Save(){
      const [loading,setLoading]=React.useState(false)
      React.useEffect(()=>{
        if (!loading) return
        const timer=setTimeout(()=>setLoading(false),1850)
        return ()=>clearTimeout(timer)
      },[loading])
      return <C status={loading?'loading':'idle'} onClick={()=>setLoading(true)}>Save changes</C>
    }
    return <Save/>
  }
  if(author==='nexus-ui' && slug==='thread') {
    return <div style={frame}><x.Thread initial="instant">
      <x.ThreadContent>{conversation.map(message)}</x.ThreadContent>
      <x.ThreadScrollToBottom/>
    </x.Thread></div>
  }
  if(author==='uiable' && slug==='message-scroller') {
    return <div style={frame}><x.MessageScrollerProvider><x.MessageScroller>
      <x.MessageScrollerViewport><x.MessageScrollerContent style={{padding:14,gap:12}}>
        {conversation.map((text,index)=><x.MessageScrollerItem key={text} messageId={String(index)}>{message(text,index)}</x.MessageScrollerItem>)}
      </x.MessageScrollerContent></x.MessageScrollerViewport>
      <x.MessageScrollerButton/>
    </x.MessageScroller></x.MessageScrollerProvider></div>
  }
  if(author==='odysseyui' && slug==='primitives-buttons-liquid') {
    return <div style={{'--liquid-button-color':'#4169dc','--liquid-button-background-color':'#15151b'}}>
      <style>{'.liquid-preview{padding:13px 25px;border-radius:25px;color:white;font-weight:600}'}</style>
      <C className="liquid-preview">Explore</C>
    </div>
  }
  if(author==='paceui' && slug==='text-fall-button') {
    return <C style={{position:'relative',background:'var(--primary)',color:'var(--primary-foreground)',borderRadius:24,padding:'12px 22px'}}>Get started</C>
  }
  if(author==='ravikatiyar162' && slug==='baggage-add-on'){
    return <C defaultValue="10" options={[5,10,20].map((weight,index)=>({
      id:String(weight),label:weight+' kg',price:weight*2,
      icon:icon('M4 6h16v14H4zM9 6V3h6v3M8 10v6m8-6v6M7 20v1m10-1v1',16+index*3),
    }))}/>
  }
  if(author==='ravikatiyar162' && slug==='welcome') {
    return <div style={{width:'min(480px,94vw)'}}><C userName="Alex"
      videoThumbnail={landscape('#499aaa','#fdf6dd','#195472','#133a45')}
      videoTitle="Explore your workspace" videoDescription="A quick tour of the library."
      actions={[{label:'New project',icon:add},{label:'Import',icon:icon('M12 3v13m-5-5 5 5 5-5M4 17v4h16v-4')}]}/>
    </div>
  }
  if(author==='ruixen.ui'){
    if(slug==='dynamic-status-button') return <C statuses={[
      {label:'Add to list',icon:add},{label:'Added',icon:check,color:'#14804b'},
    ]}/>
    if(slug==='multi-step-button') return <C steps={['Get started','Continue','Confirm','Completed']}/>
    if(slug==='segmented-button-group') return <C options={['Day','Week','Month']} selected="Week"/>
    if(slug==='split-action-button'){
      function Split(){
        const [label,setLabel]=React.useState('Save changes')
        return <C mainLabel={label} mainAction={()=>setLabel('Saved')} secondaryActions={[
          {label:'Save as draft',onClick:()=>setLabel('Draft saved')},
          {label:'Save a copy',onClick:()=>setLabel('Copy saved')},
        ]}/>
      }
      return <Split/>
    }
  }
  if(author==='serafimcloud' && slug==='floating-action-button') {
    return <div style={{paddingRight:56}}>
      <C icons={['M4 5h16v14H4zM4 5l8 7 8-7','M6 3h12v18l-6-4-6 4z','M12 20C-5 9 6 1 12 7c6-6 17 2 0 13z'].map(path=>({Icon:({size})=>icon(path,size)}))}/>
    </div>
  }
  if(author==='shadcn' && slug==='button-group'){
    function Period(){
      const [value,setValue]=React.useState('Week')
      return <x.ButtonGroup>{['Day','Week','Month'].map(option=>
        <button type="button" key={option} onClick={()=>setValue(option)} aria-pressed={value===option}
          style={{padding:'8px 16px',border:'1px solid var(--border)',borderRadius:9,
            background:value===option?'var(--primary)':'white',color:value===option?'white':'var(--foreground)'}}>{option}</button>)}
      </x.ButtonGroup>
    }
    return <Period/>
  }
  if(author==='wensity' && slug==='button-group') {
    return <div style={{'--primitive-radius-control':'12px','--border-strong':'#d8d8dd','--primitive-surface-overlay':'white','--primitive-surface-hover':'#eeeef1'}}>
      <x.ButtonGroup>{['Copy','Edit','Delete'].map((text,index)=><React.Fragment key={text}>
        {index>0 && <x.ButtonGroupSeparator/>}<x.ButtonGroupItem style={{padding:'8px 15px'}}>{text}</x.ButtonGroupItem>
      </React.Fragment>)}</x.ButtonGroup>
    </div>
  }
  if(author==='shailendrakumar19999' && slug==='button') return <x.LiveButton data={{text:'Now Live',pulseAnimation:true}}/>
  if(author==='sidiora-labs' && slug==='project-showcase') {
    return <div style={{width:'min(700px,98vw)'}}><C projects={[
      {id:'coast',title:'Pacific Coast',image:landscape('#78b9d2','#fdf5e8','#397a89','#173941'),tagline:'A coastal field guide'},
      {id:'dawn',title:'First Light',image:landscape('#f5c588','#fff5bd','#c46d50','#5c3644'),tagline:'Studies in sunlight'},
      {id:'alpine',title:'North Ridge',image:landscape('#c5c5e5','#f8eef3','#8e8cbe','#424878'),tagline:'Above the tree line'},
    ]}/></div>
  }
  if(author==='starc007' && slug==='action-swap-cascade') {
    return <C items={[{id:'add',label:'Subscribe',icon:add},{id:'done',label:'Subscribed',icon:check}]} cycle/>
  }
  return null
}
