// Bind a small local data set to the controls each registry actually exports.
// Keep selection and reorder state inside each preview, including live demos.
export function familyCollections({React, exports:x, author, slug, has, withWidth, heading, detail}) {
  const files=['Action.tsx','style.css']
  const events=['Created project','Added components','Published']
  const tags=['Forms','Cards','Buttons']
  const center=children=><div style={{display:'grid',width:'100%',minHeight:'76vh',placeItems:'center'}}>{children}</div>
  if(author==='intentui') {
    if(slug==='disclosure-group'&&has('DisclosureGroup','Disclosure','DisclosureTrigger','DisclosurePanel'))
      return center(withWidth(<x.DisclosureGroup defaultExpandedKeys={['Forms']}>
        {tags.map((v,i)=><x.Disclosure key={v} id={v}>
          <x.DisclosureTrigger>{v}</x.DisclosureTrigger>
          <x.DisclosurePanel>{[4,8,12][i]} components</x.DisclosurePanel>
        </x.Disclosure>)}
      </x.DisclosureGroup>))
    if(slug==='progress-bar'&&has('ProgressBar','ProgressBarHeader','ProgressBarValue','ProgressBarTrack'))
      return withWidth(<x.ProgressBar aria-label="Uploading" value={68}>
        <x.ProgressBarHeader>Uploading<x.ProgressBarValue/></x.ProgressBarHeader><x.ProgressBarTrack/>
      </x.ProgressBar>)
  }
  if(author==='uiable'&&slug==='questionnaire'&&has('Questionnaire','QuestionnaireItem','QuestionnaireTitle','QuestionnaireChoices','QuestionnaireChoice'))
    return withWidth(<x.Questionnaire>
      <x.QuestionnaireItem name="collection" value="collection"><x.QuestionnaireTitle>Choose a collection</x.QuestionnaireTitle>
        <x.QuestionnaireChoices>{tags.map(v=><x.QuestionnaireChoice key={v} value={v}>{v}</x.QuestionnaireChoice>)}</x.QuestionnaireChoices>
      </x.QuestionnaireItem>
    </x.Questionnaire>)
  if(slug==='multi-select'&&has('MultiSelect','MultiSelectTrigger','MultiSelectValue','MultiSelectContent','MultiSelectInput','MultiSelectList','MultiSelectItem'))
    return withWidth(<x.MultiSelect defaultValue={[tags[0],tags[1]]}>
      <x.MultiSelectTrigger><x.MultiSelectValue/><x.MultiSelectInput/></x.MultiSelectTrigger>
      <x.MultiSelectContent><x.MultiSelectList>{tags.map(v=><x.MultiSelectItem key={v} value={v}>{v}</x.MultiSelectItem>)}</x.MultiSelectList></x.MultiSelectContent>
    </x.MultiSelect>)
  if(author==='haydenbleasel'&&slug==='tags'&&has('Tags','TagsTrigger','TagsValue','TagsContent','TagsList','TagsItem')) {
    function TagsExample(){
      const [value,setValue]=React.useState(tags[0])
      return <x.Tags value={value} setValue={setValue}>
        <x.TagsTrigger><x.TagsValue>{value}</x.TagsValue></x.TagsTrigger>
        <x.TagsContent><x.TagsList>{tags.map(v=><x.TagsItem key={v} value={v} onSelect={()=>setValue(v)}>{v}</x.TagsItem>)}</x.TagsList></x.TagsContent>
      </x.Tags>
    }
    return withWidth(<TagsExample/>)
  }
  if(author==='cubby-ui'&&slug==='timeline'&&has('Timeline','TimelineItem','TimelineHeader','TimelineDate','TimelineIndicator','TimelineSeparator','TimelineTitle'))
    return <x.Timeline>{events.map((v,i)=>
      <x.TimelineItem key={v} step={i+1}>
        <x.TimelineHeader><x.TimelineDate>{['09:14','09:16','09:22'][i]}</x.TimelineDate>
          <x.TimelineTitle>{v}</x.TimelineTitle><x.TimelineIndicator/>
        </x.TimelineHeader>{i<2&&<x.TimelineSeparator/>}
      </x.TimelineItem>
    )}</x.Timeline>
  if(author==='diceui'&&slug==='kanban'&&has('Kanban','KanbanBoard','KanbanColumn','KanbanItem')) {
    function Board(){
      const [groups,change]=React.useState({Review:['Login','Search'],Ready:['Library','Profile']})
      return <x.Kanban value={groups} onValueChange={change}>
        <x.KanbanBoard>{Object.entries(groups).map(([title,items])=>
          <x.KanbanColumn value={title} key={title}>
            <strong>{title}</strong>
            {items.map(v=><x.KanbanItem value={v} key={v} asHandle>{v}</x.KanbanItem>)}
          </x.KanbanColumn>
        )}</x.KanbanBoard>
      </x.Kanban>
    }
    return withWidth(<Board/>)
  }
  if(author==='tochny'&&slug==='glass-pagination'&&has('GlassPagination','GlassPaginationContent','GlassPaginationItem','GlassPaginationLink','GlassPaginationPrevious','GlassPaginationNext')) {
    function Pagination(){
      const [page,setPage]=React.useState(3)
      const go=n=>e=>{e.preventDefault();setPage(Math.max(1,Math.min(5,n)))}
      return <x.GlassPagination><x.GlassPaginationContent>
        <x.GlassPaginationItem><x.GlassPaginationPrevious href="#" onClick={go(page-1)}/></x.GlassPaginationItem>
        {[1,2,3,4,5].map(n=><x.GlassPaginationItem key={n}><x.GlassPaginationLink href="#" isActive={n===page} onClick={go(n)}>{n}</x.GlassPaginationLink></x.GlassPaginationItem>)}
        <x.GlassPaginationItem><x.GlassPaginationNext href="#" onClick={go(page+1)}/></x.GlassPaginationItem>
      </x.GlassPaginationContent></x.GlassPagination>
    }
    return <Pagination/>
  }
  if(slug==='ticket-sheet'&&has('TicketSheet','Ticket','TicketLabel','TicketValue','TicketNote'))
    return withWidth(<x.TicketSheet defaultValue="Day">
      {['Day','Week'].map((v,i)=><x.Ticket key={v} value={v} tone={i?'vermilion':'ultramarine'}>
        <x.TicketLabel>Studio pass</x.TicketLabel><x.TicketValue>{v}</x.TicketValue><x.TicketNote>Access for one</x.TicketNote>
      </x.Ticket>)}
    </x.TicketSheet>)
  if(slug==='channel-strip'&&has('ChannelStrip','ChannelStripHeader','ChannelStripTitle','ChannelStripDescription','ChannelStripStatus','ChannelStripValue'))
    return withWidth(<x.ChannelStrip>
      <x.ChannelStripHeader><x.ChannelStripTitle>Channel 1</x.ChannelStripTitle><x.ChannelStripDescription>Studio mic</x.ChannelStripDescription></x.ChannelStripHeader>
      <x.ChannelStripStatus>Live</x.ChannelStripStatus><x.ChannelStripValue>−12 dB</x.ChannelStripValue>
    </x.ChannelStrip>)
  if(author==='enoughtools'&&slug==='bubble'&&has('BubbleGroup','Bubble','BubbleContent'))
    return withWidth(<x.BubbleGroup>
      <x.Bubble align="end"><x.BubbleContent>Which collection?</x.BubbleContent></x.Bubble>
      <x.Bubble align="start"><x.BubbleContent>My library</x.BubbleContent></x.Bubble>
    </x.BubbleGroup>)
  if(author==='jolbol1'&&/^(?:tree|tree-2)$/.test(slug)&&has('Tree','TreeItem','TreeItemExpandButton','TreeItemContent'))
    return <x.Tree aria-label="Files" defaultExpandedKeys={['src']}>
      <x.TreeItem id="src" textValue="src">
        <x.TreeItemContent><x.TreeItemExpandButton/> src</x.TreeItemContent>
        {files.map(v=><x.TreeItem id={v} textValue={v} key={v}><x.TreeItemContent>{v}</x.TreeItemContent></x.TreeItem>)}
      </x.TreeItem>
    </x.Tree>
  if(author==='keshon'&&slug==='list'&&has('List','ListItem'))
    return withWidth(<x.List>{tags.map((v,i)=><x.ListItem key={v} title={v} meta={String([4,8,12][i])}/>)}</x.List>)
  if(slug==='primitive-breadcrumb'&&has('BjorkBreadcrumb','BjorkBreadcrumbList','BjorkBreadcrumbItem','BjorkBreadcrumbLink','BjorkBreadcrumbSeparator','BjorkBreadcrumbPage'))
    return <x.BjorkBreadcrumb><x.BjorkBreadcrumbList>
      <x.BjorkBreadcrumbItem><x.BjorkBreadcrumbLink>Library</x.BjorkBreadcrumbLink></x.BjorkBreadcrumbItem><x.BjorkBreadcrumbSeparator/>
      <x.BjorkBreadcrumbItem><x.BjorkBreadcrumbLink>Components</x.BjorkBreadcrumbLink></x.BjorkBreadcrumbItem><x.BjorkBreadcrumbSeparator/>
      <x.BjorkBreadcrumbItem><x.BjorkBreadcrumbPage>Button</x.BjorkBreadcrumbPage></x.BjorkBreadcrumbItem>
    </x.BjorkBreadcrumbList></x.BjorkBreadcrumb>
  if(slug==='phone-input'&&has('PhoneInput','PhoneInputCountrySelect','PhoneInputField'))
    return withWidth(<x.PhoneInput><x.PhoneInputCountrySelect/><x.PhoneInputField placeholder="Phone number"/></x.PhoneInput>)
  if(author==='murad-sinatra') {
    if(slug==='mors-card'&&has('Card','CardHeader','CardBody','CardFooter'))
      return withWidth(<x.Card>
        <x.CardHeader>{heading}</x.CardHeader><x.CardBody>{detail}</x.CardBody><x.CardFooter>Library · 8 items</x.CardFooter>
      </x.Card>)
  }
  if(author==='ncdai'&&slug==='testimonial'&&has('Testimonial','TestimonialQuote','TestimonialAuthor','TestimonialAuthorName','TestimonialAuthorTagline'))
    return center(withWidth(<x.Testimonial>
      <x.TestimonialQuote>“Good design starts with the smallest detail.”</x.TestimonialQuote>
      <x.TestimonialAuthor>
        <x.TestimonialAuthorName>Alex</x.TestimonialAuthorName>
        <x.TestimonialAuthorTagline>Product designer</x.TestimonialAuthorTagline>
      </x.TestimonialAuthor>
    </x.Testimonial>))
  if(slug==='ai-suggestions'&&has('AISuggestions','AISuggestion'))
    return withWidth(<x.AISuggestions show>{['Find a slider','Show cards'].map(v=><x.AISuggestion key={v} suggestion={v}/>)}</x.AISuggestions>)
  if(author==='skovhm'){
    if(slug==='uai-community-feed'&&has('CommunityFeed','CommunityFeedHeader','CommunityFeedTitle','CommunityFeedPosts','CommunityFeedPost','CommunityFeedPostTitle','CommunityFeedPostBody'))
      return withWidth(<x.CommunityFeed variant="compact">
        <x.CommunityFeedHeader><x.CommunityFeedTitle>Design updates</x.CommunityFeedTitle></x.CommunityFeedHeader>
        <x.CommunityFeedPosts>{tags.map((v,i)=><x.CommunityFeedPost key={v} id={v}>
          <x.CommunityFeedPostTitle>{v}</x.CommunityFeedPostTitle>
          <x.CommunityFeedPostBody>{events[i]}</x.CommunityFeedPostBody>
        </x.CommunityFeedPost>)}</x.CommunityFeedPosts>
      </x.CommunityFeed>)
    if(slug==='data-table-toolbar'&&has('DataTableToolbar','DataTableToolbarGroup','DataTableToolbarSearch','DataTableToolbarExport'))
      return withWidth(<x.DataTableToolbar>
        <x.DataTableToolbarGroup><x.DataTableToolbarSearch placeholder="Search…"/></x.DataTableToolbarGroup>
        <x.DataTableToolbarGroup><x.DataTableToolbarExport/></x.DataTableToolbarGroup>
      </x.DataTableToolbar>)
  }
  if(author==='unlumen') {
    if(slug==='motion-navigation-menu'&&has('MotionNavigationMenu','MotionNavigationMenuList','MotionNavigationMenuItem','MotionNavigationMenuTrigger','MotionNavigationMenuContent'))
      return <x.MotionNavigationMenu>
        <x.MotionNavigationMenuList>{tags.map((v,i)=>
          <x.MotionNavigationMenuItem key={v} value={v}>
            <x.MotionNavigationMenuTrigger>{v}</x.MotionNavigationMenuTrigger>
            <x.MotionNavigationMenuContent>{[4,8,12][i]} items</x.MotionNavigationMenuContent>
          </x.MotionNavigationMenuItem>)}
        </x.MotionNavigationMenuList>
      </x.MotionNavigationMenu>
    if(slug==='primitives-animate-files'&&has('Files','FolderItem','FolderHeader','FolderTrigger','FolderContent','File','FileLabel'))
      return <x.Files defaultOpenFolders={['src']}>
        <x.FolderItem value="src" defaultOpen>
          <x.FolderHeader><x.FolderTrigger>src</x.FolderTrigger></x.FolderHeader>
          <x.FolderContent>{files.map(v=><x.File key={v}><x.FileLabel>{v}</x.FileLabel></x.File>)}</x.FolderContent>
        </x.FolderItem>
      </x.Files>
  }
  return null
}
