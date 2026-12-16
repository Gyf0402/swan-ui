// Demo data for *required* input properties. This module runs in the isolated
// document only. Source files, editor imports and AI prompts are untouched.
import React,{useState} from 'react'

const colors=['#3267ea','#139f90','#e15227','#713fbd','#d58612','#db5e99','#344765']
const labels=['Overview','Projects','Activity','Bookmarks','Settings','Team','Archive']
const people=['Alex Kim','Mina Park','Kai Lin','Tara Miles','Sam Chen','Lisa Scott','Yu Wang']
const counts=[62,48,78,36,54,83,60]
const series=['Jan','Feb','Mar','Apr','May','Jun','Jul']
const noop=()=>{}
const images=new Map()
function sampleImage(i){
  if(images.has(i))return images.get(i)
  const c=colors[i%colors.length],next=colors[(i+2)%colors.length]
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="720" height="510" viewBox="0 0 720 510"><defs>'+
    '<linearGradient id="a" x2="1" y2="1"><stop stop-color="'+c+'"/><stop offset=".59" stop-color="'+next+'"/><stop offset="1" stop-color="#17192f"/></linearGradient>'+
    '<radialGradient id="b"><stop stop-color="white"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>'+
    '<rect width="720" height="510" fill="url(#a)"/><ellipse cx="'+(140+i*45)+'" cy="120" rx="420" ry="335" fill="url(#b)" opacity=".83"/>'+
    '<g transform="rotate('+(i*35-25)+' 360 255)" fill="none" stroke="#fff" stroke-opacity=".46">'+
    Array.from({length:22},(_,j)=>'<ellipse cx="'+(352+j*8)+'" cy="'+(210+j*2)+'" rx="'+(204-j*3)+'" ry="'+(154-j*4)+'" transform="rotate('+j*3+' 355 240)"/>').join('')+
    '</g></svg>'
  const url='data:image/svg+xml,'+encodeURIComponent(svg)
  images.set(i,url)
  return url
}
function Glyph(props){
  return <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" className={props?.className} aria-hidden>
    <path d="m12 2 2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5Z"/>
  </svg>
}
function sample(k,type,i,meta,depth=0){
  const key=k.toLowerCase()
  const n=i%7
  if(depth>5)return labels[n]
  if(typeof type==='string'&&type.startsWith('='))return type.slice(1)
  if(type==='fn'||/^on[A-Z]/.test(k))return noop
  if(type==='glyph')return Glyph
  // ReactNode props must stay renderable elements, even when their name looks
  // like media. Passing a long image URL as a logo string can stretch a whole
  // layout to tens of thousands of pixels.
  if(type==='element'){
    if(/image|picture|avatar|photo/.test(key))return <img src={sampleImage(i)} alt="" style={{width:44,height:44,borderRadius:12,objectFit:'cover'}}/>
    if(/logo|brand|mark/.test(key))return <span style={{display:'inline-flex',alignItems:'center',gap:8,fontWeight:650}}><Glyph/>Swan UI</span>
    if(/icon|glyph/.test(key))return <Glyph/>
    return <span>{/trigger|button|action/.test(key)?'Continue':'Explore Swan UI'}</span>
  }
  if(key==='currency'||key==='code'&&/currency|wallet/.test(meta.slug))return ['USD','EUR','JPY','CNY','GBP','AUD','CHF'][n]
  if(key==='flag'&&/currency/.test(meta.slug))return ['US','EU','JP','CN','GB','AU','CH'][n]
  if(key==='navitems')return labels.slice(0,4).map(label=>({label,href:'#',children:[]}))
  if(key==='socials')return {}
  if(key==='datakey')return 'value'
  if(key==='namekey')return 'name'
  if(key==='input'&&type==='?')return {query:'button',category:'components'}
  if(key==='styles'&&type==='?')return {opacity:{from:0.35,to:1}}
  if((key==='chartconfig'||key==='config')&&type==='?'&&/chart/.test(meta.slug))return {value:{label:'Views',color:colors[0]}}
  if(key==='containerref'&&type==='?')return {current:document.getElementById('stage')}
  if(type==='date')return new Date(2026,4,i+4)
  if(type==='?'&&key==='defaultopen')return true
  if(type==='bool')return /open|active|show|visible|enabled|checked|expanded|playing/.test(key)?n===0:false
  const numeric=type==='num'
  if(numeric||type==='?'&&/^(index|count|total|percent|rating|current|step|progress)$/.test(key)){
    if(/index|active|selected|current|^min$/.test(key))return 0
    if(key==='id')return n+1
    if(key==='max')return 100
    if(/rating|count|precision|columns|rows|^step$|^speed$/.test(key))return 4
    if(key==='longitude')return 121
    if(key==='latitude')return 31
    if(/duration|delay|opacity/.test(key))return .6
    if(/size|radius/.test(key))return 32
    if(/width|height/.test(key))return key==='width'?320:210
    return counts[n]
  }
  if(type==='?'&&key==='logos')return ['Swan','Studio','Gallery','Type','Motion']
  if(type==='?'&&key==='options'&&meta.slug==='segmented-control')return ['Day','Week','Month']
  if(Array.isArray(type)||type==='?'&&/^(items|options|data|features|cards|slides|quotes|words|images|columns|rows|steps|tabs|links|logos|values|tasks|tags|testimonials|messages|avatars|suggestions|lines)$/.test(key)){
    if(depth>2)return []
    const subtype=type[0]
    const dimension=['words','items','tags','slides','tabs','options','testimonials','images','links'].includes(key)?4:key==='columns'?3:6
    return Array.from({length:dimension},(_,j)=>{
      if(subtype&&subtype!=='?')return sample(k,subtype,j,meta,depth+1)
      if(key==='suggestions'||key==='lines'||key==='words'||key==='tags'||key==='values')return labels[j]
      if(key==='images'||key==='avatars')return sampleImage(j)
      if(key==='columns')return {key:['name','status','value'][j],accessorKey:['name','status','value'][j],header:['Name','Status','Value'][j]}
      return {id:String(j+1),label:labels[j],title:labels[j],text:labels[j],value:counts[j],date:series[j],
        name:key==='data'?series[j]:people[j],color:colors[j],src:sampleImage(j),image:sampleImage(j),alt:labels[j],
        content:labels[j],description:'Resource '+(j+1),href:'#',status:'active',onClick:noop}
    })
  }
  if(type&&typeof type==='object'){
    return Object.fromEntries(Object.entries(type).map(([key,t])=>[key,sample(key,t,i,meta,depth+1)]))
  }
  if(key==='children'){
    if(/(?:^|-)(?:input|textarea|image|switch|checkbox|radio|progress|spinner|loader|separator|skeleton|handle)(?:$|-)/.test(meta.slug)&&!/(?:group|chat-|trail|label)/.test(meta.slug))return undefined
    if(/marquee|carousel|tabs|group|stack|grid|list/.test(meta.slug))return labels.slice(0,4).map(label=><span key={label} style={{padding:12}}>{label}</span>)
    if(/link|nav/.test(meta.slug))return 'Open library'
    if(/chat|input|message/.test(meta.slug))return 'Find a glass button'
    if(/badge|tag|status/.test(meta.slug))return 'New'
    return /button|trigger|action/.test(meta.slug)?'Continue':'Explore Swan UI'
  }
  if(/icon|glyph/.test(key))return type==='text'?'star':<Glyph/>
  if(/^(image|images|urlimage|picture|avatar|cover|img|src|poster|photo|logo|portrait|thumbnail|backgroundimage|banner)(src|url)?$/.test(key))return sampleImage(n)
  if(/href|^url$|link/.test(key))return '#'
  if(/color|fill|stroke/.test(key))return colors[n]
  if(key==='path')return 'M 0 115 Q 142 8 260 96 T 520 85'
  if(/email/.test(key))return 'hello@example.com'
  if(/month|date|time/.test(key))return '2026-06-0'+(n+1)
  if(/status|state/.test(key))return 'active'
  if(/id$|^key$/.test(key))return String(i+1)
  if(/author|user|name|people/.test(key))return people[n]
  if(/description|summary|subtitle|details|message|body|quote/.test(key))return 'A collection of UI components and interactions.'
  if(key==='placeholder')return 'Search components'
  if(/text|title|label|content|caption|words|items|tags|options|^value$/.test(key))return depth?labels[n]:key==='value'?'1':key==='text'?'Swan UI':meta.title
  if(/classname|style|ref|sizes|variant|theme|class/.test(key))return undefined
  return type==='text'||type==='element'?labels[n]:undefined
}

// Extra arguments for registry exports whose example was not part of the
// package. Always mount the author's component, never a surrogate.
function ShaderControls({Controls,Scene}) {
  const [settings,set]=useState({hue:232,speed:.72,warp:.19,zoom:1.8,noise:.34,brightness:1.1})
  return <div style={{position:'relative',width:'100%',height:'100dvh'}}>
    <Scene {...settings}/>
    <Controls params={settings} onParamChange={key=>event=>{
      const value=Number(event?.target?.value??event)
      if(Number.isFinite(value))set(s=>({...s,[key]:value}))
    }}/>
  </div>
}
function Tabs({Component}){
  const options=['Day','Week','Month']
  const [value,set]=useState(options[1])
  return <Component value={value} options={options} onChange={set}/>
}
export function usage({Component:C,slug,author,exports:x}){
  if(author==='dhileepkumargm'){
    if(slug==='liquid-crystal'&&x.ControlsPanel&&x.InteractiveShader){
      return <ShaderControls Controls={x.ControlsPanel} Scene={x.InteractiveShader}/>
    }
    if(slug==='liquid-metal-vortex')return <C shaderProps={{hue:220,complexity:4,speed:.4}}
      title="Swan UI" description="Design in motion" ctaButtons={[{label:'Components',text:'Components',href:'#',primary:true},{label:'Examples',text:'Examples',href:'#'}]}/>
    if(slug==='community-testimonial'||slug==='habit-faq-scroller'){
      const faq=slug==='habit-faq-scroller'
      const entries=labels.slice(0,3).map((title,n)=>({id:'card-'+n,authorName:people[n],authorTitle:title,
        avatarUrl:sampleImage(n),quote:['I keep my favorite components in one collection.','I can test the interaction before I use it.','I start with an example and adjust it in the editor.'][n],
        question:['How do I save a component?','Can I edit a project?','Where is the preview?'][n],
        answer:['Use the bookmark button.','Open the editor in your workspace.','Choose a component from the library.'][n]}))
      return <C data={{title:faq?'Questions':'From the studio',heading:faq?'Questions':'From the studio',subtitle:'Swan UI',
        rows:[{id:'sample',speed:'32s',direction:'left',faqItems:entries,testimonials:entries}]}}/>
    }
  }
  if(author==='halaska-studio'&&slug==='segmented-control')return <Tabs Component={C}/>
  if(author==='dhxwhy'&&slug==='live-notification-feed')return <div style={{width:'min(94vw,460px)'}}><C items={people.slice(0,3).map((from,i)=>({
    kind:'message',id:'n-'+i,app:'Studio',title:labels[i],from,time:i+1+'m',text:['Ready for review','New version uploaded','See the updated gallery'][i]
  }))}/></div>
  if(author==='dhxwhy'&&slug==='metro-map-gallery')return <C items={labels.slice(0,5).map((title,n)=>({id:'s-'+n,title,image:sampleImage(n),line:0}))}/>
  if(slug==='star-rating'&&x.StarRating)return <x.StarRating defaultValue={4}/>
  if(slug==='dorpdown-navigation'&&x.DropdownNavigation)return <C navItems={labels.slice(0,4).map(label=>({label,href:'#',children:[],items:[]}))}/>
  if(slug==='input'&&author==='berlix')return <C label="Project name" value="Swan UI" readOnly/>
  if(author==='corr'&&/^(?:area|pie)-chart$/.test(slug)){
    const chartConfig={value:{label:'Views',color:colors[0]}}
    const data=series.map((name,i)=>({name,value:counts[i],date:'2026-0'+(i+1)+'-01',fill:colors[i]}))
    return <div style={{width:'min(88vw,620px)'}}><C data={data} dataKey="value" nameKey="name" chartConfig={chartConfig}/></div>
  }
  if(author==='rudrodip'&&slug==='async-select')return <div style={{width:'min(80vw,330px)'}}>
    <C fetcher={async query=>labels.filter(s=>s.toLowerCase().includes((query||'').toLowerCase()))}
      value="" onChange={noop} getOptionValue={s=>s} getDisplayValue={s=>s} renderOption={s=>s}
      label="Collection" placeholder="Search collection"/>
  </div>
  if(author==='designali-in'&&slug==='highlighter'&&x.HighlightGroup&&x.Highlighter)return <x.HighlightGroup>
    <x.Highlighter><div style={{padding:32}}>Explore components</div></x.Highlighter></x.HighlightGroup>
}
export function demoFields(schema,meta){
  return Object.fromEntries(Object.entries(schema).map(([k,v])=>[k,sample(k,v,0,meta)]).filter(([,v])=>v!==undefined))
}
export function InteractiveSample({Component,fields}){
  const [props,update]=useState(fields)
  const handlers={}
  for(const k of Object.keys(fields)){
    if(!/^on[A-Z]/.test(k))continue
    const value=k.slice(2).replace(/Change$/,'').replace(/^./,s=>s.toLowerCase())
    const key=[value,k==='onChange'?'value':null,k==='onOpenChange'?'isOpen':null,k==='onSelect'?'selected':null].find(v=>v&&Object.hasOwn(fields,v))
    if(!key)continue
    handlers[k]=e=>{
      const v=e?.target?(e.target.type==='checkbox'?e.target.checked:e.target.value):e
      if(typeof v===typeof fields[key]&&['number','string','boolean'].includes(typeof v))update(p=>({...p,[key]:v}))
    }
  }
  return <Component {...props} {...handlers}/>
}
