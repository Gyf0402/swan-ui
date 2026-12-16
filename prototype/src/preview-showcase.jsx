// Compose the original registry components with sample props. These are never
// included in the source shown to users or saved back to the library.
export default function showcase({ React, x, C, slug, author, category, panel, row }) {
  const tile = document.documentElement.hasAttribute('data-tile')
  const button = {padding:'9px 16px',borderRadius:10,background:'var(--primary)',color:'var(--primary-foreground)',fontSize:14}
  const stage = {width:'100%',height:'100dvh',position:'relative'}
  const names = ['Overview', 'Projects', 'Settings']
  const photos = ['1470770841072-f978cf4d019e','1464822759023-fed622ff2c3b','1470252649378-9c29740c9fa8']
    .map(id => 'https://images.unsplash.com/photo-' + id + '?auto=format&fit=crop&w=820&q=80')
  if (author==='RayMethula') {
    const studios=['North Studio','Acorn','Mosaic','Timber','Flume','Acme']
    const wordmark=(name,i)=> 'data:image/svg+xml,'+encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 40"><text x="80" y="28" text-anchor="middle" fill="#151516" font-family="'+
      (i%2?'Georgia':'Arial')+'" font-weight="bold" font-size="22">'+name+'</text></svg>')
    if (x.BrandsGrid) return <x.BrandsGrid imageHeight={34} brands={studios.map((name,i)=>({name,logo:wordmark(name,i)}))} />
    if (x.TestimonialCarousel) return <x.TestimonialCarousel testimonials={['Alex','Marie','Ken'].map((name,i)=>({
      name,role:['Product designer','Engineer','Studio director'][i],avatar:'https://i.pravatar.cc/96?img='+(i+1),
      company:wordmark(studios[i],i)+'#',review:['I can try every interaction before I choose a component.',
        'We put together the prototype in a single afternoon.','The team finally has one place to collect design references.'][i],
    }))} />
  }
  if (x.StatusEdge && slug==='status-edge') return <svg viewBox="0 0 400 164" style={panel} fill="none">
    {[22,82,142].map((y,i)=><g key={y}>
      <x.StatusEdge sourceX={24} sourceY={82} targetX={376} targetY={y} sourcePosition="right" targetPosition="left"
        selected={i===1} data={{error:i===2}} />
      <circle fill={['#b1b1b7','#3b82f6','#ef4444'][i]} cx={376} cy={y} r={6} />
    </g>)}
    <circle cx={24} cy={82} r={7} fill="#3b82f6"/>
  </svg>
  if (x.EditableHandleDialog && slug==='editable-handle') {
    function Edit(){
      const [label,setLabel]=React.useState('Design review')
      return <x.EditableHandleDialog label={label} variant="edit" onSave={next=>{setLabel(next);return true}}>
        <button style={button}>{label}　✎</button>
      </x.EditableHandleDialog>
    }
    return <Edit />
  }
  if (slug==='audio-player' && x.AudioPlayerProvider && x.AudioPlayerButton && x.AudioPlayerProgress) {
    // A short self-contained chime lets the player work offline too.
    const samples=16000
    const bytes=new Uint8Array(44+samples)
    const wav=new DataView(bytes.buffer)
    for (const [offset,text] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']]) bytes.set(new TextEncoder().encode(text),offset)
    for(const [offset,value] of [[4,samples+36],[16,16],[24,8000],[28,8000],[40,samples]]) wav.setUint32(offset,value,true)
    for(const [offset,value] of [[20,1],[22,1],[32,1],[34,8]]) wav.setUint16(offset,value,true)
    for(let i=0;i<samples;i++){
      const t=(i%4000)/8000
      bytes[44+i]=128+Math.round(22*Math.sin(2*Math.PI*[330,392,494,660][Math.floor(i/4000)]*t)*Math.exp(-6*t))
    }
    const src='data:audio/wav;base64,'+btoa(String.fromCharCode(...bytes))
    return <x.AudioPlayerProvider><div style={{...row,...panel,padding:18,background:'var(--card)',borderRadius:20}}>
      <x.AudioPlayerButton item={{id:'chime',src}} /><span>Morning chime</span><x.AudioPlayerTime />
      <x.AudioPlayerProgress />
    </div></x.AudioPlayerProvider>
  }
  if (slug==='kanban' && x.KanbanBoard && x.KanbanColumn && x.KanbanColumnContent && x.KanbanItem){
    function Board(){
      const [columns,change]=React.useState({Backlog:['Mood board','Landing page'],Active:['Review copy'],Done:['Brand kit']})
      return <C value={columns} onValueChange={change} getItemValue={item=>item}>
        <x.KanbanBoard style={{display:'flex',gap:12,width:'min(94vw,666px)'}}>
          {Object.entries(columns).map(([column,items])=><x.KanbanColumn key={column} value={column}
            style={{flex:1,padding:14,borderRadius:14,background:'var(--muted)',border:'1px solid var(--border)'}}>
            <strong>{column}</strong><x.KanbanColumnContent value={column}>
              {items.map(item=><x.KanbanItem key={item} value={item}
                style={{padding:12,borderRadius:10,background:'var(--card)',marginTop:10}}>{item}</x.KanbanItem>)}
            </x.KanbanColumnContent>
          </x.KanbanColumn>)}
        </x.KanbanBoard>
      </C>
    }
    return <Board />
  }
  if (slug==='timeline' && x.TimelineProvider && x.TimelineRow && x.TimelineSlot) {
    const rows=['Design','Review'].map(label=>({id:label,label}))
    const slots=rows.map(({id},i)=>({id:'slot'+i,rowId:id,startTime:i?'11:00':'09:30',duration:80}))
    return <div style={{width:'min(94vw,710px)'}}><x.TimelineProvider config={{startHour:9,endHour:13,columnWidth:112}}>
      <x.Timeline rows={rows} slots={slots}>
        <x.TimelineHeader columnLabel="Team"/>
        {rows.map(row=><x.TimelineRow key={row.id} row={row} slots={slots.filter(item=>item.rowId===row.id)}>
          {slot=><x.TimelineSlot key={slot.id} slot={slot}><div style={button}>{slot.startTime}</div></x.TimelineSlot>}
        </x.TimelineRow>)}
      </x.Timeline>
    </x.TimelineProvider></div>
  }
  if (slug==='use-expandable' && x.useExpandable) {
    function Expand(){
      const {isExpanded,toggleExpand}=x.useExpandable(true)
      return <div style={{...panel,textAlign:'center'}}><button onClick={toggleExpand} style={button}>{isExpanded?'Hide details':'Show details'}</button>
        {isExpanded&&<p style={{marginTop:14}}>Click the button to collapse this section.</p>}</div>
    }
    return <Expand />
  }
  if (author==='danielpetho' && category==='code'){
    if(x.useElasticLineEvents) {
      function Elastic(){
        const ref=React.useRef(null)
        const {controlPoint:p}=x.useElasticLineEvents(ref,false,28,84)
        return <svg ref={ref} width="320" height="164"><path d={'M0 82 Q'+p.x+' '+p.y+' 320 82'} fill="none" stroke="var(--foreground)" strokeWidth="3"/></svg>
      }
      return <Elastic />
    }
    const useMeasure = x.useDimensions || x.useMousePosition || x.useMousePositionRef || x.useMouseVector || x.useScreenSize
    if(useMeasure){
      function Measure(){
        const ref=React.useRef(null)
        const val=useMeasure(ref)
        const [,refresh]=React.useState(0)
        const data=val.position||val.current||val
        const width=x.useDimensions || x.useScreenSize
        const label=x.useScreenSize? 'Viewport  ·  '+String(val)
          : width ? Math.round(data.width)+' × '+Math.round(data.height)+' px'
          : 'X  '+Math.round(data.x)+'　 Y  '+Math.round(data.y)
        return <div ref={ref} style={{...row,...panel,background:'var(--card)',padding:24,height:160,borderRadius:16,fontFamily:'monospace'}}
          onPointerMove={x.useMousePositionRef?()=>refresh(n=>n+1):undefined}>
          <span>{label}</span>{val.vector&&<span>{Math.round(val.vector.dx)} / {Math.round(val.vector.dy)}</span>}
        </div>
      }
      return <Measure />
    }
  }
  if (category==='backgrounds') {
    if (x.ChartBackground) return <svg viewBox="0 0 640 400" style={stage}><C variant="grid" /></svg>
    if (x.GradientBackground || x.MeshGradient) return <div style={stage}><C style={stage} /></div>
  }
  if (x.MobileNav && author==='AliFarooqDev') {
    return <x.MobileNav nav={[{name:'Workspace',items:names.map(label=>({label,href:'#'}))}]} />
  }
  if (x.ModelPicker && x.defaultModelProviders) return <x.ModelPicker providers={x.defaultModelProviders}
    defaultValue={x.defaultModelProviders[0]?.models[0]?.id} />
  if (x.MultiSelectCombobox && slug==='multi-select-combobox') {
    function Selection(){
      const [values,change] = React.useState(['React','Vue'])
      return <div style={panel}><C value={values} onChange={change} label="Frameworks"
        options={['React','Vue','Svelte','Angular'].map(label=>({label,value:label}))}
        renderItem={option=>option.label} renderSelectedItem={items=>items.join(', ')} /></div>
    }
    return <Selection />
  }
  if (x.FullScreenCalendar && slug==='fullscreen-calendar') {
    const day = new Date()
    return <div style={{width:'96%'}}><C data={[{day,events:[{id:1,name:'Design review',time:'10:00',datetime:day.toISOString()}]}]} /></div>
  }
  if (author==='adobe') {
    if (x.TagGroup && x.Tag) return <x.TagGroup label="Skills" selectionMode="multiple" defaultSelectedKeys={['Design']}>
      {['Design','Research','Engineering'].map(label=><x.Tag id={label} key={label}>{label}</x.Tag>)}
    </x.TagGroup>
    if (slug==='tailwind-alertdialog') return <div style={{...panel,background:'var(--card)',borderRadius:16}}>
      <C title="Continue editing?" actionLabel="Continue">You have unsaved changes.</C>
    </div>
    if (slug==='aria-css-colorarea') return <C aria-label="Color" colorSpace="hsb" xChannel="saturation" yChannel="brightness" defaultValue="#246BFE" />
    if (slug==='aria-css-datepicker') return <C label="Delivery date" />
    if (slug==='css-progressbar') return <div style={panel}><C label="Uploading" value={68} /></div>
  }
  if (slug==='a11y-tooltip') return <C open={tile || undefined} placement="top" content="Save to your collection">
    <button style={button}>Bookmark</button></C>
  if (slug==='a11y-accordion' && x.AccordionItem) return <div style={panel}><C>
    <x.AccordionItem id="projects" title="Projects" defaultOpen>Organize and edit your saved projects.</x.AccordionItem>
    <x.AccordionItem id="team" title="Team">Manage collaborators and invitations.</x.AccordionItem>
  </C></div>
  if (slug==='drawer' && x.Drawer && x.DrawerContent && x.DrawerTrigger && x.DrawerClose) {
    return <x.Drawer defaultOpen={tile}>
      <x.DrawerTrigger style={button}>Open drawer</x.DrawerTrigger>
      <x.DrawerContent aria-label="Workspace" side="right" style={{padding:24}}>
        <strong>Workspace</strong>
        {names.map(label=><p key={label} style={{marginBlock:16}}>{label}</p>)}
        <x.DrawerClose style={button}>Close</x.DrawerClose>
      </x.DrawerContent>
    </x.Drawer>
  }
  if (slug==='specials-magnetic-drawer') {
    function Drawer(){
      const [open,change] = React.useState(true)
      return <div style={{...stage,...row}}>
        <button style={button} onClick={()=>change(true)}>Open drawer</button>
        <C open={open} onOpenChange={change}>
          <h3 style={{fontSize:22,fontWeight:600}}>Workspace</h3>
          {names.map(label=><p key={label} style={{marginBlock:16}}>{label}</p>)}
        </C></div>
    }
    return <Drawer />
  }
  if (slug==='mcp-elicitation') return <C server="Design studio" message="Create a project"
    schema={{type:'object',properties:{name:{type:'string',title:'Project name'}},required:['name']}} />
  if (slug==='notification' && x.NotificationProvider && x.useNotifications) {
    function Notify(){
      const { notify }=x.useNotifications()
      const show=()=>notify('Saved','Your changes have been saved.')
      React.useEffect(()=>{ if(tile) show() },[])
      return <button style={button} onClick={show}>Show notification</button>
    }
    return <C duration={tile?60000:3500}><Notify /></C>
  }
  if (slug==='chip' && x.Chip) return <div style={row}>{names.map(label=><C key={label}>{label}</C>)}</div>
  if (slug==='user-presence-avatar') return <C users={['Nathan','Marie','Ken','Alice','Elena'].map((name,i)=>({
    id:i,name,src:'https://i.pravatar.cc/96?img='+(i+1),fallback:name[0],online:i<3,
  }))} />
  if (x.SettingsPanel && x.SettingsRow && x.SettingsSwitch && x.SettingsGroup && x.SettingsPane) {
    return <div style={{width:'min(92vw, 640px)'}}><x.SettingsPanel defaultValue="prefs">
      <x.SettingsPane value="prefs" title="Preferences">
        <x.SettingsGroup title="Notifications">
          <x.SettingsRow label="Weekly recap"><x.SettingsSwitch defaultChecked /></x.SettingsRow>
          <x.SettingsRow label="New comments"><x.SettingsSwitch /></x.SettingsRow>
        </x.SettingsGroup>
      </x.SettingsPane>
    </x.SettingsPanel></div>
  }
  if (slug==='show-more' && author==='agusmayol') return <div style={{...panel,background:'var(--card)',padding:20,borderRadius:16}}>
    <C maskColor="var(--card)" moreContent={<p>Open a card to try it out and explore the original code.</p>}>
      <p>Explore components, interactions and design patterns in your library.</p>
    </C></div>
  if (category==='typography' && ['reveal-text','text-animation','fancy-text-hover','typing-effect','cascade-text','text-blur-in'].includes(slug)) {
    return <div style={{fontSize:38,fontWeight:600}}><C text="Swan UI" size="42px">Swan UI</C></div>
  }
  if (slug==='image-compare' && author==='0xuser64bit') {
    function Compare(){
      const [value,change] = React.useState(50)
      return <div style={{width:'min(92vw,640px)'}}><C before={{src:photos[0],alt:'Morning'}} after={{src:photos[1],alt:'Evening'}}
        value={value} onValueChange={change} /></div>
    }
    return <Compare />
  }
  if (slug==='horizontal-scroll-carousel' && author==='Edil-ozi') return <div style={{width:'100%'}}><C images={photos} /></div>
  if (slug==='disc-reveal-list') return <div style={{width:'88vw'}}><C items={['First light','Altitude','Afterglow'].map((title,i)=>({
    title,subtitle:['Folk','Acoustic','Soul'][i],media:{kind:'disc',images:[photos[i]]},
  }))} /></div>
  if (slug==='generation-settings' && x.GenerationSettings) return <div style={panel}><C models={[
    {id:'studio',label:'Studio',description:'Detailed illustrations'},{id:'draft',label:'Draft',description:'Quick sketches'},
  ]} /></div>
  if (slug==='conversation' && x.ConversationContent) return <C style={{...panel,height:165}}>
    <x.ConversationContent>
      <p style={{alignSelf:'flex-end',...button}}>When is the review?</p>
      <p style={{...button,background:'var(--card)',color:'var(--foreground)'}}>Wednesday at 10 am.</p>
    </x.ConversationContent>
  </C>
  if (slug==='tool' && x.ToolHeader && x.ToolContent && x.ToolInput) return <div style={panel}><C defaultOpen>
    <x.ToolHeader type="tool-search" state="output-available" title="Search" />
    <x.ToolContent><x.ToolInput input={{query:'Glass buttons'}} /></x.ToolContent>
  </C></div>
  if (slug==='tool-invocation' && x.ToolInvocationHeader && x.ToolInvocationName) return <div style={panel}><C>
    <x.ToolInvocationHeader><x.ToolInvocationName name="search_library" type="output-available" /></x.ToolInvocationHeader>
    <div style={{padding:16}}>12 results for “Buttons”</div>
  </C></div>
  if (slug==='echarts-sankey-chart' && C?.Node && C?.Link) {
    const nodes = ['Direct','Search','Home','Products','Checkout'].map(name=>({name}))
    const links = [[0,2,12],[1,2,10],[0,3,5],[1,3,12],[2,4,22],[3,4,17]].map(([source,target,value])=>({source,target,value}))
    const config = Object.fromEntries(nodes.map(({name},i)=>[name,{label:name,color:['#7c3aed','#2563eb','#06b6d4','#16a34a','#c026d3'][i]}]))
    return <div style={{width:'88vw',maxWidth:760,height:'72dvh'}}><C data={{nodes,links}} config={config}>
      <C.Node><C.NodeLabel /></C.Node><C.Link variant="gradient" /><C.Tooltip /></C></div>
  }
  if (slug==='pricing-card' && author==='Edil-ozi') return <C heading="Studio" description="For independent creators"
    price={12} buttonText="Choose Studio" list={['Unlimited projects','Version history','Priority support']} />
  if (slug==='doodle-callout') return <C label="Save 20%" />
  if (author==='arihantcodes_1f7b8c4d' && ['banner-tiers','blueprint-tiers','dark-matrix','receipt-tiers'].includes(slug)) {
    const plans=['Basic','Studio','Team'].map((name,i)=>({
      id:name,name,tagline:['For individuals','For creators','For teams'][i],
      price:{monthly:[0,15,30][i],annual:[0,12,24][i]},cta:'Choose '+name,featured:i===1,
      features:['Unlimited views',['1 project','12 projects','Unlimited projects'][i],['1 seat','3 seats','12 seats'][i]],
    }))
    const groups=[{label:'Workspace',rows:[{label:'Projects',values:['1','12','Unlimited']},
      {label:'Version history',values:[false,true,true]},{label:'Team roles',values:[false,false,true]}]}]
    return <div style={{width:'100%'}}><C plans={plans} heading="Choose your plan" groups={groups} /></div>
  }
  return null
}
