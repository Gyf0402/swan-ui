// The default export in a few source packages is a layout wrapper. Resolve
// each part from the same entry, including static compound exports, and only
// render an example for the specific library contract it was written for.
export function familyUi({React, exports:x, author, slug, tile, has, withWidth, actions, tabNames, button, options, detail, heading}) {
  const row={display:'flex',alignItems:'center',justifyContent:'center',gap:12,flexWrap:'wrap'}
  const names=['Design','Components','Templates']
  const title='Component library'
  const projects=['Orbit','Palette','Studio']
  const series=[8,14,11,17,15,9,18,22,14,24,22,31,26,34]
  const phrases=['Saved to library','Project updated','Ready to review']
  const fieldStyle={width:'100%',padding:'9px 12px',fontSize:14,borderRadius:10}
  const label='Workspace name'
  const input=<input style={fieldStyle} className="border" aria-label={label} placeholder="Design Studio"/>
  const lines=items=>items.map(text=><div key={text} style={{padding:'10px 14px'}}>{text}</div>)
  const iconPaths=[
    'M3 10 12 3l9 7v10H3V10ZM9 20v-7h6v7',
    'M5 3h14v18l-7-5-7 5V3Z',
    'M12 3v18M3 12h18',
  ]
  const glyph=i=>function Glyph({size=20,...props}){
    return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" aria-hidden {...props}><path d={iconPaths[i]}/></svg>
  }
  const icons=['Home','Saved','Add'].map((value,i)=>({value,Icon:glyph(i)}))

  // Some snapshots export the original base wrapper as default and the
  // styled component by name. Use the styled named export where available.
  if(author==='theorcdev' && slug==='8bit-menubar' && has('Menubar','MenubarMenu','MenubarTrigger','MenubarContent','MenubarItem')) {
    return <x.Menubar>{['File','Edit','View'].map(v=><x.MenubarMenu key={v}>
      <x.MenubarTrigger>{v}</x.MenubarTrigger>
      <x.MenubarContent>{actions.map(action=><x.MenubarItem key={action}>{action}</x.MenubarItem>)}</x.MenubarContent>
    </x.MenubarMenu>)}</x.Menubar>
  }
  if(author==='retroui') {
    if(slug==='table' && x.Table?.Head && x.Table?.Cell && x.Table?.Row && x.Table?.Body && x.Table?.Header) {
      const T=x.Table
      return withWidth(<T><T.Header><T.Row><T.Head>Name</T.Head><T.Head>Views</T.Head></T.Row></T.Header>
        <T.Body>{projects.map((v,i)=><T.Row key={v}><T.Cell>{v}</T.Cell><T.Cell>{[128,82,43][i]}</T.Cell></T.Row>)}</T.Body></T>)
    }
    if(slug==='menu-style-default' && x.Menu?.Trigger && x.Menu.Content && x.Menu.Item)
      return <x.Menu defaultOpen={tile}><x.Menu.Trigger className={button}>Actions</x.Menu.Trigger>
        <x.Menu.Content>{actions.map(v=><x.Menu.Item key={v}>{v}</x.Menu.Item>)}</x.Menu.Content></x.Menu>
    if(slug==='popover' && x.Popover?.Trigger && x.Popover.Content)
      return <x.Popover defaultOpen={tile}><x.Popover.Trigger className={button}>Project</x.Popover.Trigger>
        <x.Popover.Content>{title}</x.Popover.Content></x.Popover>
  }
  if(author==='deepraj21'){
    if(slug==='glass-dock'&&has('GlassDock','GlassDockItem'))
      return <x.GlassDock>{icons.map(({value,Icon})=><x.GlassDockItem key={value} aria-label={value} label={value}><Icon/></x.GlassDockItem>)}</x.GlassDock>
    if(slug==='glass-sidebar'&&has('GlassSidebar','GlassSidebarHeader','GlassSidebarGroup','GlassSidebarItem'))
      return <x.GlassSidebar style={{height:'min(332px,86vh)'}}><x.GlassSidebarHeader>{title}</x.GlassSidebarHeader>
        <x.GlassSidebarGroup label="Workspace">{icons.map(({value,Icon},i)=><x.GlassSidebarItem icon={<Icon />} key={value} active={!i}>{value}</x.GlassSidebarItem>)}</x.GlassSidebarGroup>
      </x.GlassSidebar>
    if(slug==='glass-tab-bar'&&has('GlassTabBar','GlassTabBarItem'))
      return <x.GlassTabBar defaultValue="Home">{icons.map(({value,Icon})=><x.GlassTabBarItem label={value} key={value} value={value} icon={<Icon/>}/>)}</x.GlassTabBar>
    if(slug==='glass-toolbar'&&has('GlassToolbar','GlassToolbarButton'))
      return <x.GlassToolbar>{icons.map(({value,Icon},i)=><x.GlassToolbarButton key={value} aria-label={value} active={!i}><Icon/></x.GlassToolbarButton>)}</x.GlassToolbar>
    if(slug==='glass-input'&&has('GlassInput'))return withWidth(<x.GlassInput placeholder="Find components" aria-label="Search"/>)
    if(slug==='glass-badge'&&has('GlassBadge'))return <div style={row}><x.GlassBadge dot>Live</x.GlassBadge><x.GlassBadge>New</x.GlassBadge></div>
  }
  if (author==='edwinvakayil') {
    if (slug==='icon-bar'&&has('IconBar','IconBarItem'))
      return <x.IconBar defaultValue="Home">{icons.map(({value,Icon})=><x.IconBarItem key={value} label={value} icon={Icon} value={value}/>)}</x.IconBar>
    if (slug==='file-tree'&&has('FileTree','FileTreeList','FileTreeItem'))
      return withWidth(<x.FileTree><x.FileTreeList>{['App.tsx','styles.css','index.ts'].map(path=>
        <x.FileTreeItem key={path} nodeId={path} label={path}/>)}</x.FileTreeList></x.FileTree>)
    if (slug==='new-hover-card'&&has('HoverCard','HoverCardTrigger','HoverCardContent'))
      return <x.HoverCard defaultOpen={tile}><x.HoverCardTrigger className={button}>Studio</x.HoverCardTrigger>
        <x.HoverCardContent>{detail}</x.HoverCardContent></x.HoverCard>
    if (slug==='new-checkbox'&&has('Checkbox'))return <label style={row}><x.Checkbox defaultChecked/>Remember me</label>
  }
  if(author==='appica-dev' && slug==='sparkline'&&has('Sparkline','SparklineChart','SparklineLabel','SparklineValue'))
    return withWidth(<x.Sparkline data={series}><x.SparklineLabel>Visits</x.SparklineLabel>
      <x.SparklineValue/><x.SparklineChart style={{height:94,width:'100%'}}/></x.Sparkline>)
  if(author==='appica-dev' && slug==='toc'&&has('Toc','TocList','TocItem','TocLink'))
    return <x.Toc><x.TocList>{tabNames.map(label=><x.TocItem key={label}><x.TocLink href={'#'+label}>{label}</x.TocLink></x.TocItem>)}</x.TocList></x.Toc>
  if ((author==='sean0205' && /^reui-(?:combobox|autocomplete)$/.test(slug)) || (author==='appica-dev' && slug==='autocomplete')) {
    const family=x.Combobox?'Combobox':'Autocomplete'
    const [Root,Input,Content,List,Item]=['','Input','Content','List','Item'].map(part=>x[family+part])
    if(Root&&Input&&Content&&List&&Item) return withWidth(<Root items={names} defaultOpen={tile}>
      <Input aria-label="Search" placeholder="Find a category"/>
      <Content><List>{value=><Item key={value} value={value}>{value}</Item>}</List></Content>
    </Root>)
  }
  if ((author==='coss.com'&&slug==='alert'||author==='kavikatiyar'&&slug==='alert') && has('Alert','AlertTitle','AlertDescription'))
    return withWidth(<x.Alert><x.AlertTitle>{phrases[0]}</x.AlertTitle><x.AlertDescription>{detail}</x.AlertDescription></x.Alert>)
  if (['appica-dev','wensity','coss.com','jshguo'].includes(author)&&/^(?:avatar|coss-avatar|avatar-variants-interfacesds)$/.test(slug)&&has('Avatar','AvatarFallback'))
    return <div style={row}>{['KL','SY','JD'].map(v=><x.Avatar key={v}><x.AvatarFallback>{v}</x.AvatarFallback></x.Avatar>)}</div>
  if (author==='kavikatiyar'&&slug==='alert'&&has('GradientAlert'))
    return withWidth(<x.GradientAlert title={phrases[0]} description={detail} variant="success"/>)
  if(['cnippet-dev','edwinvakayil','jshguo','ravikatiyar162'].includes(author)&&/^(?:new-card|interfaces-card|card-2)$/.test(slug)&&has('Card','CardHeader','CardTitle','CardDescription','CardContent'))
    return withWidth(<x.Card><x.CardHeader><x.CardTitle>{title}</x.CardTitle><x.CardDescription>Recently saved</x.CardDescription></x.CardHeader>
      <x.CardContent>{projects.join(' · ')}</x.CardContent></x.Card>)
  if(author==='russellbloxwich'&&slug==='layer-card'&&has('LayerCard','LayerCardHeader','LayerCardTitle','LayerCardDescription','LayerCardContent'))
    return withWidth(<x.LayerCard><x.LayerCardHeader><x.LayerCardTitle>{title}</x.LayerCardTitle>
      <x.LayerCardDescription>Recently saved</x.LayerCardDescription></x.LayerCardHeader>
      <x.LayerCardContent>{projects.join(' · ')}</x.LayerCardContent></x.LayerCard>)
  if(/^(?:field-1|field|interfaces-field|reui-field)$/.test(slug)&&has('Field','FieldLabel','FieldDescription'))
    return withWidth(<x.Field><x.FieldLabel>{label}</x.FieldLabel>{x.FieldControl?<x.FieldControl placeholder="Design Studio" className={button}/>:input}
      <x.FieldDescription>You can change this later.</x.FieldDescription></x.Field>)
  if(slug==='field' && has('Label') && ['jolbol1','intentui'].includes(author))return withWidth(<><x.Label>{label}</x.Label>{input}</>)
  if(author==='coss.com'&&slug==='form'&&has('Form'))return withWidth(<x.Form>
    <label>{label}{input}</label><button className={button} type="submit">Continue</button></x.Form>)
  if(['coss.com','hero_ui'].includes(author)&&/^(?:heroui-)?checkbox-group$/.test(slug)&&has('CheckboxGroup'))
    return <div style={{display:'grid',placeItems:'center',width:'100%',minHeight:'76vh'}}>
      <x.CheckboxGroup aria-label="Collections">{options.map((v,i)=><label key={v} style={{...row,justifyContent:'flex-start',padding:4}}>
        <input type="checkbox" defaultChecked={i===1} value={v}/>{v}</label>)}</x.CheckboxGroup>
    </div>
  if(author==='jolbol1'){
    if(slug==='breadcrumbs'&&has('Breadcrumbs','BreadcrumbItem','BreadcrumbLink','BreadcrumbPage'))
      return <x.Breadcrumbs><x.BreadcrumbItem><x.BreadcrumbLink href="#home">Home</x.BreadcrumbLink></x.BreadcrumbItem>
        <x.BreadcrumbItem><x.BreadcrumbPage>Library</x.BreadcrumbPage></x.BreadcrumbItem></x.Breadcrumbs>
    if(slug==='tag-group-2'&&has('TagGroup','TagList','Tag'))return <x.TagGroup aria-label="Categories"><x.TagList>
      {names.map(v=><x.Tag key={v} id={v}>{v}</x.Tag>)}</x.TagList></x.TagGroup>
    if(slug==='slider'&&has('Slider','SliderTrack','SliderFillTrack','SliderThumb','SliderOutput'))return withWidth(
      <x.Slider defaultValue={62} aria-label="Volume"><x.SliderOutput/><x.SliderTrack>
        <x.SliderFillTrack/><x.SliderThumb index={0}/></x.SliderTrack></x.Slider>)
    if(slug==='toolbar'&&has('Toolbar'))return <x.Toolbar aria-label="Text tools">
      {['Bold','Italic','Underline'].map(v=><button type="button" className={button} key={v}>{v}</button>)}</x.Toolbar>
    if((slug==='toggle'||slug==='toggle-button')&&has('Toggle'))return <x.Toggle defaultSelected>Follow</x.Toggle>
  }
  if(slug==='unit-field'&&x.UnitField?.Root&&x.UnitField.Input)return withWidth(<x.UnitField.Root defaultValue={16}>
    <x.UnitField.Input aria-label="Spacing"/>px</x.UnitField.Root>)
  if(slug==='price'&&has('Price','PriceCurrent','PriceCompareAt','PriceSavings'))return <x.Price style={{gap:12,fontSize:19}} amount={2400} compareAt={3200} currency="USD">
    <x.PriceCurrent/><x.PriceCompareAt/><x.PriceSavings/></x.Price>
  if(author==='ruixen.ui'){
    if(slug==='rating-scale-group'&&has('RatingScaleGroup','RatingScaleItem'))
      return withWidth(<x.RatingScaleGroup defaultValue="4">{[1,2,3,4,5].map(n=><x.RatingScaleItem key={n} value={String(n)} label={String(n)}/>)}</x.RatingScaleGroup>)
    if(slug==='review-filter-bars'&&has('ReviewFilterGroup','ReviewFilterItem'))return withWidth(<x.ReviewFilterGroup defaultValue="5">
      {[58,21,12,7,2].map((count,i)=><x.ReviewFilterItem key={i} stars={5-i} value={String(5-i)} count={count} total={100}/>)}
    </x.ReviewFilterGroup>)
    if(slug==='sentiment-radio-group'&&has('RadioGroup','SentimentCard'))return withWidth(<x.RadioGroup defaultValue="Good">
      {['Good','Okay','Needs work'].map((v,i)=><x.SentimentCard key={v} value={v} title={v} emoji={['🙂','😐','🙁'][i]}/>)}
    </x.RadioGroup>)
  }

  if (author==='diceui'){
    if(slug==='circular-progress'&&has('CircularProgressCombined'))
      return <x.CircularProgressCombined value={72} size={114} thickness={8} aria-label="Progress"/>
    if(slug==='status'&&has('Status','StatusIndicator','StatusLabel'))return <x.Status>
      <x.StatusIndicator/><x.StatusLabel>Online</x.StatusLabel></x.Status>
    if(slug==='compare-slider'&&has('CompareSlider','CompareSliderBefore','CompareSliderAfter','CompareSliderHandle'))
      return withWidth(<x.CompareSlider defaultValue={48} style={{height:176}}>
        <x.CompareSliderBefore label="Before" style={{background:'#d7dce5'}}/>
        <x.CompareSliderAfter label="After" style={{background:'#4778da'}}/>
        <x.CompareSliderHandle/>
      </x.CompareSlider>)
    if(slug==='stack'&&has('Stack','StackItem'))return <div style={{width:'min(330px,80vw)',height:72}}>
      <x.Stack>{phrases.map(v=><x.StackItem key={v}>{v}</x.StackItem>)}</x.Stack></div>
    if(slug==='marquee'&&has('Marquee','MarqueeContent','MarqueeItem'))return withWidth(
      <x.Marquee><x.MarqueeContent>{tabNames.concat(options).map(v=><x.MarqueeItem key={v}>{v}</x.MarqueeItem>)}</x.MarqueeContent></x.Marquee>)
    if(slug==='swap'&&has('Swap','SwapOn','SwapOff'))return <x.Swap>
      <x.SwapOn>Saved</x.SwapOn><x.SwapOff>Save to library</x.SwapOff>
    </x.Swap>
    if(slug==='scroller'&&has('Scroller'))return withWidth(<x.Scroller style={{height:158}}>{lines(names.concat(tabNames,options))}</x.Scroller>)
    if(slug==='sortable'&&has('Sortable','SortableContent','SortableItem','SortableItemHandle')){
      function SortExample(){
        const [items,set]=React.useState(names)
        return withWidth(<x.Sortable value={items} onValueChange={set}>
          <x.SortableContent>{items.map(id=><x.SortableItem key={id} value={id}>
            <x.SortableItemHandle aria-label="Reorder"/> {id}
          </x.SortableItem>)}</x.SortableContent>
        </x.Sortable>)
      }
      return <SortExample/>
    }
  }
  if(slug==='stepper'&&has('Stepper','StepperItem','StepperTrigger','StepperIndicator','StepperSeparator'))
    return withWidth(<x.Stepper defaultValue={2}>{[1,2,3].map((n,i)=><x.StepperItem key={n} step={n} className="flex-1">
      <x.StepperTrigger><x.StepperIndicator/>{x.StepperTitle&&<x.StepperTitle>{['Setup','Preview','Publish'][i]}</x.StepperTitle>}</x.StepperTrigger>
      {n<3&&<x.StepperSeparator/>}</x.StepperItem>)}</x.Stepper>)
  if(slug==='stepper'&&author==='nyxbui'&&has('Stepper','Step')){
    const steps=['Setup','Preview','Publish'].map(label=>({label}))
    return withWidth(<x.Stepper initialStep={1} steps={steps}>{steps.map(s=><x.Step key={s.label} {...s}/>)}</x.Stepper>)
  }
  if(slug==='signature-pad'&&has('SignaturePad','SignaturePadArea','SignaturePadGuide','SignaturePadPlaceholder'))
    return withWidth(<x.SignaturePad><x.SignaturePadArea>
      <x.SignaturePadGuide/><x.SignaturePadPlaceholder>Sign here</x.SignaturePadPlaceholder>
    </x.SignaturePadArea></x.SignaturePad>)
  if(slug==='multi-accordion'&&has('Accordion','AccordionItem','AccordionHeader','AccordionPanel','AccordionContainer','AccordionWrapper'))
    return withWidth(<x.AccordionContainer><x.AccordionWrapper><x.Accordion defaultValue={names[0]}>
      {names.map((v,i)=><x.AccordionItem key={v} value={v}><x.AccordionHeader>{v}</x.AccordionHeader>
        <x.AccordionPanel>{phrases[i]}</x.AccordionPanel></x.AccordionItem>)}
    </x.Accordion></x.AccordionWrapper></x.AccordionContainer>)
  if(slug==='credenza'&&has('Credenza','CredenzaTrigger','CredenzaContent','CredenzaHeader','CredenzaTitle','CredenzaDescription'))
    return <x.Credenza defaultOpen><x.CredenzaTrigger className={button}>{heading}</x.CredenzaTrigger>
      <x.CredenzaContent><x.CredenzaHeader><x.CredenzaTitle>{heading}</x.CredenzaTitle>
        <x.CredenzaDescription>{detail}</x.CredenzaDescription></x.CredenzaHeader>
      </x.CredenzaContent></x.Credenza>
  if(slug==='primitives-headless-dialog'&&has('Dialog','DialogPanel','DialogTitle','DialogDescription')){
    function ModalSample(){
      const [open,set]=React.useState(true)
      return <><button type="button" className={button} onClick={()=>set(true)}>{heading}</button>
        <x.Dialog open={open} onClose={()=>set(false)} className="fixed inset-0 grid place-items-center">
          <x.DialogPanel><x.DialogTitle>{heading}</x.DialogTitle><x.DialogDescription>{detail}</x.DialogDescription>
            {x.DialogClose&&<x.DialogClose>Close</x.DialogClose>}</x.DialogPanel>
        </x.Dialog>
      </>
    }
    return <ModalSample/>
  }
  if(slug==='tree-view'&&has('TreeView','TreeItem','TreeItemRow','TreeItemLabel','TreeItemContent'))
    return withWidth(<x.TreeView defaultExpandedValues={['src']}>
      <x.TreeItem value="src" hasChildren><x.TreeItemRow>
        {x.TreeItemToggle&&<x.TreeItemToggle/>}<x.TreeItemLabel>src</x.TreeItemLabel></x.TreeItemRow>
        <x.TreeItemContent>{['App.tsx','index.css'].map(path=><x.TreeItem key={path} value={path}><x.TreeItemRow>
          <x.TreeItemLabel>{path}</x.TreeItemLabel></x.TreeItemRow></x.TreeItem>)}</x.TreeItemContent>
      </x.TreeItem>
    </x.TreeView>)
  if(slug==='file-tree'&&has('FileTree','FileTreeFolder','FileTreeFile'))
    return withWidth(<x.FileTree><x.FileTreeFolder name="src" defaultOpen>
      {['App.tsx','index.css'].map(path=><x.FileTreeFile key={path} name={path}/>)}
    </x.FileTreeFolder></x.FileTree>)
  if((slug==='dynamic-island'||slug==='be-ui-dynamic-island')&&has('DynamicIsland','DynamicIslandView'))
    return <x.DynamicIsland view="saved"><x.DynamicIslandView id="saved">{phrases[0]}</x.DynamicIslandView></x.DynamicIsland>
  if(slug==='stacking-cards'&&has('StackingCards','StackingCardItem'))return withWidth(<x.StackingCards>
    {phrases.map((v,i)=><x.StackingCardItem key={v} index={i}>{v}</x.StackingCardItem>)}
  </x.StackingCards>)
  if(slug==='animated-list'&&has('AnimatedList','AnimatedListItem'))return withWidth(
    <x.AnimatedList>{phrases.map(v=><x.AnimatedListItem key={v}>{v}</x.AnimatedListItem>)}</x.AnimatedList>)
  if(slug==='question'&&has('Question','QuestionPrompt','QuestionOptions','QuestionOption','QuestionActions','QuestionSubmit'))
    return withWidth(<x.Question>
      <x.QuestionPrompt>Which collection?</x.QuestionPrompt>
      <x.QuestionOptions>{names.map(v=><x.QuestionOption key={v} value={v}>{v}</x.QuestionOption>)}</x.QuestionOptions>
      <x.QuestionActions><x.QuestionSubmit>Continue</x.QuestionSubmit></x.QuestionActions>
    </x.Question>)
  if(slug==='listbox' && author==='serafimcloud' && has('ListBox','ListBoxItem'))return withWidth(
    <x.ListBox aria-label="Collections" selectionMode="single" defaultSelectedKeys={['Design']}>
      {names.map(v=><x.ListBoxItem id={v} key={v} textValue={v}>{v}</x.ListBoxItem>)}
    </x.ListBox>)
  if(slug==='aria-css-gridlist' && has('GridList','GridListItem'))
    return withWidth(<x.GridList aria-label="Collections" selectionMode="multiple">
      {names.map(v=><x.GridListItem id={v} key={v} textValue={v}>{v}</x.GridListItem>)}
    </x.GridList>)
  return null
}
