import {familyUi} from './preview-family-ui.jsx'
import {familyAi} from './preview-family-ai.jsx'
import {familyCollections} from './preview-family-collections.jsx'

// A registry primitive can export a root and its parts, with no standalone
// demo. Assemble only matching families. Never pass the scaffold to a bare
// component, a library dependency, a named demo or an unrelated page.
export function compound({React, exports:x, author, slug, name}) {
  if (!x || !slug || /(?:Demo|Example)$/.test(name || '')) return null
  const component = value => typeof value === 'function' || !!value?.$$typeof
  const has = (...keys) => keys.every(key=>component(x[key]))
  const tile = typeof document!=='undefined' && document.documentElement.hasAttribute('data-tile')
  const panel = {width:'min(340px,84vw)'}
  const row = {display:'flex',gap:12,alignItems:'center',flexWrap:'wrap'}
  const options = ['Personal','Team','Studio']
  const records = [['Library','24'],['Collections','8'],['Drafts','3']]
  const headings = ['Project','Items']
  const entry = 'Library'
  const sample = [
    ['How do I save a component?', 'Use the bookmark on its card.'],
    ['Where are my collections?', 'Open your workspace to browse them.'],
    ['Can I try an interaction?', 'Open the preview and try it out.'],
  ]
  const withWidth = children => <div style={panel}>{children}</div>
  const button = 'rounded-lg border bg-background px-4 py-2 text-sm font-medium shadow-sm'
  const trigger = label => <button type="button" className={button}>{label}</button>
  const heading = 'Add to library'
  const detail = 'Save this component to your collection.'
  const actions = ['Copy link','Add to collection','Share']
  const keys = ['⌘','K']
  const tabNames = ['Overview','Activity','Settings']
  const group = ['Day','Week','Month']
  const digits = [0,1,2,3]
  const itemData = options.map(value=>({label:value,value}))
  const fam = slug.replace(/^(?:glass|interfaces|cnippet|8bit|reui|base|r|b|beui|flexnative|radix|material-ui|nested|animated|headless|heroui|primitives-headless)-/,'')
  const family=familyUi({React,exports:x,author,slug,tile,has,withWidth,actions,tabNames,button,options,detail,heading})
  if(family!=null)return family
  const ai=familyAi({React,exports:x,author,slug,has,withWidth,button})
  if(ai!=null)return ai
  const collection=familyCollections({React,exports:x,author,slug,has,withWidth,heading,detail})
  if(collection!=null)return collection
  // A matching slug alone is insufficient. Skip known self-contained pages
  // that happen to re-export the components they use internally.
  if (name==='default' && !Object.entries(x).some(([key,value])=>key!=='default'&&value===x.default) &&
    !(author==='theorcdev' && slug==='8bit-table') && !(author==='kevingirelli' && slug==='sheet'))return null
  if (slug==='slot-text' && has('SlotText')) return <x.SlotText text="Explore components"/>
  if (slug==='glass-otp' && has('GlassOTP'))return <x.GlassOTP defaultValue="820" length={4}/>
  if (slug==='color-picker' && has('ColorPicker','ColorPickerArea','ColorPickerHue','ColorPickerHexInput'))
    return withWidth(<x.ColorPicker defaultValue="#4860ff">
      <x.ColorPickerArea/><x.ColorPickerHue/><x.ColorPickerHexInput/>
    </x.ColorPicker>)
  if (slug==='color-selector' && has('ColorSelector','ColorSelectorList','ColorSelectorItem','ColorSelectorLabel'))
    return <x.ColorSelector defaultValue="Blue"><x.ColorSelectorLabel>Accent</x.ColorSelectorLabel>
      <x.ColorSelectorList>{[['Blue','#4860ff'],['Mint','#43b288'],['Amber','#f8ae47'],['Rose','#fb7185']].map(([label,color])=>
        <x.ColorSelectorItem key={label} label={label} color={color} value={label}/>)}</x.ColorSelectorList>
    </x.ColorSelector>
  if (author==='reshaped') {
    const {DropdownMenu,Popover,Tooltip,Modal}=x
    if(slug==='reshaped-modal' && Modal?.Title && Modal.Subtitle){
      function DialogExample(){
        const [active,show]=React.useState(true)
        return <><button type="button" className={button} onClick={()=>show(true)}>{heading}</button>
          <Modal active={active} onClose={()=>show(false)}>
            <Modal.Title>{heading}</Modal.Title><Modal.Subtitle>{detail}</Modal.Subtitle>
          </Modal></>
      }
      return <DialogExample/>
    }
    const anchor=attributes=><button {...attributes} type="button" className={button}>Actions</button>
    if(slug==='reshaped-tooltip'&&Tooltip)return <Tooltip text={detail} {...(tile?{active:true}:{})}>{anchor}</Tooltip>
    if(slug==='reshaped-dropdown-menu' && DropdownMenu?.Trigger && DropdownMenu.Item && DropdownMenu.Content)
      return <DropdownMenu defaultActive={tile}><DropdownMenu.Trigger>{anchor}</DropdownMenu.Trigger>
        <DropdownMenu.Content>{actions.map(v=><DropdownMenu.Item key={v}>{v}</DropdownMenu.Item>)}</DropdownMenu.Content>
      </DropdownMenu>
    if(slug==='reshaped-popover' && Popover?.Trigger && Popover.Content)
      return <Popover defaultActive={tile}><Popover.Trigger>{anchor}</Popover.Trigger><Popover.Content>{detail}</Popover.Content></Popover>
    return null
  }
  if (author==='hero_ui') {
    if (fam==='radio-group' && has('RadioGroup','Radio') && x.Radio.Control && x.Radio.Indicator)
      return <x.RadioGroup aria-label="Workspace" defaultValue="Team">
        {options.map(v=><x.Radio key={v} value={v}><x.Radio.Control><x.Radio.Indicator/></x.Radio.Control>{v}</x.Radio>)}
      </x.RadioGroup>
    if (fam==='select' && has('Select','ListBox') && x.Select.Trigger && x.ListBox.Item)
      return withWidth(<x.Select defaultValue="Team" aria-label="Workspace">
        <x.Select.Trigger><x.Select.Value/><x.Select.Indicator/></x.Select.Trigger>
        <x.Select.Popover><x.ListBox>{options.map(v=><x.ListBox.Item key={v} id={v} textValue={v}>
          {v}<x.ListBox.ItemIndicator/>
        </x.ListBox.Item>)}</x.ListBox></x.Select.Popover>
      </x.Select>)
    if (fam==='table' && x.Table?.Content && x.Table.Header && x.Table.Row)
      return withWidth(<x.Table><x.Table.Content aria-label="Project library">
        <x.Table.Header>{headings.map((v,i)=><x.Table.Column isRowHeader={!i} key={v}>{v}</x.Table.Column>)}</x.Table.Header>
        <x.Table.Body>{records.map(([v,n])=><x.Table.Row key={v} id={v}><x.Table.Cell>{v}</x.Table.Cell><x.Table.Cell>{n}</x.Table.Cell></x.Table.Row>)}</x.Table.Body>
      </x.Table.Content></x.Table>)
    if (fam==='dropdown' && x.Dropdown?.Menu && x.Dropdown.Item && x.Button)
      return <x.Dropdown defaultOpen={tile}>
        <x.Dropdown.Trigger><x.Button variant="secondary">Actions</x.Button></x.Dropdown.Trigger>
        <x.Dropdown.Popover><x.Dropdown.Menu>{actions.map(v=><x.Dropdown.Item key={v} id={v} textValue={v}>{v}</x.Dropdown.Item>)}</x.Dropdown.Menu></x.Dropdown.Popover>
      </x.Dropdown>
    if (fam==='tag-group' && x.TagGroup?.List && x.Tag)
      return <x.TagGroup aria-label="Tags" selectionMode="multiple" defaultSelectedKeys={['Team']}>
        <x.TagGroup.List>{options.map(v=><x.Tag key={v} id={v}>{v}</x.Tag>)}</x.TagGroup.List>
      </x.TagGroup>
    if (/^disclosure(-group)?$/.test(fam) && x.Disclosure?.Trigger && x.Disclosure.Content) {
      const D=x.Disclosure
      const items=sample.map(([label,text],i)=><D key={label} id={label} defaultExpanded={i===0}>
        <D.Heading><D.Trigger>{label}<D.Indicator/></D.Trigger></D.Heading>
        <D.Content><D.Body>{text}</D.Body></D.Content>
      </D>)
      return withWidth(fam==='disclosure-group' && x.DisclosureGroup
        ?<x.DisclosureGroup defaultExpandedKeys={[sample[0][0]]}>{items}</x.DisclosureGroup>:items[0])
    }
    if (fam==='color-swatch-picker' && x.ColorSwatchPicker?.Item && x.ColorSwatchPicker.Swatch) {
      const Picker=x.ColorSwatchPicker
      return <Picker defaultValue="#4860ff" aria-label="Accent">{['#4860ff','#43b288','#f8ae47','#fb7185'].map(color=>
        <Picker.Item key={color} color={color}><Picker.Swatch><Picker.Indicator/></Picker.Swatch></Picker.Item>)}</Picker>
    }
    if (fam==='color-field' && x.ColorField?.Group && x.ColorField.Input) {
      const F=x.ColorField
      return withWidth(<F defaultValue="#4860ff" aria-label="Accent"><F.Group><F.Prefix>#</F.Prefix><F.Input/></F.Group></F>)
    }
    if (fam==='time-field'||fam==='date-field') {
      const F=fam==='date-field'?x.DateField:x.TimeField
      if(F?.Group && F.Segment && F.Input)return withWidth(<F aria-label={fam==='date-field'?'Date':'Time'}><F.Group>
        <F.Input>{segment=><F.Segment segment={segment}/>}</F.Input></F.Group></F>)
    }
    const Cal=fam==='range-calendar'?x.RangeCalendar:fam==='calendar'?x.Calendar:null
    if(Cal?.Grid && Cal.NavButton && Cal.Cell) return <Cal aria-label="Schedule">
      <Cal.Header><Cal.NavButton slot="previous"/><Cal.Heading/><Cal.NavButton slot="next"/></Cal.Header>
      <Cal.Grid>
        <Cal.GridHeader>{day=><Cal.HeaderCell>{day}</Cal.HeaderCell>}</Cal.GridHeader>
        <Cal.GridBody>{date=><Cal.Cell date={date}>{({formattedDate})=><Cal.CellIndicator>{formattedDate}</Cal.CellIndicator>}</Cal.Cell>}</Cal.GridBody>
      </Cal.Grid>
    </Cal>
    const Layer=fam==='alert-dialog'?x.AlertDialog:fam==='drawer'?x.Drawer:null
    const Surface=Layer?.Container||Layer?.Content
    if(Layer?.Trigger && Surface && Layer.Dialog && Layer.CloseTrigger)
      return <Layer defaultOpen><Layer.Trigger className={button}>{heading}</Layer.Trigger><Layer.Backdrop>
        <Surface><Layer.Dialog><Layer.CloseTrigger/><Layer.Header><Layer.Heading>{heading}</Layer.Heading></Layer.Header>
          <Layer.Body>{detail}</Layer.Body></Layer.Dialog></Surface>
      </Layer.Backdrop></Layer>
    return null
  }

  if (author==='jolbol1') {
    if(slug==='menu' && has('JollyMenu','MenuItem'))return <x.JollyMenu label="Actions">
      {actions.map(v=><x.MenuItem id={v} key={v}>{v}</x.MenuItem>)}
    </x.JollyMenu>
    if(slug==='combobox' && has('JollyComboBox','ComboboxItem'))return withWidth(<x.JollyComboBox label="Workspace">
      {options.map(v=><x.ComboboxItem id={v} key={v}>{v}</x.ComboboxItem>)}
    </x.JollyComboBox>)
    if (/^table(-2)?$/.test(slug) && has('Table','TableHeader','TableBody','Column','Row','Cell'))
      return withWidth(<x.Table aria-label="Project library">
        <x.TableHeader>{headings.map((v,i)=><x.Column key={v} isRowHeader={!i}>{v}</x.Column>)}</x.TableHeader>
        <x.TableBody>{records.map(([v,n])=><x.Row id={v} key={v}><x.Cell>{v}</x.Cell><x.Cell>{n}</x.Cell></x.Row>)}</x.TableBody>
      </x.Table>)
    if (/^list-box(-2)?$/.test(slug) && has('ListBox','ListBoxItem'))
      return withWidth(<x.ListBox aria-label="Workspace" selectionMode="single" defaultSelectedKeys={['Team']}>
        {options.map(v=><x.ListBoxItem id={v} key={v}>{v}</x.ListBoxItem>)}
      </x.ListBox>)
    if (slug==='grid-list' && has('GridList','GridListItem')) return withWidth(<x.GridList aria-label="Workspace">
      {options.map(v=><x.GridListItem key={v} id={v} textValue={v}>{v}</x.GridListItem>)}
    </x.GridList>)
    if(slug==='radio-group' && has('RadioGroup','Radio'))return <x.RadioGroup aria-label="Plan" defaultValue="Team">
      {options.map(v=><x.Radio value={v} key={v}>{v}</x.Radio>)}
    </x.RadioGroup>
    if(slug==='select' && has('JollySelect','SelectItem'))return withWidth(<x.JollySelect label="Workspace" defaultSelectedKey="Team">
      {options.map(v=><x.SelectItem id={v} key={v}>{v}</x.SelectItem>)}
    </x.JollySelect>)
    if (slug==='tag-group' && has('TagGroup','Tag','TagList'))return <x.TagGroup aria-label="Tags">
      <x.TagList>{options.map(v=><x.Tag id={v} key={v}>{v}</x.Tag>)}</x.TagList>
    </x.TagGroup>
    if(slug==='date-picker' && x.JollyDatePicker)return withWidth(<x.JollyDatePicker label="Date"/>)
    if(slug==='date-range-picker' && x.JollyDateRangePicker)return withWidth(<x.JollyDateRangePicker label="Range"/>)
    if(slug==='numberfield' && x.JollyNumberField)return withWidth(<x.JollyNumberField label="Quantity" defaultValue={3}/>)
    if(slug==='searchfield' && x.JollySearchField)return withWidth(<x.JollySearchField label="Search" placeholder="Find components"/>)
    if(slug==='timefield' && x.JollyTimeField)return withWidth(<x.JollyTimeField label="Time"/>)
    if(slug==='progress' && x.JollyProgressBar)return withWidth(<x.JollyProgressBar label="Progress" value={63}/>)
    if(slug==='meter' && x.JollyMeter)return withWidth(<x.JollyMeter label="Storage" value={65}/>)
    if(slug==='dialog' && has('Dialog','DialogOverlay','DialogContent','DialogTitle'))
      return <x.DialogOverlay defaultOpen isDismissable><x.DialogContent><x.Dialog>
        <x.DialogTitle>{heading}</x.DialogTitle><p>{detail}</p>
      </x.Dialog></x.DialogContent></x.DialogOverlay>
  }

  if ((/^(?:table|table-rows)$/.test(fam)||author==='wensity'&&slug==='data-table') && has('Table','TableHeader','TableHead','TableRow','TableCell','TableBody'))
    return withWidth(<x.Table>
      <x.TableHeader><x.TableRow>{headings.map(v=><x.TableHead key={v}>{v}</x.TableHead>)}</x.TableRow></x.TableHeader>
      <x.TableBody>{records.map(([v,n])=><x.TableRow key={v}><x.TableCell>{v}</x.TableCell><x.TableCell>{n}</x.TableCell></x.TableRow>)}</x.TableBody>
    </x.Table>)
  if (/^tabs(?:-more|-base|-subtle)?$/.test(fam)) {
    if(has('Tabs','TabsList','TabsTrigger','TabsContent'))return <x.Tabs defaultValue="Week">
      <x.TabsList>{group.map(v=><x.TabsTrigger key={v} value={v}>{v}</x.TabsTrigger>)}</x.TabsList>
      {group.map(v=><x.TabsContent key={v} value={v}>{v} · Activity</x.TabsContent>)}
    </x.Tabs>
    if(has('Tabs','TabList','Tab','TabPanel'))return withWidth(<x.Tabs defaultSelectedKey="Activity">
      <x.TabList aria-label="Library">{tabNames.map(v=><x.Tab key={v} id={v} value={v}>{v}</x.Tab>)}</x.TabList>
      {tabNames.map(v=><x.TabPanel key={v} id={v} value={v}>{v}</x.TabPanel>)}
    </x.Tabs>)
    if (has('Tabs','TabsList','TabItem','TabPanel'))return <x.Tabs defaultValue="Week">
      <x.TabsList>{group.map(v=><x.TabItem key={v} value={v}>{v}</x.TabItem>)}</x.TabsList>
      {group.map(v=><x.TabPanel value={v} key={v}>{v} · Activity</x.TabPanel>)}
    </x.Tabs>
    if(has('TabGroup','TabList','Tab','TabPanels','TabPanel'))
      return <x.TabGroup><x.TabList>{group.map(v=><x.Tab key={v}>{v}</x.Tab>)}</x.TabList>
        <x.TabPanels>{group.map(v=><x.TabPanel key={v}>{v} · Activity</x.TabPanel>)}</x.TabPanels></x.TabGroup>
  }

  if (fam==='accordion'||slug==='coss-accordion') {
    const A=x.GlassAccordion||x.Accordion,Item=x.GlassAccordionItem||x.AccordionItem
    const Trigger=x.GlassAccordionTrigger||x.AccordionTrigger
    const Panel=x.GlassAccordionContent||x.AccordionContent||x.AccordionPanel
    const Header=x.AccordionHeader||React.Fragment
    const base=!!x.AccordionPanel
    if([A,Item,Trigger,Panel].every(component))return withWidth(<A {...(base?{defaultValue:['0']}:{type:'single',collapsible:true,defaultValue:'0'})}>
      {sample.map(([v,text],i)=><Item key={v} value={String(i)}><Header><Trigger>{v}</Trigger></Header>
        <Panel>{text}</Panel></Item>)}
    </A>)
  }
  if (fam==='collapsible' && has('Collapsible','CollapsibleTrigger')) {
    const Panel=x.CollapsibleContent||x.CollapsiblePanel
    if(component(Panel))return withWidth(<x.Collapsible defaultOpen>
      <x.CollapsibleTrigger className={button}>Saved items</x.CollapsibleTrigger>
      <Panel>{records.map(([v,n])=><div key={v} className="flex justify-between border-b px-3 py-2">{v}<span>{n}</span></div>)}</Panel>
    </x.Collapsible>)
  }
  if (fam==='select' || slug==='select-morph') {
    const prefix=x.GlassSelect?'GlassSelect':x.MorphSelect?'MorphSelect':'Select'
    const [Select,Trigger,Value,Item]=['','Trigger','Value','Item'].map(k=>x[prefix+k])
    const Popup=x[prefix+'Content']||x[prefix+'Popup']
    if([Select,Trigger,Value,Popup,Item].every(component)){
      const base=x.SelectPopup||x.SelectButton
      return withWidth(<Select defaultValue="Team" {...(base?{items:itemData}:{})}>
        <Trigger className="w-full" aria-label="Workspace"><Value placeholder="Choose workspace"/></Trigger>
        <Popup>{options.map(v=><Item key={v} value={v}>{v}</Item>)}</Popup>
      </Select>)
    }
  }
  if (/^(?:combobox|autocomplete)$/.test(fam) || slug==='coss-autocomplete') {
    const prefix=x.Combobox?'Combobox':'Autocomplete'
    const [Combo,Input,Popup,List,Item]=['','Input','Popup','List','Item'].map(key=>x[prefix+key])
    if([Combo,Input,Popup,List,Item].every(component))return withWidth(<Combo items={options} defaultOpen={tile}>
      <Input placeholder="Search workspace" aria-label="Workspace"/><Popup>
        <List>{value=><Item value={value} key={value}>{value}</Item>}</List>
      </Popup></Combo>)
  }
  if (/^radio-group(?:-base)?$/.test(fam) && x.RadioGroup) {
    const Radio=x.RadioGroupItem||x.RadioItem
    if (author==='micka_design' && x.RadioItem)return <x.RadioGroup defaultValue="Week">
      {group.map((v,i)=><x.RadioItem key={v} value={v} label={v} index={i}/>)}
    </x.RadioGroup>
    if(component(Radio))return <x.RadioGroup defaultValue="Week" aria-label="Period">
      {group.map(v=><label key={v} style={row}><Radio value={v}/>{v}</label>)}
    </x.RadioGroup>
  }
  if (fam==='input-otp'||fam==='otp-input'||fam==='otp'){
    const Input=x.InputOTP||x.AnimatedInputOTP||x.GlassInputOTP
    const Group=x.InputOTPGroup||x.AnimatedInputOTPGroup||x.GlassInputOTPGroup
    const Slot=x.InputOTPSlot||x.AnimatedInputOTPSlot||x.GlassInputOTPSlot
    if([Input,Group,Slot].every(component))return <Input maxLength={4} defaultValue="82" aria-label="Code">
      <Group>{digits.map(i=><Slot index={i} key={i}/>)}</Group>
    </Input>
  }
  if (fam==='toggle-group' && ['shadcn','theorcdev'].includes(author) && has('ToggleGroup','ToggleGroupItem'))return <x.ToggleGroup type="single" defaultValue="Week" aria-label="Period">
    {group.map(v=><x.ToggleGroupItem value={v} key={v}>{v}</x.ToggleGroupItem>)}
  </x.ToggleGroup>
  if(fam==='toggle'&&x.Toggle&&['shadcn','theorcdev','wensity','cnippet-dev','coss.com'].includes(author))return <x.Toggle defaultPressed aria-label="Bold"><strong>Bold</strong></x.Toggle>
  if(fam==='switch'&&x.Switch&&['jshguo','sean0205','cnippet-dev'].includes(author))return <label style={row}><x.Switch defaultChecked/>Notifications</label>
  if (fam==='input-group'&&has('InputGroup','InputGroupAddon','InputGroupInput'))return withWidth(<x.InputGroup>
    <x.InputGroupAddon>https://</x.InputGroupAddon><x.InputGroupInput placeholder="example.com" aria-label="Website"/>
  </x.InputGroup>)
  if(fam==='number-field'&&has('NumberField','NumberFieldGroup','NumberFieldDecrement','NumberFieldIncrement','NumberFieldInput'))
    return <x.NumberField defaultValue={3} min={0}><x.NumberFieldGroup>
      <x.NumberFieldDecrement/><x.NumberFieldInput aria-label="Count"/><x.NumberFieldIncrement/>
    </x.NumberFieldGroup></x.NumberField>
  if (fam==='kbd'&&x.Kbd){
    const Group=x.KbdGroup||React.Fragment
    return <div style={row}><Group>{keys.map(v=><x.Kbd key={v}>{v}</x.Kbd>)}</Group>Open search</div>
  }
  if(fam==='item'&&has('Item','ItemContent','ItemTitle','ItemDescription'))return withWidth(<x.Item variant="outline">
    <x.ItemContent><x.ItemTitle>{heading}</x.ItemTitle><x.ItemDescription>{detail}</x.ItemDescription></x.ItemContent>
  </x.Item>)
  if(fam==='label'&&x.Label)return <x.Label>Email address</x.Label>
  if (fam==='toolbar'&&has('Toolbar','ToolbarButton'))return <x.Toolbar aria-label="Actions">
    {['Cut','Copy','Paste'].map(v=><x.ToolbarButton key={v}>{v}</x.ToolbarButton>)}
  </x.Toolbar>

  if (/^command(?:-menu-palette|-palette|-menu)?$/.test(fam)) {
    const prefix=x.Command?'Command':'CommandMenu'
    const [Root,Input,List,Group,Item]=['','Input','List','Group','Item'].map(key=>x[prefix+key])
    if([Root,Input,List,Group,Item].every(component))return withWidth(<Root aria-label="Actions">
      <Input placeholder="Find an action"/><List><Group heading="Actions">{actions.map(v=><Item key={v} value={v}>{v}</Item>)}</Group></List>
    </Root>)
  }
  if (/^(?:menu|dropdown-menu|context-menu)(?:-1)?$/.test(fam)) {
    const prefix=fam.startsWith('context')?'ContextMenu':x.Menu?'Menu':'DropdownMenu'
    const [Root,Trigger,Item]=['','Trigger','Item'].map(key=>x[prefix+key])
    const Popup=x[prefix+'Popup']||x[prefix+'Content']
    if ([Root,Trigger,Popup,Item].every(component))return <Root defaultOpen={tile&&prefix!=='ContextMenu'}>
      <Trigger className={button}>{prefix==='ContextMenu'?'Right-click here':'Actions'}</Trigger>
      <Popup>{actions.map(v=><Item key={v}>{v}</Item>)}</Popup>
    </Root>
  }
  if (/^menubar(?:-compact)?$/.test(fam) && has('Menubar','MenubarMenu','MenubarTrigger','MenubarContent','MenubarItem'))
    return <x.Menubar>{['File','Edit','View'].map(v=><x.MenubarMenu key={v}>
      <x.MenubarTrigger>{v}</x.MenubarTrigger>
      <x.MenubarContent>{actions.map(action=><x.MenubarItem key={action}>{action}</x.MenubarItem>)}</x.MenubarContent>
    </x.MenubarMenu>)}</x.Menubar>
  if (/^navigation-menu(?:-1)?$/.test(fam) && has('NavigationMenu','NavigationMenuList','NavigationMenuItem','NavigationMenuTrigger','NavigationMenuContent'))
    return <x.NavigationMenu><x.NavigationMenuList>{tabNames.map((v,i)=><x.NavigationMenuItem key={v}>
      <x.NavigationMenuTrigger>{v}</x.NavigationMenuTrigger>
      <x.NavigationMenuContent><div style={{padding:16,minWidth:180}}>{actions[i]}</div></x.NavigationMenuContent>
    </x.NavigationMenuItem>)}</x.NavigationMenuList></x.NavigationMenu>
  if (/^(?:popover|tooltip|hover-card)(?:-1)?$/.test(fam)) {
    const prefix=fam.startsWith('hover')?'HoverCard':fam==='tooltip'?'Tooltip':'Popover'
    const [Root,Trigger,Content]=['','Trigger','Content'].map(key=>x[prefix+key])
    const Provider=x[prefix+'Provider']||React.Fragment
    if([Root,Trigger,Content].every(component))return <Provider><Root defaultOpen={tile}>
      <Trigger className={button}>{prefix==='Popover'?'Project details':'Library'}</Trigger>
      <Content>{prefix==='Tooltip'?'Open your collection':detail}</Content>
    </Root></Provider>
  }

  if (/^(?:dialog|alert-dialog|drawer|sheet|drawer-base|center-morph-modal)$/.test(fam)){
    const prefix=fam==='sheet'?'Sheet':fam.startsWith('drawer')?'Drawer':fam==='alert-dialog'?'AlertDialog':
      fam==='center-morph-modal'?'CenterMorphModal':x.AnimatedDialog?'AnimatedDialog':'Dialog'
    const [Root,Trigger,Content,Title,Description,Header,Close]=['','Trigger','Content','Title','Description','Header','Close'].map(key=>x[prefix+key]||(!key&&author==='kevingirelli'&&slug==='sheet'?x.default:null))
    if([Root,Trigger,Content].every(component)){
      const H=Header||React.Fragment, T=Title||'h3', Text=Description||'p', Cancel=x.AlertDialogCancel||Close
      return <Root defaultOpen>
        <Trigger className={button}>{heading}</Trigger>
        <Content>
          <H><T>{heading}</T><Text>{detail}</Text></H>
          {Cancel&&<Cancel className={button}>Close</Cancel>}
        </Content>
      </Root>
    }
  }
  if (fam==='modal' && has('Modal','ModalTrigger','ModalBody','ModalContent'))return <x.Modal>
    <x.ModalTrigger>{heading}</x.ModalTrigger>
    <x.ModalBody><x.ModalContent>{detail}</x.ModalContent></x.ModalBody>
  </x.Modal>
  if (fam==='carousel' && has('Carousel','CarouselItem','CarouselContent','CarouselPrevious','CarouselNext'))
    return <div style={{width:'min(330px,64vw)'}}><x.Carousel><x.CarouselContent>
      {records.map(([label,n])=><x.CarouselItem key={label}>
        <div style={{height:144,display:'grid',placeContent:'center',textAlign:'center'}}><strong>{n}</strong>{label}</div>
      </x.CarouselItem>)}
    </x.CarouselContent><x.CarouselPrevious/><x.CarouselNext/></x.Carousel></div>
  if (fam==='pagination'){
    const prefix=x.GlassPagination?'GlassPagination':'Pagination'
    const [Root,Content,Item,Link]=['','Content','Item','Link'].map(k=>x[prefix+k])
    if([Root,Content,Item,Link].every(component))return <Root><Content>{[1,2,3].map(n=>
      <Item key={n}><Link href={'#page-'+n} isActive={n===2}>{n}</Link></Item>)}</Content></Root>
  }
  if (/^breadcrumbs?$/.test(fam) && has('Breadcrumb','BreadcrumbList','BreadcrumbItem','BreadcrumbLink','BreadcrumbPage','BreadcrumbSeparator'))
    return <x.Breadcrumb><x.BreadcrumbList>
      <x.BreadcrumbItem><x.BreadcrumbLink href="#home">Home</x.BreadcrumbLink></x.BreadcrumbItem>
      <x.BreadcrumbSeparator/><x.BreadcrumbItem><x.BreadcrumbPage>{entry}</x.BreadcrumbPage></x.BreadcrumbItem>
    </x.BreadcrumbList></x.Breadcrumb>
  if (fam==='empty' && has('Empty','EmptyHeader','EmptyTitle','EmptyDescription'))return withWidth(
    <x.Empty><x.EmptyHeader><x.EmptyTitle>No bookmarks yet</x.EmptyTitle>
      <x.EmptyDescription>Save a component to start a collection.</x.EmptyDescription>
    </x.EmptyHeader></x.Empty>)
  if (fam==='frame'&&has('Frame','FramePanel','FrameHeader','FrameTitle','FrameDescription'))
    return withWidth(<x.Frame><x.FrameHeader><x.FrameTitle>{entry}</x.FrameTitle><x.FrameDescription>Project overview</x.FrameDescription></x.FrameHeader>
      {records.map(([v,n])=><x.FramePanel key={v}>{v} · {n}</x.FramePanel>)}
    </x.Frame>)
  if(fam==='scroll-area'&&x.ScrollArea)return withWidth(<x.ScrollArea style={{height:170}}>
    {tabNames.concat(actions,options).map(v=><div key={v} className="border-b px-3 py-2">{v}</div>)}
  </x.ScrollArea>)
  if(fam==='slot'&&x.Slot)return <x.Slot>{trigger('Continue')}</x.Slot>
  return null
}
