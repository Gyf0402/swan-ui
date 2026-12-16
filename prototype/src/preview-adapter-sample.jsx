// Relational props, File objects and nested trigger components cannot be
// inferred from the names of the entry's typed fields alone. Use them only
// in labelled sandbox demos. All visible controls are the authors' exports.
import {useState} from 'react'
import {demoFields} from './preview-samples.jsx'

const chartProps={
  title:'Weekly visits',
  x:'day',
  series:[{key:'web',label:'Web'},{key:'mobile',label:'Mobile'}],
  data:['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map((day,i)=>({
    day,web:[54,28,52,45,67,45,52][i],mobile:[34,41,38,25,20,25,30][i],
  })),
}

const actions=[
  {label:'New project',detail:'Import a design brief',kind:'trigger'},
  {label:'Find components',detail:'Match UI patterns',kind:'agent'},
  {label:'Review',detail:'Check the result',kind:'review'},
]
const workflow={
  initialGraph:{
    nodes:actions.map((data,i)=>({id:String(i),data,type:'blueprint',position:{x:i*285,y:45}})),
    edges:[0,1].map(i=>({id:'step'+i,source:String(i),target:String(i+1),type:'blueprint'})),
  },
  apps:[{id:'library',name:'Swan UI',actions}],
}
const table={
  label:'Library',
  columns:[{key:'name',label:'Component'},{key:'group',label:'Category'},{key:'views',label:'Views',align:'end'}],
  rows:['Switch','Slider','Calendar','Toast'].map((name,i)=>({
    id:i,name,group:['Buttons','Forms','Pickers','Feedback'][i],views:[349,238,207,145][i],
  })),
}
function activity(){
  const today=Date.now()
  return {defaultOpen:true,months:6,showMonths:true,contributions:Array.from({length:182},(_,i)=>{
    const count=Math.floor((Math.sin(i*.8)+Math.cos(i*2.3)+2)*4)
    return {date:new Date(today-(181-i)*86400000).toISOString().slice(0,10),count,level:Math.floor(count/3.3)}
  })}
}

export function sampleComponentsFor(module,meta){
  const sample=(Component,props)=>({Demo:()=> <Component {...props}/>})
  const images=()=>demoFields({images:['string']},meta).images
  switch(meta.author+'/'+meta.slug){
    case 'arunachalam/sidebar-with-chrome-like-tabs':{
      const navItems=['Components','Guides','Favorites'].map((label,i)=>({id:label,label,icon:meta.icons[i]}))
      return sample(module.SidebarWithTabs,{
        companyName:'Swan UI',navItems,
        renderContent:id=><h2 style={{padding:28,fontSize:26,fontWeight:600}}>{id}</h2>,
      })
    }
    case 'haassiib/bar-chart':return sample(module.default,chartProps)
    case 'automate_flows/interactive-workflow-blueprint':return sample(module.default,workflow)
    case 'chrisdalbano/fz-table':return sample(module.default,table)
    // The inferred schema belongs to a private UploadIconCluster helper.
    // Keep the public FileUpload's native icons and preset file filters.
    case 'extend-hq/file-upload-2':return sample(module.FileUpload,{})
    case 'fujidevv/github-activity':return sample(module.default,activity())
    case 'intentui/loader':return sample(module.Loader,{variant:'bars',size:'xl'})
    case 'intentui/color-slider':{
      const {ColorSlider,ColorSliderTrack,ColorSliderOutput}=module
      const {Thumb}=meta
      return {Demo:()=> <div style={{width:'min(78vw,340px)'}}>
        <ColorSlider aria-label="Hue" defaultValue="hsl(217, 86%, 55%)" channel="hue" colorSpace="hsl">
          <ColorSliderOutput/>
          <ColorSliderTrack className="sample-color-track">
            <Thumb className="sample-color-thumb"/>
          </ColorSliderTrack>
        </ColorSlider>
      </div>}
    }
    case 'jolbol1/datefield':return sample(module.JollyDateField,{label:'Date',className:'w-52'})
    case 'konsstepnov/ai-orb':return sample(module.default,{state:'thinking',colorToken:'#3058db'})
    case 'shugar/context-card':return sample(module.ContextCard.Trigger,{
      content:'Copy the component source into your project.',
      children:<button type="button" style={{textDecoration:'underline dotted'}}>View source</button>,
    })
    case 'shugar/avatar-1':
      return sample(module.AvatarGroup,{members:images().map((src,i)=>({src,username:'Member '+(i+1)})),size:52,limit:5})
    case 'shugar/drawer':{
      const {Drawer}=module
      return {Demo:function DrawerExample(){
        const [open,set]=useState(true)
        return <>
          <button type="button" onClick={()=>set(true)}>Open details</button>
          <Drawer show={open} onDismiss={()=>set(false)}>
            <section style={{padding:'28px 36px',display:'grid',gap:12}}>
              <strong>Component details</strong>
              <p>Check the preview before copying the code.</p>
              <button type="button" onClick={()=>set(false)}>Dismiss</button>
            </section>
          </Drawer>
        </>
      }}
    }
    case 'shugar/relative-time-card-old':
      return sample(module.RelativeTimeCard,{date:Date.now()-3600000,children:<time>1 hour ago</time>})
    case 'liquefy-ui/liquid-switch':return sample(module.default,{
      defaultChecked:true,label:'Notifications',style:{'--lq-accent':'#265ee8',transform:'scale(1.5)'},
    })
    case 'liquefy-ui/liquid-select':
      return sample(module.default,{defaultValue:'Buttons',options:['Buttons','Cards','Forms'].map(label=>({label,value:label}))})
    case 'deleted_reactbits/follow-cursor':
      return sample(module.FollowCursor,{children:<img src={images()[2]} alt="Abstract" style={{width:'100%',height:'100%',objectFit:'cover'}}/>})
    case 'deleted_reactbits/masonry':{
      const gallery=images()
      return sample(module.Component,{data:[180,260,310,230,345,210,140,240].map((height,id)=>({
        id,height,image:gallery[id%gallery.length].replaceAll('(','%28').replaceAll(')','%29'),
      }))})
    }
    case 'vaib215/cosmos-3d-orbit-gallery':{
      const gallery=images()
      return sample(module.ParticleSphere,{images:Array.from({length:16},(_,i)=>gallery[i%gallery.length])})
    }
    case 'haydenbleasel/image-crop':{
      const src=images()[1]
      const file=new File([decodeURIComponent(src.slice(src.indexOf(',')+1))],'example.svg',{type:'image/svg+xml'})
      return sample(module.Cropper,{file,style:{maxWidth:'86vw',maxHeight:'76dvh'}})
    }
    default:return module
  }
}
