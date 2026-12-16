import showcase from './preview-showcase.jsx'

// Sample content for primitives that ship without a demo. Call this only in
// the isolated preview, using the component and subcomponents from the entry.
export default function example({ React, exports: x, Component: C, name, slug, author, category, AstryxButton, AstryxAvatar }) {
  const row = { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }
  const panel = { width: 'min(340px, 88vw)' }
  const sample = showcase({ React, x, C, slug, author, category, panel, row })
  if (sample) return sample
  const bookmark = filled => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-4-7 4z" />
    </svg>
  )
  if (author === 'Astryxdesign') {
    switch (slug) {
      case 'astryx-button-group':
        return <C label="Clipboard">{['Cut', 'Copy', 'Paste'].map(label =>
          <AstryxButton label={label} key={label} variant="secondary" />)}</C>
      case 'astryx-button':
        return <div style={row}><C label="Cancel" variant="secondary" /><C label="Save changes" variant="primary" /></div>
      case 'astryx-toggle-button': {
        function Bookmark() {
          const [saved, setSaved] = React.useState(false)
          return <C label={saved ? 'Saved' : 'Save'} icon={bookmark(false)} pressedIcon={bookmark(true)}
            isPressed={saved} onPressedChange={setSaved} />
        }
        return <Bookmark />
      }
      case 'astryx-avatar-group':
        return <C>{['Alex Liu', 'Kim Lee', 'Jo Lin'].map(person => <AstryxAvatar key={person} name={person} />)}</C>
      case 'astryx-avatar':
        return <C name="Alex Liu" />
      case 'astryx-badge':
        return <div style={row}><C label="Draft" /><C label="Published" variant="success" /></div>
      case 'astryx-banner':
        return <div style={panel}><C title="Changes saved" description="Your team can now see this version." status="success" /></div>
      case 'astryx-blockquote':
        return <C>Good design is good business.</C>
      case 'astryx-breadcrumbs':
        return <C><x.BreadcrumbItem>Library</x.BreadcrumbItem><x.BreadcrumbItem isCurrent>Buttons</x.BreadcrumbItem></C>
      case 'astryx-aspect-ratio':
        return <div style={panel}><C ratio={16/9}><div style={{ ...row, background: 'var(--muted)', height: '100%' }}>16 ∶ 9</div></C></div>
    }
  }
  if (slug === 'floating-action-panel' && x.FloatingActionPanelRoot) {
    return <x.FloatingActionPanelRoot>{({ closePanel }) => <>
      <x.FloatingActionPanelTrigger title="Quick actions" mode="actions">＋ Quick actions</x.FloatingActionPanelTrigger>
      <x.FloatingActionPanelContent>
        <x.FloatingActionPanelButton onClick={closePanel}>Add bookmark</x.FloatingActionPanelButton>
        <x.FloatingActionPanelButton onClick={closePanel}>Close</x.FloatingActionPanelButton>
      </x.FloatingActionPanelContent>
    </>}</x.FloatingActionPanelRoot>
  }
  if (author === 'aakashmehra' && slug === 'liquid-glass-button') {
    return <div style={{ ...row, width: '100vw', minHeight: '100vh', background: 'linear-gradient(130deg, #113160, #7cbdff 50%, #24418c 51%, #102961)' }}>
      <C style={{ padding: '16px 38px', fontSize: 20, fontWeight: 600, color: 'white' }}>Home</C>
    </div>
  }
  if (author === 'aakashmehra' && slug === 'retro-slide-to-unlock') {
    // The screen needs an explicitly sized parent when the phone bezel is off.
    return <div style={{ width: 'min(100vw, 372px)', height: 'min(100dvh, 560px)', overflow: 'hidden', borderRadius: 20 }}>
      <C device="none" className="h-full w-full" />
    </div>
  }
  if (slug === 'tilt-card' && x.InteractiveTiltCard) {
    return <div style={{ width: 'min(78vw, 55vh, 300px)', aspectRatio: '4/5' }}><x.InteractiveTiltCard /></div>
  }
  if (slug === 'iso-card' && x.IsoCard) {
    return <x.IsoCard style={panel}>
      <x.IsoCardHeader>
        <x.IsoCardTitle>Design review</x.IsoCardTitle>
        <x.IsoCardDescription>Wednesday, 10:00 – 10:30</x.IsoCardDescription>
      </x.IsoCardHeader>
      <x.IsoCardFooter>Studio 03 · 4 guests</x.IsoCardFooter>
    </x.IsoCard>
  }
  if (slug === 'a11y-label') {
    return <div style={{ width: 'min(260px, 88vw)' }}>
      <C required htmlFor="email">Email address</C>
      <input id="email" type="email" required placeholder="name@example.com"
        style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid var(--border)' }} />
    </div>
  }
  const sizes = ['Small', 'Medium', 'Large'].map(label => ({ label, value: label.toLowerCase() }))
  if (slug === 'a11y-radio') {
    function ChooseSize() {
      const [value, setValue] = React.useState('medium')
      return <C name="size" label="Size" value={value} options={sizes} onChange={e => setValue(e.target.value)} />
    }
    return <>
      <style>{'.form-radio-group{display:flex;gap:20px;margin-top:10px}.form-radio{margin-right:6px}.form-radio-option{display:flex;align-items:center}'}</style>
      <ChooseSize />
    </>
  }
  if (slug === 'book-slider' && author === 'aarispathan15') {
    return <div style={{ width: 740, maxWidth: '100vw' }}>
      <style>{'.page-content{display:grid;place-items:center;height:100%;padding:24px;background:white;border:1px solid var(--border);text-align:center}.pokemon-container img{height:220px;margin:auto}.pokemon-name{font-weight:600}.pokemon-type{margin:0 6px;color:var(--muted-foreground)}'}</style>
      <C />
    </div>
  }
  if (slug === 'iso-slider') return <div style={panel}><C aria-label="Volume" ticks step={5} defaultValue={[65]} /></div>
  if (slug === 'iso-toggle-group' && x.IsoToggleGroupItem) {
    return <C type="single" defaultValue="medium" aria-label="Size">
      {sizes.map(({ value, label }) => <x.IsoToggleGroupItem key={value} value={value}>{label}</x.IsoToggleGroupItem>)}
    </C>
  }
  if (slug === 'keys' && x.KeysRoot && x.KeysKey) {
    return <x.KeysRoot aria-label="Keyboard" style={{ ...panel, height: 128 }} range={[60, 72]}>
      <style>{'[data-white],[data-black]{border:1px solid var(--border);border-radius:0 0 6px 6px;background:white}[data-black]{background:var(--primary);height:60%}[data-pressed],[data-held]{background:var(--color-chart-1)}'}</style>
      {Array.from({ length: 13 }, (_, i) => <x.KeysKey key={i} note={60 + i} />)}
    </x.KeysRoot>
  }
  if (author === 'adobe') {
    switch (slug) {
      case 'aria-css-checkboxgroup':
        return <C label="Notifications" defaultValue={['Mentions', 'Replies']}>
          {['Mentions', 'Replies', 'Updates'].map(value => x.Checkbox
            ? <x.Checkbox key={value} value={value}>{value}</x.Checkbox>
            : <label key={value}><input type="checkbox" value={value} defaultChecked={value !== 'Updates'} /> {value}</label>)}
        </C>
      case 'aria-css-searchfield': return <C label="Search" placeholder="Find a component" />
      case 'aria-css-switch':
      case 'tailwind-switch': return <C defaultSelected>Notifications</C>
      case 'colorfield': return <C label="Accent color" defaultValue="#246BFE" />
    }
  }
  if (author === 'ai2' && category === 'forms') {
    switch (slug) {
      case 'input-group-glass':
      case 'input-group-tone': return <div style={panel}><C placeholder="Search components" /></div>
      case 'input-otp-glass':
      case 'inputs-otp': return <C defaultValue="624" />
      case 'slider-marks':
      case 'slider-minimal': return <div style={panel}><C /></div>
    }
  }
  const ranges = ['Day', 'Week', 'Month', 'Year']
  if (x.SegmentedControl && x.SegmentedControlItem) {
    return <x.SegmentedControl aria-label="Range" defaultSelectedKeys={['Week']} selectionMode="single">
      {ranges.map(id => <x.SegmentedControlItem key={id} id={id}>{id}</x.SegmentedControlItem>)}
    </x.SegmentedControl>
  }
  if (slug === 'segmented' && C?.Item) return <C defaultId="Week">{ranges.map(id => <C.Item id={id} key={id}>{id}</C.Item>)}</C>
  if (slug === 'partition-bar' && x.PartitionBarSegment) {
    return <div style={panel}><C>
      {[['Web', 55, 'default'], ['iOS', 25, 'secondary'], ['Android', 20, 'muted']].map(([label, num, variant]) =>
        <x.PartitionBarSegment key={label} num={num} variant={variant}>
          <x.PartitionBarSegmentTitle>{label}</x.PartitionBarSegmentTitle>
          <x.PartitionBarSegmentValue>{num}%</x.PartitionBarSegmentValue>
        </x.PartitionBarSegment>)}
    </C></div>
  }
  if (category === 'buttons') {
    switch (slug) {
      case 'motion-button': return <C label="Get started" />
      case 'css-togglebutton': return <C>Bookmark</C>
      case 'iso-button': return <C variant="solid" size="lg">Press me</C>
      case 'animated-theme-toggle-button': return <C type="horizontal" />
      case 'expand-button': return <C label="Save" icon={bookmark(false)} />
      case 'morph-button': return <C onAction={() => new Promise(resolve => setTimeout(resolve, 800))}>Save changes</C>
      case 'copy-button': return <C content="Swan UI" text="Swan UI" />
      case 'key': return <C>Enter</C>
      case 'button':
        if (author === 'beratberkayg') return <C title="Saved" subtitle="Open bookmarks" icon={bookmark(false)} />
    }
    if (x.Button === C || name === 'Button' || /^(tailwind-button|buttons-ripple|venom-button|metal-button|sheen-pill-button|three-d-button|fz-button|fancy-button|ripple)$/.test(slug)) {
      return <C>Continue</C>
    }
  }
  if (slug === 'code-block' && author === '0xuser64bit') return <C language="tsx" filename="App.tsx" code={'export function App() {\n  return <Button>Save</Button>\n}'} />
  if (slug === 'shimmering-text') return <C text="Thinking…" style={{ fontSize: 24 }} />
  if (x.Tabs && x.TabsList && x.TabsTrigger && x.TabsContent && slug === 'tabs') {
    return <x.Tabs defaultValue="Week"><x.TabsList>{ranges.map(value =>
      <x.TabsTrigger key={value} value={value}>{value}</x.TabsTrigger>)}</x.TabsList></x.Tabs>
  }
  if (slug === 'accordion' && x.Accordion && x.AccordionItem && x.AccordionTrigger && x.AccordionContent) {
    return <div style={panel}><x.Accordion type="single" collapsible defaultValue="Library">
      {[['Library', 'Browse components by category.'], ['Bookmarks', 'Find your saved components.']].map(([label, text]) =>
        <x.AccordionItem key={label} value={label}>
          <x.AccordionTrigger>{label}</x.AccordionTrigger><x.AccordionContent>{text}</x.AccordionContent>
        </x.AccordionItem>)}
    </x.Accordion></div>
  }
  if (slug === 'card' && x.Card && x.CardHeader && x.CardTitle && x.CardDescription) {
    return <div style={panel}><x.Card><x.CardHeader>
      <x.CardTitle>Bookmarks</x.CardTitle><x.CardDescription>12 components in your library</x.CardDescription>
    </x.CardHeader></x.Card></div>
  }
  if (slug === 'input' && x.Input) return <div style={panel}><x.Input placeholder="Search components" /></div>
  if (slug === 'checkbox' && x.Checkbox) return <label style={row}><x.Checkbox defaultChecked />Remember me</label>
  if (slug === 'switch' && x.Switch) return <label style={row}><x.Switch defaultChecked />Notifications</label>
  if (slug === 'badge' && x.Badge) return <x.Badge>New</x.Badge>
  return null
}
