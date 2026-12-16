// Examples for packages whose registry entries only re-export primitives.
// All elements belong to the item or to the package it actually imports.
export function exampleExtra({ React, exports: x, Component: C, slug, author, useAnimationControls }) {
  const panel = { width:'min(300px, 82vw)' }
  const row = { display:'flex', alignItems:'center', justifyContent:'center', gap:12, flexWrap:'wrap' }
  const period = ['Day','Week','Month']
  if (author==='alan-crts' && slug==='icon-picker') return <x.IconPicker defaultValue="bookmark" />
  if (author==='bankkroll' && slug==='file-viewer') {
    const component = {name:'Example',version:'1.0.0',files:[
      {path:'src/App.tsx',content:'export function App() {\n  return <button>Continue</button>\n}'},
      {path:'src/styles.css',content:'button { border-radius: 12px }'},
    ]}
    return <div style={{width:'95vw',height:'82dvh'}}><C component={component} /></div>
  }
  if (author==='aymanch-03' && slug==='authentication-modal') {
    function Modal() {
      const [open,setOpen]=React.useState(false)
      const controls=useAnimationControls()
      return <x.Component installedWallets={[]} uninstalledWallets={[]} open={open} onOpenChange={setOpen}
        onConnect={()=>setOpen(false)} controls={controls}/>
    }
    return <Modal />
  }
  if (author==='antdesign') {
    if (slug==='button-ant') return <div style={{width:'min(520px,94vw)'}}>
      <style>{'.ant-flex { justify-content: center }'}</style><C />
    </div>
    if (slug==='float-button') return <>
      <style>{'.ant-float-btn { position:relative!important; inset:auto!important }'}</style><C />
    </>
  }
  if (author==='hero_ui') {
    switch (slug) {
      case 'heroui-button': return <div style={row}><C variant="secondary">Cancel</C><C>Save changes</C></div>
      case 'heroui-button-group': return <C variant="secondary" aria-label="Edit">{['Cut','Copy','Paste'].map(text=><x.Button key={text}>{text}</x.Button>)}</C>
      case 'heroui-toggle-button': return <C defaultSelected>Follow</C>
      case 'heroui-close-button': return <C aria-label="Close" />
      case 'heroui-toolbar': return <C aria-label="Text style">
        <x.ToggleButton defaultSelected><b>Bold</b></x.ToggleButton>
        <x.ToggleButton><i>Italic</i></x.ToggleButton>
        <x.ToggleButton><u>Underline</u></x.ToggleButton>
      </C>
      case 'heroui-tooltip': return <C><C.Trigger><x.Button>Hover me</x.Button></C.Trigger><C.Content>Save to library</C.Content></C>
      case 'heroui-input': return <div style={panel}><C aria-label="Email" placeholder="name@example.com" /></div>
      case 'heroui-label': return <C isRequired>Email address</C>
      case 'heroui-description': return <x.Description>Use your work email address.</x.Description>
      case 'heroui-field-error': return <C isInvalid>Enter a valid email address.</C>
      case 'heroui-form': return <C style={panel} onSubmit={event=>event.preventDefault()}><input type="email" required placeholder="name@example.com" aria-label="Email" /><button>Subscribe</button></C>
      case 'heroui-input-group': return <div style={panel}><C><C.Prefix>https://</C.Prefix><C.Input placeholder="example.com" aria-label="URL" /></C></div>
      case 'heroui-input-otp': return <C maxLength={4} defaultValue="82" aria-label="Code"><C.Group>{[0,1,2,3].map(i=><C.Slot index={i} key={i}/>)}</C.Group></C>
      case 'heroui-number-field': return <C aria-label="Count" defaultValue={3} minValue={1}><C.Group><C.DecrementButton/><C.Input/><C.IncrementButton/></C.Group></C>
      case 'heroui-search-field': return <div style={panel}><C aria-label="Search"><C.Group><C.SearchIcon/><C.Input placeholder="Search library"/><C.ClearButton/></C.Group></C></div>
      case 'heroui-text-area': return <div style={panel}><C aria-label="Notes" placeholder="Write a note…" /></div>
      case 'heroui-switch': return <C defaultSelected><C.Control><C.Thumb/></C.Control><C.Content>Notifications</C.Content></C>
      case 'heroui-slider': return <div style={panel}><C aria-label="Level" defaultValue={70}><C.Track><C.Fill/><C.Thumb/></C.Track></C></div>
      case 'heroui-meter':
      case 'heroui-progress-bar': return <div style={panel}><C aria-label="Progress" value={62}><C.Output/><C.Track><C.Fill/></C.Track></C></div>
      case 'heroui-alert': return <div style={panel}><C status="success"><C.Indicator/><C.Content><C.Title>Saved to library</C.Title><C.Description>Your changes are up to date.</C.Description></C.Content></C></div>
      case 'heroui-accordion': return <div style={panel}><C defaultExpandedKeys={['updates']}>
        <C.Item id="updates"><C.Heading><C.Trigger>Notifications<C.Indicator/></C.Trigger></C.Heading><C.Panel><C.Body>Receive a weekly summary.</C.Body></C.Panel></C.Item>
      </C></div>
      case 'heroui-separator': return <div style={panel}><C /></div>
      case 'heroui-scroll-shadow': return <C style={{...panel,height:125}}>{period.concat(['Quarter','Year']).map(text=><p key={text} style={{padding:10}}>{text}</p>)}</C>
      case 'heroui-avatar': return <x.Avatar><x.AvatarFallback>JL</x.AvatarFallback></x.Avatar>
      case 'heroui-badge': return <x.Badge><x.BadgeAnchor>Inbox</x.BadgeAnchor><x.BadgeLabel>3</x.BadgeLabel></x.Badge>
      case 'heroui-breadcrumbs': return <x.Breadcrumbs>{['Home','Library','Saved'].map(text=><x.BreadcrumbItem key={text}>{text}</x.BreadcrumbItem>)}</x.Breadcrumbs>
      case 'heroui-chip': return <div style={row}><x.Chip>Draft</x.Chip><x.Chip color="success">Published</x.Chip></div>
      case 'heroui-card': return <x.Card style={panel}><x.CardHeader><x.CardTitle>Project library</x.CardTitle><x.CardDescription>12 saved components</x.CardDescription></x.CardHeader></x.Card>
      case 'heroui-checkbox': return <x.Checkbox defaultSelected><x.Checkbox.Control><x.Checkbox.Indicator/></x.Checkbox.Control><x.Label>Remember me</x.Label></x.Checkbox>
      case 'heroui-color-swatch': return <div style={row}>{['#8344db','#2585ed','#43bf77'].map(color=><x.ColorSwatch key={color} color={color}/>)}</div>
      case 'heroui-color-slider': return <div style={panel}><C channel="hue" colorSpace="hsb" defaultValue="#3986fa" aria-label="Hue"><C.Track><C.Thumb/></C.Track></C></div>
      case 'heroui-color-area': return <C defaultValue="#3986fa" aria-label="Color"><C.Thumb/></C>
      case 'heroui-list-box': return <div style={panel}><C aria-label="Period" selectionMode="single" defaultSelectedKeys={['Week']}>{period.map(item=><C.Item key={item} id={item}>{item}</C.Item>)}</C></div>
    }
  }
  if (author==='reshaped') {
    switch (slug) {
      case 'reshaped-button': return <div style={row}><C variant="outline">Cancel</C><C color="primary">Save changes</C></div>
      case 'reshaped-toggle-button': return <C defaultChecked selectedColor="primary">Bookmark</C>
      case 'reshaped-toggle-button-group': return <C defaultValue={['Week']} selectedColor="primary">{period.map(value=><x.ToggleButton key={value} value={value}>{value}</x.ToggleButton>)}</C>
      case 'reshaped-badge': return <div style={row}><C>Draft</C><C color="positive">Published</C></div>
      case 'reshaped-avatar': return <C initials="JL" size={12} />
      case 'reshaped-checkbox': return <C name="remember" defaultChecked>Remember me</C>
      case 'reshaped-switch': return <C name="notify" defaultChecked>Notifications</C>
      case 'reshaped-radio': return <div style={row}>{period.map(item=><C name="period" key={item} value={item} defaultChecked={item==='Week'}>{item}</C>)}</div>
      case 'reshaped-alert': return <div style={panel}><C color="positive" title="Saved to library">Your changes are up to date.</C></div>
      case 'reshaped-card': return <div style={panel}><C><strong>Project library</strong><p>12 saved components</p></C></div>
      case 'reshaped-link': return <C href="#library">Browse components</C>
      case 'reshaped-text-field': return <div style={panel}><C name="email" placeholder="name@example.com" /></div>
      case 'reshaped-number-field': return <div style={panel}><C name="quantity" defaultValue={2} min={1} /></div>
      case 'reshaped-pin-field': return <C name="pin" valueLength={4} defaultValue="82" />
      case 'reshaped-text-area': return <div style={panel}><C name="notes" placeholder="Write a note…" /></div>
      case 'reshaped-divider': return <div style={panel}><C /></div>
      case 'reshaped-slider': return <div style={panel}><C name="level" min={0} max={100} defaultValue={68} /></div>
      case 'reshaped-pagination': return <C total={9} defaultPage={3} />
      case 'reshaped-progress-bar': return <div style={panel}><C value={64} max={100} ariaLabel="Upload" /></div>
      case 'reshaped-progress-indicator': return <C total={5} activeIndex={2} />
      case 'reshaped-breadcrumbs': return <C>{['Home','Library','Saved'].map(item=><C.Item key={item}>{item}</C.Item>)}</C>
      case 'reshaped-menu-item': return <div style={panel}><C selected>Bookmarks</C><C>Recents</C></div>
      case 'reshaped-tabs': return <C defaultValue="Week"><C.List>{period.map(item=><C.Item value={item} key={item}>{item}</C.Item>)}</C.List></C>
      case 'reshaped-table': return <div style={panel}><C><C.Head><C.Row><C.Heading>Name</C.Heading><C.Heading>Count</C.Heading></C.Row></C.Head><C.Body><C.Row><C.Cell>Bookmarks</C.Cell><C.Cell>12</C.Cell></C.Row></C.Body></C></div>
    }
  }
  if (author==='dillionverma' && slug==='script-copy-button') {
    return <C codeLanguage="bash" lightTheme="github-light" darkTheme="github-dark" commandMap={{npm:'npm install motion',pnpm:'pnpm add motion'}}/>
  }
  return null
}
