// Child components, input values and state for primitives with no bundled demo.
export function buttonA({ React, exports: x, Component: C, author, slug }) {
  const button = {background:'var(--primary)',color:'var(--primary-foreground)',padding:'11px 18px',borderRadius:12,fontWeight:550}
  const line = {display:'flex',alignItems:'center',justifyContent:'center',gap:10}
  const paths = [
    'M7 3h10v18l-5-4-5 4Z',
    'M12 4v12m-5-5 5 5 5-5M4 17v4h16v-4',
    'M14 4h6v6m0-6-9 9m-1-8H4v15h15v-6',
  ]
  const items = ['Save','Download','Share'].map((label,i)=>{
    const Icon = props => <svg width="16" height="16" aria-hidden="true" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d={paths[i]}/>
    </svg>
    return {id:label,label,icon:Icon}
  })
  const actions=items.map(({id,label,icon:Icon})=>({id,label,icon:<Icon/>}))
  if (author==='crafterui' && slug==='mercury-dial') return <div style={{paddingTop:68}}>
    <x.MercuryDial items={actions} defaultOpen />
  </div>
  if (author==='crysta1221' && slug==='attachment') return <C style={{...line,background:'var(--card)',padding:14,borderRadius:14}}>
    <x.AttachmentMedia style={{background:'var(--muted)'}}>PDF</x.AttachmentMedia>
    <x.AttachmentContent>
      <x.AttachmentTitle>Design brief.pdf</x.AttachmentTitle>
      <x.AttachmentDescription>1.2 MB</x.AttachmentDescription>
    </x.AttachmentContent>
    <x.AttachmentActions><x.AttachmentAction aria-label="Download">{actions[1].icon}</x.AttachmentAction></x.AttachmentActions>
  </C>
  if (author==='cult-ui' && slug==='vote-tally') {
    const votes={Bookmarks:24,Themes:18,Shortcuts:12}
    return <x.VoteTallyRoot defaultValue={votes} style={{background:'var(--card)',borderRadius:16,padding:14,width:244}}>
      <x.VoteTallyGroup>{Object.keys(votes).map(label=><x.VoteTallyItem key={label} value={label}
        style={{...line,justifyContent:'space-between',padding:6}}>
        <x.VoteTallyTitle>{label}</x.VoteTallyTitle>
        <x.VoteTallyTrigger style={{background:'var(--muted)',borderRadius:8,padding:'5px 12px'}}>
          ↑ <x.VoteTallyCount />
        </x.VoteTallyTrigger>
      </x.VoteTallyItem>)}</x.VoteTallyGroup>
    </x.VoteTallyRoot>
  }
  if (author==='f0rextasy' && slug==='score-keeper') {
    function Match(){
      const [teams,setTeams]=React.useState([{id:'home',name:'Home',score:12},{id:'away',name:'Away',score:9}])
      return <C teams={teams} onScoreChange={(id,delta)=>setTeams(all=>all.map(team=>team.id===id ?
        {...team,score:Math.max(0,team.score+delta)} : team))} />
    }
    return <Match />
  }
  if (author==='fusioneery' && slug==='gradient-button') return <C icon={actions[0].icon} bgColor="#805cff" textColor="#5638bc" label="Save" size="lg" />
  if (author==='ham7a311' && slug==='preset-keys') return <C defaultIndex={1} stations={[
    {short:'FM1',name:'Classical',mhz:89.5},{short:'FM2',name:'Late Night Jazz',mhz:93.6},
    {short:'FM3',name:'Studio Radio',mhz:98.2},{short:'FM4',name:'Soul',mhz:101.5},{short:'FM5',name:'Dance',mhz:105.1},
  ]}/>
  if (author==='jahed' && slug==='apple-tahoe-liquid-glass-button') return <x.LiquidGlassViewport
    style={{...line,height:'100dvh',background:'linear-gradient(125deg,#1d296d,#5e87e5 40%,#eba1df 52%,#793aa8)'}}>
    <x.LiquidGlassButton style={{padding:'14px 28px',fontWeight:600,color:'white'}}>Continue</x.LiquidGlassButton>
  </x.LiquidGlassViewport>
  if (author==='kevingirelli' && slug==='magnetic') return <C><button style={button}>Explore　↗</button></C>
  if (author==='kuratlielia') {
    if (slug==='button-group') return <C label="Document actions" items={actions} />
    if (slug==='expanding-button-group') return <C label="Quick actions" items={actions} />
    if (slug==='split-button') return <C label="Save" actions={actions.slice(1)} />
  }
  if (author==='larsen66' && slug==='border-beam-button') return <C style={{borderRadius:16}}>
    <button style={button}>Get started</button>
  </C>
  if (author==='larsen66' && slug==='reui-button-group') return <C style={{...line,gap:0}}>
    {actions.map(({label,icon})=><button key={label} style={{...line,background:'var(--card)',padding:'9px 12px',border:'1px solid var(--border)'}}>{icon}{label}</button>)}
  </C>
  if (author==='ln-dev7' && slug==='floating-button') return <C images={[1,5,11,32].map(i=>'https://i.pravatar.cc/92?img='+i)} />
  if (author==='lucasbassetti') {
    if (slug==='magic-button') return <C rainbow>Explore</C>
    if (slug==='mask-button') return <C>Discover</C>
    if (slug==='multi-button') return <C items={items} />
  }
  return null
}
