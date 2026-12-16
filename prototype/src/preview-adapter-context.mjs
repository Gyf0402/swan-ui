// Select fixed browser-side wrappers. Never interpolate component source,
// arbitrary import names or a registry URL into the generated entry point.
const standalone=new Map([
  ['kapishdima/inline-highlight',{before:'Explore ',highlight:'Swan UI',after:'.'}],
  ['kapishdima/marker-highlight',{before:'Meet ',highlight:'Swan UI',after:'.'}],
  ['kapishdima/tracking-in',{text:'Swan UI'}],
  ['kapishdima/infinite-bento-pan',{}],
  ['kapishdima/remocn-perspective-marquee',{}],
  ['snapcn.dev/block-wordmark',{}],
  ['snapcn.dev/hero-launch',{
    heading:'Swan UI',
    image1:'linear-gradient(122deg, #0a2251 0%, #406cec 44%, #eff9ff 58%, #2066b2 64%, #101531 100%)',
    image2:'linear-gradient(158deg, #fb9463 0%, #fdf9d4 43%, #f4badf 55%, #784385 75%, #270e38 100%)',
  }],
  ['snapcn.dev/reel-collage',{}],
])
const scenes=new Set([
  'ammohith2005/gdg-logo-google-developer-groups',
  'daniel__designs/gradient-shader-card',
  'moazamtrade/3d-orbit-gallery',
  'vaib215/cosmos-3d-orbit-gallery',
])
const imageInputs="import {demoFields as sampleFields} from './src/preview-samples.jsx';"+
  "const images=sampleFields({images:['string']},meta).images;"
const markSample="parent.postMessage('swan:sample','*');"
const posters={'snapcn.dev/block-wordmark':165,'snapcn.dev/hero-launch':102,'snapcn.dev/reel-collage':86}
// These inputs require actual File objects, relational data or a nested
// trigger. Only enable them when the expected API is in the archive entry.
const examples=new Map([
  ['arunachalam/sidebar-with-chrome-like-tabs','export function SidebarWithTabs('],
  ['automate_flows/interactive-workflow-blueprint','function WorkflowBlueprint('],
  ['chrisdalbano/fz-table','function FzTable'],
  ['deleted_reactbits/masonry','export const Component = Masonry'],
  ['deleted_reactbits/follow-cursor','export const FollowCursor'],
  ['extend-hq/file-upload-2','export function FileUpload('],
  ['fujidevv/github-activity','export default GitHubActivity'],
  ['intentui/loader','export { Loader }'],
  ['intentui/color-slider','export function ColorSliderTrack('],
  ['jolbol1/datefield','function JollyDateField'],
  ['haydenbleasel/image-crop','export const Cropper'],
  ['konsstepnov/ai-orb','export default AiOrb'],
  ['liquefy-ui/liquid-switch','export default LiquidSwitch'],
  ['liquefy-ui/liquid-select','export default LiquidSelect'],
  ['shugar/context-card','export const ContextCard'],
  ['shugar/avatar-1','export const AvatarGroup'],
  ['shugar/drawer','export const Drawer'],
  ['shugar/relative-time-card-old','export const RelativeTimeCard'],
  ['haassiib/bar-chart','export default function BarChart('],
  ['vaib215/cosmos-3d-orbit-gallery','export function ParticleSphere('],
])
export function previewContext(item,entry,video) {
  const key=item.author+'/'+item.sourceId
  let before='',setup='',theme,sample=false,styles=''
  const define={}
  // A fresh, bounded preference map inside each opaque iframe. No storage
  // permissions, same-origin access, host data or native storage needed.
  if(key==='campsite/theme-toggle'||item.files.some(f=>/\blocalStorage\b/.test(f.content))) {
    before+="import './src/preview-memory.jsx';"
    define.localStorage='window.__swanMemory'
    define['window.localStorage']='window.__swanMemory'
  }
  if(item.author==='educalvolpz' && /^team-[12]$/.test(item.sourceId)){
    define['process.env.NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT']='undefined'
    define['process.env.IMAGEKIT_URL_ENDPOINT']='undefined'
    if(item.sourceId==='team-1'&&entry.includes('getAvatarUrl(member.avatar, AVATAR_SIZE)')){
      setup+=imageInputs+'window.__swanGallerySamples=images;'
      styles+='#stage section.bg-primary{--foreground:#f8fafc}'
    }
  }
  if(key==='utkarsh-singhal-26/orbit-chron-clock'&&entry.includes('drawClockFaces()')&&
      entry.includes('offsetWidth / 2 - 30')&&!item.files.some(f=>/\.css$/i.test(f.path))){
    // These classes are present in the archive, but its host's layout
    // sheet is missing. The original code computes radii from offsetWidth
    // and positions each glyph at its own left/top as the clock ticks.
    styles+=clockLayout
  }
  if(item.sourceId==='thinking-orbs'&&entry.includes('export default ThinkingOrb')&&entry.includes('from "thinking-orbs"'))
    styles+='html[data-tile] #stage canvas{transform:scale(2.5)}'
  if(key==='edwinvakayil/breadcrumbs')define.registryTheme='"bg-background text-foreground"'
  if(key==='kedhareswer/glass-cards'&&entry.includes('cardData.map('))setup+=markSample
  if(key==='campsite/theme-toggle'&&entry.includes('useTheme('))
    setup+="import {ThemeProvider} from 'next-themes';meta.Theme=ThemeProvider;"
  if(!video && standalone.has(key) && /\buseCurrentFrame\s*\(/.test(entry)){
    // The standalone Remotion components lack the registry video manifest.
    // Supply an actual Player timeline and the few mandatory text props.
    const timing={fps:30,duration:{default:180},loop:true}
    const preview={poster:{frame:posters[key]??82}}
    setup+="import Video from './src/preview-video.jsx';meta.Video=Video;meta.category='video';"+
      'meta.defaults='+JSON.stringify(standalone.get(key))+';meta.manifest='+JSON.stringify({timing,preview})+';'
    if(key==='snapcn.dev/reel-collage')setup+=imageInputs+'meta.defaults={slides:images,collage:images};'
    if(Object.keys(standalone.get(key)).length||key==='snapcn.dev/reel-collage')setup+=markSample
  } else if (scenes.has(key)&&entry.includes('@react-three/fiber')&&!/<Canvas\b/.test(entry)){
    setup+="import {Scene} from './src/preview-scene.jsx';meta.Theme=Scene;meta.neutralTheme="+
      JSON.stringify(item.sourceId)+";meta.category='backgrounds';"
    if(key==='moazamtrade/3d-orbit-gallery')setup+=imageInputs+'window.__swanGallerySamples=images;'+markSample
  } else if (item.author==='shadcnspace' && /\bTooltipTrigger\b/.test(entry) &&
      entry.includes('@/components/ui/tooltip')&&!/<TooltipProvider\b/.test(entry)) {
    setup+="import {Provider as TooltipProvider} from '@radix-ui/react-tooltip';meta.Theme=TooltipProvider;"
  } else if (item.author==='bhomikproductivitylab'&&entry.includes('react-router-dom')&&entry.includes('useNavigate')){
    setup+="import {MemoryRouter} from 'react-router-dom';meta.Theme=MemoryRouter;"
  } else if (key==='vercel-crawled/controls'&&entry.includes('@xyflow/react')){
    setup+="import {FlowStage} from './src/preview-flow.jsx';meta.Theme=FlowStage;"+markSample
  } else if (key==='thegridcn/grid'&&entry.includes('ThemeProvider')){
    setup+='meta.Theme=components.ThemeProvider;'
  } else if(key==='haassiib/bar-chart'&&item.files.some(f=>f.path.endsWith('/bar-chart-utils/ThemeContext.tsx'))){
    theme='components/ui/bar-chart-utils/ThemeContext'
    setup+="import {ThemeProvider} from 'snapshot-theme';meta.Theme=ThemeProvider;"
  }
  if(!video&&examples.has(key)&&entry.includes(examples.get(key))){
    sample=true
    if(key==='arunachalam/sidebar-with-chrome-like-tabs'){
      setup+="import {Blocks,BookOpen,Star} from 'lucide-react';meta.icons=[Blocks,BookOpen,Star];meta.category='hero';"
    }
    if(key==='intentui/color-slider'){
      setup+="import {ColorThumb} from 'react-aria-components/ColorThumb';meta.Thumb=ColorThumb;"
      styles+='.sample-color-track{height:24px;width:100%;position:relative;border-radius:8px}'+
        '.sample-color-thumb{height:28px;width:28px;border-radius:50%;border:2px solid #fff;box-shadow:0 1px 6px #0003}'
    }
    setup+="import {sampleComponentsFor} from './src/preview-adapter-sample.jsx';"+
      "const sampleComponents=sampleComponentsFor(components,meta);"+markSample
    if(item.author==='liquefy-ui')setup+="import '@liquefy-ui/react/styles.css';"
    if(key==='konsstepnov/ai-orb')styles+='html[data-tile] #stage>:only-child{transform:scale(2.5)}'
  }
  return {before,setup,define,theme,sample,styles}
}

const clockLayout=`
#stage>:only-child{width:100%;isolation:isolate}
#stage>:only-child>.absolute{z-index:-1}
.clock{position:relative;width:720px;height:720px;flex:none}
.clock>div{display:grid;place-items:center;position:absolute;inset:0}
.clock-face{position:relative;width:720px;aspect-ratio:1}
.clock-face[data-clock="seconds"]{width:624px}
.clock-face[data-clock="minutes"]{width:550px}
.clock-face[data-clock="hours"]{width:476px}
.clock-face[data-clock="days"]{width:402px}
.clock-face[data-clock="months"]{width:274px}
.clock-face[data-clock="day-names"]{width:146px}
.number{position:absolute;font:600 13px/1 system-ui;font-variant-numeric:tabular-nums;opacity:.58}
.number.active{opacity:1;font-weight:900}
`
